# PixBoard architecture

Status: approved by Naor on 2026-12-24. Versions up to 0.3.0 follow it.

## The idea

PixBoard organizes anything, from a shopping list to a study workflow. It does that with one simple model: **a board is a list of items, and everything else is a block you plug in.**

- A shopping list is a board with a checkbox and a quantity, shown as a checklist.
- A study workflow is a board with a status, a due date and a subject, shown as a kanban.

Both run on the same code. Only the blocks they use differ.

## The stack

| Part | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere | Web, Android and server share the same types and rules |
| UI | React, Vite, Tailwind | Best supply of grid, drag and drop, and accessible parts |
| Android | Capacitor, wrapping the same web build | One UI to build. It produces a normal APK, and iOS can come later |
| Linux and Windows | Electron, wrapping the same web build | The same browser engine as Android, and it can update itself |
| Server | Hono | Small and fast, and runs on Cloudflare, Node or a VPS unchanged |
| Database | Postgres (Neon), through Drizzle | Standard Postgres, so it can move to any host. In the apps it is PGlite, the same Postgres running on the device |
| Sign-in | Better Auth, Google only at first | Our users stay in our own database |
| Hosting | Cloudflare Workers | Starts free, and the server never sleeps |

### Languages by part

| Part | Language | Built with |
|---|---|---|
| Website | TypeScript (TSX), CSS | React, Vite, Tailwind |
| Android app | The same TypeScript, plus a thin Java, XML and Gradle shell | Capacitor |
| Linux and Windows apps | TypeScript | Electron, electron-builder |
| Blocks and shared rules | TypeScript | Our own code |
| Server | TypeScript | Hono, on Cloudflare Workers |
| Sign-in | TypeScript | Better Auth |
| Database | SQL, mostly written through TypeScript | Postgres on Neon, Drizzle |
| Tests | TypeScript | Vitest, Playwright |
| Build and release | YAML, Bash, a little Python | GitHub Actions |

The website and the Android app send JSON over HTTPS to the server. Only the server talks to the database.

**Why not React Native?** It would feel slightly more native, but a monday-style grid is much harder to build in it, and the website would suffer. If the Android app ever needs a fully native UI, the server and shared code stay as they are.

**Why one server and not microservices?** Blocks need clean borders, not separate machines. One server with strict borders is faster, cheaper and easier to change.

## The layout

```
src/
  shared/              types and API contracts, used by both sides
  blocks/
    columns/status/    logic.ts (rules)  ui.tsx (cell and editor)
    columns/date/      ...one folder per column type
    views/table/       ...one folder per view: table, kanban, checklist
    templates/         shopping-list.ts, study.ts (plain data)
  server/
    modules/           auth, workspaces, boards, items
    platform/          database, live updates, files (the replaceable parts)
  web/
    app/               pages and navigation
    features/          board screen, item panel, sharing
    ui/                design system: buttons, menus, sheets, colors
    platform/          website, desktop or Android differences
  desktop/             the Linux and Windows window
android/               Capacitor project
```

It stays one package. Splitting into many packages can wait until there is a real need.

## What makes it blocky

There are three kinds of block, each with one contract.

**1. Column type.** This is the most important one. Every type fills in the same form:

```ts
interface ColumnLogic<Value, Settings> {
  id: string                                  // "status"
  value(s: Settings): Schema<Value>           // what is valid
  settings: Schema<Settings>                  // e.g. the options and their colors
  progress?: { of, next }                     // colors the item's square
  compare(a: Value, b: Value, s: Settings): number   // sorting
  toText(v: Value, s: Settings): string              // search, export, type changes
  fromText(t: string, s: Settings): Value | null     // paste, import, type changes
}
```

The matching `ui.tsx` provides a `Cell` and an `Editor`. The two files are separate so the server never loads React.

**2. View.** It receives a board and shows it. Each view declares what it needs, so kanban asks for a status column.

**3. Server module.** Each one can have `routes` (HTTP), `service` (rules), `repo` (the only place with SQL) and `index` (its public face).

**The rules that keep it that way:**

1. A block is imported only through its public file, never from the inside.
2. Blocks never import each other. They are listed in one registry file.
3. Modules will react to each other through events. The first one arrives with live updates: `items` announces "item changed", and others listen.
4. Only `platform/` may name Cloudflare, Neon or Capacitor.
5. CI fails if any of these borders is crossed (dependency-cruiser).

**What a change costs:**

| Change | What you touch |
|---|---|
| Add a column type | One new folder and a line in each of the two registries |
| Remove a column type | Delete them. Old values stay stored and show as read-only text |
| Add a view | One new folder and one registry line |
| Add a template | One data file |
| Change hosting | `server/platform/` |
| Redesign the look | `web/ui/` |

## The data

```mermaid
erDiagram
  WORKSPACE ||--o{ MEMBER : has
  WORKSPACE ||--o{ BOARD : has
  BOARD ||--o{ COLUMN : has
  BOARD ||--o{ GROUP : has
  GROUP ||--o{ ITEM : has
```

An item's cell values live together on its row as JSON, keyed by column id:

```json
{ "name": "Milk", "values": { "col_done": false, "col_qty": 2 } }
```

- A board remembers which view it was last shown in.
- Removing an item, a column or a board only hides it, so undo brings everything back.
- Adding or removing a column never needs a database migration.
- A whole board loads with one query for its items, instead of one lookup per cell.
- Each edit writes a single cell, so two people editing different cells don't overwrite each other.
- The server checks every value against its column type before saving.
- Order is a sortable text key, so moving an item updates one row.
- Ids are made on the device, so new items appear instantly.

The trade-off is that the database can't easily report across many boards. If we need that later, we add a search index beside this model.

## What makes it fast

- **Edits show immediately.** The screen updates first, then the server confirms. If the save fails, the edit is undone and the user is told.
- **The board is loaded once.** Sorting, filtering and switching views happen on the device.
- **Only visible rows will be drawn** on long boards. This is still to do (backlog 2.2c).
- **Postgres builds the board's JSON itself**, and the server passes it through. Cloudflare's free plan allows only 10 ms of CPU per request, so this matters.

A quick local test of this model, with 8 columns filled in. It has no network time in it, so it shows the shape and not final speeds:

| Items on the board | Query time | Size sent (compressed) |
|---|---|---|
| 500 | 2 ms | 7 KB |
| 2,000 | 9 ms | 29 KB |
| 5,000 | 19 ms | 73 KB |

The test data is repetitive, so real boards will compress less. We cap a board at 5,000 items to begin with.

## The UI

- **Phone and desktop get different layouts of the same board.** Desktop shows the grid. The phone shows items as cards, and tapping one opens a bottom sheet. We don't squeeze a wide table onto a phone.
- **Edit in place.** Click a cell, change it, done. No save buttons.
- **Start from a template**, never from an empty screen.
- **Colors come from one theme file**, with light and dark modes and room for right-to-left languages.
- **Keyboard on desktop, thumb on mobile.** Arrow keys move through cells. Main actions sit at the bottom of the phone screen.

## The apps

**For now the apps have no server online.** The whole server runs inside the app, in a background thread, and saves to the app's own storage. `src/server/main.device.ts` starts it, next to `main.local.ts` and `main.cloudflare.ts`. The screens send the same requests either way, so moving to the online version means changing where `src/web/platform/server.ts` sends them. Boards made on a device will then need a one-time upload.

**Updates.** Settings has one button, "Update version". It asks GitHub for this repository's latest release and downloads it.

- Linux and Windows replace the app and restart it. The download is checked against the checksum in the release.
- Android downloads the APK, checks it the same way, and opens Android's own installer. Android accepts it only if it is signed with the same key.

**The Windows app isn't signed**, so Windows warns on the first install. A certificate costs money every year.

## Google login and Google Drive in the apps

Signing in is optional. It lets a person keep their boards in their own Google Drive, so there is still no server of ours and nothing to pay.

**The device stays the working copy.** Every edit is saved on the device first, as before. With "Google Drive" chosen, a sync then runs: after edits, when the app opens or comes back to the front, and when the connection returns.

**One sync** has three steps: read the file from Drive and merge it into the device, take a snapshot of the device, and write it to Drive if it differs.

- The file is one compressed JSON snapshot in Drive's hidden app folder. PixBoard asks only for that folder (`drive.appdata`), so it can't see anything else in the person's Drive.
- AI models and their keys are a second file, `pixboard-models.json.gz`, merged by the same "newer wins" rule (`src/shared/model-sync.ts`). The keys are in it unencrypted apart from Google's own protection, since the devices share no other secret. The screens read a key only during this sync.
- Boards, columns, groups and items each carry the time of their last change. **The newer row wins.** Removed rows stay as hidden rows, so a removal also reaches the other devices.
- A changed row always gets a later time than it had, even on a device whose clock is behind.
- Merging gives the same result in any order. If two devices write at the same moment, the next sync of each one repairs it.
- The snapshot has a format number. An older app refuses a newer format, and never overwrites it.
- The limit: two devices that edit different cells of the same item while offline keep only the later edit of that item.

**Signing in** differs by system, behind one small interface in `src/web/platform/google.ts`:

- Linux and Windows open the normal browser and listen on this computer for the answer (OAuth with PKCE). The lasting key stays in the window's main process, encrypted by the system. The screens get only short-lived ones.
- Android uses Google's own dialog through Play services. Android keeps the key.
- Signing out forgets the account on this device and goes back to "This device". It does not cancel PixBoard's access at Google, because that would sign out the other devices and could delete the folder in Drive.

**To use another cloud**, replace `src/web/platform/drive.ts`, which only reads and writes one text.

## The Android app

- GitHub Actions builds a signed APK and attaches it to the GitHub release.
- Once PixBoard is online, an old APK keeps calling the newest server, so the API only adds things and never breaks old ones. A minimum version check covers emergencies.
- Google sign-in uses the native Android dialog, because Google blocks sign-in inside embedded web pages.
- The app needs Android 8 or newer.

**APKs are getting harder to share.** Google is starting to require verified developers for apps installed outside the Play Store. It began on September 30, 2026 in Brazil, Indonesia, Singapore and Thailand, and goes worldwide in 2027. A free hobbyist account covers up to 50 devices with no ID or fee, which is enough to start. Beyond that we need a verified account.

**The repository is public**, so anyone can download the apps from a release, and the installed apps can update from it.

## Security

- Every request goes through one permission check: owner, editor or viewer.
- A board is private until it is shared.
- Secrets live in Cloudflare and GitHub, never in the repository.

## Cost

Everything starts at $0. These are the free limits that matter:

| Service | Free limit | When we pass it |
|---|---|---|
| Cloudflare Workers | 100,000 requests a day, 10 ms CPU each | $5 a month |
| Neon Postgres | 1 GB and 100 compute hours a month | Pay per use, no minimum |

- Email and password sign-in is left out at first because the password hashing took about 80 ms of CPU in our test, far above the free 10 ms. It becomes possible on the $5 plan.
- Neon sleeps after 5 minutes without use. The first load after that takes a few hundred milliseconds longer.

## Build order

1. **Skeleton.** Google sign-in, one board, table view, and text, status, date and checkbox columns. Online, with tests and border checks in CI.
2. **Everyday use.** Kanban and checklist views, number, link and tag columns, shopping and study templates, search and filters, phone layout.
3. **Apps.** Linux, Windows and Android, working on the device and updating themselves.
4. **Together.** Invites, assignees, comments, live updates.
5. **Later.** Calendar view, automations, files, reminders, offline editing, iOS.

Tests: each block has its own, server modules run against an in-memory Postgres, and a few browser tests cover the main flows.

## Sources

- [Cloudflare Workers limits and pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Neon pricing](https://neon.com/pricing.md)
- [Android developer verification](https://developer.android.com/developer-verification)
- [Capacitor 9 requirements](https://capacitorjs.com/docs/updating/9-0)
- [Better Auth with Capacitor](https://capgo.app/blog/how-to-use-better-auth-in-capacitor-apps/)
