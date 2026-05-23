import { test, expect } from '@playwright/test'
import {
  createTestUser,
  deleteTestUser,
  createTestRestaurant,
  createTestDish,
  setRestaurantPlan,
  finalizeRestaurantQr,
} from './helpers/supabase'
import { signInViaUI, uniqueEmail } from './helpers/auth'

test.describe('Toggle modo sazonal', () => {
  let userId: string
  let userEmail: string
  let slug: string

  test.beforeAll(async () => {
    userEmail = uniqueEmail('seasonal')
    const user = await createTestUser(userEmail, 'Senha@12345')
    userId = user.id

    const restaurant = await createTestRestaurant(userId, { name: 'Casa Sazonal' })
    await setRestaurantPlan(restaurant.id, 'pro')
    await createTestDish(restaurant.id, {
      name: 'Rabanada Natalina',
      is_seasonal_eligible: true,
      price_cents: 1500,
      seasonal_price_cents: 1200,
    })
    await finalizeRestaurantQr(restaurant.id, restaurant.slug)
    slug = restaurant.slug
  })

  test.afterAll(async () => {
    await deleteTestUser(userId)
  })

  test('ativa modo sazonal e SSR exibe badge "Cardápio especial"', async ({ page }) => {
    await signInViaUI(page, userEmail, 'Senha@12345')
    await expect(page).toHaveURL(/\/dashboard/)

    await page.goto('/dashboard/settings')
    await expect(page.locator('h2', { hasText: 'Modo sazonal' })).toBeVisible()

    // Toggle é o botão dentro do bloco "Modo sazonal"
    const toggleBtn = page
      .locator('div, section')
      .filter({ has: page.locator('h2:has-text("Modo sazonal")') })
      .locator('button')
      .first()

    await toggleBtn.click()
    // Fica laranja quando ativo
    await expect(toggleBtn).toHaveClass(/bg-orange-500/, { timeout: 5000 })

    // SSR reflete em até 3s após revalidação por tag
    await page.goto(`/r/${slug}`)
    await expect(page.locator('text=Cardápio especial')).toBeVisible({ timeout: 5000 })
  })

  test('plano Free bloqueia ativação do modo sazonal com mensagem de upgrade', async ({
    page,
  }) => {
    const freeEmail = uniqueEmail('seasonal-free')
    const freeUser = await createTestUser(freeEmail, 'Senha@12345')
    try {
      const restaurant = await createTestRestaurant(freeUser.id, { name: 'Free Sazonal' })
      await createTestDish(restaurant.id)
      await finalizeRestaurantQr(restaurant.id, restaurant.slug)

      await signInViaUI(page, freeEmail, 'Senha@12345')
      await page.goto('/dashboard/settings')

      const toggleBtn = page
        .locator('div, section')
        .filter({ has: page.locator('h2:has-text("Modo sazonal")') })
        .locator('button')
        .first()

      await toggleBtn.click()

      await expect(
        page.locator('text=Modo sazonal não está disponível no seu plano atual.'),
      ).toBeVisible({ timeout: 3000 })
    } finally {
      await deleteTestUser(freeUser.id)
    }
  })
})
