import 'server-only'
import { NextResponse } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { revalidateTag } from 'next/cache'
import { APIError } from 'openai'

import { createServiceClient } from '@/lib/supabase/service'
import { openai } from '@/lib/ai/openai'
import { buildPostImagePrompt } from '@/lib/ai/post-image-prompt'
import { buildPostImage } from '@/lib/ai/composite'
import { getLimits } from '@/lib/billing/plans'
import { assertAiQuotaAtWorker, BillingError } from '@/lib/billing/quota'
import { log } from '@/lib/log'

export const runtime = 'nodejs'
export const maxDuration = 300

const MAX_ATTEMPTS = 3
const ITERATIONS = 4
const SLEEP_MS = 15_000
const GPT4_MINI = 'gpt-4.1-mini'
const GPT_IMAGE_SNAPSHOT = 'gpt-image-2-2026-04-21'

interface ClaimedJob {
  id: string
  restaurant_id: string
  dish_id: string | null
  kind: string
  attempts: number
  priority: number
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function failJob(jobId: string, errorMsg: string): Promise<void> {
  const supabase = createServiceClient()
  await supabase
    .from('ai_jobs')
    .update({ status: 'failed', error: errorMsg, finished_at: new Date().toISOString() })
    .eq('id', jobId)
}

async function requeueJob(jobId: string, newAttempts: number, errorMsg: string): Promise<void> {
  const supabase = createServiceClient()
  await supabase
    .from('ai_jobs')
    .update({
      status: 'queued',
      attempts: newAttempts,
      error: errorMsg,
      started_at: null,
      processing_timeout_at: null,
    })
    .eq('id', jobId)
}

// ---------------------------------------------------------------------------
// Description job — GPT-4.1 Mini generates PT-BR menu description
// ---------------------------------------------------------------------------
async function processDescription(job: ClaimedJob): Promise<void> {
  const supabase = createServiceClient()

  if (!job.dish_id) throw new Error(`description job ${job.id} has no dish_id`)

  const { data: dish, error: dErr } = await supabase
    .from('dishes')
    .select('id, name, ingredients, restaurant_id')
    .eq('id', job.dish_id)
    .single()

  if (dErr || !dish) throw new Error(`prato não encontrado: ${job.dish_id}`)

  const { data: restaurant } = await supabase
    .from('restaurants')
    .select('slug, plan')
    .eq('id', dish.restaurant_id)
    .single()

  const plan = await getLimits(restaurant?.plan ?? 'free')
  await assertAiQuotaAtWorker(dish.restaurant_id, plan, job.id)

  const ingredientsPart = dish.ingredients
    ? `Ingredientes: ${dish.ingredients}.`
    : 'Ingredientes não informados.'

  const completion = await openai.chat.completions.create({
    model: GPT4_MINI,
    messages: [
      {
        role: 'user',
        content: `Escreva uma descrição curta e apetitosa para o cardápio de um restaurante sobre o prato "${dish.name}". ${ingredientsPart} Use no máximo 2 frases. Escreva em português brasileiro. Seja descritivo e use linguagem que desperte o apetite. Responda apenas com a descrição, sem aspas ou prefixos.`,
      },
    ],
    max_tokens: 150,
    temperature: 0.7,
  })

  const description = completion.choices[0]?.message?.content?.trim() ?? ''
  const tokens = completion.usage?.total_tokens ?? 0

  await supabase.from('dishes').update({ description }).eq('id', job.dish_id)

  await supabase.from('ai_jobs').update({
    status: 'done',
    result_text: description,
    finished_at: new Date().toISOString(),
  }).eq('id', job.id)

  await supabase.from('ai_usage').insert({
    restaurant_id: dish.restaurant_id,
    kind: 'description',
    tokens,
    cost_cents: 0,
  })

  if (restaurant?.slug) {
    revalidateTag(`restaurant:${restaurant.slug}`, 'max')
  }
}

// ---------------------------------------------------------------------------
// Caption job — GPT-4.1 Mini generates 2 PT-BR Instagram captions
// ---------------------------------------------------------------------------
async function processCaption(job: ClaimedJob): Promise<void> {
  const supabase = createServiceClient()

  if (!job.dish_id) throw new Error(`caption job ${job.id} has no dish_id`)

  const { data: dish, error: dErr } = await supabase
    .from('dishes')
    .select('id, name, price_cents, restaurant_id')
    .eq('id', job.dish_id)
    .single()

  if (dErr || !dish) throw new Error(`prato não encontrado: ${job.dish_id}`)

  const { data: restaurant } = await supabase
    .from('restaurants')
    .select('name, plan')
    .eq('id', dish.restaurant_id)
    .single()

  const plan = await getLimits(restaurant?.plan ?? 'free')
  await assertAiQuotaAtWorker(dish.restaurant_id, plan, job.id)

  const price = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    dish.price_cents / 100,
  )

  const completion = await openai.chat.completions.create({
    model: GPT4_MINI,
    messages: [
      {
        role: 'user',
        content: `Gere 2 legendas diferentes para Instagram sobre o prato "${dish.name}" (${price}) do restaurante "${restaurant?.name ?? 'nosso restaurante'}". Cada legenda deve ter no máximo 3 frases. Use emojis. Escreva em português brasileiro. Seja criativo e engajador. Responda somente com um JSON válido no formato: {"legendas": ["legenda 1", "legenda 2"]}`,
      },
    ],
    max_tokens: 300,
    temperature: 0.8,
  })

  const tokens = completion.usage?.total_tokens ?? 0
  const raw = completion.choices[0]?.message?.content?.trim() ?? '{}'
  let captions: { text: string }[] = []

  try {
    const parsed = JSON.parse(raw) as { legendas?: string[] }
    captions = (parsed.legendas ?? []).map((t) => ({ text: t }))
  } catch {
    log.warn('falha ao parsear legendas do GPT', { job_id: job.id })
  }

  await supabase.from('ai_jobs').update({
    status: 'done',
    captions,
    finished_at: new Date().toISOString(),
  }).eq('id', job.id)

  await supabase.from('ai_usage').insert({
    restaurant_id: dish.restaurant_id,
    kind: 'caption',
    tokens,
    cost_cents: 0,
  })
}

// ---------------------------------------------------------------------------
// Post-image job — gpt-image-2 generates 1080x1080 food art
// ---------------------------------------------------------------------------
async function processPostImage(job: ClaimedJob): Promise<void> {
  const supabase = createServiceClient()

  if (!job.dish_id) throw new Error(`post_image job ${job.id} has no dish_id`)

  const { data: dish, error: dErr } = await supabase
    .from('dishes')
    .select('id, name, ingredients, price_cents, restaurant_id')
    .eq('id', job.dish_id)
    .single()

  if (dErr || !dish) throw new Error(`prato não encontrado: ${job.dish_id}`)

  const { data: restaurant } = await supabase
    .from('restaurants')
    .select('name, slug, plan, logo_url')
    .eq('id', dish.restaurant_id)
    .single()

  const plan = await getLimits(restaurant?.plan ?? 'free')
  await assertAiQuotaAtWorker(dish.restaurant_id, plan, job.id)

  const imagePrompt = buildPostImagePrompt(dish.name, dish.ingredients)

  const imageResponse = await openai.images.generate({
    model: GPT_IMAGE_SNAPSHOT,
    prompt: imagePrompt,
    n: 1,
    size: '1024x1024',
    quality: 'medium',
    response_format: 'b64_json',
  })

  const b64 = imageResponse.data?.[0]?.b64_json
  if (!b64) throw new Error('gpt-image-2 não retornou dados de imagem')

  const baseBuffer = Buffer.from(b64, 'base64')

  // Fetch logo if available (menu-public is a public bucket)
  let logoBuffer: Buffer | null = null
  if (restaurant?.logo_url) {
    try {
      const logoRes = await fetch(restaurant.logo_url)
      if (logoRes.ok) logoBuffer = Buffer.from(await logoRes.arrayBuffer())
    } catch {
      // Non-fatal — fallback to restaurant name abbreviation
    }
  }

  const priceBrl = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(dish.price_cents / 100)

  const imageBuffer = await buildPostImage(baseBuffer, {
    dishName: dish.name,
    priceBrl,
    logoBuffer,
    restaurantName: restaurant?.name ?? '',
  })

  const storagePath = `${job.dish_id}/${job.id}.png`

  const { error: uploadErr } = await supabase.storage
    .from('posts')
    .upload(storagePath, imageBuffer, { contentType: 'image/png', upsert: true })

  if (uploadErr) throw new Error(`upload para storage falhou: ${uploadErr.message}`)

  const { data: signedData, error: signErr } = await supabase.storage
    .from('posts')
    .createSignedUrl(storagePath, 60 * 60 * 24 * 365)

  if (signErr || !signedData) throw new Error('falha ao gerar URL assinada')

  const resultUrl = signedData.signedUrl

  // Generate captions — failure must NOT fail the image job
  let captions: { text: string }[] = []
  try {
    const price = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
      dish.price_cents / 100,
    )
    const captionCompletion = await openai.chat.completions.create({
      model: GPT4_MINI,
      messages: [
        {
          role: 'user',
          content: `Gere 2 legendas diferentes para Instagram sobre o prato "${dish.name}" (${price}) do restaurante "${restaurant?.name ?? 'nosso restaurante'}". Cada legenda deve ter no máximo 3 frases. Use emojis. Escreva em português brasileiro. Responda somente com JSON válido: {"legendas": ["legenda 1", "legenda 2"]}`,
        },
      ],
      max_tokens: 300,
      temperature: 0.8,
    })
    const raw = captionCompletion.choices[0]?.message?.content?.trim() ?? '{}'
    const parsed = JSON.parse(raw) as { legendas?: string[] }
    captions = (parsed.legendas ?? []).map((t) => ({ text: t }))
  } catch (captionErr) {
    log.warn('geração de legendas falhou (job continua)', { job_id: job.id, error: String(captionErr) })
  }

  await supabase.from('ai_jobs').update({
    status: 'done',
    result_url: resultUrl,
    captions,
    finished_at: new Date().toISOString(),
  }).eq('id', job.id)

  await supabase.from('ai_usage').insert({
    restaurant_id: dish.restaurant_id,
    kind: 'post_image',
    tokens: 0,
    cost_cents: 530,
  })

  if (restaurant?.slug) {
    revalidateTag(`restaurant:${restaurant.slug}`, 'max')
  }
}

// ---------------------------------------------------------------------------
// Error handler shared by all job processors
// ---------------------------------------------------------------------------
async function runJob(job: ClaimedJob): Promise<void> {
  try {
    if (job.kind === 'description') {
      await processDescription(job)
    } else if (job.kind === 'caption') {
      await processCaption(job)
    } else if (job.kind === 'post_image') {
      await processPostImage(job)
    } else {
      await failJob(job.id, `kind desconhecido: ${job.kind}`)
    }
  } catch (err) {
    if (err instanceof BillingError) {
      // assertAiQuotaAtWorker already marked the job failed
      log.warn('job bloqueado por quota', { job_id: job.id, code: err.code })
      return
    }

    const newAttempts = (job.attempts ?? 0) + 1
    const errorMsg = err instanceof Error ? err.message : String(err)

    // 4xx from OpenAI are prompt/config errors — fail immediately without retry
    const is4xx = err instanceof APIError && err.status >= 400 && err.status < 500

    if (is4xx || newAttempts >= MAX_ATTEMPTS) {
      log.error('job falhou definitivamente', { job_id: job.id, attempts: newAttempts, error: errorMsg })
      await failJob(job.id, errorMsg)
    } else {
      log.warn('job falhou, reenfileirando', { job_id: job.id, attempts: newAttempts, error: errorMsg })
      await requeueJob(job.id, newAttempts, errorMsg)
    }

    throw err
  }
}

// ---------------------------------------------------------------------------
// Worker iterations
// ---------------------------------------------------------------------------
async function sweepStale(): Promise<number> {
  const supabase = createServiceClient()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('worker_sweep_stale')
  if (error) throw new Error(`sweep stale falhou: ${error.message}`)
  return (data as number) ?? 0
}

async function cleanupPendingUploads(): Promise<number> {
  const supabase = createServiceClient()
  const { data: expired, error } = await supabase
    .from('pending_uploads')
    .delete()
    .lt('expires_at', new Date().toISOString())
    .select('kind, upload_path')

  if (error) throw new Error(`cleanup pending_uploads falhou: ${error.message}`)
  if (!expired || expired.length === 0) return 0

  const dishPhotos = expired
    .filter((r) => r.kind === 'dish_photo')
    .map((r) => r.upload_path)

  const logos = expired
    .filter((r) => r.kind === 'logo')
    .map((r) => r.upload_path)

  if (dishPhotos.length > 0) {
    await supabase.storage.from('dishes-originals').remove(dishPhotos)
  }
  if (logos.length > 0) {
    await supabase.storage.from('menu-public').remove(logos)
  }

  return expired.length
}

async function processPassOne(): Promise<boolean> {
  const supabase = createServiceClient()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: jobs, error } = await (supabase as any).rpc('worker_claim_post_image')
  if (error) throw new Error(`worker_claim_post_image falhou: ${error.message}`)
  const jobList = (jobs as ClaimedJob[] | null) ?? []
  if (jobList.length === 0) return false
  const job = jobList[0]
  if (!job) return false
  await runJob(job)
  return true
}

async function processPassTwo(): Promise<number> {
  const supabase = createServiceClient()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: jobs, error } = await (supabase as any).rpc('worker_claim_light_jobs')
  if (error) throw new Error(`worker_claim_light_jobs falhou: ${error.message}`)
  const jobList = (jobs as ClaimedJob[] | null) ?? []
  for (const job of jobList) {
    await runJob(job)
  }
  return jobList.length
}

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------
export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization')
  const isVercelCron = request.headers.get('x-vercel-cron') !== null
  const isBearerAuth = authHeader === `Bearer ${process.env.CRON_SECRET}`

  if (!isVercelCron && !isBearerAuth) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  const stats = { swept: 0, cleaned: 0, postImages: 0, lightJobs: 0 }

  for (let i = 0; i < ITERATIONS; i++) {
    if (i > 0) await sleep(SLEEP_MS)

    try {
      stats.swept += await sweepStale()
    } catch (err) {
      Sentry.captureException(err)
      log.error('erro no sweep de travados', { iteration: i, error: String(err) })
    }

    try {
      stats.cleaned += await cleanupPendingUploads()
    } catch (err) {
      Sentry.captureException(err)
      log.error('erro no cleanup de pending_uploads', { iteration: i, error: String(err) })
    }

    try {
      const processed = await processPassOne()
      if (processed) stats.postImages++
    } catch (err) {
      Sentry.captureException(err)
      log.error('erro na passagem 1 (post_image)', { iteration: i, error: String(err) })
    }

    try {
      stats.lightJobs += await processPassTwo()
    } catch (err) {
      Sentry.captureException(err)
      log.error('erro na passagem 2 (leves)', { iteration: i, error: String(err) })
    }
  }

  log.info('worker concluído', stats)
  return NextResponse.json({ ok: true, stats })
}
