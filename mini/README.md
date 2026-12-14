# Personal OS in Telegram

[Open the Mini App](https://t.me/personalos_posbot?startapp) or use **Открыть** in the bot chat after pressing **Старт**. The chat button and profile launch the same [static workspace](https://caeskiras.github.io/Personal-OS/app/).

On desktop and tablet clients with Telegram Mini Apps 8.0 or later, the app requests fullscreen on first launch. The client can decline the request. Use the expand or exit control in the header or sidebar to change the preference for this browser profile. Phones keep the normal expanded view.

## Accounts and storage

In Telegram the Mini App exchanges a signed launch with Supabase `pos-sync` over HTTPS. The function checks [Telegram's Ed25519 signature](https://core.telegram.org/bots/webapps#validating-data-for-third-party-use), bot ID and a five-minute timestamp window. Only the verified Telegram ID selects the workspace. The browser creates a random session secret in memory. Postgres keeps only digests, blocks a second session for the same launch and expires access within one hour. Reopen from the bot for a new session. Settings can revoke all Personal OS sessions. Other devices lock on their next server check. The separate web account is unchanged.

The function reads and replaces a versioned JSON workspace in a private Postgres schema. A write must match the current revision. Reopen on another device to load the latest data. If several devices edit at once, reload the stale device and reapply any unsaved change. Each request is limited to 3 MiB including the signed launch data. Wait for save confirmation before closing. Internet is required. The running focus timer and local theme preference stay on the device.

In a regular browser, records remain local to the current browser profile and origin in IndexedDB. Clearing site data removes them. Telegram can offer to copy existing records from the same webview into the signed-in account. Confirm only if the records belong to you. The original copy stays on that device. Existing cloud record IDs take precedence. No records are automatically uploaded from a shared device.

Settings offers a JSON export. Check that the download completed before clearing data. Some Telegram clients restrict downloads. Keep exported files private.

The calendar supports private meetings with optional reminders 5, 15, 30 or 60 minutes before the start. Guest contacts stay in the workspace. The assistant sends no guest invitations. The bot needs a separate token for Telegram commands and reminders only. Use /link to reserve one time slot in the Mini App or send `/link DD.MM.YYYY HH:MM 30` in the private bot chat (Moscow time, minutes). Only the first signed-in guest to confirm can book the slot. Share its URL privately. Anyone who receives the URL can view the time and organizer handle while the slot is available. The calendar checks both participants for overlapping meetings. Either party can cancel. Bookings made more than 15 minutes ahead include a reminder.

Use /shared to propose a task to one Telegram username. The service records the handle from a signed login or a verified private bot command. Unassigned invitations attach on registration. Notices wake the worker immediately with a scheduled fallback. Both parties receive confirmation after a booking. A recent known recipient receives a generic notification and must still match the handle to accept. For a new participant, send the invitation URL directly. Only the matching signed-in handle can claim it. Invitations expire after seven days. The recipient can preview the title and sender handle before accepting. Either participant can complete, reopen or close an accepted task. No other workspace entries are shared. Shared items are separate from the personal JSON export.

Use the bell inside a task to set or remove a one-time alarm. /reminders opens Settings with separate delivery switches for tasks and habits. Each login refreshes two automatic habit digests at noon and 18:00 in the device time zone. Scheduled weekdays are combined, and completing all habits due today skips the rest of the day. These replace legacy per-habit alarms. /stop mutes delivery and /alerts resumes it. Notifications omit private titles. Journal sketches are stored as pen strokes in the same workspace as journal text and count towards its size limit.

## Set up a separate backend

1. In a fresh Supabase project apply [workspaces](../supabase/mini/workspaces.sql), [security](../supabase/mini/security.sql), [bot tables](../supabase/mini/bot.sql) and [collaboration](../supabase/mini/collaboration.sql) in order, once each. Apply [inbox](../supabase/mini/inbox.sql) before enabling traffic. The Next.js migrations target a different database.
2. Set the production bot ID and allowed origin in [pos-sync](../supabase/functions/pos-sync/index.mjs). Deploy its contents as a Supabase Edge Function named `pos-sync`. Use the built-in server-side `SUPABASE_DB_URL`. Configure [custom authentication](https://supabase.com/docs/guides/functions/function-configuration) for this function only. The handler validates every data request with Telegram before querying Postgres.
3. Update the function URL in `mini/client.js` and the matching CSP in `demo/build.mjs`. Never bundle server credentials. Check that a POST from the configured origin without signed launch data returns HTTP 401.
4. Configure the bot ID, handle and URLs in [pos-bot](../supabase/functions/pos-bot/index.mjs) and the bot username in `mini/Tools.jsx`. Set the project URL in [cron.sql](../supabase/mini/cron.sql). Deploy pos-bot with custom authentication. It verifies Telegram's webhook secret or a single-use scheduler ticket before processing requests. Apply the cron file after the function is deployed. The inbox uses its tick function to dispatch events immediately.
5. Once the static app and avatar are live, put the bot token only in Supabase Edge Function Secrets as `PERSONAL_OS_BOT_TOKEN`. The next minute tick configures the bot. If another webhook is present, deployment stops at `different_hook` and leaves that integration unchanged. Check only status and last_tick in personal_os_mini.bot_state. A missing token reports waiting. The no_avatar status indicates that command setup worked but the profile image needs attention. Never paste the bot token in SQL or logs.
6. In a private chat, use /start to see shortcuts, /meeting for a new meeting and /meetings for the schedule. /stop mutes future reminders and /alerts resumes them. Delivery requires an active private chat and Telegram connectivity. No automatic invites or disclosure of guest names in notifications.

## Build and publish

1. Run `npm ci`, `npm test` and `npm run mini` from the repository root.
2. Serve `dist/app/` over HTTPS on an origin you control. Keep the HTML, CSS, JS, license file, `avatar.jpg`, `welcome.gif` and `welcome.jpg` together. Telegram fetches the looping animation for new /start replies. The JPEG serves as a fallback if Telegram rejects the GIF. Use a dedicated origin when hosting alongside unrelated apps, since browser storage is shared across paths.
3. In BotFather, set **Main App** and **Menu Button** to the same HTTPS directory URL with a trailing slash. Select **Fullsize** and name the menu button **Открыть**.
4. Open the bot in Telegram. Check that **Модули → Задачи** opens and the Telegram back button returns to the catalog. In a disposable browser profile, add a task and reload to check persistence.

The separate `npm run demo` command builds the sample-data preview. Deploying that preview alone does not update the Mini App.
