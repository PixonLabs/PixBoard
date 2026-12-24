# PixBoard

A free work-management app like monday.com.

It runs as a website today. The Android app comes next. See the [architecture](docs/architecture.md) and [BACKLOG.md](BACKLOG.md).

## Run it on your computer
You need Node 22.19 or newer and pnpm. No accounts needed.

```
pnpm install
pnpm dev
```

Open http://localhost:5173 and press "Continue on this computer". Your boards are saved in `.data/`.

## Layout
- `src/blocks/` column types, views and templates
- `src/server/` the API
- `src/web/` the screens
- `src/shared/` types both sides use
- `tests/`, `e2e/` tests
- `drizzle/` database migrations

## Before you commit
`pnpm check` runs the types, the borders between blocks, the tests and the build. `pnpm e2e` runs the browser tests after a build.

After changing `src/server/platform/schema.ts`, run `pnpm db:generate --name what_changed`.

## Hosting
Not set up yet. It needs a Cloudflare account, a Neon database and a Google sign-in client.

1. Create a Neon database. Run `DATABASE_URL=... pnpm db:migrate`.
2. Run `pnpm wrangler hyperdrive create pixboard --caching-disabled --connection-string=...` and put the id in `wrangler.jsonc`.
3. Put the site's address in `APP_URL` in `wrangler.jsonc`.
4. Create a Google OAuth web client with the redirect address `APP_URL/api/auth/callback/google`.
5. Run `pnpm wrangler secret put` for `AUTH_SECRET` (a long random text), `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
6. Run `pnpm run deploy`.

## Releases
1. Set the new version (x.y.z) in `VERSION`.
2. Add a `### x.y.z` section below with what changed.
3. Run `scripts/release-check.sh` and commit.
4. Push to main. GitHub Actions creates the tag and the GitHub release.

## Changelog

### 0.2.0
- The first version you can use, on your own computer.
- Boards from templates: shopping list, study plan or empty.
- Table, kanban and checklist views, on desktop and phone screens.
- Status, date, checkbox, number, tag and text columns that you can add and remove.
- Notes, search, undo, and a dark mode.

### 0.1.0
- Base repository structure, CI and release workflow.
