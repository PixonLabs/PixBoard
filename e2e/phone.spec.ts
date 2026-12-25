import { expect, test } from '@playwright/test'
import { reload, signInAsNewPerson } from './helpers'

test('shopping with one hand', async ({ page }) => {
  await signInAsNewPerson(page)
  await page.getByRole('link', { name: 'New board' }).click()
  await page.getByRole('button', { name: /^Shopping list/ }).click()
  await page.getByLabel('New item').fill('Tomatoes')
  await page.getByRole('button', { name: 'Add item' }).click()
  await page.getByRole('button', { name: /^Add to/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Pantry' }).click()
  await page.getByLabel('New item').fill('Pasta')
  await page.getByLabel('New item').press('Enter')
  await expect(page.getByRole('region', { name: 'Pantry' }).getByText('Pasta')).toBeVisible()

  await page.getByRole('button', { name: 'Tomatoes: To do. Change' }).click()
  await expect(page.getByText('1 of 2 done')).toBeVisible()

  await page.getByRole('button', { name: 'Pasta', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Pasta' })
  await sheet.getByLabel('Quantity for Pasta').fill('2')
  await sheet.getByRole('button', { name: 'Supermarket' }).click()
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByText('×2')).toBeVisible()

  await reload(page)
  await expect(page.getByText('1 of 2 done')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Pantry' }).getByText('Supermarket')).toBeVisible()

  // Nothing sticks out sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
