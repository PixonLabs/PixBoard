import { expect, test } from '@playwright/test'

test('the installed app needs no sign-in, works offline and keeps its boards', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Start your first board' })).toBeVisible()
  await context.setOffline(true)
  await page.getByRole('link', { name: 'New board' }).click()
  await page.getByRole('button', { name: /^Shopping list/ }).click()
  await page.getByLabel('New item').fill('Tomatoes')
  await page.getByLabel('New item').press('Enter')
  await page.getByRole('button', { name: 'Tomatoes: To do. Change' }).click()
  await expect(page.getByText('1 of 1 done')).toBeVisible()
  await context.setOffline(false)

  await page.waitForTimeout(500)
  await page.reload()
  await expect(page.getByText('1 of 1 done')).toBeVisible()

  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: /^Version \d+\.\d+\.\d+$/ })).toBeVisible()
})

test('checks for updates, offers the newer one, and says so when it can\'t', async ({ page }) => {
  await page.route('https://api.github.com/**', (r) => r.fulfill({ json: { body: '- A brand new thing.' }, headers: { 'access-control-allow-origin': '*' } }))
  // Stands in for the desktop window. The first check fails, as it does without a connection.
  await page.addInitScript(() => {
    let checks = 0
    let tell = (_: number) => {}
    Object.assign(window, {
      pixboardDesktop: {
        check: async () => (checks++ ? '99.0.0' : Promise.reject(new Error('offline'))),
        onProgress: (next: typeof tell) => (tell = next),
        download: async () => {
          tell(40)
          await new Promise((done) => setTimeout(done, 500))
        },
        install: async () => Object.assign(window, { installed: true }),
      },
    })
  })
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Check for updates' }).click()
  await expect(page.getByText('PixBoard could not check for the update.')).toBeVisible()
  await page.getByRole('button', { name: 'Check for updates' }).click()
  await expect(page.getByText('Version 99.0.0 is available.')).toBeVisible()
  await expect(page.getByText('A brand new thing.')).toBeVisible()
  await page.getByRole('tab', { name: 'Previous versions' }).click()
  await expect(page.getByRole('heading', { name: '0.3.0' })).toBeVisible()
  await page.getByRole('tab', { name: 'Update', exact: true }).click()
  await page.getByRole('button', { name: 'Update to 99.0.0' }).click()
  await expect(page.getByText('Downloading 99.0.0: 40%')).toBeVisible()
  await page.getByRole('button', { name: 'Install and restart' }).click()
  expect(await page.evaluate(() => 'installed' in window)).toBe(true)
})
