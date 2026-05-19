import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'

export const runtime = 'nodejs'

interface Params {
  params: Promise<{ slug: string }>
}

export async function POST(_req: NextRequest, { params }: Params) {
  const { slug } = await params
  const supabase = createServiceClient()

  const { data: restaurant } = await supabase
    .from('restaurants')
    .select('id')
    .eq('slug', slug)
    .single()

  if (!restaurant) {
    return new NextResponse(null, { status: 404 })
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase as any).rpc('increment_menu_views', { p_restaurant_id: restaurant.id })

  return new NextResponse(null, { status: 204 })
}
