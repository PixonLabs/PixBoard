# Mini apps

Status: ready to build. Nothing of it is built yet. To pick this up in a new place, start at [Handoff](#handoff).

## Decided
- **The AI uses the person's own API key.** They can add several and pick which one to use. No server of ours, no cost to us.
- **Any AI provider is accepted**, handled the way PixDroid does it. See [AI models and keys](#ai-models-and-keys).
- **The AI arranges blocks and writes no code.** Everything the recorded app does can be built as blocks of our own. Written code, compressed or not, would be able to read the boards and keys, could break after an update, and would reach each person untested. The limit: a wish no block covers can't be built. The builder says so, and we add the block in a release.

A **mini app** is a screen made for one job, on top of a board. The board still holds the data, so the same items also show in the table, kanban and checklist.

The reference is a screen recording of a shopping app built by chatting inside monday.com. We take the flow, not the look or the names. Mini apps use PixBoard's three looks, light and dark, and its own sheets, buttons and icons.

## What must be better than the reference

| Seen in the recording | In PixBoard |
|---|---|
| Editing stopped working because of the subscription | Free, never read-only on your own boards |
| Needs a connection | Works offline once made |
| Download and share failed on the phone | The system's own save and share |
| New changes didn't show until published | One preview, one "Keep changes" |
| A card showed "Invalid Date" | A bad date is refused when entered or imported |
| Dragging got in the way | Drag only in "Arrange" mode |
| Many changes were reported as not checked | A change is shown working on your own items before you keep it |

## User flow

### Make one
1. Open a board, open the view switcher, choose **New mini app**.
2. Pick a ready-made start (Wishlist, Delivery tracker) or **Describe your own**.
3. Describe it in plain words: "shopping list where I set priorities". With no API key yet, PixBoard asks for one first. The ready-made starts need none.
4. PixBoard lists the columns it will add to the board. Accept or cancel. Nothing is deleted or renamed without a separate yes.
5. A preview opens with the real items.
6. Ask for changes in the same chat ("add a price", "group by stage"). Each answer updates the preview and can be undone.
7. **Keep.** The mini app appears in the view switcher and under recents on the main screen.

### Use it (shopping example)
1. Add an item: name, and optionally price, link, description, priority, tags, stage, end date.
2. See the cards grouped by **Priority**, **Stage** or **Deadline**, with a count and price total per group.
3. Move an item along: Idea → On the way → Received. Received ticks it off.
4. Find things with search and filters.
5. See end dates on a calendar.
6. Delete to the trash, then restore or empty it.

### Change it later
Open the mini app's menu, choose **Change this app**, and continue the chat.

## Screens

| # | Screen | Contents |
|---|---|---|
| 1 | View switcher (sheet) | Board views, this board's mini apps, New mini app |
| 2 | New mini app | Ready-made starts, Describe your own |
| 3 | Builder | Two tabs, Chat and Preview. Undo, Keep |
| 4 | Confirm board changes | Columns to add or change, Accept, Cancel |
| 5 | Mini app: Board | Title, search, filters, Show/hide, Add item, grouped cards, Arrange |
| 6 | Mini app: Calendar | Month, dots by priority, the chosen day's items and how far off they are |
| 7 | Add / edit item (sheet) | The fields above, new tags made in place |
| 8 | Filters (sheet) | Priority, tags, stage, price range, has description, creator, end date (has, none, before, after, between). Clear all |
| 9 | Show / hide (sheet) | Stages, card fields, currency and rates, tag colors, Delete all received |
| 10 | Import / export (sheet) | txt, CSV, Excel. Save or share. Help with a sample |
| 11 | Trash | Restore, delete for good, empty, auto-clean: never, 1, 7, 14 or 30 days (default 30) |
| 12 | Settings: AI models | Saved models, Use, reorder, Test, edit, delete, automatic swap, "?" guide |

On a phone, groups scroll sideways and sheets rise from the bottom. On desktop, groups sit side by side.

## Data needed

### Already there
Boards, groups, items with JSON values, and these column types: text, number, date, checkbox, status, tag. Removed rows are only hidden, which is most of a trash.

### New: the mini app itself
A `mini_apps` table: `id`, `board_id`, `name`, `icon`, `definition` (JSON), `removed_at`, `updated_at`.

The definition is **settings, not code**: which column plays which part (priority, stage, price, date), which screens are on, the groupings, filters and card fields. The builder can only write what this format allows. That keeps it safe and offline, and lets a person edit it without AI. It is small, so it needs no compression of its own.

### Changes to the current model

| Need | Today | Change |
|---|---|---|
| Several tags on one item | Tag holds one | New multi-tag type |
| Your own priorities and stages | Status has four fixed values | Use tag, and mark which stage means done |
| More tag colors | 5 | Decide how many fit all three looks |
| Price with a currency | Number with a prefix | New money type: amount and currency |
| Link | None | New link type |
| Who added an item | Not stored | `created_by` on items. Matters only once boards are shared |
| Trash | Hidden rows, no screen | Trash screen. "Delete for good" clears the content but keeps an empty marker, so Drive sync doesn't bring it back |

New tables and columns raise the Drive snapshot's format number. Older apps will refuse the newer file until updated.

### Kept on the device only
Current grouping, group order, hidden fields, shown currency, filters, auto-clean choice.

## AI models and keys

Same behavior as PixDroid (`github.com/PixonLabs/PixDroid`; see `ModelsScreen.kt` and `ModelGuide.kt`). Reuse the behavior, not its look.

- **A saved model** has a name, a model id, an API key and an optional base URL. Save as many as you like.
- **Any provider.** Anthropic, OpenAI and Google have their own formats. The base URL covers every OpenAI-compatible service: Groq, Cerebras, OpenRouter, Mistral, GitHub Models and others.
- **Use** switches the model in use at once. The order of the list is the fallback order.
- **Automatic swap** (on by default): if the model in use is rate limited, down, times out or rejects the key, try the next one and skip the failed one for 5 minutes. Never swap after an answer has started to show.
- **Test** checks that a saved model answers.
- **"?" guide:** free and paid services, an example model for each, a link to get a key, and **Use this** to fill the form. Check the model ids when building, because they change often.
- A saved key is never shown again. Editing with the key field empty keeps it.

Keys stay on that device only, encrypted by the system, outside the database that syncs. They are never in the Drive file, in exports or in logs, so each device needs its keys entered once.

The builder sends the provider the request, the chat, and the board's column names and options. Items stay on the device. With swap on, the same text can reach any provider you saved.

### From outside
- Exchange rates: a free rate service, cached, with your own rates as a fallback.
- The builder chat: the saved model in use, on the person's key.

### Import line format
`Name - description - priority - end date`. Only the name is required. Missing priority means Medium.

## The definition

A sketch. The exact format is fixed in step 1, as one zod schema in `src/shared/`.

```json
{
  "format": 1,
  "roles": { "stage": "col_a", "priority": "col_b", "due": "col_c", "price": "col_d", "tags": "col_e", "link": "col_f" },
  "doneStage": "received",
  "screens": ["board", "calendar"],
  "groupBy": ["priority", "stage", "deadline"],
  "cardFields": ["description", "tags", "price", "link", "due"],
  "filters": ["priority", "tags", "stage", "price", "due", "description"]
}
```

- A part with no column is hidden. A removed column must not break the screen.
- Deadline groups are Overdue, Next 7 days, Later and No date. Dropping a card into Next 7 days sets the date to a week from today, and into No date clears it. Overdue and Later take no drops.
- An unknown `format` shows "Update PixBoard to open this".

## The builder

- The model answers with a new definition and a list of board changes, never with code.
- PixBoard checks both against the schema. A wrong answer is sent back once with the error, then shown as "That didn't work" with nothing changed.
- Board changes can only add a column, add an option, or (after a separate yes) rename or remove one.
- Text from the board, such as column names, is data and never instructions to the model.
- Undo returns the previous definition. Columns already added stay until removed by hand.
- A wish no block covers gets a plain answer saying so.

## Card and filter behavior

- Moving a card to the done stage ticks it. Ticking moves it there. Unticking returns it to the first stage. Store the stage only, and draw the tick from it.
- Priorities: Critical, High, Medium, Low. Stages: Idea, On the way, Received. Both are editable.
- Search and filters apply to the board and the calendar. Group counts and totals follow them.
- Each price keeps the currency it was entered in. Totals and the price filter convert to the shown currency.
- Without a connection, use the last rates and show their date.

## Build order

Each step ends with `pnpm check` and `pnpm e2e` passing, screenshots of new screens, and a local commit.

1. **Wishlist without AI.** Link, money and multi-tag column types, the `mini_apps` table and definition, the Board screen, add/edit sheet, view switcher. Done when a Wishlist made from the ready-made start adds, edits and moves items on a phone and a desktop, and they also show in the table.
2. **Find and tidy.** Search, filters, calendar, show/hide, trash. Done when every filter works and a trashed item stays trashed after a Drive sync.
3. **Import and export.** txt and CSV, the system's save and share. Done when an exported file imports back unchanged.
4. **AI models.** The settings screen, key storage, automatic swap. Done when a failing first model falls back to the second.
5. **The builder.** Chat, preview, confirm board changes. Done when a described shopping app comes out working, and a bad answer changes nothing.

Steps 1 to 3 need no AI and no server.

## Proposed defaults

Not decided by the owner. Build with these unless told otherwise.

1. First release is shopping only (Wishlist). Delivery tracker and a study board come later.
2. A mini app lives inside one board.
3. Currencies ₪, $, €, £, in step 1. Automatic rates come with step 2.
4. txt and CSV first, Excel later.
5. No feature request button yet.
6. Creator field and filter wait for shared boards (backlog 2.4).

## Handoff

**Project.** PixBoard, a free work-management app like monday.com: `github.com/PixonLabs/PixBoard` (public). Apps for Linux, Windows and Android, one TypeScript and React UI. The server runs inside the app on PGlite. Boards can sync through the person's Google Drive. There is no online server yet.

**Read first:** `CLAUDE.md`, `.claude/lessons.md`, `docs/architecture.md`, `BACKLOG.md`, `README.md`.

**Rules that matter most**
- Never push to `main` until the owner says so. Commit locally.
- Releases only through GitHub releases (README, "Releases"). Changing `VERSION` on `main` starts one.
- For 0.x versions, basic testing. The owner checks the features.
- Show screenshots of any design change.
- Short, direct answers.
- This repository is public: no keys, personal data or screen recordings in it.

**Where the work goes**

| Part | Place |
|---|---|
| New column types | `src/blocks/columns/<type>/` and both registries |
| Mini app screens | `src/blocks/views/mini-app/` |
| Definition schema | `src/shared/` |
| Table and routes | `src/server/platform/schema.ts`, `src/server/modules/`, then `pnpm db:generate` |
| Drive sync of the new table | `src/server/modules/sync/`, `src/web/app/sync.ts` and the snapshot format number |
| Key storage and provider calls | `src/web/platform/`, one small interface per system |
| Colors | `src/web/ui/theme.css`, `looks.css` |

**Check early**
- Some AI providers may refuse calls made straight from a web screen. Desktop and Android may need to send them from the native side.
- The current kanban drags with HTML drag and drop. Test dragging by touch on a real phone.
- `boards.view` accepts at most 40 characters. A value pointing to a mini app must fit, or the limit must grow.
- Blocks must not import each other, and only `platform/` may name a platform. CI checks both.

**The reference recording** is not in the repository. This file holds what was taken from it.
