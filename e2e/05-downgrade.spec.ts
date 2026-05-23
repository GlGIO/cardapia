import { test, expect } from '@playwright/test'
import {
  createTestUser,
  deleteTestUser,
  createTestRestaurant,
  createTestDish,
  seedDishes,
  setRestaurantPlan,
  finalizeRestaurantQr,
} from './helpers/supabase'
import { signInViaUI, uniqueEmail } from './helpers/auth'

// Plano free: dish_limit = 10 (conforme migration inicial)
const FREE_DISH_LIMIT = 10
const DISH_COUNT = 80

test.describe('Downgrade Pro → Free com 80 pratos', () => {
  let userId: string
  let userEmail: string
  let restaurantId: string
  let slug: string

  test.beforeAll(async () => {
    userEmail = uniqueEmail('downgrade')
    const user = await createTestUser(userEmail, 'Senha@12345')
    userId = user.id

    // Cria restaurante com plano Pro
    const restaurant = await createTestRestaurant(userId, { name: 'Restaurante Pro Downgrade' })
    restaurantId = restaurant.id
    slug = restaurant.slug

    await setRestaurantPlan(restaurantId, 'pro')

    // Popula 80 pratos (dentro do limite pro de 500)
    await seedDishes(restaurantId, DISH_COUNT)
    await finalizeRestaurantQr(restaurantId, slug)

    // Simula downgrade: troca plano para free sem arquivar pratos
    await setRestaurantPlan(restaurantId, 'free')
  })

  test.afterAll(async () => {
    await deleteTestUser(userId)
  })

  test('dashboard exibe banner "Plano excedido" com contagem correta', async ({ page }) => {
    await signInViaUI(page, userEmail, 'Senha@12345')
    await expect(page).toHaveURL(/\/dashboard/)

    await expect(
      page.locator(`text=Plano excedido: ${DISH_COUNT}/${FREE_DISH_LIMIT} pratos`),
    ).toBeVisible()
  })

  test('POST /api/dishes retorna 402 quando limite excedido', async ({ page }) => {
    await signInViaUI(page, userEmail, 'Senha@12345')

    const response = await page.request.post('/api/dishes/upload-url', {
      data: {},
      headers: { 'Content-Type': 'application/json' },
    })

    // Deve retornar 402 (limite de pratos excedido no plano free)
    expect(response.status()).toBe(402)
  })

  test('cardápio público /r/[slug] preserva todos os 80 pratos após downgrade', async ({
    page,
  }) => {
    await page.goto(`/r/${slug}`)

    // Nome do restaurante deve aparecer
    await expect(page.locator('h1', { hasText: 'Restaurante Pro Downgrade' })).toBeVisible()

    // Verifica que pratos existem (ao menos os primeiros visíveis na lista)
    await expect(page.locator('text=Prato 1')).toBeVisible()
    await expect(page.locator('text=Prato 2')).toBeVisible()

    // Conta o número de itens de lista (pratos) — deve ter 80
    const dishItems = page.locator('ul li')
    await expect(dishItems).toHaveCount(DISH_COUNT, { timeout: 10_000 })
  })

  test('"+ Novo prato" está oculto e banner de upgrade aparece no dashboard', async ({
    page,
  }) => {
    await signInViaUI(page, userEmail, 'Senha@12345')
    await expect(page).toHaveURL(/\/dashboard/)

    // Botão de adicionar prato não deve existir quando atLimit
    await expect(page.locator('button:has-text("+ Novo prato"), a:has-text("+ Novo prato")')).not.toBeVisible()

    // Banner de upgrade deve estar visível
    await expect(page.locator('text=Plano excedido')).toBeVisible()
  })
})
