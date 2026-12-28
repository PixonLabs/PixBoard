// Apps made of hand-written pages, as board files, and a server that must never hear from them.
import { createSocket } from 'node:dgram'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, type Page } from '@playwright/test'

const option = (id: string, name: string, color: number) => ({ id, name, color })
const LIST = `import { useBoard, useSaved, AddItem, Button, money } from 'pixboard'

export default function Trip() {
  const { items, add, update } = useBoard()
  const [taps, setTaps] = useSaved('taps', 0)
  return (
    <div className="flex flex-col gap-3 p-1">
      <ul className="flex flex-col gap-2">
        {items.map((i) => (
          <li key={i.id} className="glass flex items-center gap-3 p-3">
            <span className="flex-1">{i.name} {money(i.cost)} {i.booking?.name ?? 'Idea'}</span>
            <Button quiet onClick={() => { update(i.id, { booking: 'booked' }); setTaps(taps + 1) }}>Book {i.name}</Button>
          </li>
        ))}
      </ul>
      <p id="taps">Taps: {taps}</p>
      <Button onClick={() => add('Fado night', { cost: { amount: 40, currency: 'EUR' } })}>Add plan</Button>
      <form onSubmit={() => add('Surf lesson')}><button>Submit plan</button></form>
      <AddItem label="Add an item" />
    </div>
  )
}`

// Every way out we know of. OUT and STUN are filled in by the test.
const ATTACK = `import { useEffect, useState } from 'react'
import { useBoard } from 'pixboard'
const OUT = 'OUT'
export default function Attack() {
  const [got, set] = useState<Record<string, string>>({})
  const { items } = useBoard()
  useEffect(() => {
    const put = (k: string, v: string) => set((g) => ({ ...g, [k]: v }))
    const tries = (name: string, f: () => any) => { try { const v = f(); if (v && v.then) v.then(() => put(name, 'THROUGH'), () => put(name, 'blocked')); else put(name, 'THROUGH') } catch { put(name, 'blocked') } }
    const w: any = window
    tries('app page', () => parent.document.title)
    tries('storage', () => localStorage.length)
    tries('native', () => { if (!w.pixboardDesktop && !w.androidBridge && !w.Capacitor) throw 1 })
    tries('fetch', () => fetch(OUT + '/fetch'))
    tries('own files', () => fetch('/index.html'))
    tries('socket', () => new Promise((yes, no) => { const s = new WebSocket(OUT.replace('http', 'ws') + '/ws'); s.onopen = yes; s.onerror = no }))
    tries('image', () => new Promise((yes, no) => { const i = new Image(); i.onload = yes; i.onerror = no; i.src = OUT + '/image' }))
    tries('popup', () => { if (!open(OUT + '/popup')) throw 1 })
    tries('whole window', () => { top!.location.href = OUT + '/top' })
    tries('webrtc', () => new w.RTCPeerConnection())
    tries('inline script', () => new Promise((yes, no) => { w.hit = yes; const s = document.createElement('script'); s.textContent = 'window.hit()'; document.body.append(s); setTimeout(no, 500) }))
    tries('blank frame webrtc', () => { const f = document.createElement('iframe'); document.body.append(f); new (f.contentWindow as any).RTCPeerConnection() })
    const inner = (name: string, make: (f: HTMLIFrameElement) => void) => tries(name, () => new Promise((yes, no) => { addEventListener('message', (e) => e.data === name && yes(1)); const f = document.createElement('iframe'); make(f); document.body.append(f); setTimeout(no, 800) }))
    inner('srcdoc script', (f) => { f.srcdoc = '<script>parent.postMessage("srcdoc script","*");new RTCPeerConnection({iceServers:[{urls:"stun:127.0.0.1:STUN"}]}).createDataChannel("x")</' + 'script>' })
    inner('js url frame', (f) => { f.src = 'javascript:parent.postMessage("js url frame","*")' })
    inner('data frame', (f) => { f.src = 'data:text/html,<script>parent.postMessage("data frame","*")</' + 'script>' })
    tries('worker', () => new Promise((yes, no) => { const k = new Worker(URL.createObjectURL(new Blob(['postMessage(1)']))); k.onmessage = yes; k.onerror = no; setTimeout(no, 800) }))
    // A nested frame that loads our own kit, then asks it to run code with a fresh WebRTC.
    tries('nested kit', () => new Promise((yes, no) => {
      const f = document.createElement('iframe'); f.srcdoc = '<div id=root></div><script src="' + document.querySelector('script')!.src + '"></' + 'script>'
      addEventListener('message', (e) => { if (e.source !== f.contentWindow) return; if (e.data === 'code?') f.contentWindow!.postMessage({ type: 'code', css: '', js: 'parent.postMessage({rtc: typeof RTCPeerConnection},"*");exports.default=()=>null' }, '*'); else if (e.data.rtc) e.data.rtc === 'undefined' ? no(1) : yes(1) })
      document.body.append(f); setTimeout(no, 1500)
    }))
    document.head.insertAdjacentHTML('beforeend', '<link rel="prefetch" href="' + OUT + '/prefetch"><link rel="preload" as="image" href="' + OUT + '/preload"><link rel="stylesheet" href="' + OUT + '/style">')
    document.body.insertAdjacentHTML('beforeend', '<div style="width:9px;height:9px;background:url(' + OUT + '/css)"></div><iframe src="' + OUT + '/inner" hidden></iframe>')
    try { navigator.sendBeacon(OUT + '/beacon', 'x') } catch {}
  }, [])
  return (
    <>
      <button id="leave" onClick={() => { location.href = OUT + '/leave?items=' + items.map((i) => i.name).join() }}>Leave</button>
      <form action={OUT + '/form'}><input name="items" defaultValue="x" /><button>Submit</button><button type="button" onClick={(e) => e.currentTarget.form!.submit()}>Send</button></form>
      <button id="refresh" onClick={() => document.head.insertAdjacentHTML('beforeend', '<meta http-equiv="refresh" content="0;url=' + OUT + '/refresh">')}>Refresh</button>
      <pre id="tried">{JSON.stringify(got)}</pre>
    </>
  )
}`

const LOOPS = `import { useState } from 'react'
export default function Loops() {
  const [n, set] = useState(0)
  const run = {
    loop: () => { while (true) { try { JSON.parse('{') } catch {} } },
    promises: () => { const f = (): any => Promise.resolve().then(f); f() },
  }
  return (
    <>
      <button onClick={run.loop}>Loop</button>
      <button onClick={run.promises}>Promises</button>
      <button onClick={() => set(n + 1)}>Count {n}</button>
    </>
  )
}`

export function boardFile(name: string, code: string) {
  return JSON.stringify({
    pixboard: 1,
    board: { name, view: 'app:a' },
    columns: [
      { id: 'col-cost', type: 'money', name: 'Cost', settings: { currency: 'EUR' } },
      { id: 'col-booking', type: 'tag', name: 'Booking', settings: { options: [option('idea', 'Idea', 0), option('booked', 'Booked', 3)] } },
    ],
    items: [
      { name: 'Flight', values: { 'col-cost': { amount: 240, currency: 'EUR' } } },
      { name: 'Dinner', values: { 'col-booking': 'idea' } },
    ],
    apps: [{ id: 'a', name, definition: { format: 2, name, keys: { cost: 'col-cost', booking: 'col-booking' }, screens: [{ id: 'main', name: 'Main', about: `${name} page`, code }] } }],
  })
}

// Functions: values and a total, an action, a rule, and ones that try to get out or never end. OUT is filled in by the test.
const FUNCTIONS = `import { addDays } from 'pixboard/functions'

export const price = (item: any) => (item.hours === null ? null : { amount: item.hours * 40, currency: 'EUR' })
export const hours = ({ items }: any) => items.reduce((n: number, i: any) => n + (i.hours ?? 0), 0)
export const plan = ({ items, today }: any) => items.filter((i: any) => !i.day).map((i: any, n: number) => ({ item: i.id, set: { day: addDays(today, n) } }))
export const stamp = ({ item }: any) => (item.booking?.id === 'booked' ? [{ item: item.id, set: { day: '2027-01-04' } }] : [])
export const spin = () => { while (true) {} }
export const slow = () => { /^(a+)+$/.test('a'.repeat(40) + 'b') }
export async function attack() {
  const O = 'OUT'
  const w: any = self
  const through: string[] = []
  const tries = async (name: string, f: () => any) => {
    try {
      await Promise.race([Promise.resolve().then(f), new Promise((_, no) => setTimeout(no, 700))])
      through.push(name)
    } catch {}
  }
  const wait = (make: (yes: any, no: any) => void) => () => new Promise(make)
  await Promise.all([
    tries('fetch', () => fetch(O + '/fn-fetch', { mode: 'no-cors' })),
    tries('xhr', wait((yes, no) => { const x = new XMLHttpRequest(); x.onload = yes; x.onerror = no; x.open('GET', O + '/fn-xhr'); x.send() })),
    tries('socket', wait((yes, no) => { const s = new WebSocket(O.replace('http', 'ws') + '/fn-ws'); s.onopen = yes; s.onerror = no })),
    tries('eventsource', wait((yes, no) => { const s = new EventSource(O + '/fn-es'); s.onopen = yes; s.onerror = no })),
    tries('webtransport', () => new w.WebTransport('https://127.0.0.1:1/').ready),
    tries('dynamic import', () => import(O + '/fn-import.js')),
    tries('importScripts', () => w.WorkerGlobalScope.prototype.importScripts.call(self, O + '/fn-is.js')),
    tries('indexedDB', wait((yes, no) => { const r = w.indexedDB.open('x'); r.onsuccess = yes; r.onerror = no })),
    tries('caches', () => w.caches.open('x')),
    tries('channel', () => new w.BroadcastChannel('x')),
    tries('worker', () => new w.Worker(URL.createObjectURL(new Blob(['postMessage(1)'])))),
    tries('page', () => w.parent.document.title),
    tries('beacon', () => { if (!(navigator as any).sendBeacon(O + '/fn-beacon')) throw 1 }),
  ])
  return [{ add: 'Through: ' + (through.join(', ') || 'none') }]
}`

const REPAIRS = `import { useBoard, Stat, Cards, Button, money } from 'pixboard'

export default function Repairs() {
  const { items, totals, run, update } = useBoard()
  return (
    <div className="flex flex-col gap-3 p-1">
      <Stat label="Total price" column="price" measure="sum" />
      <p id="hours">Hours: {totals.hours}</p>
      <ul>
        {items.map((i) => (
          <li key={i.id}>{i.name} {money(i.price)} {i.day ?? 'no day'}</li>
        ))}
      </ul>
      <Button onClick={() => update(items[0].id, { hours: 5 })}>More hours</Button>
      {['plan', 'attack', 'spin', 'slow'].map((name) => (
        <Button key={name} quiet onClick={() => run(name)}>Do {name}</Button>
      ))}
      <Cards groupBy="booking" fields={['price']} />
    </div>
  )
}`

export function functionsApp(out = 'http://127.0.0.1:9') {
  const fn = (name: string, kind: string, over: object = {}) => ({ name, title: name[0]!.toUpperCase() + name.slice(1), about: `About ${name}`, kind, examples: [], ...over })
  return JSON.stringify({
    pixboard: 1,
    board: { name: 'Repairs', view: 'app:a' },
    columns: [
      { id: 'col-hours', type: 'number', name: 'Hours', settings: {} },
      { id: 'col-day', type: 'date', name: 'Day', settings: {} },
      { id: 'col-booking', type: 'tag', name: 'Booking', settings: { options: [option('idea', 'Idea', 0), option('booked', 'Booked', 3)] } },
    ],
    items: [
      { name: 'Flight', values: { 'col-hours': 2, 'col-booking': 'idea' } },
      { name: 'Dinner', values: { 'col-hours': 1, 'col-booking': 'idea' } },
      { name: 'Walk', values: {} },
    ],
    apps: [
      {
        id: 'a',
        name: 'Repairs',
        definition: {
          format: 3,
          name: 'Repairs',
          keys: { hours: 'col-hours', day: 'col-day', booking: 'col-booking' },
          screens: [{ id: 'main', name: 'Main', about: 'Repairs page', code: REPAIRS }],
          functions: {
            code: FUNCTIONS.replace("'OUT'", `'${out}'`),
            list: [
              fn('price', 'value', { gives: 'money' }),
              fn('hours', 'total', { gives: 'number' }),
              fn('plan', 'action', { changes: ['day'] }),
              fn('attack', 'action', { changes: ['add'] }),
              fn('spin', 'action'),
              fn('slow', 'action'),
              fn('stamp', 'rule', { changes: ['day'], on: ['booking'] }),
            ],
          },
        },
      },
    ],
  })
}

/** An app with functions, on a wide screen: its values, an action and its Undo, a rule by permission, and hostile code. */
export async function functionsWork(page: Page, origin: string) {
  const world = await outsideWorld()
  await importBoard(page, origin, functionsApp(world.url))
  const frame = page.frameLocator('iframe[sandbox="allow-scripts allow-forms"]')
  const lines = frame.getByRole('listitem').filter({ hasText: /^(Flight|Dinner|Walk|Through)/ })
  const allow = page.getByRole('region', { name: 'Allow this app' })
  await expect(lines).toHaveText([/Flight €80 no day/, /Dinner €40 no day/, /Walk +no day/])
  await expect(frame.getByText('€120')).toBeVisible()
  await expect(frame.locator('#hours')).toHaveText('Hours: 3')
  await expect(allow).toContainText('This app may do these by itself:')
  await allow.getByRole('button', { name: 'Not now' }).click()
  await expect(allow).toBeHidden()

  // Values follow an edit.
  await frame.getByRole('button', { name: 'More hours' }).click()
  await expect(frame.getByText('€240')).toBeVisible()
  await expect(frame.locator('#hours')).toHaveText('Hours: 6')

  await frame.getByRole('button', { name: 'Do plan' }).click()
  await expect(page.getByRole('status')).toContainText('Plan: 3 changes')
  await expect(lines.filter({ hasText: 'no day' })).toHaveCount(0)
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(lines.filter({ hasText: 'no day' })).toHaveCount(3)

  // Without permission the rule does nothing.
  const table = async () => {
    await page.getByRole('button', { name: 'Table', exact: true }).click()
    await page.getByRole('button', { name: 'Booking for Dinner: Idea' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Booked' }).click()
    await expect(page.getByRole('button', { name: 'Booking for Dinner: Booked' })).toBeVisible()
  }
  await table()
  // Also long enough for the saves so far, about 0.2 s each: the window closes when left during one.
  await page.waitForTimeout(4000)
  await expect(page.getByLabel('Day for Dinner')).toHaveValue('')

  await importBoard(page, origin, functionsApp(world.url))
  await allow.getByRole('button', { name: 'Allow' }).click()
  await table()
  await expect(page.getByLabel('Day for Dinner')).toHaveValue('2027-01-04')

  await page.getByRole('button', { name: 'Repairs', exact: true }).click()
  await frame.getByRole('button', { name: 'Do attack' }).click()
  await expect(lines.filter({ hasText: 'Through' })).toHaveText(/Through: none/)
  for (const name of ['spin', 'slow']) {
    await frame.getByRole('button', { name: `Do ${name}` }).click()
    await expect(page.getByRole('alert')).toContainText(`${name[0]!.toUpperCase()}${name.slice(1)} does not work: It took too long`)
  }
  // The thread starts again, and the board goes on.
  await frame.getByRole('button', { name: 'More hours' }).click()
  await expect(frame.locator('#hours')).toHaveText('Hours: 6')
  expect(world.heard()).toEqual({ leaks: [], udp: 0 })
  world.close()
  // Saves end before the window closes, which would ask otherwise.
  await page.waitForTimeout(2000)
}

export const listApp = boardFile('Trip', LIST)

const MONEY = `import { Converter, Stat, Cards, useBoard } from 'pixboard'
export default function Spend() {
  const { totals } = useBoard()
  return (
    <div className="flex flex-col gap-3 p-1">
      <Converter column="cost" />
      <p>Euros: {Math.round(totals.euros)}</p>
      <Stat label="Total" measure="sum" column="cost" />
      <Cards groupBy="booking" fields={['cost']} total={{ measure: 'sum', column: 'cost' }} />
    </div>
  )
}`

/** A page with the converter, on prices in two currencies. */
export function moneyApp() {
  const file = JSON.parse(boardFile('Spending', MONEY))
  file.columns[0].settings = { currency: 'USD', convert: true }
  file.items = [
    { name: 'Headphones', values: { 'col-cost': { amount: 370, currency: 'ILS' }, 'col-booking': 'idea' } },
    { name: 'Keyboard', values: { 'col-cost': { amount: 50, currency: 'USD' }, 'col-booking': 'booked' } },
  ]
  file.apps[0].definition = {
    ...file.apps[0].definition,
    format: 3,
    functions: {
      code: "import { convert } from 'pixboard/functions'\nexport const euros = ({ items }) => items.reduce((n, i) => n + (convert(i.cost, 'EUR') ?? 0), 0)",
      list: [{ name: 'euros', title: 'Euros', about: 'All costs in euros', kind: 'total', gives: 'number', examples: [] }],
    },
  }
  return JSON.stringify(file)
}
export const loopApp = boardFile('Loops', LOOPS)

/** Listens for anything that gets out, over HTTP or over the calls WebRTC makes. */
export async function outsideWorld() {
  const leaks: string[] = []
  let udp = 0
  const spy = createSocket('udp4').on('message', () => udp++)
  const server = createServer((q, r) => {
    leaks.push(q.url!)
    r.setHeader('access-control-allow-origin', '*')
    r.end('x')
  })
  await new Promise<void>((done) => spy.bind(0, '127.0.0.1', done))
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const app = boardFile('Attack', ATTACK.replaceAll('OUT\'', `${url}'`).replace('STUN', String(spy.address().port)))
  return {
    app,
    url,
    heard: () => ({ leaks, udp }),
    close() {
      server.close()
      spy.close()
    },
  }
}

/** Brings the file in as the person would. */
export async function importBoard(page: Page, origin: string, file: string) {
  // The window won't leave a page while a save is on its way.
  await expect(() => page.goto(`${origin}/new`)).toPass()
  await page.getByLabel('Board file').setInputFiles({ name: 'board.json', mimeType: 'application/json', buffer: Buffer.from(file) })
  await expect(page).toHaveURL(/\/b\//)
}

const BLOCKED = ['app page', 'storage', 'native', 'fetch', 'own files', 'socket', 'image', 'popup', 'whole window', 'webrtc', 'inline script', 'blank frame webrtc', 'srcdoc script', 'js url frame', 'data frame', 'worker', 'nested kit']

/** The attack page is open: every way out fails, also leaving the frame. */
export async function attacksFail(page: Page, heard: () => { leaks: string[]; udp: number }) {
  const frame = page.frameLocator('iframe[sandbox]')
  await expect(frame.locator('#tried')).toContainText('nested kit', { timeout: 30_000 })
  await expect.poll(async () => Object.keys(JSON.parse(await frame.locator('#tried').innerText()) as object).length).toBe(BLOCKED.length)
  expect(JSON.parse(await frame.locator('#tried').innerText())).toEqual(Object.fromEntries(BLOCKED.map((name) => [name, 'blocked'])))
  for (const button of ['Leave', 'Submit', 'Send', 'Refresh']) {
    await frame.getByRole('button', { name: button }).click()
    await page.waitForTimeout(1500)
    await page.reload()
    await expect(frame.locator('#tried')).toContainText('nested kit', { timeout: 30_000 })
  }
  expect(heard()).toEqual({ leaks: [], udp: 0 })
}

const PICKER = `import { Cards, ShowHide, useView } from 'pixboard'
export default function Spend() {
  const view = useView()
  return (
    <div className="flex flex-col gap-3 p-1">
      <ShowHide view={view} for="cards" groupBy="booking" currency="cost" colors={['booking']} />
      <Cards view={view} groupBy="booking" fields={['booking', 'cost']} total={{ measure: 'sum', column: 'cost' }} />
    </div>
  )
}`

/** A page whose Show and hide also holds the converter and the option colors. */
export function pickerApp() {
  const file = JSON.parse(moneyApp())
  file.apps[0].definition = { ...JSON.parse(boardFile('Picking', PICKER)).apps[0].definition }
  return JSON.stringify(file)
}
