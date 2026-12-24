/** Sends one request to PixBoard's server, wherever it runs. */
export type Send = (method: string, path: string, body?: string) => Promise<Response>

/** What the screens and the server inside an installed app say to each other, in place of HTTP. */
export interface DeviceRequest {
  id: number
  method: string
  path: string
  body?: string
}
export interface DeviceReply {
  id: number
  status: number
  body: string
}
