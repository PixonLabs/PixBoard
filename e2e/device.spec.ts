import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, test, type BrowserContext } from '@playwright/test'
import { attacksFail, functionsWork, importBoard, listApp, loopApp, moneyApp, outsideWorld, pickerApp } from './pages'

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
  await page.getByRole('link', { name: /^Version/ }).click()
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
  await page.goto('/settings/version')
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
  const files: { id: string; name: string; body: Buffer }[] = []
  // Ids are never used again, also after a delete.
  let count = 0
  const boards = () => {
    const file = files.find((f) => f.name === 'pixboard.json.gz')
    return file?.body.length ? gunzipSync(file.body).toString() : ''
  }
  async function connect(context: BrowserContext) {
    await context.addInitScript(() => {
      // Stands in for the window's model store, which keeps the keys.
      const models = (): { id: string; key: string }[] => JSON.parse(localStorage.getItem('stand-in-models') ?? '[]')
      const keep = (list: object[]) => localStorage.setItem('stand-in-models', JSON.stringify(list))
      Object.assign(window, {
        pixboardDesktop: {
          onProgress: () => {},
          windowButtons: () => {},
          ai: {
            list: async () => models().map(({ key: _, ...model }) => model),
            save: async (model: { id: string }, key: string) => keep([...models(), { ...model, key }]),
            export: async () => models(),
            replace: async (list: object[]) => keep(list),
          },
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
      if (request.method() === 'DELETE') {
        files.splice(files.indexOf(file!), 1)
        return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })
      }
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'DELETE, PATCH', 'access-control-allow-headers': '*' } })
      if (request.method() === 'PATCH') {
        file!.body = request.postDataBuffer()!
        return answer({})
      }
      if (request.method() === 'POST') {
        const made = { id: `file-${++count}`, name: (request.postDataJSON() as { name: string }).name, body: Buffer.alloc(0) }
        files.push(made)
        return answer({ id: made.id })
      }
      if (searchParams.get('alt') === 'media') return route.fulfill({ body: file!.body, headers: { 'access-control-allow-origin': '*' } })
      return answer({ files: files.filter((f) => searchParams.get('q') === `name='${f.name}'`).map(({ id }) => ({ id })) })
    })
    return context.newPage()
  }
  /** A copy no PixBoard can read. */
  const spoil = () => {
    files.find((f) => f.name === 'pixboard.json.gz')!.body = Buffer.from('not a saved copy')
  }
  return { boards, connect, spoil }
}

test('keeps the boards in Google Drive, the same on two devices', async ({ browser }) => {
  test.setTimeout(180_000)
  const drive = pretendDrive()
  const first = await drive.connect(await browser.newContext())
  const second = await drive.connect(await browser.newContext())
  const saved = /^Saved to Google Drive at/

  await first.goto('/settings/boards')
  await first.getByRole('radio', { name: /^Google Drive/ }).click()
  await expect(first.getByText('dana@example.com', { exact: true })).toBeVisible()
  await expect(first.getByText(saved)).toBeVisible()

  await first.goto('/settings/models')
  const form = first.getByRole('form', { name: 'Add a model' })
  await form.getByLabel(/^Name/).fill('From the first')
  await form.getByLabel(/^Model/).fill('some-model')
  await form.getByLabel('API key').fill('not-a-real-key')
  await form.getByRole('button', { name: 'Add model' }).click()

  await first.goto('/new')
  await first.getByRole('button', { name: /^Shopping list/ }).click()
  await first.getByLabel('New item').fill('Tomatoes')
  await first.getByLabel('New item').press('Enter')
  const board = new URL(first.url()).pathname
  await expect.poll(drive.boards).toContain('Tomatoes')

  await second.goto('/settings/boards')
  await second.getByRole('radio', { name: /^Google Drive/ }).click()
  await expect(second.getByText(saved)).toBeVisible()
  // The model, with its key, came along.
  await second.goto('/settings/models')
  await expect(second.getByText('From the first')).toBeVisible()
  expect(await second.evaluate(() => localStorage.getItem('stand-in-models'))).toContain('not-a-real-key')
  await second.goto(board)
  await second.getByLabel('New item').fill('Cucumbers')
  await expect(second.getByRole('button', { name: 'Tomatoes: To do. Change' })).toBeVisible()
  await second.getByLabel('New item').press('Enter')
  // An edit goes up by itself, a few seconds later.
  await expect.poll(drive.boards).toContain('Cucumbers')
  await second.goto('/settings/boards')
  await second.getByRole('button', { name: 'Sync now' }).click()
  await expect(second.getByText(saved)).toBeVisible()

  await first.goto('/settings/boards')
  await first.getByRole('button', { name: 'Sync now' }).click()
  await expect(first.getByText(saved)).toBeVisible()
  await first.goto(board)
  await expect(first.getByRole('button', { name: 'Cucumbers: To do. Change' })).toBeVisible()

  await first.goto('/settings/boards')
  // An unreadable copy stays until the person asks twice.
  drive.spoil()
  await first.getByRole('button', { name: 'Sync now' }).click()
  await expect(first.getByText(/can't be read/)).toBeVisible()
  if (process.env.SHOTS) await first.screenshot({ path: `${process.env.SHOTS}/broken.png` })
  await first.getByRole('button', { name: 'Delete it and save again' }).click()
  await first.getByRole('button', { name: 'Press again to delete' }).click()
  await expect(first.getByText(saved)).toBeVisible()
  expect(drive.boards()).toContain('Cucumbers')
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

test('a rating is remembered for the next app, until it is forgotten', async ({ page }) => {
  // Stands in for the desktop window and the AI service.
  await page.addInitScript(() => {
    const content = JSON.stringify({ say: 'Made it.' })
    const sent: string[] = []
    Object.assign(window, {
      sent,
      pixboardDesktop: {
        onProgress: () => {},
        windowButtons: () => {},
        check: async () => null,
        ai: {
          list: async () => [{ id: 'm', name: 'Stand-in', provider: 'openai', model: 'stand-in', url: 'https://x' }],
          post: async (_: string, __: string, body: string) => {
            sent.push(body)
            return { status: 200, text: JSON.stringify({ choices: [{ message: { content } }] }) }
          },
        },
      },
    })
  })
  const say = async (text: string) => {
    await page.getByLabel('Message').fill(text)
    await page.getByRole('button', { name: 'Send', exact: true }).click()
  }
  const request = () => page.evaluate(() => (window as unknown as { sent: string[] }).sent.at(-1))

  await page.goto('/build/new')
  await say('a shopping list')
  await page.getByRole('button', { name: 'Not right' }).click()
  await page.getByLabel('Message').fill('prices beside every item')
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(page.getByText('Remembered for your next apps.')).toBeVisible()
  await expect(page.getByText('Made it.')).toHaveCount(2)
  expect(await request()).not.toContain('<ratings>')

  await page.getByRole('button', { name: 'Discard' }).click()
  await page.goto('/build/new')
  await say('a study planner')
  await expect(page.getByText('Made it.')).toBeVisible()
  expect(await request()).toContain('prices beside every item')

  await page.goto('/settings/memory')
  await expect(page.getByText('You wanted: prices beside every item')).toBeVisible()
  await page.getByRole('button', { name: /^Forget the rating/ }).click()
  await expect(page.getByText('Nothing yet. Rate an answer')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('You wanted: prices beside every item')).toBeVisible()
  await page.getByRole('button', { name: /^Forget the rating/ }).click()
  await page.reload()
  await expect(page.getByText('Nothing yet. Rate an answer')).toBeVisible()
})

test('imports a model list after showing what changes, and exports it again', async ({ page }) => {
  await page.addInitScript(() => {
    let models: { id: string; key: string }[] = []
    Object.assign(window, {
      pixboardDesktop: {
        onProgress: () => {},
        windowButtons: () => {},
        ai: {
          list: async () => models.map(({ key: _, ...model }) => model),
          export: async () => models,
          replace: async (next: typeof models) => void (models = next),
        },
      },
    })
  })
  await page.goto('/settings/models')
  const pick = async (text: string) => {
    await page.getByRole('button', { name: 'Import…' }).click()
    await page.getByLabel('Model list file').setInputFiles({ name: 'models.md', mimeType: 'text/markdown', buffer: Buffer.from(text) })
  }
  await pick('nothing here')
  await expect(page.getByRole('alert')).toContainText('Nothing was changed.')
  await page.getByRole('button', { name: 'Close' }).click()

  const providers = [
    { id: 'gemini', name: 'Gemini', apiKey: 'not-a-real-key', baseUrl: '', keyUrl: '', models: [{ id: 'gemini-3.8-flash' }] },
    { id: 'groq', name: 'Groq', apiKey: '', baseUrl: 'https://api.groq.com/openai/v1', keyUrl: '', models: [{ id: 'some-model' }] },
  ]
  await pick(`\`\`\`json\n${JSON.stringify({ version: 1, providers })}\n\`\`\``)
  await expect(page.getByText('Added (2)')).toBeVisible()
  await expect(page.getByText('Groq (no API key)')).toBeVisible()
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(page.getByText('Imported: 2 added, 0 updated.')).toBeVisible()
  await expect(page.getByText('Vision', { exact: true })).toHaveCount(2)

  await page.getByRole('button', { name: 'Export…' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save file…' }).click()
  const saved = await download
  expect(saved.suggestedFilename()).toBe('pixboard-ai-models.md')
  expect(readFileSync(await saved.path(), 'utf8')).toContain('"apiKey": "not-a-real-key"')
})

test('an app made of pages shows the board, adds and changes items, and remembers', async ({ page }) => {
  await importBoard(page, '', listApp)
  const frame = page.frameLocator('iframe[sandbox]')
  await expect(frame.getByRole('listitem')).toHaveText([/Flight €240 Idea/, /Dinner +Idea/])
  await frame.getByRole('button', { name: 'Book Flight' }).click()
  await expect(frame.getByRole('listitem').first()).toHaveText(/Flight €240 Booked/)
  await frame.getByRole('button', { name: 'Add plan' }).click()
  await expect(frame.getByRole('listitem')).toHaveText([/Flight/, /Dinner/, /Fado night €40 Idea/])
  await frame.getByRole('button', { name: 'Submit plan' }).click()
  await frame.getByLabel('Add an item').fill('Tram')
  await frame.getByLabel('Add an item').press('Enter')
  await expect(frame.getByRole('listitem')).toHaveText([/Flight/, /Dinner/, /Fado night/, /Surf lesson/, /Tram/])
  // The database writes on the device after the screen has changed.
  await page.waitForTimeout(2000)
  await page.reload()
  await expect(frame.getByRole('listitem')).toHaveCount(5)
  await expect(frame.locator('#taps')).toHaveText('Taps: 1')

  // As after an opening that froze the app: it asks before doing that again.
  // Set away from the app: a reload alone is not a freeze, and takes the flag down.
  const app = page.url()
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem(`opening:${Object.keys(localStorage).find((k) => k.startsWith('page:'))!.slice(5)}`, '1'))
  await page.goto(app)
  await expect(page.getByText('This app did not open properly last time.')).toBeVisible()
  await page.getByRole('button', { name: 'Open anyway' }).click()
  await expect(frame.getByRole('listitem')).toHaveCount(5)
})

test('functions work out values, change items, run rules by permission and reach nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await functionsWork(page, '')
})

test('money converts in totals, with the converter a page asked for', async ({ page }) => {
  let read = 0
  page.on('request', (r) => r.url().startsWith('https://open.er-api.com/') && read++)
  await page.route('https://open.er-api.com/**', (r) => r.fulfill({ json: { result: 'success', time_last_update_unix: 1798329600, rates: { USD: 1, ILS: 3.7, EUR: 0.9, GBP: 0.8 } }, headers: { 'access-control-allow-origin': '*' } }))
  // An app with prices that does not convert loads no rates.
  await importBoard(page, '', listApp)
  await expect(page.frameLocator('iframe[sandbox]').getByRole('listitem').first()).toBeVisible()
  await page.waitForTimeout(2000)
  expect(read).toBe(0)
  await importBoard(page, '', moneyApp())
  const frame = page.frameLocator('iframe[sandbox="allow-scripts allow-forms"]')
  await expect(frame.getByText('$150', { exact: true })).toBeVisible()
  // The function converts too: 150 dollars at 0.9.
  await expect(frame.getByText('Euros: 135')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Rates By Exchange Rate API' })).toBeVisible()
  await frame.getByRole('button', { name: 'Currency: USD' }).click()
  await frame.getByRole('button', { name: 'ILS', exact: true }).click()
  await expect(frame.getByRole('button', { name: 'Currency: ILS' })).toBeVisible()
  await expect(frame.getByLabel('1 ILS in USD')).toHaveValue('0.27027')
  await frame.getByRole('button', { name: 'Custom' }).click()
  await frame.getByLabel('1 ILS in USD').fill('0.5')
  await frame.getByLabel('1 ILS in USD').press('Enter')
  // 370 shekels, and 50 dollars at 2 shekels each.
  await expect(frame.getByText('₪470', { exact: true })).toBeVisible()
})

test('Show and hide holds the converter and the option colors a page asked for', async ({ page }) => {
  await page.route('https://open.er-api.com/**', (r) => r.fulfill({ json: { result: 'success', time_last_update_unix: 1798329600, rates: { USD: 1, ILS: 3.7 } }, headers: { 'access-control-allow-origin': '*' } }))
  await importBoard(page, '', pickerApp())
  const frame = page.frameLocator('iframe[sandbox]')
  await frame.getByRole('button', { name: 'Show and hide' }).click()
  await frame.getByRole('button', { name: 'ILS', exact: true }).click()
  await expect(frame.getByLabel('1 ILS in USD')).toHaveValue('0.27027')
  await frame.getByRole('button', { name: 'Color of Booked' }).click()
  await frame.getByRole('button', { name: 'Aqua' }).click()
  await frame.getByRole('button', { name: 'Color of Booked' }).click()
  await expect(frame.getByRole('button', { name: 'Aqua' })).toHaveAttribute('aria-pressed', 'true')
  // Kept by the board, not just the page.
  await page.waitForTimeout(2000)
  await page.reload()
  await expect(frame.getByRole('heading', { name: /^Booked/ })).toHaveClass(/bg-tag-15/)
})

test('a page reaches nothing outside its frame', async ({ page }) => {
  const world = await outsideWorld()
  await importBoard(page, '', world.app)
  await attacksFail(page, world.heard)
  world.close()
})

test('a page that never ends is stopped, and the app keeps working', async ({ page }) => {
  await importBoard(page, '', loopApp)
  const frame = page.frameLocator('iframe[sandbox]')
  for (const button of ['Loop', 'Promises']) {
    await frame.getByRole('button', { name: button }).click()
    await expect(page.getByRole('alert')).toHaveText('The page did not finish: a loop never ends')
    await frame.getByRole('button', { name: /^Count/ }).click()
    await expect(frame.getByRole('button', { name: 'Count 1' })).toBeVisible()
    await page.reload()
  }
})

test('Fix it without an AI model says why it needs one, and keeps the message', async ({ page }) => {
  await page.addInitScript(() => {
    const models: object[] = []
    Object.assign(window, {
      pixboardDesktop: { onProgress: () => {}, windowButtons: () => {}, check: async () => null, ai: { list: async () => [...models], save: async (m: object) => void models.push(m) } },
    })
  })
  await importBoard(page, '', loopApp)
  await page.frameLocator('iframe[sandbox]').getByRole('button', { name: 'Loop' }).click()
  await page.getByRole('button', { name: 'Fix it' }).click()
  await expect(page.getByText('This needs an AI model.')).toBeInViewport()
  await page.getByLabel(/^Model \(/).fill('stand-in')
  await page.getByLabel('API key').fill('not-a-real-key')
  await page.getByRole('button', { name: 'Add model' }).click()
  await expect(page.getByLabel('Message')).toHaveValue(/^The page has an error: .*Fix it\.$/)
})

test('an address is read only after the person allows it, then kept for the app on the board', async ({ page }) => {
  // Stands in for the desktop window, the AI service and the internet.
  await page.addInitScript(() => {
    const FUNCTIONS = `export const price = (item: any, { sources }: any) => (item.hours === null || !sources.rates ? null : { amount: item.hours * sources.rates.hour, currency: 'EUR' })`
    const PAGE = `import { useBoard, money } from 'pixboard'
export default function Jobs() {
  const { items } = useBoard()
  return <ul>{items.map((i) => <li key={i.id}>{i.name} {money(i.price) || 'no price'}</li>)}</ul>
}`
    const DATA = JSON.stringify({
      say: 'Done.',
      name: 'Rates',
      columns: [{ do: 'add', as: 'hours', type: 'number', name: 'Hours' }],
      functions: [{ name: 'price', title: 'Price', kind: 'value', gives: 'money', about: 'Hours times the hourly rate.', examples: [{ items: [{ name: 'A' }], gives: null }] }],
      sources: [{ as: 'rates', about: 'The hourly rate', url: 'https://example.com/rates.json', every: 'day' }],
      items: [{ name: 'Lamp', values: { hours: 2 } }],
      screens: [{ id: 'jobs', name: 'Jobs', about: 'Jobs with prices', write: true }],
    })
    const reads: string[] = []
    Object.assign(window, {
      reads,
      pixboardDesktop: {
        onProgress: () => {},
        windowButtons: () => {},
        check: async () => null,
        readSource: async (url: string) => {
          reads.push(url)
          return '{"hour":50}'
        },
        ai: {
          list: async () => [{ id: 'm', name: 'Stand-in', provider: 'openai', model: 'stand-in', url: 'https://x' }],
          post: async (_: string, __: string, body: string) => {
            const system = (JSON.parse(body) as { messages: { content: string }[] }).messages[0]!.content
            const content = system.startsWith('You write the functions') ? FUNCTIONS : system.startsWith('You write one page') ? PAGE : DATA
            return { status: 200, text: JSON.stringify({ choices: [{ message: { content } }] }) }
          },
        },
      },
    })
  })
  const reads = () => page.evaluate(() => (window as unknown as { reads: string[] }).reads)
  const say = async () => {
    await page.getByLabel('Message').fill('Price my jobs by the hourly rate')
    await page.getByRole('button', { name: 'Send', exact: true }).click()
  }
  const question = page.getByRole('region', { name: 'Allow reading from the internet' })

  await page.goto('/build/new')
  await say()
  await expect(question).toContainText('example.com/rates.json')
  await question.getByRole('button', { name: "Don't allow" }).click()
  await expect(page.getByText('Without that address this can’t be made. Nothing changed.')).toBeVisible()
  expect(await reads()).toEqual([])

  await say()
  await question.getByRole('button', { name: 'Allow', exact: true }).click()
  await expect(page.getByText('1 written, 1 example right')).toBeVisible()
  await page.getByRole('button', { name: 'app', exact: true }).click()
  const frame = page.frameLocator('iframe[title="Jobs with prices"]')
  await expect(frame.getByRole('listitem')).toHaveText(['Lamp €100'])
  await page.getByRole('button', { name: 'functions', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Addresses' })).toContainText('The hourly rate, once a day')

  await page.getByRole('button', { name: 'Keep', exact: true }).click()
  const sheet = page.getByLabel('Keep this app')
  await expect(sheet.getByRole('checkbox', { name: /The hourly rate: reads/ })).toBeChecked()
  await sheet.getByRole('button', { name: 'Keep' }).click()
  await expect(page).toHaveURL(/\/b\//)
  await expect(frame.getByRole('listitem')).toHaveText(['Lamp €100'])
  await expect(page.getByRole('region', { name: 'Allow this app' })).toBeHidden()
  // Kept on the device: the board did not ask the address again.
  expect(await reads()).toEqual(['https://example.com/rates.json'])

  // Taken back, the function gets nothing.
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('allowed:')).forEach((k) => localStorage.removeItem(k)))
  await page.waitForTimeout(2000)
  await page.reload()
  await expect(frame.getByRole('listitem')).toHaveText(['Lamp no price'])
  await page.getByRole('region', { name: 'Allow this app' }).getByRole('button', { name: 'Allow', exact: true }).click()
  await expect(frame.getByRole('listitem')).toHaveText(['Lamp €100'])
})
