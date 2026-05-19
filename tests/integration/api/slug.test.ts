import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeClient, ok } from '../../helpers/mock-supabase'
import { NextRequest } from 'next/server'

vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: vi.fn(),
}))

// server-only is globally mocked in setup.ts
vi.mock('@/lib/server/slug', async () => {
  const actual = await vi.importActual('@/lib/server/slug')
  return actual
})

import { createServiceClient } from '@/lib/supabase/service'
import { GET } from '@/app/api/slug/check/route'

beforeEach(() => {
  vi.clearAllMocks()
})

function makeReq(slug: string) {
  return new NextRequest(`https://cardapio.test/api/slug/check?slug=${encodeURIComponent(slug)}`)
}

describe('GET /api/slug/check', () => {
  it('returns available=true when slug is free', async () => {
    const client = makeClient([{ data: null, error: null }]) // maybeSingle returns null
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    const res = await GET(makeReq('pizza-boa'))
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body.available).toBe(true)
  })

  it('returns available=false when slug is taken', async () => {
    const client = makeClient([ok({ id: 'rest-123' })])
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    const res = await GET(makeReq('pizza-boa'))
    const body = await res.json()
    expect(body.available).toBe(false)
  })

  it('returns available=false for invalid slug (fails regex)', async () => {
    const client = makeClient([])
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    const res = await GET(makeReq('INVALID SLUG!!'))
    const body = await res.json()
    expect(body.available).toBe(false)
    // Should not even query the DB
    expect(client.from).not.toHaveBeenCalled()
  })

  it('returns available=false for slug that starts with hyphen', async () => {
    const client = makeClient([])
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    const res = await GET(makeReq('-invalid'))
    const body = await res.json()
    expect(body.available).toBe(false)
  })

  it('returns available=false for empty slug', async () => {
    const client = makeClient([])
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    const res = await GET(makeReq(''))
    const body = await res.json()
    expect(body.available).toBe(false)
  })

  it('returns available=true for minimum valid slug (single char)', async () => {
    const client = makeClient([{ data: null, error: null }])
    vi.mocked(createServiceClient).mockReturnValue(client as never)

    const res = await GET(makeReq('a'))
    const body = await res.json()
    expect(body.available).toBe(true)
  })
})
