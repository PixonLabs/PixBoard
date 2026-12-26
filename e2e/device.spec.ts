import { gunzipSync } from 'node:zlib'
import { expect, test, type BrowserContext } from '@playwright/test'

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
        windowButtons: () => {},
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

/** One pretend Google Drive for several devices, and a desktop window that is already able to sign in. */
function pretendDrive() {
  const files: { id: string; body: Buffer }[] = []
  const boards = () => (files[0]?.body.length ? gunzipSync(files[0].body).toString() : '')
  async function connect(context: BrowserContext) {
    await context.addInitScript(() => {
      Object.assign(window, {
        pixboardDesktop: {
          onProgress: () => {},
          windowButtons: () => {},
          google: { signIn: async () => 'a-token', token: async () => 'a-token', signOut: async () => {} },
        },
      })
    })
    await context.route('https://www.googleapis.com/**', async (route) => {
      const request = route.request()
      const { pathname, searchParams } = new URL(request.url())
      const file = files.find((f) => pathname.endsWith(`/files/${f.id}`))
      const answer = (json: unknown) => route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } })
      if (pathname === '/drive/v3/about') return answer({ user: { displayName: 'Dana', emailAddress: 'dana@example.com' } })
      if (request.method() === 'PATCH') {
        file!.body = request.postDataBuffer()!
        return answer({})
      }
      if (request.method() === 'POST') {
        const made = { id: `file-${files.length + 1}`, body: Buffer.alloc(0) }
        files.push(made)
        return answer({ id: made.id })
      }
      if (searchParams.get('alt') === 'media') return route.fulfill({ body: file!.body, headers: { 'access-control-allow-origin': '*' } })
      return answer({ files: files.map(({ id }) => ({ id })) })
    })
    return context.newPage()
  }
  return { boards, connect }
}

test('keeps the boards in Google Drive, the same on two devices', async ({ browser }) => {
  test.setTimeout(180_000)
  const drive = pretendDrive()
  const first = await drive.connect(await browser.newContext())
  const second = await drive.connect(await browser.newContext())
  const saved = /^Saved to Google Drive at/

  await first.goto('/settings')
  await first.getByRole('radio', { name: /^Google Drive/ }).click()
  await expect(first.getByText('dana@example.com', { exact: true })).toBeVisible()
  await expect(first.getByText(saved)).toBeVisible()

  await first.goto('/new')
  await first.getByRole('button', { name: /^Shopping list/ }).click()
  await first.getByLabel('New item').fill('Tomatoes')
  await first.getByLabel('New item').press('Enter')
  const board = new URL(first.url()).pathname
  await expect.poll(drive.boards).toContain('Tomatoes')

  await second.goto('/settings')
  await second.getByRole('radio', { name: /^Google Drive/ }).click()
  await expect(second.getByText(saved)).toBeVisible()
  await second.goto(board)
  await second.getByLabel('New item').fill('Cucumbers')
  await expect(second.getByRole('button', { name: 'Tomatoes: To do. Change' })).toBeVisible()
  await second.getByLabel('New item').press('Enter')
  // An edit goes up by itself, a few seconds later.
  await expect.poll(drive.boards).toContain('Cucumbers')
  await second.goto('/settings')
  await second.getByRole('button', { name: 'Sync now' }).click()
  await expect(second.getByText(saved)).toBeVisible()

  await first.goto('/settings')
  await first.getByRole('button', { name: 'Sync now' }).click()
  await expect(first.getByText(saved)).toBeVisible()
  await first.goto(board)
  await expect(first.getByRole('button', { name: 'Cucumbers: To do. Change' })).toBeVisible()

  await first.goto('/settings')
  await first.getByRole('button', { name: 'Sign out' }).click()
  await expect(first.getByRole('radio', { name: /^This device/ })).toBeChecked()
  await first.context().close()
  await second.context().close()
})

test('developer options record a debug log only in debug mode, and run a self-test', async ({ page }) => {
  await page.goto('/settings')
  await page.getByRole('link', { name: /^Developer options/ }).click()
  await expect(page.getByText('Turn on debug mode to start recording.')).toBeVisible()
  await page.getByRole('switch', { name: /^Debug mode/ }).check()
  await page.evaluate(() => console.error(new Error('something broke')))
  await page.getByRole('button', { name: 'Run self-test' }).click()
  await expect(page.getByText(/OK {4}Boards: 0 load/)).toBeVisible()
  await expect(page.getByText(/error something broke/)).toBeVisible()
  await expect(page.getByText(/request GET \/boards 200/)).toBeVisible()
  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(page.getByText('Nothing recorded yet.')).toBeVisible()
})
