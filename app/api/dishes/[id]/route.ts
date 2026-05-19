import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { revalidateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { assertAiQuotaAtEnqueue } from '@/lib/billing/quota'
import { getPlan } from '@/lib/billing/plans'
import { log } from '@/lib/log'
import type { Database } from '@/src/types/database'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()
    if (authErr || !user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    const { data: restaurant } = await supabase
      .from('restaurants')
      .select('id')
      .eq('owner_user_id', user.id)
      .single()

    if (!restaurant) {
      return NextResponse.json({ error: 'Restaurante não encontrado' }, { status: 404 })
    }

    const { data: dish, error: dishErr } = await supabase
      .from('dishes')
      .select('id, name, description, price_cents, photo_enhanced_url, is_seasonal_eligible, archived, category_id, ingredients, seasonal_price_cents, seasonal_name_override, seasonal_description_override, position')
      .eq('id', id)
      .eq('restaurant_id', restaurant.id)
      .single()

    if (dishErr || !dish) {
      return NextResponse.json({ error: 'Prato não encontrado' }, { status: 404 })
    }

    const service = createServiceClient()
    const { data: job } = await service
      .from('ai_jobs')
      .select('id, status, result_text')
      .eq('dish_id', id)
      .eq('kind', 'description')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    return NextResponse.json({ dish, description_job: job ?? null })
  } catch {
    log.error('unexpected error', { route: 'GET /api/dishes/[id]' })
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 })
  }
}

type DishUpdate = Database['public']['Tables']['dishes']['Update']

const patchSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  ingredients: z.string().max(1000).nullable().optional(),
  price_cents: z.number().int().min(0).optional(),
  category_id: z.string().uuid().nullable().optional(),
  position: z.number().int().min(0).optional(),
  archived: z.boolean().optional(),
  is_seasonal_eligible: z.boolean().optional(),
  seasonal_price_cents: z.number().int().min(0).nullable().optional(),
  seasonal_name_override: z.string().max(200).nullable().optional(),
  seasonal_description_override: z.string().max(1000).nullable().optional(),
  regenerate_description: z.boolean().optional(),
})

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()
    if (authErr || !user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    const body = await req.json()
    const parsed = patchSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos' },
        { status: 400 },
      )
    }

    const { data: restaurant, error: rErr } = await supabase
      .from('restaurants')
      .select('id, slug, plan')
      .eq('owner_user_id', user.id)
      .single()

    if (rErr || !restaurant) {
      return NextResponse.json({ error: 'Restaurante não encontrado' }, { status: 404 })
    }

    // Fetch existing dish (RLS enforces ownership via restaurant join)
    const { data: existing, error: fetchErr } = await supabase
      .from('dishes')
      .select('*')
      .eq('id', id)
      .eq('restaurant_id', restaurant.id)
      .single()

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Prato não encontrado' }, { status: 404 })
    }

    const { regenerate_description, ...fields } = parsed.data

    // Seasonal validation: if is_seasonal_eligible will be true, seasonal_price_cents must exist
    const effectiveIsSeasonalEligible =
      fields.is_seasonal_eligible !== undefined ? fields.is_seasonal_eligible : existing.is_seasonal_eligible
    const effectiveSeasonalPrice =
      fields.seasonal_price_cents !== undefined ? fields.seasonal_price_cents : existing.seasonal_price_cents

    if (effectiveIsSeasonalEligible && effectiveSeasonalPrice == null) {
      return NextResponse.json(
        { error: 'Preço sazonal é obrigatório quando o prato é elegível para modo sazonal' },
        { status: 400 },
      )
    }

    // Build strictly-typed update payload
    const updatePayload: DishUpdate = {}
    if (fields.name !== undefined) updatePayload.name = fields.name
    if (fields.ingredients !== undefined) updatePayload.ingredients = fields.ingredients
    if (fields.price_cents !== undefined) updatePayload.price_cents = fields.price_cents
    if (fields.category_id !== undefined) updatePayload.category_id = fields.category_id
    if (fields.position !== undefined) updatePayload.position = fields.position
    if (fields.archived !== undefined) updatePayload.archived = fields.archived
    if (fields.is_seasonal_eligible !== undefined) updatePayload.is_seasonal_eligible = fields.is_seasonal_eligible
    if (fields.seasonal_price_cents !== undefined) updatePayload.seasonal_price_cents = fields.seasonal_price_cents
    if (fields.seasonal_name_override !== undefined) updatePayload.seasonal_name_override = fields.seasonal_name_override
    if (fields.seasonal_description_override !== undefined) {
      updatePayload.seasonal_description_override = fields.seasonal_description_override
    }

    if (Object.keys(updatePayload).length > 0) {
      const { error: updateErr } = await supabase
        .from('dishes')
        .update(updatePayload)
        .eq('id', id)
        .eq('restaurant_id', restaurant.id)

      if (updateErr) {
        log.error('dish update failed', {
          route: 'PATCH /api/dishes/[id]',
          restaurant_id: restaurant.id,
        })
        return NextResponse.json({ error: 'Erro ao atualizar prato' }, { status: 500 })
      }
    }

    // Optionally enqueue a new description job
    if (regenerate_description) {
      const plan = await getPlan(restaurant)
      await assertAiQuotaAtEnqueue(restaurant.id, plan)

      const service = createServiceClient()
      const { error: jobErr } = await service.from('ai_jobs').insert({
        restaurant_id: restaurant.id,
        dish_id: id,
        kind: 'description',
        status: 'queued',
        priority: restaurant.plan === 'pro' ? 10 : 0,
      })

      if (jobErr) {
        log.warn('description regeneration job enqueue failed', {
          route: 'PATCH /api/dishes/[id]',
          restaurant_id: restaurant.id,
        })
      }
    }

    revalidateTag(`restaurant:${restaurant.slug}`, 'max')
    return NextResponse.json({ ok: true })
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'status' in err && (err as { status: number }).status === 402) {
      const billingErr = err as { message: string; code: string; status: number }
      return NextResponse.json(
        { error: billingErr.message, code: billingErr.code },
        { status: 402 },
      )
    }
    log.error('unexpected error', { route: 'PATCH /api/dishes/[id]' })
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 })
  }
}
