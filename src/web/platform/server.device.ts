import type { DeviceReply, DeviceRequest, Send } from '../../shared/device'

const worker = new Worker(new URL('../../server/main.device.ts', import.meta.url), { type: 'module' })
const waiting = new Map<number, (res: Response) => void>()
let last = 0
worker.addEventListener('message', ({ data }: MessageEvent<DeviceReply>) => {
  waiting.get(data.id)?.(new Response(data.status === 204 ? null : data.body, { status: data.status }))
  waiting.delete(data.id)
})
// Asks the system not to clear the boards when the device runs low on space.
void navigator.storage?.persist?.()

export const onDevice = true
export const send: Send = (method, path, body) =>
  new Promise((resolve) => {
    const id = ++last
    waiting.set(id, resolve)
    worker.postMessage({ id, method, path, body } satisfies DeviceRequest)
  })
