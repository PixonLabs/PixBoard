# PixBoard architecture (proposal)

One place to organize anything: a shopping list, a study plan, a work project.
Web and Android from the same code. Free to use and free to run at small scale.

## Stack

| Part | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere | One language, shared types between app and server |
| Web app | React + Vite, installable PWA | Fast, large ecosystem |
| UI | Tailwind, Radix primitives, dnd-kit | Accessible parts we style ourselves, good drag and drop |
| Android | Capacitor 9 | Wraps the web app into an APK, no second codebase |
| API | Hono on Cloudflare Workers | Small and fast, no sleeping server, also runs on Node if we move |
| Database | Cloudflare D1 (SQLite) | Free tier, next to the API |
| Sign-in | Google | No passwords to store or hash |

```mermaid
flowchart LR
  W[Web browser] --> UI[React app]
  A[Android APK] --> UI
  UI -->|HTTPS, JSON| API[Hono API on Workers]
  API --> DB[(D1)]
```

## The idea: everything is a board

A shopping list and a study workflow are the same thing with different columns
and views.

```
Workspace
└─ Board
   ├─ Columns  (typed: text, checkbox, status, date, number, person...)
   ├─ Views    (list, table, kanban, calendar...)
   └─ Groups
      └─ Items (one value per column)
```

A **template** is a small JSON file that creates a board: "Shopping list" is a
checkbox and a quantity in a list view. "Study plan" is a status, a due date and
a topic in a kanban view.

## Blocks

```
apps/
  web/                 app shell: routing, sign-in, loads the blocks
  android/             Capacitor project
  api/                 server: one folder per feature (boards, items, auth)
packages/
  core/                types, validation, block contracts
  ui/                  buttons, dialogs, theme
  columns/<type>/      one folder per column type
  views/<type>/        one folder per view
  templates/<name>.json
```

Rules that keep it blocky:

1. A block imports only `core` and `ui`, never another block. CI checks this.
2. Each block follows one contract and is listed in one registry file.
3. An unknown block type shows a placeholder and keeps its data.
4. Only the API's repository files talk to the database.

So removing the calendar view means deleting its folder and its registry line.
Replacing it means writing a new folder with the same contract.

```ts
// packages/core
interface ColumnType<V, S> {
  type: string;                 // "status", "date"
  value: Schema<V>;             // validated on app and server
  settings: Schema<S>;
  empty(settings: S): V;
  compare(a: V, b: V): number;  // sorting
  Cell: Component<{ value: V; settings: S }>;
  Editor: Component<{ value: V; settings: S; onChange(v: V): void }>;
}
```

The server loads only the schema half of each block, never the React parts.

## Data

Tables: `users`, `workspaces`, `members`, `boards`, `columns`, `groups`,
`items`, `views`.

- Item values are one JSON object, keyed by column id. A new column type needs
  no database migration.
- An edit sends only the changed cell, so two edits to different cells don't
  overwrite each other.
- IDs are created on the device, and rows are soft-deleted. This leaves room
  for offline editing later.
- `members` exists from day one, so sharing can be added without a rewrite.

## Speed

- Edits show on screen at once and sync in the background.
- A board loads in one request. Long lists only draw the visible rows.
- The last opened boards are cached on the device.
- Live updates between people come later (Cloudflare Durable Objects).

## UI

- Phone first: lists and cards on small screens, tables on wide ones.
- Adding an item is one tap and typing. Enter adds the next one.
- Light and dark themes. Hebrew (right to left) can be planned in from the start
  if wanted.

## Limits to know

- Workers free: 100,000 requests a day and 10 ms CPU per request. D1 free:
  5 million rows read and 100,000 written a day, 5 GB total.
- Google sign-in inside an APK needs a native plugin, not a web popup.
- The APK signing key must be kept safe. Without it, installed apps can't be
  updated.
- Android now requires developer verification in some regions, expanding to all
  in 2027. A free hobbyist account covers up to 20 devices. Wider distribution
  needs full registration.

## Build order

1. Skeleton: monorepo, contracts, registry, CI checks.
2. Boards and items on the web: text, checkbox, status, date columns; list and
   table views; shopping list and study templates.
3. Sign-in and cloud save.
4. Kanban view and drag and drop.
5. APK built by the release workflow and attached to the GitHub release.
6. Later: sharing, live updates, offline editing, calendar, reminders.

## To decide

- Is version 1 for one person, or for sharing boards with others?
- Offline: proposed is read-only offline first, offline editing later.
- Is Hebrew needed?

## Sources

- [Capacitor environment setup](https://capacitorjs.com/docs/getting-started/environment-setup)
- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [Android developer verification](https://developer.android.com/blog/posts/android-developer-verification-rolling-out-to-all-developers-on-play-console-and-android-developer-console)
