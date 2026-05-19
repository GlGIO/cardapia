import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeClient, ok, conflict } from '../../helpers/mock-supabase'
import { NextRequest } from 'next/server'

vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: vi.fn(),
}))
vi.mock('@/lib/billing/stripe', () => ({
  stripe: {
    webhooks: {
      constructEvent: vi.fn(),
    },
    subscriptions: {
      retrieve: vi.fn(),
    },
  },
}))
vi.mock('@/lib/email/resend', () => ({
  sendEmail: vi.fn().mockResolvedValue(undefined),
}))

import { createServiceClient } from '@/lib/supabase/service'
import { stripe } from '@/lib/billing/stripe'
import { POST } from '@/app/api/billing/webhook/route'

const EVENT_ID = 'evt_test_001'

function makeWebhookReq(body: string, sig = 'stripe-sig-test') {
  return new NextRequest('https://cardapio.test/api/billing/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': sig },
    body,
  })
}

function makeSubEvent(type: string, status: string, priceId = 'price_starter_test') {
  return {
    id: EVENT_ID,
    type,
    data: {
      object: {
        id: 'sub_test_001',
        customer: 'cus_test_001',
        status,
        items: {
          data: [
            {
              price: { id: priceId },
              current_period_end: Math.floor(Date.now() / 1000) + 86400 * 30,
            },
          ],
        },
      },
    },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('POST /api/billing/webhook', () => {
  it('returns 400 when stripe-signature header is missing', async () => {
    const req = new NextRequest('https://cardapio.test/api/billing/webhook', {
      method: 'POST',
      body: '{}',
    })
    const res = await POST(req)
    expect(res.status).toBe(400)
  })

  it('returns 400 when signature verification fails', async () => {
    vi.mocked(stripe.webhooks.constructEvent).mockImplementation(() => {
      throw new Error('Invalid signature')
    })

    const res = await POST(makeWebhookReq('{}'))
    expect(res.status).toBe(400)
  })

  describe('idempotency', () => {
    it('returns 200 and skips processing on duplicate event_id (23505)', async () => {
      const event = makeSubEvent('customer.subscription.updated', 'active')
      vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(event as never)

      // stripe_events insert fails with unique violation — event already processed
      const svcClient = makeClient([conflict()])
      vi.mocked(createServiceClient).mockReturnValue(svcClient as never)

      const res = await POST(makeWebhookReq(JSON.stringify(event)))
      expect(res.status).toBe(200)

      // Event was skipped — no DB update for restaurants
      const fromCalls = (svcClient.from as ReturnType<typeof vi.fn>).mock.calls.map((c: string[]) => c[0])
      expect(fromCalls).not.toContain('restaurants')
    })

    it('replaying the same event_id twice returns 200 on the second call without reprocessing', async () => {
      const event = makeSubEvent('customer.subscription.updated', 'active')
      vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(event as never)

      // First call: insert succeeds → event processed
      const svcClient1 = makeClient([
        { data: {}, error: null },    // stripe_events insert OK
        { data: null, error: null },  // restaurants.update (applyActivePlan)
      ])
      vi.mocked(createServiceClient).mockReturnValue(svcClient1 as never)

      const res1 = await POST(makeWebhookReq(JSON.stringify(event)))
      expect(res1.status).toBe(200)

      // Second call: insert fails with 23505 → skip
      const svcClient2 = makeClient([conflict()])
      vi.mocked(createServiceClient).mockReturnValue(svcClient2 as never)

      const res2 = await POST(makeWebhookReq(JSON.stringify(event)))
      expect(res2.status).toBe(200)

      // Second client only touched stripe_events (the conflict call), not restaurants
      const fromCalls2 = (svcClient2.from as ReturnType<typeof vi.fn>).mock.calls.map(
        (c: string[]) => c[0],
      )
      expect(fromCalls2).not.toContain('restaurants')
    })
  })

  describe('customer.subscription.updated', () => {
    it('upgrades plan on active subscription', async () => {
      const event = makeSubEvent('customer.subscription.updated', 'active')
      vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(event as never)

      const svcClient = makeClient([
        { data: {}, error: null },    // stripe_events insert
        { data: null, error: null },  // restaurants.update (applyActivePlan)
      ])
      vi.mocked(createServiceClient).mockReturnValue(svcClient as never)

      const res = await POST(makeWebhookReq(JSON.stringify(event)))
      expect(res.status).toBe(200)

      // Verify restaurants table was updated
      const fromCalls = (svcClient.from as ReturnType<typeof vi.fn>).mock.calls.map(
        (c: string[]) => c[0],
      )
      expect(fromCalls).toContain('restaurants')
    })

    it('downgrades plan on canceled subscription', async () => {
      const event = makeSubEvent('customer.subscription.updated', 'canceled')
      vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(event as never)

      const restaurant = {
        id: 'rest-001',
        plan: 'starter',
        owner_user_id: 'user-001',
        name: 'Pizzaria',
        seasonal_mode_active: true,
        slug: 'pizzaria',
      }

      const svcClient = makeClient([
        { data: {}, error: null },                          // stripe_events insert
        ok(restaurant),                                     // getRestaurantByCustomer
        { data: null, error: null },                        // restaurants.update to free
        ok({ user: { email: 'owner@test.com' } }),          // auth.admin.getUserById
      ])
      vi.mocked(createServiceClient).mockReturnValue(svcClient as never)

      const res = await POST(makeWebhookReq(JSON.stringify(event)))
      expect(res.status).toBe(200)
    })
  })

  describe('customer.subscription.deleted', () => {
    it('downgrades to free plan without deleting dishes', async () => {
      const event = makeSubEvent('customer.subscription.deleted', 'canceled')
      vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(event as never)

      const restaurant = {
        id: 'rest-001',
        plan: 'pro',
        owner_user_id: 'user-001',
        name: 'Pizzaria Pro',
        seasonal_mode_active: false,
        slug: 'pizzaria-pro',
      }

      const svcClient = makeClient([
        { data: {}, error: null },                         // stripe_events insert
        ok(restaurant),                                    // getRestaurantByCustomer
        { data: null, error: null },                       // restaurants.update to free
        ok({ user: { email: 'pro@test.com' } }),           // auth.admin.getUserById
      ])
      vi.mocked(createServiceClient).mockReturnValue(svcClient as never)

      const res = await POST(makeWebhookReq(JSON.stringify(event)))
      expect(res.status).toBe(200)

      // Dishes table must NOT be touched (non-destructive downgrade)
      const fromCalls = (svcClient.from as ReturnType<typeof vi.fn>).mock.calls.map(
        (c: string[]) => c[0],
      )
      expect(fromCalls).not.toContain('dishes')
    })
  })
})
