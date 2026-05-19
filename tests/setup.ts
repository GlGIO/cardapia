import { vi } from 'vitest'
import { server } from './mocks/server'

// Silence console output in tests
vi.spyOn(console, 'log').mockImplementation(() => {})
vi.spyOn(console, 'warn').mockImplementation(() => {})
vi.spyOn(console, 'error').mockImplementation(() => {})

// server-only is a no-op in test environment
vi.mock('server-only', () => ({}))

// next/headers mock
vi.mock('next/headers', () => ({
  cookies: () => ({
    getAll: () => [],
    set: vi.fn(),
  }),
}))

// next/cache mock
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache: (fn: Function) => fn,
}))

// Sentry no-op
vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  init: vi.fn(),
  withSentryConfig: (cfg: unknown) => cfg,
}))

// lib/log no-op
vi.mock('@/lib/log', () => ({
  log: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}))

// lib/cache/revalidate no-op
vi.mock('@/lib/cache/revalidate', () => ({
  revalidateRestaurant: vi.fn(),
}))

// MSW lifecycle
beforeAll(() => server.listen({ onUnhandledRequest: 'warn' }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

// Set required env vars
process.env.NEXT_PUBLIC_APP_BASE_URL = 'https://cardapio.test'
process.env.CRON_SECRET = 'cron-secret-test'
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test'
process.env.BILLING_STRIPE_PRICE_STARTER = 'price_starter_test'
process.env.BILLING_STRIPE_PRICE_PRO = 'price_pro_test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role'
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key'
process.env.OPENAI_API_KEY = 'sk-test'
process.env.RESEND_API_KEY = 're_test'
