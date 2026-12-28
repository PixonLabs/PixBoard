# PixBoard

A free work-management app like monday.com.

It runs as an app on Linux, Windows and Android. Each app keeps its boards on the device and works without a connection or an account. Sign in with Google to also keep them in your own Google Drive, the same on every device where you choose that. A shared online version and a website come later. See the [architecture](docs/architecture.md) and [BACKLOG.md](BACKLOG.md).

## Download
From the [latest release](https://github.com/pixonlabs/pixboard/releases/latest):

- **Ubuntu, Debian and Mint:** `PixBoard-linux.deb`. Open it and press Install.
- **Windows:** `PixBoard-windows.exe`. It isn't signed yet, so Windows warns first: choose "More info", then "Run anyway".
- **Android 8 or newer:** `PixBoard-android.apk`. Allow your browser to install apps when Android asks.

To update, open Settings and press "Check for updates".

## Look
In Settings, "Appearance" picks one of three looks, each in light and dark: Liquid glass (the default), Midnight and Refined. With liquid glass, "Panel transparency" sets how see-through the panels are, from 0% (solid grey) to 100% (clear). Colors and the glass itself are in `src/web/ui/theme.css`; the other looks are in `src/web/ui/looks.css`.

## Run it from the code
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
- `src/desktop/` the Linux and Windows window
- `android/` the Android app around the same screens
- `src/shared/` types both sides use
- `tests/`, `e2e/` tests
- `drizzle/` database migrations

## Before you commit
`pnpm check` runs the types, the borders between blocks, the tests and the builds. `pnpm e2e` runs the browser tests after that.

After changing `src/server/platform/schema.ts`, run `pnpm db:generate --name what_changed`.

## Build the apps
- `pnpm desktop` packs the app for the system you are on into `dist/release/`.
- `pnpm android` makes an APK in `android/app/build/outputs/apk/release/`. It needs Node 24, Java 21 and the Android SDK (`ANDROID_HOME`). Without the release key it is signed with a test key, and can't update a released app.

## Google sign-in
The installed apps need their own Google clients before anyone can sign in. Set them up once:

1. Create a project in the [Google Cloud console](https://console.cloud.google.com).
2. Enable the Google Drive API and the Google Picker API (the second one is for importing a model list or a board from Drive on Linux and Windows).
3. Set up the consent screen: External, with the scopes `https://www.googleapis.com/auth/drive.appdata` and `https://www.googleapis.com/auth/drive.file`. On "Branding", give the home page `https://pixonlabs.github.io/PixBoard/`, the privacy policy `https://pixonlabs.github.io/PixBoard/privacy.html` and the authorized domain `pixonlabs.github.io`. Those two pages are in `docs/`, served by GitHub Pages (repository Settings, Pages: branch `main`, folder `/docs`). Then press **Publish app**. While it is in "Testing", sign-ins end after 7 days and only listed people can use it.
4. Create an OAuth client of type "Desktop app", for Linux and Windows. Save its id and secret as the Actions secrets `GOOGLE_DESKTOP_CLIENT_ID` and `GOOGLE_DESKTOP_CLIENT_SECRET`. A release without them can't sign in on these two.
5. Create an OAuth client of type "Android" with the package `com.pixonlabs.pixboard` and the SHA-1 `C1:6C:FB:5D:FB:0B:54:2B:2F:E9:F6:B5:5C:86:8B:B9:3C:74:0D:4D`, the public fingerprint of the release key. Nothing goes into the code.

To try it from the code, set the two variables when you run `pnpm desktop`. An APK signed with a test key can't sign in, unless that key has an Android client too.

## Hosting
Not set up yet. It needs a Cloudflare account, a Neon database and a Google sign-in client.

1. Create a Neon database. Run `DATABASE_URL=... pnpm db:migrate`.
2. Run `pnpm wrangler hyperdrive create pixboard --caching-disabled --connection-string=...` and put the id in `wrangler.jsonc`.
3. Put the site's address in `APP_URL` in `wrangler.jsonc`.
4. Create a Google OAuth web client with the redirect address `APP_URL/api/auth/callback/google`.
5. Run `pnpm wrangler secret put` for `AUTH_SECRET` (a long random text), `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
6. Run `pnpm run deploy`.

## Releases
The installed apps update themselves from this repository's releases, so it has to be public. Releases need one Actions secret, set up once: `ANDROID_KEYSTORE_PASSWORD`, a random password of 20 characters or more. For sign-in there are two more, see "Google sign-in".

The first release makes the Android signing key and keeps it in a draft release, locked with that password. Never publish or delete that draft, and keep the password: without them, installed Android apps can never be updated.

1. Set the new version (x.y.z) in `VERSION`.
2. Add a `### x.y.z` section below with what changed.
3. Run `scripts/release-check.sh` and commit.
4. Push to main. GitHub Actions builds the three apps, creates the tag and publishes the GitHub release with them.

## Changelog

### 0.21.0
- An AI app page named after a type, such as a page of courses, shows only that type.
- A new AI app keeps the type of an item in one column, not two.
- AI app pages no longer have buttons that repeat the tabs, or a second button for the same column.
- An app with such one-type pages can't be opened by 0.20.0 or older.
- Long lists, such as currencies, now have a search box.
- If the builder can't read an internet address, you keep the rest of its answer.

### 0.20.0
- Reorder your AI models with up and down arrows on each row in Settings, AI models.
- Tags and priority have 16 colors instead of 5. A board that uses the new colors can't be opened by 0.19.1 or older.
- In AI apps, "Show and hide" can also hold the currency converter and let you pick each option's color.
- PixBoard finds a wrong currency conversion itself, and no longer asks you which of two made-up amounts is right.
- When a column's own conversion is enough, it is turned on and no extra function is made.
- A change no longer drops the pages it doesn't mention, and if the app's logic can't be written you still get the rest.

### 0.19.1
- PixBoard understands more of the ways AI models describe an app's logic. If one part still can't be made, you get the rest and are told what was left out.
- Asking for converted totals uses the built-in conversion, not a function the AI writes.
- Changing a column's currency settings is no longer silently ignored.
- An app that doesn't convert money no longer loads exchange rates.

### 0.19.0
- The AI can write an app's logic too: values and totals it works out, buttons that change items, and rules that act by themselves after your change. Before, it said it couldn't.
- A new Functions tab shows each one in plain words with its examples and code. When the AI's example and its code disagree, you pick which is right.
- An app can read a few internet addresses, only reading, and only after you allow each one. Your items are never sent there.
- Functions convert money too, at the same rates as the converter.
- Keep asks which rules and addresses the app may use by itself.

### 0.18.0
- Ask the builder for currencies and each price gets a currency picker, with totals, charts and numbers converted to one currency.
- Ask for a currency converter and the app gets one: pick the shown currency, use live or your own exchange rates, and see when they were updated.
- Exchange rates come from ExchangeRate-API once a day and are kept on the device, so converting also works offline.

### 0.17.0
- Apps the AI makes are now built like on monday: it first fills the table from your message, then writes each page in React. This works on computer and phone.
- Each page is run hidden before you see it, and mistakes go back to the AI, up to 3 tries. A page that freezes is stopped, and pages can't reach the internet or your files.
- The builder has a Data tab, shows the two steps as it works, takes longer messages, and Keep can add the items from your message to the board.
- Apps you already have open as before, and become React pages the first time you change them.
- A slow AI model no longer holds up the build: the next one is asked too. A lost connection is waited for instead of failing every model.

### 0.16.0
- Exporting and importing boards and AI models asks "this device" or "Google Drive" on Linux and Windows.
- When the copy in Google Drive can't be read, Settings can delete it and save again.
- Files of the wrong type are hidden when picking a file to import, and a wrong file is refused with a clear message.

### 0.15.1
- Kanban columns have a visible background behind their cards, on boards and in mini apps.

### 0.15.0
- The done counter is hidden while a mini app is open.
- Export a board to a file or to Google Drive from its menu, and import it from either on the New board screen.

### 0.14.2
- When an AI model is at its limit or busy, the builder asks another one at once instead of waiting.
- A cut-off or unusable answer is handed to another model, with what was wrong with it.
- Fewer refused answers: broken JSON is repaired where possible.
- Losing the network no longer rests your AI models for 5 minutes.
- Adding a second hierarchy or list no longer replaces the first one.
- Money takes any currency. A new money column starts with your region's.
- The date lane "Overdue" is now "Before today".

### 0.14.1
- Asking the builder to change a column no longer adds a second copy of it, which left screens empty.
- "To do, Working, Done" now counts as progress: cards get status squares and "1 of 2 done".
- Renaming the stages keeps each item where it was.
- A kanban lane no longer shows its count twice.

### 0.14.0
- Settings is a short menu, and each part opens its own screen.
- Each saved AI model folds to its name and model, and tapping it shows its buttons.
- Things can be inside other things: a lesson in a course in a path, or a task in a chapter. Ask the builder for it.
- A card can show what is inside it, how much is done, and a line to add more.
- If you ask for it, status follows: moving a parent moves what is inside, and a parent moves when everything inside agrees.

### 0.13.1
- When a free AI service says to wait a few seconds, the builder waits and carries on, and it sends less with each request.
- Fewer refused apps over column types.

### 0.13.0
- AI models can be exported to a file and imported on another device, from the device or Google Drive. You see what will be added, updated and skipped before anything changes.
- Models that can read images carry a "Vision" tag.
- AI models can be turned off without deleting them.

### 0.12.2
- When the AI fails, the builder says what happened to every model, tries a busy one once more, and asks again for a shorter answer when one is cut off.
- An answer with an extra "$schema" line is no longer refused.

### 0.12.1
- The builder copes with more of what models send: unchanged parts named by id, and columns named by their name.

### 0.12.0
- The app builder remembers how you rated its answers and uses it in your next apps. Settings shows what it remembers, and you can forget it.
- On Linux, the next update no longer fails with "pkexec must be setuid root" after PixBoard restarted itself to update. If you see that now, close PixBoard, open it again and update.

### 0.11.0
- Right-click (hold on a phone) a board, group, item, column or mini app to rename or delete it.
- Boards have a ⋮ menu with Rename and Delete.

### 0.10.0
- Export a builder chat to a file, or share it on Android.
- The app builder shows what each answer really changed, and gives the AI one more try when nothing did.
- You can rate an answer: "Not right" makes the AI compare what you asked for with the app and fix it.
- Filtering a mini app by the column its lanes show now hides the other lanes, and a filter on one column is named after it.
- Add items from the kanban, in any lane.
- The item panel has a Save button, and long item names wrap instead of being cut off.

### 0.9.0
- Linux and Windows: when PixBoard's parts can't make what you ask for, the app builder can write its own screen. It runs locked, with no internet, and can only work with its own board. On Android such a screen says it works on the computer.

### 0.8.5
- Mini apps can let you drag cards from one lane to another: ask the app's chat for it. On a phone, hold a card first.
- The app builder no longer claims what its apps can't do, and reads one more shape of answer.

### 0.8.4
- The app builder keeps working when you leave the chat. Come back to see its progress or the answer.

### 0.8.3
- On Linux, "Install and restart" no longer freezes while it asks for your password, waits for system updates to finish, and says why it failed. From an older version, install this one once by hand.
- The app builder accepts many more shapes of answer from AI models.
- A smaller timer and tighter chat buttons.
- A slow model gets 5 minutes to answer, not 3.

### 0.8.2
- In the app builder's chat you can reply to, copy, edit and delete messages, send one again and ask for a new answer.
- The chat shows a timer and the steps of each request, and says when a message got no answer.
- Building an app is faster with Gemini, and fails less: PixBoard asks for a clean answer, accepts more of what models send, tries to fix it up to 3 times and says what went wrong.
- Copy works on Linux and Windows.

### 0.8.1
- Testing an AI model shows the result under that model, with the service's reason, and gives up after a minute.
- On a wide window the left bar is wider, and Home and Settings are centered and bigger. The scrollbar is slim and matches the look.
- Editing an AI model shows dots for the saved key.
- With Google Drive chosen, your AI models and their keys sync between your devices.

### 0.8.0
- Mini apps can now have a calendar, charts, filters, show and hide, and a trash. Ask for them in the app's chat.
- The trash restores deleted items or deletes them for good.

### 0.7.3
- The AI model list works like PixDroid's: automatic swap on top, models you can reorder, a note when one is being skipped, and a "?" guide with eight services.

### 0.7.2
- Linux downloads are now the .deb only. If you use the AppImage, download the .deb once. Your boards stay.

### 0.7.1
- Linux has an installer (.deb). The AppImage now adds itself to the app menu, with the PixBoard icon.
- On Linux and Windows the title bar is part of the app.

### 0.7.0
- Mini apps: describe an app in a chat, try it live, and press Keep. In the Linux, Windows and Android apps, with your own AI key (Google, Anthropic, OpenAI or a compatible service).
- Apps show up on the main screen under "Mini apps" and next to the board's views.
- New column types: Money, Link and Tags. A Tag column can now count as progress.

### 0.6.1
- Sign in with Google now works on Linux and Windows.
- When Google refuses a sign-in on Android, PixBoard says why.

### 0.6.0
- Settings has "Developer options", with a debug mode that keeps a log of errors on this device.
- A self-test checks boards, storage, Google sign-in and updates.

### 0.5.0
- Sign in with Google in the apps.
- Settings has "Where boards are saved": this device, or your Google Drive.
- The main screen shows your recent boards, with a "New board" button that opens its own screen.
- Settings has a choice of look: Liquid glass, Midnight or Refined. The logo matches it.

### 0.4.0
- Settings has "Check for updates", and offers the newer version with what it changes.
- A "Previous versions" tab shows what changed in each version.
- New liquid glass design in light and dark.
- New logo and app icons.
- Settings has "Panel transparency".

### 0.3.0
- PixBoard is now an app for Linux, Windows and Android.
- Your boards are saved on your device. No account or connection needed.
- Settings has "Update version", which downloads and installs the latest release.

### 0.2.0
- The first version you can use, on your own computer.
- Boards from templates: shopping list, study plan or empty.
- Table, kanban and checklist views, on desktop and phone screens.
- Status, date, checkbox, number, tag and text columns that you can add and remove.
- Notes, search, undo, and a dark mode.

### 0.1.0
- Base repository structure, CI and release workflow.
