import { expect, type Page } from '@playwright/test'

/** Every test gets its own person, so tests never see each other's boards. */
export async function signInAsNewPerson(page: Page) {
  const name = crypto.randomUUID()
  const res = await page.request.post('/api/auth/sign-up/email', {
    data: { name, email: `${name}@test.local`, password: 'password-1234' },
    headers: { origin: 'http://localhost:8788' },
  })
  expect(res.ok()).toBe(true)
  await page.goto('/')
}

/** Reloads once everything is saved, to see what the server kept. */
export async function reload(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.reload()
}
