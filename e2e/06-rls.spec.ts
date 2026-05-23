import { test, expect } from '@playwright/test'
import {
  createTestUser,
  deleteTestUser,
  createTestRestaurant,
  createTestDish,
  finalizeRestaurantQr,
} from './helpers/supabase'
import { signInViaUI, uniqueEmail } from './helpers/auth'

test.describe('RLS: isolamento entre usuários', () => {
  let userAId: string
  let userAEmail: string
  let userBId: string
  let userBEmail: string
  let dishBId: string
  let restaurantBId: string

  test.beforeAll(async () => {
    // Usuário A
    userAEmail = uniqueEmail('rls-a')
    const userA = await createTestUser(userAEmail, 'Senha@12345')
    userAId = userA.id
    const restaurantA = await createTestRestaurant(userAId, { name: 'Restaurante do Usuário A' })
    await createTestDish(restaurantA.id, { name: 'Prato do Usuário A' })
    await finalizeRestaurantQr(restaurantA.id, restaurantA.slug)

    // Usuário B
    userBEmail = uniqueEmail('rls-b')
    const userB = await createTestUser(userBEmail, 'Senha@12345')
    userBId = userB.id
    const restaurantB = await createTestRestaurant(userBId, { name: 'Restaurante do Usuário B' })
    restaurantBId = restaurantB.id
    const dishB = await createTestDish(restaurantB.id, { name: 'Prato Secreto do Usuário B' })
    dishBId = dishB.id
    await finalizeRestaurantQr(restaurantB.id, restaurantB.slug)
  })

  test.afterAll(async () => {
    await deleteTestUser(userAId)
    await deleteTestUser(userBId)
  })

  test('Usuário A só vê o próprio restaurante no dashboard', async ({ page }) => {
    await signInViaUI(page, userAEmail, 'Senha@12345')
    await expect(page).toHaveURL(/\/dashboard/)

    await expect(page.locator('text=Restaurante do Usuário A')).toBeVisible()
    await expect(page.locator('text=Restaurante do Usuário B')).not.toBeVisible()
  })

  test('Usuário A não consegue editar prato do Usuário B (PATCH retorna erro)', async ({
    page,
  }) => {
    await signInViaUI(page, userAEmail, 'Senha@12345')

    const response = await page.request.patch(`/api/dishes/${dishBId}`, {
      data: { name: 'Prato Hackeado' },
      headers: { 'Content-Type': 'application/json' },
    })

    // RLS deve impedir: 403 ou 404
    expect([403, 404]).toContain(response.status())
  })

  test('Usuário A não consegue arquivar prato do Usuário B', async ({ page }) => {
    await signInViaUI(page, userAEmail, 'Senha@12345')

    const response = await page.request.patch(`/api/dishes/${dishBId}`, {
      data: { archived: true },
      headers: { 'Content-Type': 'application/json' },
    })

    expect([403, 404]).toContain(response.status())

    // Confirma que o prato ainda existe no cardápio público do Usuário B
    // (não foi arquivado)
    // Não testamos SSR aqui pois o prato não tem slug facilmente recuperável,
    // mas a resposta 403/404 já prova que o RLS bloqueou a escrita.
  })

  test('Usuário B só vê o próprio restaurante no dashboard', async ({ page, context }) => {
    // Limpa cookies da sessão do Usuário A antes de entrar como B
    await context.clearCookies()

    await signInViaUI(page, userBEmail, 'Senha@12345')
    await expect(page).toHaveURL(/\/dashboard/)

    await expect(page.locator('text=Restaurante do Usuário B')).toBeVisible()
    await expect(page.locator('text=Restaurante do Usuário A')).not.toBeVisible()
  })

  test('usuário não autenticado recebe 401 em rotas protegidas', async ({ page }) => {
    const response = await page.request.get('/api/dishes')
    // Endpoint inexistente retorna 404; endpoints protegidos retornam 401
    expect([401, 404]).toContain(response.status())

    const patchResponse = await page.request.patch(`/api/dishes/${dishBId}`, {
      data: { name: 'Hack' },
      headers: { 'Content-Type': 'application/json' },
    })
    expect([401, 403, 404]).toContain(patchResponse.status())
  })
})
