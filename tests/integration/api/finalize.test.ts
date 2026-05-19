import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeClient, ok, count, authUser } from '../../helpers/mock-supabase'

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}))
vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: vi.fn(),
}))
vi.mock('@/lib/email/resend', () => ({
  sendEmail: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('qrcode', () => ({
  default: {
    toBuffer: vi.fn().mockResolvedValue(Buffer.from('fake-qr-png')),
  },
}))

import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { POST } from '@/app/api/restaurants/finalize-onboarding/route'

const USER_ID = 'user-uuid-001'
const RESTAURANT_UNLOCKED = {
  id: 'rest-uuid-001',
  slug: 'pizzaria-test',
  name: 'Pizzaria Teste',
  qr_locked: false,
  qr_png_url: null,
  owner_user_id: USER_ID,
}
const RESTAURANT_LOCKED = {
  ...RESTAURANT_UNLOCKED,
  qr_locked: true,
  qr_png_url: 'https://cdn.test/qrcodes/rest-uuid-001.png',
}

function makeReq() {
  return new Request('https://cardapio.test/api/restaurants/finalize-onboarding', { method: 'POST' })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('POST /api/restaurants/finalize-onboarding', () => {
  it('returns 401 when not authenticated', async () => {
    const authClient = makeClient([{ data: { user: null }, error: null }])
    vi.mocked(createClient).mockResolvedValue(authClient as never)

    const res = await POST()
    expect(res.status).toBe(401)
  })

  it('returns idempotent response when already locked', async () => {
    const authClient = makeClient([authUser(USER_ID)])
    vi.mocked(createClient).mockResolvedValue(authClient as never)

    const svcClient = makeClient([ok(RESTAURANT_LOCKED)])
    vi.mocked(createServiceClient).mockReturnValue(svcClient as never)

    const res = await POST()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.qr_url).toBe(RESTAURANT_LOCKED.qr_png_url)
  })

  it('returns 422 when no dishes exist', async () => {
    const authClient = makeClient([authUser(USER_ID)])
    vi.mocked(createClient).mockResolvedValue(authClient as never)

    const svcClient = makeClient([
      ok(RESTAURANT_UNLOCKED),  // restaurant
      count(0),                 // dishes count = 0
    ])
    vi.mocked(createServiceClient).mockReturnValue(svcClient as never)

    const res = await POST()
    expect(res.status).toBe(422)
  })

  it('generates QR, locks slug, returns qr_url', async () => {
    const authClient = makeClient([authUser(USER_ID, 'owner@pizzaria.com')])
    vi.mocked(createClient).mockResolvedValue(authClient as never)

    const svcClient = makeClient([
      ok(RESTAURANT_UNLOCKED),   // restaurant
      count(2),                  // dishes count >= 1
      ok({}),                    // restaurant update (qr_locked=true)
    ])

    // Storage: upload QR PNG, getPublicUrl
    const storageBucket = {
      upload: vi.fn().mockResolvedValue({ data: {}, error: null }),
      getPublicUrl: vi.fn().mockReturnValue({
        data: { publicUrl: 'https://cdn.test/qrcodes/rest-uuid-001.png' },
      }),
    }
    ;(svcClient as any).storage = { from: vi.fn().mockReturnValue(storageBucket) }
    vi.mocked(createServiceClient).mockReturnValue(svcClient as never)

    const res = await POST()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toHaveProperty('qr_url')
    expect(typeof body.qr_url).toBe('string')
  })

  it('sends welcome email after locking (fire-and-forget)', async () => {
    const { sendEmail } = await import('@/lib/email/resend')

    const authClient = makeClient([authUser(USER_ID, 'dono@pizzaria.com')])
    vi.mocked(createClient).mockResolvedValue(authClient as never)

    const svcClient = makeClient([
      ok(RESTAURANT_UNLOCKED),
      count(1),
      ok({}),
    ])
    const storageBucket = {
      upload: vi.fn().mockResolvedValue({ data: {}, error: null }),
      getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://cdn.test/qr.png' } }),
    }
    ;(svcClient as any).storage = { from: vi.fn().mockReturnValue(storageBucket) }
    vi.mocked(createServiceClient).mockReturnValue(svcClient as never)

    await POST()

    // Email is fire-and-forget; give it a tick to fire
    await new Promise((r) => setTimeout(r, 10))
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ template: 'welcome' }),
    )
  })
})
