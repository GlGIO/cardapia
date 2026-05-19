import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeClient, ok, err, authUser } from '../../helpers/mock-supabase'
import { NextRequest } from 'next/server'

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}))
vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: vi.fn(),
}))
vi.mock('@/lib/billing/quota', async () => {
  const actual = await vi.importActual('@/lib/billing/quota')
  return {
    ...actual,
    assertAiQuotaAtEnqueue: vi.fn(),
  }
})
vi.mock('@/lib/billing/plans', () => ({
  getPlan: vi.fn().mockResolvedValue({ code: 'free', ai_limit_monthly: 10 }),
  getLimits: vi.fn().mockResolvedValue({ code: 'free', ai_limit_monthly: 10 }),
}))

import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { assertAiQuotaAtEnqueue, BillingError } from '@/lib/billing/quota'
import { POST } from '@/app/api/ai-jobs/route'

const USER_ID = '550e8400-e29b-41d4-a716-446655440001'
const RESTAURANT = {
  id: '550e8400-e29b-41d4-a716-446655440002',
  slug: 'pizzaria-test',
  plan: 'free',
  owner_user_id: USER_ID,
}
const DISH_ID = '550e8400-e29b-41d4-a716-446655440003'
const JOB_ID = '550e8400-e29b-41d4-a716-446655440004'

function makeReq(body: Record<string, unknown>) {
  return new NextRequest('https://cardapio.test/api/ai-jobs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('POST /api/ai-jobs', () => {
  it('returns 401 when not authenticated', async () => {
    const authClient = makeClient([{ data: { user: null }, error: null }])
    vi.mocked(createClient).mockResolvedValue(authClient as never)

    const res = await POST(makeReq({ kind: 'description', dish_id: DISH_ID }))
    expect(res.status).toBe(401)
  })

  it('returns 400 for invalid kind', async () => {
    const authClient = makeClient([authUser(USER_ID)])
    vi.mocked(createClient).mockResolvedValue(authClient as never)

    const res = await POST(makeReq({ kind: 'invalid_kind', dish_id: DISH_ID }))
    expect(res.status).toBe(400)
  })

  it('returns 400 for invalid dish_id (not a UUID)', async () => {
    const authClient = makeClient([authUser(USER_ID)])
    vi.mocked(createClient).mockResolvedValue(authClient as never)

    const res = await POST(makeReq({ kind: 'description', dish_id: 'not-a-uuid' }))
    expect(res.status).toBe(400)
  })

  it('returns 404 when dish not found', async () => {
    const authClient = makeClient([authUser(USER_ID)])
    vi.mocked(createClient).mockResolvedValue(authClient as never)
    const svcClient = makeClient([err('not found')])  // dish lookup fails
    vi.mocked(createServiceClient).mockReturnValue(svcClient as never)

    const res = await POST(makeReq({ kind: 'description', dish_id: DISH_ID }))
    expect(res.status).toBe(404)
  })

  it('returns 403 when dish belongs to another user', async () => {
    const authClient = makeClient([authUser(USER_ID)])
    vi.mocked(createClient).mockResolvedValue(authClient as never)
    const svcClient = makeClient([
      ok({ id: DISH_ID, restaurant_id: RESTAURANT.id }),          // dish found
      ok({ ...RESTAURANT, owner_user_id: 'other-user-uuid-000' }), // restaurant with different owner
    ])
    vi.mocked(createServiceClient).mockReturnValue(svcClient as never)

    const res = await POST(makeReq({ kind: 'description', dish_id: DISH_ID }))
    expect(res.status).toBe(403)
  })

  it('enqueues description job and returns 202', async () => {
    const authClient = makeClient([authUser(USER_ID)])
    vi.mocked(createClient).mockResolvedValue(authClient as never)
    const svcClient = makeClient([
      ok({ id: DISH_ID, restaurant_id: RESTAURANT.id }),  // dish
      ok(RESTAURANT),                                     // restaurant
      ok({ id: JOB_ID }),                                 // ai_jobs insert
    ])
    vi.mocked(createServiceClient).mockReturnValue(svcClient as never)
    vi.mocked(assertAiQuotaAtEnqueue).mockResolvedValue(undefined)

    const res = await POST(makeReq({ kind: 'description', dish_id: DISH_ID }))
    expect(res.status).toBe(202)
    const body = await res.json()
    expect(body).toHaveProperty('job_id')
  })

  it('returns 402 when quota exceeded', async () => {
    const authClient = makeClient([authUser(USER_ID)])
    vi.mocked(createClient).mockResolvedValue(authClient as never)
    const svcClient = makeClient([
      ok({ id: DISH_ID, restaurant_id: RESTAURANT.id }),
      ok(RESTAURANT),
    ])
    vi.mocked(createServiceClient).mockReturnValue(svcClient as never)
    vi.mocked(assertAiQuotaAtEnqueue).mockRejectedValue(
      new BillingError('Quota excedida', 'ai_quota_exceeded'),
    )

    const res = await POST(makeReq({ kind: 'description', dish_id: DISH_ID }))
    expect(res.status).toBe(402)
  })

  describe('post_for_dish — double enqueue', () => {
    it('enqueues post_image + caption and returns 202', async () => {
      const authClient = makeClient([authUser(USER_ID)])
      vi.mocked(createClient).mockResolvedValue(authClient as never)
      const svcClient = makeClient([
        ok({ id: DISH_ID, restaurant_id: RESTAURANT.id }),  // dish
        ok(RESTAURANT),                                     // restaurant
        ok({ id: JOB_ID }),                                 // post_image insert
        ok({ id: '550e8400-e29b-41d4-a716-446655440005' }), // caption insert
      ])
      vi.mocked(createServiceClient).mockReturnValue(svcClient as never)
      vi.mocked(assertAiQuotaAtEnqueue).mockResolvedValue(undefined)

      const res = await POST(makeReq({ kind: 'post_for_dish', dish_id: DISH_ID }))
      expect(res.status).toBe(202)
      const body = await res.json()
      expect(body.job_id).toBe(JOB_ID)
    })

    it('rolls back post_image job when second quota check fails', async () => {
      const authClient = makeClient([authUser(USER_ID)])
      vi.mocked(createClient).mockResolvedValue(authClient as never)

      let quotaCallCount = 0
      vi.mocked(assertAiQuotaAtEnqueue).mockImplementation(async () => {
        quotaCallCount++
        if (quotaCallCount === 2) {
          throw new BillingError('Quota excedida na segunda checagem', 'ai_quota_exceeded')
        }
      })

      const svcClient = makeClient([
        ok({ id: DISH_ID, restaurant_id: RESTAURANT.id }),
        ok(RESTAURANT),
        ok({ id: JOB_ID }),  // post_image insert succeeds
        ok({}),              // rollback: update post_image to failed
      ])
      vi.mocked(createServiceClient).mockReturnValue(svcClient as never)

      const res = await POST(makeReq({ kind: 'post_for_dish', dish_id: DISH_ID }))
      expect(res.status).toBe(402)

      // Verify 2 quota checks happened
      expect(assertAiQuotaAtEnqueue).toHaveBeenCalledTimes(2)
    })
  })
})
