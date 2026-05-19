import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeClient, ok, count } from '../helpers/mock-supabase'

vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: vi.fn(),
}))

// Mock getLimits so assertDishLimit doesn't need a plans DB call
vi.mock('@/lib/billing/plans', () => ({
  getLimits: vi.fn(),
  getPlan: vi.fn(),
}))

import { createServiceClient } from '@/lib/supabase/service'
import { getLimits } from '@/lib/billing/plans'
import {
  assertDishLimit,
  assertAiQuotaAtEnqueue,
  assertAiQuotaAtWorker,
  assertSeasonalEnabled,
  BillingError,
} from '@/lib/billing/quota'
import type { PlanRow } from '@/lib/billing/plans'

const makePlan = (override: Partial<PlanRow> = {}): PlanRow => ({
  id: 1,
  code: 'free',
  name: 'Free',
  dish_limit: 5,
  ai_limit_monthly: 10,
  seasonal_enabled: false,
  price_cents: 0,
  created_at: new Date().toISOString(),
  ...override,
})

const FREE = makePlan()
const STARTER = makePlan({ code: 'starter', dish_limit: 30, ai_limit_monthly: 50, seasonal_enabled: true })
const PRO = makePlan({ code: 'pro', dish_limit: 200, ai_limit_monthly: 200, seasonal_enabled: true })

const RESTAURANT_ID = 'rest-uuid-001'
const JOB_ID = 'job-uuid-001'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getLimits).mockResolvedValue(FREE)
})

// ---------------------------------------------------------------------------
// assertDishLimit
// ---------------------------------------------------------------------------
describe('assertDishLimit', () => {
  it('allows when under limit', async () => {
    vi.mocked(getLimits).mockResolvedValue(FREE)
    const client = makeClient([
      ok({ plan: 'free' }),  // restaurants.select('plan')
      count(3),              // dishes count — 3 < 5
    ])
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    await expect(assertDishLimit(RESTAURANT_ID)).resolves.toBeUndefined()
  })

  it('throws BillingError when at limit', async () => {
    vi.mocked(getLimits).mockResolvedValue(FREE)
    const client = makeClient([
      ok({ plan: 'free' }),
      count(5),              // count >= dish_limit (5 >= 5)
    ])
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    await expect(assertDishLimit(RESTAURANT_ID)).rejects.toThrow(BillingError)
  })

  it('throws BillingError when over limit (post-downgrade)', async () => {
    vi.mocked(getLimits).mockResolvedValue(FREE)
    const client = makeClient([
      ok({ plan: 'free' }),
      count(8),              // over limit
    ])
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    await expect(assertDishLimit(RESTAURANT_ID)).rejects.toThrow(BillingError)
  })
})

// ---------------------------------------------------------------------------
// assertAiQuotaAtEnqueue
// ---------------------------------------------------------------------------
describe('assertAiQuotaAtEnqueue', () => {
  describe('Free plan — lifetime window', () => {
    it('allows when under lifetime limit', async () => {
      const client = makeClient([
        count(5),   // ai_usage count
        count(2),   // ai_jobs inflight count
      ])
      vi.mocked(createServiceClient).mockReturnValue(client as never)

      await expect(assertAiQuotaAtEnqueue(RESTAURANT_ID, FREE)).resolves.toBeUndefined()
    })

    it('throws when lifetime total reaches limit', async () => {
      const client = makeClient([
        count(8),   // ai_usage
        count(2),   // inflight — total = 10 >= 10
      ])
      vi.mocked(createServiceClient).mockReturnValue(client as never)

      await expect(assertAiQuotaAtEnqueue(RESTAURANT_ID, FREE)).rejects.toThrow(BillingError)
    })

    it('failed jobs do not count toward quota', async () => {
      // Failed jobs have status='failed', NOT in ['queued','processing'], so excluded
      const client = makeClient([
        count(9),   // ai_usage (9 completed)
        count(0),   // inflight — 0 queued/processing (failed jobs excluded)
      ])
      vi.mocked(createServiceClient).mockReturnValue(client as never)

      // total = 9 < 10 — should not throw
      await expect(assertAiQuotaAtEnqueue(RESTAURANT_ID, FREE)).resolves.toBeUndefined()
    })
  })

  describe('Starter plan — monthly window', () => {
    it('allows when under monthly limit', async () => {
      const client = makeClient([
        count(10),  // used this month
        count(5),   // inflight this month
      ])
      vi.mocked(createServiceClient).mockReturnValue(client as never)

      // total = 15 < 50 — ok
      await expect(assertAiQuotaAtEnqueue(RESTAURANT_ID, STARTER)).resolves.toBeUndefined()
    })

    it('throws when monthly limit reached', async () => {
      const client = makeClient([
        count(45),
        count(5),   // total = 50 >= 50
      ])
      vi.mocked(createServiceClient).mockReturnValue(client as never)

      await expect(assertAiQuotaAtEnqueue(RESTAURANT_ID, STARTER)).rejects.toThrow(BillingError)
    })
  })

  describe('Pro plan — monthly window', () => {
    it('resets each calendar month (previous month usage irrelevant)', async () => {
      // Mock: 0 this month (previous month is filtered by windowStart >= monthStartUtc)
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-05-19T10:00:00Z'))

      const client = makeClient([
        count(0),   // ai_usage this month
        count(0),   // inflight this month
      ])
      vi.mocked(createServiceClient).mockReturnValue(client as never)

      // Even though there was heavy usage last month, this month count is 0
      await expect(assertAiQuotaAtEnqueue(RESTAURANT_ID, PRO)).resolves.toBeUndefined()

      vi.useRealTimers()
    })
  })
})

// ---------------------------------------------------------------------------
// assertAiQuotaAtWorker
// ---------------------------------------------------------------------------
describe('assertAiQuotaAtWorker', () => {
  it('marks job failed when quota exceeded at processing time', async () => {
    const client = makeClient([
      count(10),                              // ai_usage = at limit
      count(0),                              // inflight (excluding current job)
      ok({ id: JOB_ID, status: 'failed' }), // update job to failed
    ])
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    await expect(assertAiQuotaAtWorker(RESTAURANT_ID, FREE, JOB_ID)).rejects.toThrow(BillingError)
  })

  it('does not write ai_usage on quota failure', async () => {
    const client = makeClient([
      count(10),
      count(0),
      ok({ id: JOB_ID }),
    ])
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    await expect(assertAiQuotaAtWorker(RESTAURANT_ID, FREE, JOB_ID)).rejects.toThrow(BillingError)

    // Only 3 from() calls: ai_usage, ai_jobs (inflight), ai_jobs (update to failed)
    expect(client.from).toHaveBeenCalledTimes(3)
  })

  it('allows when job count excludes current job id', async () => {
    // 9 used, 0 inflight (current job excluded) — total 9 < 10
    const client = makeClient([
      count(9),
      count(0),
    ])
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    await expect(assertAiQuotaAtWorker(RESTAURANT_ID, FREE, JOB_ID)).resolves.toBeUndefined()
  })
})

// ---------------------------------------------------------------------------
// assertSeasonalEnabled
// ---------------------------------------------------------------------------
describe('assertSeasonalEnabled', () => {
  it('allows for starter plan', () => {
    expect(() => assertSeasonalEnabled(STARTER)).not.toThrow()
  })

  it('throws BillingError for free plan', () => {
    expect(() => assertSeasonalEnabled(FREE)).toThrow(BillingError)
  })

  it('downgrade is non-retroactive — old usage is counted against new (lower) limit', async () => {
    // After downgrade to free, ai_limit_monthly = 10
    // If user had 15 records from before, new requests are blocked but old data intact
    const client = makeClient([
      count(15),  // ai_usage (records created before downgrade persist)
      count(0),
    ])
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    // Free plan limit is 10, and there are already 15 — new enqueue blocked
    await expect(assertAiQuotaAtEnqueue(RESTAURANT_ID, FREE)).rejects.toThrow(BillingError)
  })
})
