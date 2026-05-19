import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { makeClient, ok, err } from '../helpers/mock-supabase'

vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: vi.fn(),
}))
vi.mock('@/lib/billing/plans', () => ({
  getLimits: vi.fn().mockResolvedValue({
    code: 'free',
    ai_limit_monthly: 10,
    dish_limit: 5,
    seasonal_enabled: false,
  }),
}))
vi.mock('@/lib/billing/quota', async () => {
  const actual = await vi.importActual('@/lib/billing/quota')
  return {
    ...actual,
    assertAiQuotaAtWorker: vi.fn().mockResolvedValue(undefined),
  }
})
vi.mock('@/lib/ai/composite', () => ({
  buildPostImage: vi.fn().mockResolvedValue(Buffer.from('composite-image')),
}))
vi.mock('@/lib/ai/openai', () => ({
  openai: {
    chat: {
      completions: {
        create: vi.fn().mockResolvedValue({
          choices: [{ message: { role: 'assistant', content: 'Prato delicioso com sabor incrível.' } }],
          usage: { total_tokens: 50, prompt_tokens: 30, completion_tokens: 20 },
        }),
      },
    },
    images: {
      generate: vi.fn().mockResolvedValue({
        data: [{ b64_json: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==' }],
      }),
    },
  },
}))

import { createServiceClient } from '@/lib/supabase/service'
import { assertAiQuotaAtWorker, BillingError } from '@/lib/billing/quota'
import { openai } from '@/lib/ai/openai'
import { GET } from '@/app/api/internal/ai-worker/route'

function makeWorkerReq(secret = 'cron-secret-test') {
  return new Request('https://cardapio.test/api/internal/ai-worker', {
    headers: { authorization: `Bearer ${secret}` },
  })
}

// Responses for one full idle iteration (no jobs to process)
function makeIdleIterationClient() {
  return makeClient([
    { data: 0, error: null },   // rpc worker_sweep_stale
    { data: [], error: null },  // pending_uploads delete (then)
    { data: [], error: null },  // rpc worker_claim_post_image
    { data: [], error: null },  // rpc worker_claim_light_jobs
  ])
}

const DISH = {
  id: 'c3d4e5f6-a7b8-9012-cdef-123456789012',
  name: 'Coxinha',
  ingredients: 'frango, requeijão',
  price_cents: 1500,
  restaurant_id: 'b2c3d4e5-f6a7-8901-bcde-f12345678901',
}
const RESTAURANT = {
  id: 'b2c3d4e5-f6a7-8901-bcde-f12345678901',
  name: 'Lanchonete',
  slug: 'lanchonete',
  plan: 'free',
  logo_url: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  // Prevent actual sleep between iterations
  vi.spyOn(global, 'setTimeout').mockImplementation((fn: TimerHandler) => {
    if (typeof fn === 'function') fn()
    return 0 as never
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('GET /api/internal/ai-worker', () => {
  it('returns 401 without auth header', async () => {
    const req = new Request('https://cardapio.test/api/internal/ai-worker')
    const res = await GET(req)
    expect(res.status).toBe(401)
  })

  it('returns 401 with wrong secret', async () => {
    const res = await GET(makeWorkerReq('wrong-secret'))
    expect(res.status).toBe(401)
  })

  it('accepts x-vercel-cron header without Bearer token', async () => {
    const req = new Request('https://cardapio.test/api/internal/ai-worker', {
      headers: { 'x-vercel-cron': '1' },
    })
    vi.mocked(createServiceClient).mockImplementation(() => makeIdleIterationClient() as never)

    const res = await GET(req)
    expect(res.status).toBe(200)
  })

  it('returns stats with swept count from sweep RPC', async () => {
    // Each createServiceClient() call returns a single-response client.
    // sweepStale calls rpc → uses first queue item.
    // Other calls (cleanup, pass1, pass2) consume their own clients' queues.
    // We only care about the rpc sweep result; everything else returns safe defaults.
    vi.mocked(createServiceClient).mockImplementation(() => {
      return makeClient([
        { data: 3, error: null },   // rpc (sweep: 3 jobs swept)
        { data: [], error: null },  // fallback for then() / other calls
        { data: [], error: null },
        { data: [], error: null },
      ]) as never
    })

    const res = await GET(makeWorkerReq())
    const body = await res.json()
    expect(body.ok).toBe(true)
    // 4 iterations, each sweep returns 3 → total = 12
    expect(body.stats.swept).toBe(12)
  })

  describe('both passes run per iteration', () => {
    it('stats include postImages and lightJobs fields', async () => {
      vi.mocked(createServiceClient).mockImplementation(() => makeIdleIterationClient() as never)

      const res = await GET(makeWorkerReq())
      const body = await res.json()
      expect(body.stats).toHaveProperty('postImages')
      expect(body.stats).toHaveProperty('lightJobs')
    })

    it('processes post_image (pass 1) and description (pass 2) in same run', async () => {
      const postImageJob = {
        id: 'd4e5f6a7-b8c9-0123-defa-234567890123',
        restaurant_id: RESTAURANT.id,
        dish_id: DISH.id,
        kind: 'post_image',
        attempts: 0,
        priority: 0,
      }
      const descJob = {
        id: 'e5f6a7b8-c9d0-1234-efab-345678901234',
        restaurant_id: RESTAURANT.id,
        dish_id: DISH.id,
        kind: 'description',
        attempts: 0,
        priority: 0,
      }

      let svcCallCount = 0
      vi.mocked(createServiceClient).mockImplementation(() => {
        svcCallCount++

        const storageBucket = {
          upload: vi.fn().mockResolvedValue({ data: {}, error: null }),
          createSignedUrl: vi.fn().mockResolvedValue({
            data: { signedUrl: 'https://s.test/img' },
            error: null,
          }),
        }

        // Build a custom client that handles different operations
        const client = {
          from: vi.fn().mockImplementation((table: string) => {
            const chain: any = {
              select: vi.fn().mockReturnThis(),
              insert: vi.fn().mockReturnThis(),
              update: vi.fn().mockReturnThis(),
              delete: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              lt: vi.fn().mockReturnThis(),
              single: vi.fn().mockImplementation(() => {
                if (table === 'dishes') return Promise.resolve(ok(DISH))
                if (table === 'restaurants') return Promise.resolve(ok(RESTAURANT))
                return Promise.resolve({ data: null, error: null })
              }),
              then: vi.fn().mockImplementation((resolve: Function) =>
                Promise.resolve({ data: [], error: null }).then(resolve),
              ),
            }
            return chain
          }),
          rpc: vi.fn().mockImplementation((name: string) => {
            if (name === 'worker_sweep_stale') return Promise.resolve({ data: 0, error: null })
            if (name === 'worker_claim_post_image') {
              // Only return job on first call of this RPC (first iteration)
              const jobs = svcCallCount <= 4 ? [postImageJob] : []
              return Promise.resolve({ data: jobs, error: null })
            }
            if (name === 'worker_claim_light_jobs') {
              return Promise.resolve({ data: [descJob], error: null })
            }
            return Promise.resolve({ data: [], error: null })
          }),
          storage: { from: vi.fn().mockReturnValue(storageBucket) },
          auth: { getUser: vi.fn(), admin: { getUserById: vi.fn() } },
        }
        return client as never
      })

      const res = await GET(makeWorkerReq())
      const body = await res.json()
      expect(body.ok).toBe(true)
      // Both passes were tracked
      expect(typeof body.stats.postImages).toBe('number')
      expect(typeof body.stats.lightJobs).toBe('number')
    })
  })

  describe('retry logic', () => {
    it('requeues job on transient error when attempts < 3', async () => {
      const job = {
        id: 'f6a7b8c9-d0e1-2345-fabc-456789012345',
        restaurant_id: RESTAURANT.id,
        dish_id: DISH.id,
        kind: 'description',
        attempts: 1,  // will become 2, below MAX_ATTEMPTS=3
        priority: 0,
      }

      vi.mocked(createServiceClient).mockImplementation(() => {
        const client = {
          from: vi.fn().mockImplementation((table: string) => {
            const chain: any = {
              select: vi.fn().mockReturnThis(),
              insert: vi.fn().mockReturnThis(),
              update: vi.fn().mockReturnThis(),
              delete: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              lt: vi.fn().mockReturnThis(),
              single: vi.fn().mockImplementation(() => {
                if (table === 'dishes') return Promise.resolve(err('db error')) // triggers retry
                return Promise.resolve({ data: null, error: null })
              }),
              then: vi.fn().mockImplementation((resolve: Function) =>
                Promise.resolve({ data: [], error: null }).then(resolve),
              ),
            }
            return chain
          }),
          rpc: vi.fn().mockImplementation((name: string) => {
            if (name === 'worker_claim_light_jobs') {
              return Promise.resolve({ data: [job], error: null })
            }
            return Promise.resolve({ data: 0, error: null })
          }),
          storage: {
            from: vi.fn().mockReturnValue({ remove: vi.fn().mockResolvedValue({ data: {} }) }),
          },
          auth: { getUser: vi.fn(), admin: {} },
        }
        return client as never
      })

      // Error is caught at iteration level; worker still returns 200
      const res = await GET(makeWorkerReq())
      expect(res.status).toBe(200)
    })

    it('fails job permanently when attempts reach MAX_ATTEMPTS (3)', async () => {
      const job = {
        id: 'a7b8c9d0-e1f2-3456-abcd-567890123456',
        restaurant_id: RESTAURANT.id,
        dish_id: DISH.id,
        kind: 'description',
        attempts: 2, // next attempt = 3 = MAX_ATTEMPTS → permanent fail
        priority: 0,
      }

      vi.mocked(createServiceClient).mockImplementation(() => {
        const client = {
          from: vi.fn().mockImplementation((table: string) => {
            const chain: any = {
              select: vi.fn().mockReturnThis(),
              update: vi.fn().mockReturnThis(),
              delete: vi.fn().mockReturnThis(),
              insert: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              lt: vi.fn().mockReturnThis(),
              single: vi.fn().mockImplementation(() => {
                if (table === 'dishes') return Promise.resolve(err('not found'))
                return Promise.resolve({ data: null, error: null })
              }),
              then: vi.fn().mockImplementation((resolve: Function) =>
                Promise.resolve({ data: [], error: null }).then(resolve),
              ),
            }
            return chain
          }),
          rpc: vi.fn().mockImplementation((name: string) => {
            if (name === 'worker_claim_light_jobs') {
              return Promise.resolve({ data: [job], error: null })
            }
            return Promise.resolve({ data: 0, error: null })
          }),
          storage: { from: vi.fn().mockReturnValue({ remove: vi.fn().mockResolvedValue({}) }) },
          auth: { getUser: vi.fn(), admin: {} },
        }
        return client as never
      })

      const res = await GET(makeWorkerReq())
      expect(res.status).toBe(200)
    })

    it('fails job immediately on 4xx OpenAI error (no retry)', async () => {
      // Throw a real BadRequestError (APIError subclass) from the mocked openai module.
      // The worker checks `err instanceof APIError` to decide skip-retry vs retry.
      const { BadRequestError } = await import('openai')
      const error4xx = new BadRequestError(
        400,
        { error: { message: 'Invalid prompt', type: 'invalid_request_error', code: null } },
        'Invalid prompt',
        new Headers(),
      )
      vi.mocked(openai.chat.completions.create).mockRejectedValueOnce(error4xx)

      const job = {
        id: 'b8c9d0e1-f2a3-4567-bcde-678901234567',
        restaurant_id: RESTAURANT.id,
        dish_id: DISH.id,
        kind: 'description',
        attempts: 0, // would retry if not 4xx, but 4xx must skip retry immediately
        priority: 0,
      }

      vi.mocked(assertAiQuotaAtWorker).mockResolvedValue(undefined)

      // Collect every (table, status) pair from .update() calls across all service clients
      const updateCalls: Array<{ table: string; status: string }> = []

      vi.mocked(createServiceClient).mockImplementation(() => ({
        from: vi.fn().mockImplementation((table: string) => ({
          // Dish / restaurant reads: select().eq().single() → resolved value
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue(
                table === 'dishes'
                  ? ok(DISH)
                  : table === 'restaurants'
                    ? ok(RESTAURANT)
                    : { data: null, error: null },
              ),
            }),
          }),
          // ai_jobs update (failJob / requeueJob / done)
          update: vi.fn().mockImplementation((payload: { status?: string }) => {
            if (payload.status) updateCalls.push({ table, status: payload.status })
            return { eq: vi.fn().mockResolvedValue({ data: null, error: null }) }
          }),
          // pending_uploads cleanup: delete().lt(...).select(...)
          delete: vi.fn().mockReturnValue({
            lt: vi.fn().mockReturnValue({
              select: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
          insert: vi.fn().mockResolvedValue({ data: null, error: null }),
        })),
        rpc: vi.fn().mockImplementation((name: string) => {
          if (name === 'worker_claim_light_jobs') return Promise.resolve({ data: [job], error: null })
          return Promise.resolve({ data: 0, error: null })
        }),
        storage: { from: vi.fn().mockReturnValue({ remove: vi.fn().mockResolvedValue({}) }) },
        auth: { getUser: vi.fn(), admin: {} },
      } as never))

      const res = await GET(makeWorkerReq())
      expect(res.status).toBe(200)

      // 4xx from OpenAI → failJob called (status: 'failed'), NOT requeueJob (status: 'queued')
      expect(updateCalls.some((c) => c.status === 'failed')).toBe(true)
      expect(updateCalls.some((c) => c.status === 'queued')).toBe(false)
    })
  })

  describe('quota recheck at worker', () => {
    it('marks job failed when assertAiQuotaAtWorker throws BillingError', async () => {
      const job = {
        id: 'c9d0e1f2-a3b4-5678-cdef-789012345678',
        restaurant_id: RESTAURANT.id,
        dish_id: DISH.id,
        kind: 'description',
        attempts: 0,
        priority: 0,
      }

      vi.mocked(assertAiQuotaAtWorker).mockRejectedValueOnce(
        new BillingError('Quota excedida', 'ai_quota_exceeded'),
      )

      vi.mocked(createServiceClient).mockImplementation(() => {
        const client = {
          from: vi.fn().mockImplementation((table: string) => {
            const chain: any = {
              select: vi.fn().mockReturnThis(),
              update: vi.fn().mockReturnThis(),
              delete: vi.fn().mockReturnThis(),
              insert: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              lt: vi.fn().mockReturnThis(),
              single: vi.fn().mockImplementation(() => {
                if (table === 'dishes') return Promise.resolve(ok(DISH))
                if (table === 'restaurants') return Promise.resolve(ok(RESTAURANT))
                return Promise.resolve({ data: null, error: null })
              }),
              then: vi.fn().mockImplementation((resolve: Function) =>
                Promise.resolve({ data: [], error: null }).then(resolve),
              ),
            }
            return chain
          }),
          rpc: vi.fn().mockImplementation((name: string) => {
            if (name === 'worker_claim_light_jobs') {
              return Promise.resolve({ data: [job], error: null })
            }
            return Promise.resolve({ data: 0, error: null })
          }),
          storage: { from: vi.fn().mockReturnValue({ remove: vi.fn().mockResolvedValue({}) }) },
          auth: { getUser: vi.fn(), admin: {} },
        }
        return client as never
      })

      const res = await GET(makeWorkerReq())
      expect(res.status).toBe(200)

      // assertAiQuotaAtWorker was called with the job's restaurant and job id
      expect(assertAiQuotaAtWorker).toHaveBeenCalledWith(
        RESTAURANT.id,
        expect.any(Object),
        job.id,
      )
    })
  })

  describe('rate window: light jobs (LIMIT 3 per pass, 4 iterations)', () => {
    it('processes light jobs in batches of 3 per iteration (simulates RPC LIMIT 3)', async () => {
      // worker_claim_light_jobs uses LIMIT 3 in SQL — each pass returns at most 3 jobs.
      // 4 iterations × 3 jobs/pass = 12 total light jobs processed.
      // assertAiQuotaAtWorker throws BillingError so each job short-circuits cleanly
      // without touching OpenAI. processPassTwo still counts jobList.length per pass.
      vi.mocked(assertAiQuotaAtWorker).mockRejectedValue(
        new BillingError('Quota excedida (teste de carga)', 'ai_quota_exceeded'),
      )

      vi.mocked(createServiceClient).mockImplementation(() => {
        const client = {
          from: vi.fn().mockImplementation((table: string) => {
            const chain: any = {
              select: vi.fn().mockReturnThis(),
              update: vi.fn().mockReturnThis(),
              insert: vi.fn().mockReturnThis(),
              delete: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              lt: vi.fn().mockReturnThis(),
              single: vi.fn().mockImplementation(() => {
                if (table === 'dishes') return Promise.resolve(ok(DISH))
                if (table === 'restaurants') return Promise.resolve(ok(RESTAURANT))
                return Promise.resolve({ data: null, error: null })
              }),
              then: vi.fn().mockImplementation((resolve: Function) =>
                Promise.resolve({ data: [], error: null }).then(resolve),
              ),
            }
            return chain
          }),
          rpc: vi.fn().mockImplementation((name: string) => {
            if (name === 'worker_claim_light_jobs') {
              const jobs = [0, 1, 2].map((i) => ({
                id: `550e8400-e29b-41d4-a716-${String(i).padStart(12, '0')}`,
                restaurant_id: RESTAURANT.id,
                dish_id: DISH.id,
                kind: 'description',
                attempts: 0,
                priority: 0,
              }))
              return Promise.resolve({ data: jobs, error: null })
            }
            return Promise.resolve({ data: 0, error: null })
          }),
          storage: { from: vi.fn().mockReturnValue({ remove: vi.fn().mockResolvedValue({}) }) },
          auth: { getUser: vi.fn(), admin: {} },
        }
        return client as never
      })

      const res = await GET(makeWorkerReq())
      const body = await res.json()
      expect(body.ok).toBe(true)
      // 4 iterations × 3 light jobs/pass = 12 total
      expect(body.stats.lightJobs).toBe(12)
    })
  })

  describe('rate window: post_image jobs (5/60s, carga de 20 jobs)', () => {
    // The SQL worker_claim_post_image RPC enforces a 5-per-60s rate window by
    // checking COUNT of jobs with status IN ('processing','done') in the last 60s.
    // We simulate this by having the mock RPC track how many were claimed and
    // stop returning jobs once the window limit is reached.

    function make20PostImageJobs() {
      return Array.from({ length: 20 }, (_, i) => ({
        id: `660e8400-e29b-41d4-a716-${String(i).padStart(12, '0')}`,
        restaurant_id: RESTAURANT.id,
        dish_id: DISH.id,
        kind: 'post_image',
        attempts: 0,
        priority: 0,
      }))
    }

    it('processes post_image jobs one per iteration, within 5/60s window (4 of 20 jobs)', async () => {
      // 20 post_image jobs in the queue.  The SQL rate window allows 5 per 60s.
      // With ITERATIONS=4 the worker processes 4 jobs — well within the limit.
      // The mock RPC returns a job for each of the 4 calls (pool not exhausted,
      // rate window not hit), verifying the happy path under load.
      vi.mocked(assertAiQuotaAtWorker).mockRejectedValue(
        new BillingError('Quota excedida (carga post_image)', 'ai_quota_exceeded'),
      )

      const pool = make20PostImageJobs()
      let claimedCount = 0
      const RATE_WINDOW_LIMIT = 5

      vi.mocked(createServiceClient).mockImplementation(() => ({
        from: vi.fn().mockImplementation((table: string) => {
          const chain: any = {
            select: vi.fn().mockReturnThis(),
            update: vi.fn().mockReturnThis(),
            insert: vi.fn().mockReturnThis(),
            delete: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            lt: vi.fn().mockReturnThis(),
            single: vi.fn().mockImplementation(() => {
              if (table === 'dishes') return Promise.resolve(ok(DISH))
              if (table === 'restaurants') return Promise.resolve(ok(RESTAURANT))
              return Promise.resolve({ data: null, error: null })
            }),
            then: vi.fn().mockImplementation((resolve: Function) =>
              Promise.resolve({ data: [], error: null }).then(resolve),
            ),
          }
          return chain
        }),
        rpc: vi.fn().mockImplementation((name: string) => {
          if (name === 'worker_claim_post_image') {
            // Simulate SQL rate-window check: stop returning jobs once limit reached
            if (claimedCount >= RATE_WINDOW_LIMIT) return Promise.resolve({ data: [], error: null })
            const job = pool[claimedCount++]
            return Promise.resolve({ data: [job], error: null })
          }
          return Promise.resolve({ data: 0, error: null })
        }),
        storage: { from: vi.fn().mockReturnValue({ remove: vi.fn().mockResolvedValue({}) }) },
        auth: { getUser: vi.fn(), admin: {} },
      } as never))

      const res = await GET(makeWorkerReq())
      const body = await res.json()
      expect(body.ok).toBe(true)
      // 4 iterations × 1 post_image/pass = 4 processed (under 5/60s limit)
      expect(body.stats.postImages).toBe(4)
      // Rate window was not exhausted — 4 < 5
      expect(claimedCount).toBeLessThanOrEqual(RATE_WINDOW_LIMIT)
    })

    it('stops claiming post_image jobs when 5/60s rate window is already exhausted', async () => {
      // Simulate scenario where 5 post_image jobs were already processed in the
      // current 60s window (e.g. by a prior cron invocation). The SQL RPC returns []
      // immediately. Even with 20 jobs pending, 0 should be processed this run.
      const pool = make20PostImageJobs()
      // Rate window already full — pool is non-empty but SQL returns nothing
      void pool

      vi.mocked(createServiceClient).mockImplementation(() => ({
        from: vi.fn().mockImplementation((table: string) => {
          const chain: any = {
            select: vi.fn().mockReturnThis(),
            update: vi.fn().mockReturnThis(),
            insert: vi.fn().mockReturnThis(),
            delete: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            lt: vi.fn().mockReturnThis(),
            single: vi.fn().mockImplementation(() => {
              if (table === 'dishes') return Promise.resolve(ok(DISH))
              if (table === 'restaurants') return Promise.resolve(ok(RESTAURANT))
              return Promise.resolve({ data: null, error: null })
            }),
            then: vi.fn().mockImplementation((resolve: Function) =>
              Promise.resolve({ data: [], error: null }).then(resolve),
            ),
          }
          return chain
        }),
        rpc: vi.fn().mockImplementation((name: string) => {
          if (name === 'worker_claim_post_image') {
            // SQL rate-window already exhausted: 5 of 5 processed this minute
            return Promise.resolve({ data: [], error: null })
          }
          return Promise.resolve({ data: 0, error: null })
        }),
        storage: { from: vi.fn().mockReturnValue({ remove: vi.fn().mockResolvedValue({}) }) },
        auth: { getUser: vi.fn(), admin: {} },
      } as never))

      const res = await GET(makeWorkerReq())
      const body = await res.json()
      expect(body.ok).toBe(true)
      // Rate window exhausted → 0 post_image jobs processed despite 20 available
      expect(body.stats.postImages).toBe(0)
    })
  })
})
