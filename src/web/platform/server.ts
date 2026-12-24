import type { Send } from '../../shared/device'
import * as link from './server.http'

/** True in the installed apps. There the server runs on the device, and nobody signs in. */
export const onDevice: boolean = link.onDevice
/** Sends one request to PixBoard's server, wherever it runs. vite.config.ts picks server.device.ts for the installed apps. */
export const send: Send = link.send
