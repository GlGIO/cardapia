'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { assertAdmin } from '@/lib/admin/allowlist'

export async function reEnqueueJob(jobId: string): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  assertAdmin(user)

  const service = createServiceClient()
  await service
    .from('ai_jobs')
    .update({ status: 'queued', error: null, started_at: null, finished_at: null })
    .eq('id', jobId)
}

export async function markJobFailed(jobId: string): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  assertAdmin(user)

  const service = createServiceClient()
  await service
    .from('ai_jobs')
    .update({ status: 'failed', error: 'marcado_manualmente', finished_at: new Date().toISOString() })
    .eq('id', jobId)
}
