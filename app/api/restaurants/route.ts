import { z } from 'zod'
import { revalidateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { SLUG_REGEX, normalizeSlug } from '@/lib/server/slug'
import { assertSeasonalEnabled, BillingError } from '@/lib/billing/quota'
import { getLimits } from '@/lib/billing/plans'

const createSchema = z.object({
  name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres').max(100),
  slug: z.string().regex(SLUG_REGEX, 'Slug inválido'),
})

const updateSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  slug: z.string().regex(SLUG_REGEX, 'Slug inválido').optional(),
  logo_url: z.string().url().nullable().optional(),
  seasonal_mode_active: z.boolean().optional(),
})

export async function POST(request: Request): Promise<Response> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return Response.json({ error: 'Não autenticado.' }, { status: 401 })
    }

    const body = await request.json()
    const parsed = createSchema.safeParse(body)
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Dados inválidos.'
      return Response.json({ error: msg }, { status: 400 })
    }

    const { name, slug } = parsed.data
    const normalizedSlug = normalizeSlug(slug)

    if (!SLUG_REGEX.test(normalizedSlug)) {
      return Response.json(
        { error: 'Slug inválido após normalização. Use apenas letras, números e hífens.' },
        { status: 400 }
      )
    }

    const service = createServiceClient()
    const { data, error } = await service
      .from('restaurants')
      .insert({ owner_user_id: user.id, name, slug: normalizedSlug })
      .select('id, slug, name, plan, qr_locked, logo_url')
      .single()

    if (error) {
      if (error.code === '23505') {
        // unique violation
        if (error.message.includes('slug')) {
          return Response.json(
            { error: 'Esse slug já está em uso. Escolha outro.' },
            { status: 409 }
          )
        }
        return Response.json(
          { error: 'Você já possui um restaurante cadastrado.' },
          { status: 409 }
        )
      }
      console.error(JSON.stringify({ route: 'POST /api/restaurants', error: error.message }))
      return Response.json({ error: 'Erro ao criar restaurante.' }, { status: 500 })
    }

    return Response.json(data, { status: 201 })
  } catch (err) {
    console.error(JSON.stringify({ route: 'POST /api/restaurants', error: String(err) }))
    return Response.json({ error: 'Erro interno. Tente novamente.' }, { status: 500 })
  }
}

export async function PATCH(request: Request): Promise<Response> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return Response.json({ error: 'Não autenticado.' }, { status: 401 })
    }

    const body = await request.json()
    const parsed = updateSchema.safeParse(body)
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Dados inválidos.'
      return Response.json({ error: msg }, { status: 400 })
    }

    const updates = parsed.data

    const service = createServiceClient()
    const { data: restaurant, error: fetchError } = await service
      .from('restaurants')
      .select('id, slug, qr_locked, plan')
      .eq('owner_user_id', user.id)
      .single()

    if (fetchError || !restaurant) {
      return Response.json({ error: 'Restaurante não encontrado.' }, { status: 404 })
    }

    if (updates.slug !== undefined && restaurant.qr_locked) {
      return Response.json(
        { error: 'O slug não pode ser alterado após o QR code ter sido gerado.' },
        { status: 409 }
      )
    }

    if (updates.slug) {
      updates.slug = normalizeSlug(updates.slug)
      if (!SLUG_REGEX.test(updates.slug)) {
        return Response.json(
          { error: 'Slug inválido após normalização.' },
          { status: 400 }
        )
      }
    }

    if (updates.seasonal_mode_active !== undefined) {
      const plan = await getLimits(restaurant.plan)
      assertSeasonalEnabled(plan)
    }

    const { data, error } = await service
      .from('restaurants')
      .update(updates)
      .eq('id', restaurant.id)
      .select('id, slug, name, plan, qr_locked, logo_url, seasonal_mode_active')
      .single()

    if (error) {
      if (error.code === '23505') {
        return Response.json(
          { error: 'Esse slug já está em uso. Escolha outro.' },
          { status: 409 }
        )
      }
      console.error(JSON.stringify({ route: 'PATCH /api/restaurants', error: error.message }))
      return Response.json({ error: 'Erro ao atualizar restaurante.' }, { status: 500 })
    }

    revalidateTag(`restaurant:${restaurant.slug}`, 'max')

    return Response.json(data)
  } catch (err) {
    if (err instanceof BillingError) {
      return Response.json({ error: err.message, code: err.code }, { status: err.status })
    }
    console.error(JSON.stringify({ route: 'PATCH /api/restaurants', error: String(err) }))
    return Response.json({ error: 'Erro interno. Tente novamente.' }, { status: 500 })
  }
}
