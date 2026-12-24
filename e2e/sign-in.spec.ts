import { expect, test } from '@playwright/test'

test('signs in on this computer, and out again', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Continue on this computer' }).click()
  await expect(page.getByRole('heading', { name: 'Start your first board' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Continue on this computer' })).toBeVisible()
})
