/**
 * RLS isolation tests.
 *
 * Require a running Supabase local instance with two seeded users.
 * Skipped automatically when SUPABASE_TEST_URL is not set.
 *
 * To run locally:
 *   supabase start
 *   SUPABASE_TEST_URL=http://127.0.0.1:54321 \
 *   SUPABASE_TEST_ANON_KEY=<anon key from `supabase status`> \
 *   pnpm test tests/integration/rls.test.ts
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? ''
const ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? ''
const USER_A_EMAIL = process.env.RLS_USER_A_EMAIL ?? 'user_a_rls@test.com'
const USER_A_PASSWORD = process.env.RLS_USER_A_PASSWORD ?? 'password_a_rls'
const USER_B_EMAIL = process.env.RLS_USER_B_EMAIL ?? 'user_b_rls@test.com'
const USER_B_PASSWORD = process.env.RLS_USER_B_PASSWORD ?? 'password_b_rls'

const SKIP = !SUPABASE_URL || !ANON_KEY

const clientA = SKIP ? null : createClient(SUPABASE_URL, ANON_KEY)
const clientB = SKIP ? null : createClient(SUPABASE_URL, ANON_KEY)

let restaurantAId: string | null = null
let restaurantBId: string | null = null
let dishAId: string | null = null

describe.skipIf(SKIP)('RLS — tenant isolation', () => {
  beforeAll(async () => {
    // Sign in user A
    const { error: errA } = await clientA!.auth.signInWithPassword({
      email: USER_A_EMAIL,
      password: USER_A_PASSWORD,
    })
    if (errA) throw new Error(`User A login failed: ${errA.message}`)

    // Sign in user B
    const { error: errB } = await clientB!.auth.signInWithPassword({
      email: USER_B_EMAIL,
      password: USER_B_PASSWORD,
    })
    if (errB) throw new Error(`User B login failed: ${errB.message}`)

    // Fetch user A restaurant
    const { data: restA } = await clientA!.from('restaurants').select('id').single()
    restaurantAId = restA?.id ?? null

    // Fetch user B restaurant
    const { data: restB } = await clientB!.from('restaurants').select('id').single()
    restaurantBId = restB?.id ?? null

    if (!restaurantAId || !restaurantBId) {
      throw new Error('Both users must have a restaurant. Seed the test DB first.')
    }
  })

  afterAll(async () => {
    await clientA?.auth.signOut()
    await clientB?.auth.signOut()
  })

  describe('READ isolation', () => {
    it('user A cannot read user B restaurants', async () => {
      const { data } = await clientA!
        .from('restaurants')
        .select('id')
        .eq('id', restaurantBId!)

      expect(data).toHaveLength(0)
    })

    it('user B cannot read user A restaurants', async () => {
      const { data } = await clientB!
        .from('restaurants')
        .select('id')
        .eq('id', restaurantAId!)

      expect(data).toHaveLength(0)
    })

    it('user A cannot read user B dishes', async () => {
      const { data } = await clientA!
        .from('dishes')
        .select('id')
        .eq('restaurant_id', restaurantBId!)

      expect(data).toHaveLength(0)
    })

    it('user B cannot read user A dishes', async () => {
      const { data } = await clientB!
        .from('dishes')
        .select('id')
        .eq('restaurant_id', restaurantAId!)

      expect(data).toHaveLength(0)
    })
  })

  describe('WRITE isolation', () => {
    it('user A cannot insert dishes into user B restaurant', async () => {
      const { error } = await clientA!.from('dishes').insert({
        restaurant_id: restaurantBId!,
        name: 'Intruso',
        price_cents: 100,
        position: 999,
      })

      // RLS should block this — either an error or empty result
      expect(error).not.toBeNull()
    })

    it('user A cannot update user B restaurant', async () => {
      const { error } = await clientA!
        .from('restaurants')
        .update({ name: 'Hacked' })
        .eq('id', restaurantBId!)

      // RLS blocks the update — no error thrown but 0 rows affected is acceptable
      // In Supabase, RLS silently filters; the update targets 0 rows
      // We verify by checking user B's restaurant name is unchanged
      const { data: restB } = await clientB!.from('restaurants').select('name').single()
      expect(restB?.name).not.toBe('Hacked')
    })

    it('user A cannot delete user B dishes', async () => {
      // First, get a dish from restaurant B
      const { data: bDishes } = await clientB!
        .from('dishes')
        .select('id')
        .eq('restaurant_id', restaurantBId!)
        .limit(1)

      if (!bDishes || bDishes.length === 0) {
        // Skip if B has no dishes
        return
      }

      const { error } = await clientA!
        .from('dishes')
        .delete()
        .eq('id', bDishes[0].id)

      // Either an error or 0 rows deleted (RLS silently filters)
      const { data: stillExists } = await clientB!
        .from('dishes')
        .select('id')
        .eq('id', bDishes[0].id)
        .single()

      expect(stillExists).not.toBeNull()
    })
  })
})
