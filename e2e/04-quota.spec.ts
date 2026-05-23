import { test, expect } from '@playwright/test'
import {
  createTestUser,
  deleteTestUser,
  createTestRestaurant,
  createTestDish,
  createAiUsageRecords,
  finalizeRestaurantQr,
} from './helpers/supabase'
import { signInViaUI, uniqueEmail } from './helpers/auth'

// Plano free: ai_limit_monthly = 5 (conforme migration inicial)
const FREE_AI_LIMIT = 5

test.describe('Cota de IA — plano Free', () => {
  let userId: string
  let userEmail: string
  let restaurantId: string
  let dishId: string

  test.beforeAll(async () => {
    userEmail = uniqueEmail('quota')
    const user = await createTestUser(userEmail, 'Senha@12345')
    userId = user.id

    const restaurant = await createTestRestaurant(userId, { name: 'Quota Test' })
    restaurantId = restaurant.id

    const dish = await createTestDish(restaurantId)
    dishId = dish.id

    await finalizeRestaurantQr(restaurantId, restaurant.slug)

    // Consome todas as gerações disponíveis no plano free via registros diretos no ai_usage
    await createAiUsageRecords(restaurantId, FREE_AI_LIMIT)
  })

  test.afterAll(async () => {
    await deleteTestUser(userId)
  })

  test(`${FREE_AI_LIMIT + 1}ª geração de IA retorna 402 com payload {plan, limit, used}`, async ({
    page,
  }) => {
    await signInViaUI(page, userEmail, 'Senha@12345')

    // Tenta enfileirar uma geração de descrição via API
    const response = await page.request.post('/api/ai-jobs', {
      data: { dish_id: dishId, kind: 'description' },
      headers: { 'Content-Type': 'application/json' },
    })

    expect(response.status()).toBe(402)

    const body = await response.json()
    expect(body).toHaveProperty('plan')
    expect(body).toHaveProperty('limit')
    expect(body).toHaveProperty('used')
    expect(body.plan).toBe('free')
    expect(body.limit).toBe(FREE_AI_LIMIT)
    expect(body.used).toBeGreaterThanOrEqual(FREE_AI_LIMIT)
  })

  test('UI exibe opção de upgrade quando cota esgotada', async ({ page }) => {
    await signInViaUI(page, userEmail, 'Senha@12345')
    await page.goto(`/dashboard/dishes/${dishId}/post`)

    // Tenta gerar o post
    await page.click('button:has-text("Gerar post")')

    // Deve aparecer mensagem relacionada a limite ou upgrade
    await expect(
      page
        .locator('text=limite')
        .or(page.locator('text=upgrade'))
        .or(page.locator('text=plano'))
        .or(page.locator('text=402')),
    ).toBeVisible({ timeout: 5000 })
  })
})
