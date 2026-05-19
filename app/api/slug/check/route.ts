import type { NextRequest } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { SLUG_REGEX } from '@/lib/server/slug'

export async function GET(request: NextRequest): Promise<Response> {
  const slug = request.nextUrl.searchParams.get('slug') ?? ''

  if (!SLUG_REGEX.test(slug)) {
    return Response.json({ available: false })
  }

  const supabase = createServiceClient()
  const { data } = await supabase
    .from('restaurants')
    .select('id')
    .eq('slug', slug)
    .maybeSingle()

  return Response.json({ available: data === null })
}
