import 'server-only'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { getPlan } from '@/lib/billing/plans'
import { assertAiQuotaAtEnqueue, BillingError } from '@/lib/billing/quota'
import { log } from '@/lib/log'

const bodySchema = z.object({
  kind: z.enum(['description', 'post_for_dish', 'caption_only', 'post_image_only']),
  dish_id: z.string().uuid('dish_id inválido'),
})

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    const raw = await request.json().catch(() => null)
    const parsed = bodySchema.safeParse(raw)
    if (!parsed.success) {
      const msg = parsed.error.issues.map((e) => e.message).join('; ')
      return NextResponse.json({ error: `Dados inválidos: ${msg}` }, { status: 400 })
    }
    const { kind, dish_id } = parsed.data

    const service = createServiceClient()

    // Resolve restaurant and verify dish ownership
    const { data: dish, error: dishErr } = await service
      .from('dishes')
      .select('id, restaurant_id')
      .eq('id', dish_id)
      .eq('archived', false)
      .single()

    if (dishErr || !dish) {
      return NextResponse.json({ error: 'Prato não encontrado' }, { status: 404 })
    }

    const { data: restaurant, error: restErr } = await service
      .from('restaurants')
      .select('id, plan, slug, owner_user_id')
      .eq('id', dish.restaurant_id)
      .single()

    if (restErr || !restaurant || restaurant.owner_user_id !== user.id) {
      return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
    }

    const plan = await getPlan(restaurant)
    const priority = restaurant.plan === 'pro' ? 10 : 0

    if (kind === 'post_for_dish') {
      // Check quota for the first job (post_image)
      await assertAiQuotaAtEnqueue(restaurant.id, plan)

      // Insert post_image job — this increments the inflight count
      const { data: postJob, error: postErr } = await service
        .from('ai_jobs')
        .insert({
          restaurant_id: restaurant.id,
          dish_id,
          kind: 'post_image',
          status: 'queued',
          priority,
        })
        .select('id')
        .single()

      if (postErr || !postJob) {
        log.error('post_image job insert failed', {
          route: 'POST /api/ai-jobs',
          restaurant_id: restaurant.id,
        })
        return NextResponse.json({ error: 'Erro ao criar job de imagem' }, { status: 500 })
      }

      // Check quota again for the caption job — inflight now includes postJob
      try {
        await assertAiQuotaAtEnqueue(restaurant.id, plan)
      } catch (err) {
        // Rollback: mark the post_image job as failed so it doesn't linger in queue
        await service
          .from('ai_jobs')
          .update({ status: 'failed', error: 'quota_exceeded', finished_at: new Date().toISOString() })
          .eq('id', postJob.id)
        throw err
      }

      const { error: captionErr } = await service.from('ai_jobs').insert({
        restaurant_id: restaurant.id,
        dish_id,
        kind: 'caption',
        status: 'queued',
        priority,
        parent_job_id: postJob.id,
      })

      if (captionErr) {
        log.error('caption job insert failed', {
          route: 'POST /api/ai-jobs',
          restaurant_id: restaurant.id,
        })
        await service
          .from('ai_jobs')
          .update({ status: 'failed', error: 'caption_enqueue_failed', finished_at: new Date().toISOString() })
          .eq('id', postJob.id)
        return NextResponse.json({ error: 'Erro ao criar job de legenda' }, { status: 500 })
      }

      log.info('post_for_dish enqueued', {
        route: 'POST /api/ai-jobs',
        restaurant_id: restaurant.id,
        job_id: postJob.id,
      })
      return NextResponse.json({ job_id: postJob.id }, { status: 202 })
    }

    // Single-job kinds
    await assertAiQuotaAtEnqueue(restaurant.id, plan)

    const jobKind =
      kind === 'description'
        ? 'description'
        : kind === 'caption_only'
          ? 'caption'
          : 'post_image'

    const { data: job, error: jobErr } = await service
      .from('ai_jobs')
      .insert({
        restaurant_id: restaurant.id,
        dish_id,
        kind: jobKind,
        status: 'queued',
        priority,
      })
      .select('id')
      .single()

    if (jobErr || !job) {
      log.error('ai_job insert failed', {
        route: 'POST /api/ai-jobs',
        restaurant_id: restaurant.id,
      })
      return NextResponse.json({ error: 'Erro ao criar job de IA' }, { status: 500 })
    }

    log.info('ai job enqueued', {
      route: 'POST /api/ai-jobs',
      restaurant_id: restaurant.id,
      kind: jobKind,
      job_id: job.id,
    })
    return NextResponse.json({ job_id: job.id }, { status: 202 })
  } catch (err) {
    if (err instanceof BillingError) {
      return NextResponse.json(
        { error: err.message, code: err.code, ...err.payload },
        { status: err.status },
      )
    }
    log.error('unexpected error', { route: 'POST /api/ai-jobs' })
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 })
  }
}
