// Runs PixBoard on Cloudflare Workers, with Postgres behind Hyperdrive.
import { createApp } from './app'
import { authModule } from './modules/auth/index'
import { openPostgres } from './platform/db.postgres'

interface Bindings {
  HYPERDRIVE: Hyperdrive
  APP_URL: string
  AUTH_SECRET: string
  GOOGLE_CLIENT_ID: string
  GOOGLE_CLIENT_SECRET: string
}

export default {
  async fetch(request, env, ctx) {
    // Workers can't share a database connection between requests. Hyperdrive keeps the real ones open.
    const { db, close } = openPostgres(env.HYPERDRIVE.connectionString)
    try {
      const auth = authModule(db, {
        baseURL: env.APP_URL,
        secret: env.AUTH_SECRET,
        google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
      })
      const app = createApp(db, auth)
      return await app.fetch(request, env, ctx)
    } finally {
      ctx.waitUntil(close())
    }
  },
} satisfies ExportedHandler<Bindings>
