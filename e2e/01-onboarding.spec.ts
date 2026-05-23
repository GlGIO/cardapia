import { test, expect } from '@playwright/test'
import { createTestUser, deleteTestUser } from './helpers/supabase'
import { signInViaUI, uniqueEmail } from './helpers/auth'

test.describe('Onboarding → QR → SSR /r/[slug]', () => {
  let userId: string
  let email: string
  let slug: string

  test.beforeAll(async () => {
    email = uniqueEmail('onboarding')
    const user = await createTestUser(email, 'Senha@12345')
    userId = user.id
  })

  test.afterAll(async () => {
    await deleteTestUser(userId)
  })

  test('fluxo completo: signup → onboarding → QR gerado → SSR com pratos e JSON-LD', async ({
    page,
  }) => {
    // ---- Login ----
    await signInViaUI(page, email, 'Senha@12345')
    await expect(page).toHaveURL(/\/onboarding/)

    // ---- Step 1: Nome + Slug ----
    await expect(page.locator('h1', { hasText: 'Seu restaurante' })).toBeVisible()

    await page.fill('input[placeholder="Ex: Bistrô da Maria"]', 'Cantina da Vovó')

    // Slug é auto-gerado; aguarda verificação
    const slugInput = page.locator('input[placeholder="meu-restaurante"]')
    await expect(slugInput).not.toHaveValue('')
    await expect(page.locator('text=Disponível')).toBeVisible({ timeout: 5000 })

    // Captura o slug gerado para verificar a SSR depois
    slug = (await slugInput.inputValue()).trim()

    await page.click('button:has-text("Continuar")')
    await expect(page.locator('h1', { hasText: 'Logo do restaurante' })).toBeVisible({
      timeout: 8000,
    })

    // ---- Step 2: Logo (pula) ----
    await page.click('button:has-text("Pular por enquanto")')
    await expect(page.locator('h1', { hasText: 'Primeiro prato' })).toBeVisible()

    // ---- Step 3: Primeiro prato ----
    await page.fill('input[placeholder="Ex: Frango grelhado com legumes"]', 'Macarrão ao molho')
    await page.fill('input[placeholder="0,00"]', '28,90')
    await page.click('button:has-text("Cadastrar prato e continuar")')

    // ---- Finalize ----
    await expect(page).toHaveURL(/\/onboarding\/finalize/, { timeout: 10000 })
    await expect(page.locator('text=Cantina da Vovó')).toBeVisible()
    await expect(page.locator('text=Macarrão ao molho')).toBeVisible()

    // Gera o QR
    await page.click('button:has-text("Confirmar slug e gerar QR")')
    await expect(page.locator('text=Baixar QR code')).toBeVisible({ timeout: 15000 })

    // ---- SSR /r/[slug] ----
    await page.goto(`/r/${slug}`)

    // Nome do restaurante no h1
    await expect(page.locator('h1', { hasText: 'Cantina da Vovó' })).toBeVisible()

    // Prato listado
    await expect(page.locator('text=Macarrão ao molho')).toBeVisible()

    // Preço formatado em BRL
    await expect(page.locator('text=R$ 28,90')).toBeVisible()

    // JSON-LD com Restaurant + Menu
    const ldJson = await page
      .locator('script[type="application/ld+json"]')
      .first()
      .textContent()
    expect(ldJson).toBeTruthy()
    const ld = JSON.parse(ldJson!)
    const graph: unknown[] = ld['@graph'] ?? []
    const restaurant = graph.find((n: unknown) => (n as Record<string, unknown>)['@type'] === 'Restaurant')
    const menu = graph.find((n: unknown) => (n as Record<string, unknown>)['@type'] === 'Menu')
    expect(restaurant).toBeDefined()
    expect(menu).toBeDefined()
    expect((menu as Record<string, unknown>).hasMenuSection).toBeDefined()
  })
})
