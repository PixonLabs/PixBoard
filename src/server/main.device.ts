// Runs PixBoard's server inside an installed app, in a background thread. No network and no account needed.
import type { DeviceReply, DeviceRequest } from '../shared/device'
import { createApp } from './app'
import { deviceModule } from './modules/device/index'
import { openDeviceDb } from './platform/db.device'

const starting = openDeviceDb('pixboard').then(async (db) => createApp(db, await deviceModule(db), { sync: true }))

addEventListener('message', async ({ data }: MessageEvent<DeviceRequest>) => {
  let reply: DeviceReply
  try {
    const app = await starting
    const res = await app.request(data.path, { method: data.method, headers: { 'content-type': 'application/json' }, body: data.body })
    reply = { id: data.id, status: res.status, body: await res.text() }
  } catch (error) {
    console.error(error)
    reply = { id: data.id, status: 500, body: JSON.stringify({ error: 'PixBoard could not open your boards' }) }
  }
  postMessage(reply)
})
