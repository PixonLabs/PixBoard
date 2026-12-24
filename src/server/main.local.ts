// Runs PixBoard on your own computer. No accounts needed: the database is a folder, .data/.
import { existsSync, mkdirSync } from 'node:fs'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { createApp } from './app'
import { authModule } from './modules/auth/index'
import { openLocalDb } from './platform/db.local'

if (existsSync('.env')) process.loadEnvFile('.env')
const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, PORT = '8787', DATA_DIR = '.data' } = process.env

if (DATA_DIR !== 'memory') mkdirSync(DATA_DIR, { recursive: true })
const { db, close } = await openLocalDb(DATA_DIR === 'memory' ? undefined : `${DATA_DIR}/db`)
const auth = authModule(db, {
  baseURL: process.env.APP_URL ?? 'http://localhost:5173',
  secret: 'local-only-secret-never-used-on-a-real-server',
  localSignIn: true,
  google: GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET ? { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET } : undefined,
})
const app = createApp(db, auth)
app.use('*', serveStatic({ root: './dist/web' }))
app.get('*', serveStatic({ path: './dist/web/index.html' }))

// Only this computer can reach it, because local sign-in has no real password.
const server = serve({ fetch: app.fetch, port: Number(PORT), hostname: '127.0.0.1' })
console.log(`PixBoard server on http://localhost:${PORT}`)
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close()
    void close().then(() => process.exit(0))
  })
}
