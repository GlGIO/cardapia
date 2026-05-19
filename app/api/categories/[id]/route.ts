import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { revalidateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { log } from '@/lib/log'

const patchSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  position: z.number().int().min(0).optional(),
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
      .select('id, slug')
      .eq('owner_user_id', user.id)
      .single()

    if (rErr || !restaurant) {
      return NextResponse.json({ error: 'Restaurante não encontrado' }, { status: 404 })
    }

    // Verify category belongs to this restaurant
    const { data: existing, error: fetchErr } = await supabase
      .from('categories')
      .select('id, position')
      .eq('id', id)
      .eq('restaurant_id', restaurant.id)
      .single()

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Categoria não encontrada' }, { status: 404 })
    }

    // Atomic reorder via stored procedure when position changes
    if (parsed.data.position !== undefined && parsed.data.position !== existing.position) {
      const service = createServiceClient()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: rpcErr } = await (service.rpc as any)('reorder_category', {
        p_restaurant_id: restaurant.id,
        p_category_id: id,
        p_new_position: parsed.data.position,
      })
      if (rpcErr) {
        log.error('reorder_category rpc failed', {
          route: 'PATCH /api/categories/[id]',
          restaurant_id: restaurant.id,
        })
        return NextResponse.json({ error: 'Erro ao reordenar categoria' }, { status: 500 })
      }
    }

    // Update name if provided
    if (parsed.data.name !== undefined) {
      const { error: updateErr } = await supabase
        .from('categories')
        .update({ name: parsed.data.name })
        .eq('id', id)

      if (updateErr) {
        log.error('category name update failed', {
          route: 'PATCH /api/categories/[id]',
          restaurant_id: restaurant.id,
        })
        return NextResponse.json({ error: 'Erro ao atualizar categoria' }, { status: 500 })
      }
    }

    revalidateTag(`restaurant:${restaurant.slug}`, 'max')
    return NextResponse.json({ ok: true })
  } catch {
    log.error('unexpected error', { route: 'PATCH /api/categories/[id]' })
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 })
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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

    const { data: restaurant, error: rErr } = await supabase
      .from('restaurants')
      .select('id, slug')
      .eq('owner_user_id', user.id)
      .single()

    if (rErr || !restaurant) {
      return NextResponse.json({ error: 'Restaurante não encontrado' }, { status: 404 })
    }

    const { error: deleteErr } = await supabase
      .from('categories')
      .delete()
      .eq('id', id)
      .eq('restaurant_id', restaurant.id)

    if (deleteErr) {
      log.error('category delete failed', {
        route: 'DELETE /api/categories/[id]',
        restaurant_id: restaurant.id,
      })
      return NextResponse.json({ error: 'Erro ao remover categoria' }, { status: 500 })
    }

    revalidateTag(`restaurant:${restaurant.slug}`, 'max')
    return NextResponse.json({ ok: true })
  } catch {
    log.error('unexpected error', { route: 'DELETE /api/categories/[id]' })
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 })
  }
}
