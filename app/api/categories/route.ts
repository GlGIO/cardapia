import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { revalidateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { log } from '@/lib/log'

const createSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório').max(100, 'Nome muito longo'),
  position: z.number().int().min(0, 'Posição inválida'),
})

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()
    if (authErr || !user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    const body = await req.json()
    const parsed = createSchema.safeParse(body)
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

    const { data: category, error: insertErr } = await supabase
      .from('categories')
      .insert({
        restaurant_id: restaurant.id,
        name: parsed.data.name,
        position: parsed.data.position,
      })
      .select()
      .single()

    if (insertErr) {
      log.error('category insert failed', {
        route: 'POST /api/categories',
        user_id: user.id,
        restaurant_id: restaurant.id,
      })
      return NextResponse.json({ error: 'Erro ao criar categoria' }, { status: 500 })
    }

    revalidateTag(`restaurant:${restaurant.slug}`, 'max')
    return NextResponse.json(category, { status: 201 })
  } catch {
    log.error('unexpected error', { route: 'POST /api/categories' })
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 })
  }
}
