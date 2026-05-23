import { createClient } from '@supabase/supabase-js'

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set for E2E tests')
  return createClient(url, key, { auth: { persistSession: false } })
}

export async function createTestUser(email: string, password: string) {
  const sb = getServiceClient()
  const { data, error } = await sb.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  if (error) throw new Error(`createTestUser failed: ${error.message}`)
  return data.user!
}

export async function deleteTestUser(userId: string) {
  const sb = getServiceClient()
  await sb.auth.admin.deleteUser(userId)
}

export async function getRestaurantByUserId(userId: string) {
  const sb = getServiceClient()
  const { data } = await sb
    .from('restaurants')
    .select('*')
    .eq('owner_user_id', userId)
    .single()
  return data
}

export async function createTestRestaurant(userId: string, overrides: Record<string, unknown> = {}) {
  const sb = getServiceClient()
  const slug = `test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const { data, error } = await sb
    .from('restaurants')
    .insert({
      owner_user_id: userId,
      name: 'Restaurante de Teste',
      slug,
      plan: 'free',
      qr_locked: false,
      seasonal_mode_active: false,
      ...overrides,
    })
    .select()
    .single()
  if (error) throw new Error(`createTestRestaurant failed: ${error.message}`)
  return data!
}

export async function createTestDish(
  restaurantId: string,
  overrides: Record<string, unknown> = {},
) {
  const sb = getServiceClient()
  const { data: existing } = await sb
    .from('dishes')
    .select('position')
    .eq('restaurant_id', restaurantId)
    .order('position', { ascending: false })
    .limit(1)
  const nextPos = ((existing?.[0]?.position as number | undefined) ?? 0) + 1

  const { data, error } = await sb
    .from('dishes')
    .insert({
      restaurant_id: restaurantId,
      name: 'Prato de Teste',
      price_cents: 2500,
      archived: false,
      position: nextPos,
      is_seasonal_eligible: false,
      ...overrides,
    })
    .select()
    .single()
  if (error) throw new Error(`createTestDish failed: ${error.message}`)
  return data!
}

export async function seedDishes(restaurantId: string, count: number) {
  const sb = getServiceClient()
  const rows = Array.from({ length: count }, (_, i) => ({
    restaurant_id: restaurantId,
    name: `Prato ${i + 1}`,
    price_cents: 1000 + i * 100,
    archived: false,
    position: i + 1,
    is_seasonal_eligible: false,
  }))
  const { data, error } = await sb.from('dishes').insert(rows).select('id')
  if (error) throw new Error(`seedDishes failed: ${error.message}`)
  return data ?? []
}

export async function setRestaurantPlan(restaurantId: string, plan: 'free' | 'starter' | 'pro') {
  const sb = getServiceClient()
  const { error } = await sb.from('restaurants').update({ plan }).eq('id', restaurantId)
  if (error) throw new Error(`setRestaurantPlan failed: ${error.message}`)
}

export async function createAiUsageRecords(restaurantId: string, count: number) {
  const sb = getServiceClient()
  const rows = Array.from({ length: count }, () => ({
    restaurant_id: restaurantId,
    kind: 'description',
    tokens_used: 100,
    cost_cents: 1,
  }))
  const { error } = await sb.from('ai_usage').insert(rows)
  if (error) throw new Error(`createAiUsageRecords failed: ${error.message}`)
}

export async function finalizeRestaurantQr(restaurantId: string, slug: string) {
  const sb = getServiceClient()
  const appUrl = process.env.NEXT_PUBLIC_APP_BASE_URL ?? 'http://localhost:3000'
  await sb
    .from('restaurants')
    .update({
      qr_locked: true,
      qr_png_url: `${appUrl}/qr-placeholder.png`,
    })
    .eq('id', restaurantId)
}
