import 'server-only'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'

const SIGNED_URL_TTL = 60 * 60 * 24 * 7 // 7 days

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  const service = createServiceClient()

  const { data: job, error } = await service
    .from('ai_jobs')
    .select('*')
    .eq('id', id)
    .single()

  if (error || !job) {
    return NextResponse.json({ error: 'Job não encontrado' }, { status: 404 })
  }

  // Verify ownership via restaurant
  const { data: restaurant } = await service
    .from('restaurants')
    .select('owner_user_id')
    .eq('id', job.restaurant_id)
    .single()

  if (!restaurant || restaurant.owner_user_id !== user.id) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  // Generate a fresh 7-day signed URL for post_image results
  let resultUrl: string | null = null
  if (job.status === 'done' && job.kind === 'post_image' && job.dish_id) {
    const storagePath = `${job.dish_id}/${job.id}.png`
    const { data: signed } = await service.storage
      .from('posts')
      .createSignedUrl(storagePath, SIGNED_URL_TTL)
    resultUrl = signed?.signedUrl ?? job.result_url
  }

  // Find sibling: check parent first, then children
  let sibling: Record<string, unknown> | null = null

  if (job.parent_job_id) {
    const { data: parent } = await service
      .from('ai_jobs')
      .select('id, kind, status, result_url, captions, finished_at, error')
      .eq('id', job.parent_job_id)
      .single()
    sibling = parent as Record<string, unknown> | null
  } else {
    const { data: children } = await service
      .from('ai_jobs')
      .select('id, kind, status, result_url, captions, finished_at, error')
      .eq('parent_job_id', job.id)
      .limit(1)
    sibling = (children?.[0] as Record<string, unknown>) ?? null
  }

  return NextResponse.json({
    status: job.status,
    result_url: resultUrl,
    captions: job.captions,
    sibling,
  })
}
