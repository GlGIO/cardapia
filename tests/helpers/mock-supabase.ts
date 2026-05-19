import { vi } from 'vitest'

type Response = { data?: unknown; error?: unknown; count?: number | null }

/**
 * Creates a chainable Supabase-like mock client.
 * Responses are consumed in the order they are provided,
 * regardless of table name or operation.
 */
export function makeClient(responses: Response[]) {
  const queue = [...responses]
  const consume = (): Response => queue.shift() ?? { data: null, error: null }

  const makeChain = (): Record<string, unknown> => {
    const chain: Record<string, unknown> = {
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      upsert: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(),
      lt: vi.fn().mockReturnThis(),
      lte: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      filter: vi.fn().mockReturnThis(),
      single: vi.fn().mockImplementation(() => Promise.resolve(consume())),
      maybeSingle: vi.fn().mockImplementation(() => Promise.resolve(consume())),
      then: vi.fn().mockImplementation((resolve: (v: Response) => unknown) =>
        Promise.resolve(consume()).then(resolve),
      ),
    }
    return chain
  }

  const makeBucket = (storageQueue: Response[]) => ({
    upload: vi.fn().mockImplementation(() =>
      Promise.resolve(storageQueue.shift() ?? { data: {}, error: null }),
    ),
    download: vi.fn().mockImplementation(() =>
      Promise.resolve(
        storageQueue.shift() ?? { data: new Blob([Buffer.from('fake-image')]), error: null },
      ),
    ),
    createSignedUploadUrl: vi.fn().mockImplementation(() =>
      Promise.resolve(
        storageQueue.shift() ?? {
          data: { signedUrl: 'https://storage.test/signed', token: 'tok123' },
          error: null,
        },
      ),
    ),
    createSignedUrl: vi.fn().mockImplementation(() =>
      Promise.resolve(
        storageQueue.shift() ?? {
          data: { signedUrl: 'https://storage.test/signed-read' },
          error: null,
        },
      ),
    ),
    getPublicUrl: vi.fn().mockImplementation(() =>
      storageQueue.shift() ?? { data: { publicUrl: 'https://cdn.test/public' } },
    ),
    remove: vi.fn().mockImplementation(() =>
      Promise.resolve(storageQueue.shift() ?? { data: {}, error: null }),
    ),
  })

  // Shared storage queue alongside the main DB queue
  const storageQueue = queue

  return {
    from: vi.fn().mockImplementation(() => makeChain()),
    rpc: vi.fn().mockImplementation(() => Promise.resolve(consume())),
    storage: { from: vi.fn().mockImplementation(() => makeBucket(storageQueue)) },
    auth: {
      getUser: vi.fn().mockImplementation(() => Promise.resolve(consume())),
      admin: {
        getUserById: vi.fn().mockImplementation(() => Promise.resolve(consume())),
      },
    },
  }
}

/** Short-hand for a successful single row response */
export const ok = (data: unknown): Response => ({ data, error: null })

/** Short-hand for a successful count response */
export const count = (n: number): Response => ({ count: n, data: null, error: null })

/** Short-hand for a DB error */
export const err = (msg: string, code = '00000'): Response => ({
  data: null,
  error: { message: msg, code },
})

/** Unique-violation error (23505) */
export const conflict = (): Response => ({
  data: null,
  error: { message: 'duplicate key', code: '23505' },
})

/** Auth user response */
export const authUser = (id: string, email = 'owner@test.com') => ({
  data: { user: { id, email } },
  error: null,
})
