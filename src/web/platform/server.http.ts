import type { Send } from '../../shared/device'

export const onDevice = false
export const send: Send = (method, path, body) =>
  fetch(path, { method, headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body })
