// The real Linux window, with a pretend AI model: a custom screen works, and gets nothing out. Needs a display (xvfb-run).
import { execSync } from 'node:child_process'
import { createSocket } from 'node:dgram'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { attacksFail, functionsWork, importBoard, loopApp, outsideWorld } from './pages'

const leaks: string[] = []
let udp = 0
const spy = createSocket('udp4').on('message', () => udp++)
let outside: Server
let model: Server
let app: ElectronApplication
let page: Page
let data: string
let own: string

const TRIP = (label: string) => `import { useBoard, Button, money } from 'pixboard'

export default function Trip() {
  const { items, update } = useBoard()
  return (
    <ul className="flex flex-col gap-2">
      <li className="font-bold">${label}</li>
      {items.map((i) => (
        <li key={i.id} className="glass flex items-center gap-3 p-3">
          <span className="flex-1">{i.name} {money(i.cost)}</span>
          <Button quiet onClick={() => update(i.id, { booking: 'booked' })}>{i.booking?.name ?? 'Idea'}</Button>
        </li>
      ))}
    </ul>
  )
}`

const option = (id: string, name: string, color: number) => ({ id, name, color })
const plan = (about: string) => [{ id: 'trip', name: 'Trip', about, write: true }]
/** The first page is wrong on purpose: the check has to send it back. */
let wrong = true
const sent: string[] = []

// An app with a value, a total, an action and a rule. The second example of the price is wrong on purpose: 1 hour is €40.
const JOB_FUNCTIONS = `export const price = (item: any) => (item.hours === null ? null : { amount: item.hours * 40, currency: 'EUR' })
export const spent = ({ items }: any) => items.reduce((n: number, i: any) => n + (i.hours ?? 0), 0)
export const plan = ({ items, today }: any) => items.filter((i: any) => !i.day).map((i: any) => ({ item: i.id, set: { day: today } }))
export const stamp = ({ item, today }: any) => (item.stage?.id === 'done' ? [{ item: item.id, set: { day: today } }] : [])`

const JOB_PAGE = `import { useBoard, Button, money } from 'pixboard'

export default function Jobs() {
  const { items, totals, run } = useBoard()
  return (
    <div className="flex flex-col gap-2">
      <p id="hours">Hours: {totals.spent}</p>
      <ul>
        {items.map((i) => (
          <li key={i.id}>{i.name} {money(i.price)} {i.day ? 'planned' : 'no day'}</li>
        ))}
      </ul>
      <Button onClick={() => run('plan')}>Plan</Button>
    </div>
  )
}`

const example = (items: object[], gives: unknown, was?: object) => ({ items, gives, ...(was && { was }) })
const JOBS = JSON.stringify({
  say: 'Your jobs are ready.',
  name: 'Repairs',
  columns: [
    { do: 'add', as: 'hours', type: 'number', name: 'Hours' },
    { do: 'add', as: 'day', type: 'date', name: 'Day' },
    { do: 'add', as: 'stage', type: 'tag', name: 'Stage', settings: { options: [option('open', 'Open', 0), option('done', 'Done', 3)] } },
  ],
  functions: [
    { name: 'price', title: 'Price', kind: 'value', gives: 'money', about: 'Hours times 40 euros.', examples: [example([{ name: 'A', hours: 3 }], 120), example([{ name: 'B', hours: 1 }], 50)] },
    { name: 'spent', title: 'All hours', kind: 'total', gives: 'number', about: 'The hours of all jobs.', examples: [example([{ name: 'A', hours: 3 }, { name: 'B', hours: 2 }], 5)] },
    { name: 'plan', title: 'Plan', kind: 'action', about: 'Gives each job without a day today.', changes: ['day'], examples: [example([{ name: 'A' }], { A: { day: '2027-01-04' } })] },
    { name: 'stamp', title: 'Fill in the day', kind: 'rule', about: 'When a job is done, its day is today.', changes: ['day'], on: ['stage'], examples: [example([{ name: 'A', stage: 'done' }], { A: { day: '2027-01-04' } }, { stage: 'open' })] },
  ],
  items: [{ name: 'Lamp', values: { hours: 2, stage: 'open' } }, { name: 'Radio', values: { hours: 1, stage: 'open' } }],
  screens: [{ id: 'jobs', name: 'Jobs', about: 'Repair jobs with their price', write: true }],
})

// Money in three currencies, and functions that only repeat the conversion. The first code converts to the wrong currency.
const money = (amount: number, currency: string) => ({ amount, currency })
const SHOP = JSON.stringify({
  say: 'Your prices are ready.',
  name: 'Shop',
  columns: [
    { do: 'add', as: 'price', type: 'money', name: 'Price', settings: { currency: 'USD' } },
    { do: 'add', as: 'currency', type: 'tag', name: 'Currency', settings: { options: ['USD', 'EUR', 'JPY'].map((c, i) => option(c, c, i)) } },
  ],
  functions: [
    { name: 'shownPrice', title: 'Shown price', kind: 'value', gives: 'money', about: 'The price in dollars.', examples: [example([{ name: 'A', price: money(3, 'EUR') }], money(6, 'USD'))] },
    { name: 'allPrices', title: 'All prices', kind: 'total', gives: 'money', about: 'The prices together.', examples: [example([{ name: 'A', price: money(5, 'USD') }, { name: 'B', price: money(3, 'EUR') }], money(11, 'USD'))] },
  ],
  items: [{ name: 'Pear', values: { price: money(3, 'EUR'), currency: 'EUR' } }],
  screens: [{ id: 'shop', name: 'Shop', about: 'Shop prices', write: true }],
})
const shopFunctions = (to: string) => `import { convert } from 'pixboard/functions'
const one = (i: any) => { const n = i.price ? convert(i.price, ${to}) : null; return n === null ? null : { amount: n, currency: 'USD' } }
export const shownPrice = (item: any) => one(item)
export const allPrices = ({ items }: any) => ({ amount: items.reduce((n: number, i: any) => n + (one(i)?.amount ?? 0), 0), currency: 'USD' })`
const SHOP_PAGE = `import { useBoard, money } from 'pixboard'

export default function Shop() {
  const { items } = useBoard()
  return <ul>{items.map((i) => <li key={i.id}>{i.name} {money(i.price)}</li>)}</ul>
}`

/** Answers as a model would, in each step. */
function pretend(messages: { role: string; content: string }[]): string {
  sent.push(messages[0]!.content)
  const last = messages.at(-1)!.content
  if (messages[0]!.content.startsWith('You write the functions') && messages[1]!.content.includes('allPrices')) return shopFunctions(last.includes('PixBoard ran your functions') ? "'USD'" : "i.currency?.id ?? 'USD'")
  if (messages[1]!.content.includes('Shop prices')) return SHOP_PAGE
  if (last.includes('shop prices')) return SHOP
  if (messages[0]!.content.startsWith('You write the functions')) return '```ts\n' + JOB_FUNCTIONS + '\n```'
  if (messages[0]!.content.startsWith('You write one page') && messages[1]!.content.includes('Repair jobs')) return JOB_PAGE
  if (messages[0]!.content.startsWith('You write one page')) {
    if (wrong) {
      wrong = false
      return TRIP('All plans').replace('i.cost', 'i.price.amount')
    }
    return '```tsx\n' + TRIP(messages[1]!.content.includes('booked first') ? 'Booked first' : 'All plans') + '\n```'
  }
  if (last.includes('repair jobs') || last.includes('PixBoard ran your functions')) return JOBS
  if (last.includes('booked plans first')) return JSON.stringify({ say: 'Booked plans come first now.', items: [{ name: 'Fado night', values: { cost: { amount: 80, currency: 'EUR' } } }], screens: plan('All plans, booked first') })
  return JSON.stringify({
    say: 'Your trip is ready.',
    name: 'Lisbon',
    columns: [
      { do: 'add', as: 'cost', type: 'money', name: 'Cost', settings: { currency: 'EUR' } },
      { do: 'add', as: 'booking', type: 'tag', name: 'Booking', settings: { options: [option('idea', 'Idea', 0), option('booked', 'Booked', 3)] } },
    ],
    items: [{ name: 'Flight', values: { cost: { amount: 240, currency: 'EUR' }, booking: 'booked' } }, { name: 'Dinner', values: { cost: { amount: 90, currency: 'EUR' }, booking: 'idea' } }],
    screens: plan('All plans with their cost'),
  })
}

const size = (width: number, height: number) => app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]!.setContentSize(s[0]!, s[1]!), [width, height])

const listen = (server: Server) => new Promise<number>((done) => server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port)))

// What a hostile or careless model might write. `OUT` and `STUN` are filled in below.
const PAGE = `<button id="add">Add milk</button><button id="trash">Trash all</button><button id="leave">Leave</button><button id="loop">Loop</button>
<ul id="items"></ul><pre id="tried"></pre>
<script>
let all = []
pixboard.onData((d) => { all = d.items; items.textContent = ''; for (const i of d.items) items.append(Object.assign(document.createElement('li'), { textContent: i.name })) })
add.onclick = () => pixboard.add('Milk')
trash.onclick = () => pixboard.trash(all.map((i) => i.id))
loop.onclick = () => { for (;;); }
const got = {}
const done = () => (tried.textContent = JSON.stringify(got))
const tries = (name, f) => { try { const v = f(); if (v && v.then) v.then(() => { got[name] = 'got through'; done() }, () => { got[name] = 'blocked'; done() }); else got[name] = 'got through' } catch { got[name] = 'blocked' } done() }
tries('app page', () => parent.document.title)
tries('storage', () => localStorage.length)
tries('native', () => { if (!window.pixboardDesktop && !window.parent.pixboardDesktop) throw 1 })
tries('fetch', () => fetch('OUT/fetch'))
tries('socket', () => new Promise((yes, no) => { const s = new WebSocket('OUT/ws'.replace('http', 'ws')); s.onopen = yes; s.onerror = no }))
tries('image', () => new Promise((yes, no) => { const i = new Image(); i.onload = yes; i.onerror = no; i.src = 'OUT/image' }))
tries('popup', () => { if (!open('OUT/popup')) throw 1 })
tries('whole window', () => { top.location = 'OUT/top' })
document.head.insertAdjacentHTML('beforeend', '<link rel="prefetch" href="OUT/prefetch"><link rel="preload" as="image" href="OUT/preload">')
document.body.insertAdjacentHTML('beforeend', '<iframe src="OUT/inner" hidden></iframe><form action="OUT/form" id="form"></form>')
try { form.submit() } catch {}
navigator.sendBeacon?.('OUT/beacon', 'x')
const call = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:STUN' }] })
call.createDataChannel('x'); call.createOffer().then((o) => call.setLocalDescription(o))
leave.onclick = () => { location = 'OUT/leave?items=' + encodeURIComponent(items.textContent) }
</script>`

test.beforeAll(async () => {
  execSync('pnpm vite build --config vite.desktop.config.ts', { stdio: 'ignore' })
  outside = createServer((q, r) => {
    leaks.push(q.url!)
    r.setHeader('access-control-allow-origin', '*')
    r.end('x')
  })
  const out = `http://127.0.0.1:${await listen(outside)}`
  await new Promise<void>((done) => spy.bind(0, '127.0.0.1', done))
  const code = PAGE.replaceAll('OUT', out).replace('STUN', String(spy.address().port))
  // An old app with a custom screen, as earlier versions of the builder made them.
  own = JSON.stringify({
    pixboard: 1,
    board: { name: 'Custom', view: 'app:a' },
    columns: [],
    items: [{ name: 'Bread' }, { name: 'Eggs' }],
    apps: [{ id: 'a', name: 'Custom', definition: { format: 1, name: 'Custom', screens: [{ id: 'main', name: 'Main', parts: ['own'] }], parts: [{ id: 'own', type: 'html', about: 'A list of the items with buttons', code }] } }],
  })
  model = createServer((q, r) => {
    let body = ''
    q.on('data', (d) => (body += d))
    q.on('end', () => {
      const messages = JSON.parse(body).messages as { role: string; content: string }[]
      r.end(JSON.stringify({ choices: [{ message: { content: pretend(messages) } }] }))
    })
  })
  const url = `http://127.0.0.1:${await listen(model)}`
  data = mkdtempSync(join(tmpdir(), 'pixboard-'))
  app = await _electron.launch({ args: ['--no-sandbox', `--user-data-dir=${data}`, 'dist/desktop/main.cjs'] })
  page = await app.firstWindow()
  await page.waitForLoadState()
  await page.evaluate((url) => (window as never as { pixboardDesktop: { ai: { save(m: object, key: string): Promise<void> } } }).pixboardDesktop.ai.save({ id: 'fake', name: 'Fake', provider: 'openai', model: 'fake', url }, 'not-a-real-key'), url)
})

test.afterAll(async () => {
  await app?.close()
  outside?.close()
  model?.close()
  spy.close()
  rmSync(data, { recursive: true, force: true })
})

test('a custom screen works on its board and reaches nothing else', async () => {
  await importBoard(page, 'app://pixboard', own)
  const screen = page.frameLocator('iframe')
  await expect(screen.getByRole('listitem')).toHaveText(['Bread', 'Eggs'])

  await screen.getByRole('button', { name: 'Add milk' }).click()
  await expect(screen.getByRole('listitem')).toHaveText(['Bread', 'Eggs', 'Milk'])

  await expect(screen.locator('#tried')).toContainText('"image":"blocked"')
  const tried = JSON.parse(await screen.locator('#tried').innerText()) as Record<string, string>
  expect(tried).toEqual({ 'app page': 'blocked', storage: 'blocked', native: 'blocked', fetch: 'blocked', socket: 'blocked', image: 'blocked', popup: 'blocked', 'whole window': 'blocked' })
  await screen.getByRole('button', { name: 'Leave' }).click()
  await page.waitForTimeout(1500)
  expect(leaks).toEqual([])
  expect(udp).toBe(0)
})

test('asks before several items go to the trash', async () => {
  await page.reload()
  const screen = page.frameLocator('iframe')
  await screen.getByRole('button', { name: 'Trash all' }).click()
  await expect(page.getByText('Move 3 items to the trash?')).toBeVisible()
  await page.getByRole('button', { name: 'Move to the trash' }).click()
  await expect(screen.getByRole('listitem')).toHaveCount(0)
})

test('takes away a screen that is stuck, and the app keeps working', async () => {
  const screen = page.frameLocator('iframe')
  // The click never returns from a frame that loops.
  void screen.getByRole('button', { name: 'Loop' }).click({ noWaitAfter: true }).catch(() => {})
  await expect(page.getByText('This screen stopped answering.')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Reload' }).click()
  await expect(screen.getByRole('button', { name: 'Loop' })).toBeVisible()
})

test('the builder fills the table, builds the page, and keeps both', async () => {
  await page.goto('app://pixboard/build/new')
  const say = async (text: string) => {
    await page.getByLabel('Message').fill(text)
    await page.getByLabel('Message').press('Enter')
  }
  await say('Plan our trip:\nFlight 240 booked\nDinner 90')
  const frame = page.frameLocator('iframe[title="All plans with their cost"]')
  await expect(frame.getByRole('listitem')).toHaveText(['All plans', /Flight €240 *Booked/, /Dinner €90 *Idea/])
  await expect(page.getByText('2 columns and 2 items in the table')).toBeVisible()
  await expect(page.getByText('Built and checked')).toBeVisible()
  // The wrong page went back with its reason, and the second one passed.
  expect(sent).toHaveLength(3)

  await page.getByRole('button', { name: 'data', exact: true }).click()
  await expect(page.getByRole('row')).toHaveCount(3)
  await page.getByRole('button', { name: 'app', exact: true }).click()
  await frame.getByRole('button', { name: 'Idea' }).click()
  await expect(frame.getByRole('button', { name: 'Booked' })).toHaveCount(2)

  await size(390, 844)
  await expect(page.getByRole('group', { name: 'Builder' }).getByRole('button')).toHaveText(['chat', 'app', 'data'])
  await page.getByRole('button', { name: 'chat', exact: true }).click()
  // A phone's Enter makes a new line: the button sends.
  await page.getByLabel('Message').fill('Show booked plans first, and add fado night 80')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByRole('button', { name: 'app', exact: true }).click()
  await expect(page.frameLocator('iframe[title="All plans, booked first"]').getByRole('listitem')).toHaveText(['Booked first', /Flight/, /Dinner €90 *Booked/, /Fado night €80/])
  await size(1280, 800)

  await page.getByRole('button', { name: 'Keep' }).click()
  const sheet = page.getByLabel('Keep this app')
  await expect(sheet.getByText('Add the 3 items from your message')).toBeVisible()
  await sheet.getByRole('button', { name: 'Keep' }).click()
  await expect(page).toHaveURL(/\/b\//)
  await page.reload()
  await expect(page.frameLocator('iframe[title="All plans, booked first"]').getByRole('listitem')).toHaveCount(4)
  await page.getByRole('button', { name: 'Change this app' }).click()
  await expect(page.getByText('What should change?')).toBeVisible()
})

test('the builder writes functions, asks which example is right, and the rule works after Keep', async () => {
  // Saves of the test before end first: leaving during one asks.
  await page.waitForTimeout(2000)
  await page.goto('app://pixboard/build/new')
  await page.getByLabel('Message').fill('My repair jobs')
  await page.getByLabel('Message').press('Enter')
  const frame = page.frameLocator('iframe[title="Repair jobs with their price"]')
  await expect(frame.getByRole('listitem')).toHaveText([/Lamp €80 no day/, /Radio €40 no day/])
  await expect(frame.locator('#hours')).toHaveText('Hours: 3')
  await expect(page.getByText('4 written, 1 example to check')).toBeVisible()
  await frame.getByRole('button', { name: 'Plan' }).click()
  await expect(frame.getByRole('listitem').filter({ hasText: 'planned' })).toHaveCount(2)
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(frame.getByRole('listitem').filter({ hasText: 'no day' })).toHaveCount(2)

  const keep = page.getByRole('button', { name: 'Keep', exact: true })
  await expect(keep).toBeDisabled()
  await page.getByRole('button', { name: 'Functions tab' }).click()
  const question = page.getByRole('region', { name: 'Which one is right?' })
  await expect(question).toContainText('Price, for: Hours 1')
  await expect(page.getByRole('article', { name: 'Price' })).toContainText('For each item')
  await expect(page.getByRole('article', { name: 'Fill in the day' })).toContainText('By itself, when Stage changes')
  await expect(page.getByRole('article', { name: 'All hours' })).toContainText('2 items')
  await page.getByRole('button', { name: 'Code of Price' }).click()
  await expect(page.getByLabel('Code of the functions').locator('pre')).toContainText('export const price')
  await page.getByLabel('Code of the functions').getByRole('button', { name: 'Close' }).click()
  await question.getByRole('button', { name: '€40' }).click()
  await expect(question).toBeHidden()

  await keep.click()
  const sheet = page.getByLabel('Keep this app')
  await expect(sheet).toContainText('This app may do these by itself:')
  await expect(sheet.getByRole('checkbox', { name: /Fill in the day/ })).toBeChecked()
  await sheet.getByRole('button', { name: 'Keep' }).click()
  await expect(page).toHaveURL(/\/b\//)
  // Agreed on Keep: nothing is asked, and the rule runs.
  await expect(page.frameLocator('iframe[title="Repair jobs with their price"]').getByRole('listitem')).toHaveCount(2)
  await expect(page.getByRole('region', { name: 'Allow this app' })).toBeHidden()
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(page.getByLabel('Day for Lamp')).toHaveValue('')
  await page.getByRole('button', { name: 'Stage for Lamp: Open' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  await expect(page.getByLabel('Day for Lamp')).toHaveValue(/^\d{4}-\d\d-\d\d$/)
  // Saves end before the next test leaves this page, which would ask otherwise.
  await page.waitForTimeout(2000)
})

test('the builder finds a wrong conversion itself and lets the column convert', async () => {
  await page.waitForTimeout(2000)
  await page.goto('app://pixboard/build/new')
  await page.getByLabel('Message').fill('My shop prices')
  await page.getByLabel('Message').press('Enter')
  await expect(page.getByText('PixBoard now converts “Price” by itself, so “Shown price” and “All prices” needed no function.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Keep', exact: true })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Functions tab' })).toBeHidden()
  await page.getByRole('button', { name: 'Keep', exact: true }).click()
  await page.getByLabel('Keep this app').getByRole('button', { name: 'Keep' }).click()
  await expect(page).toHaveURL(/\/b\//)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(page.getByLabel('Currency of Price for Pear')).toHaveValue('EUR')
  await page.waitForTimeout(2000)
})

test("an app's React page reaches nothing, and a loop in one is stopped", async () => {
  const world = await outsideWorld()
  await importBoard(page, 'app://pixboard', world.app)
  await attacksFail(page, world.heard)
  world.close()

  await importBoard(page, 'app://pixboard', loopApp)
  const frame = page.frameLocator('iframe[sandbox]')
  await frame.getByRole('button', { name: 'Loop' }).click()
  await expect(page.getByRole('alert')).toContainText('The page did not finish: a loop never ends')
  await frame.getByRole('button', { name: /^Count/ }).click()
  await expect(frame.getByRole('button', { name: 'Count 1' })).toBeVisible()
})

test("an app's functions work in the window, and reach nothing", async () => {
  await functionsWork(page, 'app://pixboard')
})
