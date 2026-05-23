import 'server-only'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { log } from '@/lib/log'

export async function GET() {
  try {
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
      .select('id')
      .eq('owner_user_id', user.id)
      .single()

    if (rErr || !restaurant) {
      return NextResponse.json({ error: 'Restaurante não encontrado' }, { status: 404 })
    }

    const since = new Date()
    since.setDate(since.getDate() - 29)
    const sinceStr = since.toISOString().slice(0, 10)

    const { data: rows, error: viewsErr } = await supabase
      .from('menu_views')
      .select('day, hits')
      .eq('restaurant_id', restaurant.id)
      .gte('day', sinceStr)
      .order('day', { ascending: true })

    if (viewsErr) {
      log.error('Failed to fetch menu_views', { error: viewsErr.message })
      return NextResponse.json({ error: 'Erro ao buscar visitas' }, { status: 500 })
    }

    // Fill in zeroes for days with no recorded views
    const byDay: Record<string, number> = {}
    for (const row of rows ?? []) {
      byDay[row.day] = row.hits
    }

    const days: { day: string; hits: number }[] = []
    for (let i = 0; i < 30; i++) {
      const d = new Date(since)
      d.setDate(since.getDate() + i)
      const key = d.toISOString().slice(0, 10)
      days.push({ day: key, hits: byDay[key] ?? 0 })
    }

    const total = days.reduce((sum, d) => sum + d.hits, 0)

    return NextResponse.json({ days, total })
  } catch (err) {
    log.error('Unexpected error in GET /api/menu-views', { error: String(err) })
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
