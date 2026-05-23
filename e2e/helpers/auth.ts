import { Page } from '@playwright/test'

export async function signInViaUI(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.fill('#email', email)
  await page.fill('#password', password)
  await page.click('button:has-text("Entrar")')
  await page.waitForURL(/\/(dashboard|onboarding)/)
}

export function uniqueEmail(prefix = 'e2e') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@test.cardapio.ai`
}
