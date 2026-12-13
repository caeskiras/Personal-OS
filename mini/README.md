# Personal OS in Telegram

[Open the Mini App](https://t.me/personalos_posbot?startapp) or use **Открыть** in the bot chat after pressing **Старт**. The chat button and profile launch the same [static workspace](https://caeskiras.github.io/Personal-OS/app/).

## Accounts and storage

In Telegram the Mini App sends signed launch data to the Supabase `pos-sync` function over HTTPS. The function checks [Telegram's Ed25519 signature](https://core.telegram.org/bots/webapps#validating-data-for-third-party-use), bot ID and timestamp. Only the verified numeric Telegram ID selects the workspace. A session lasts one hour. Reopen from Telegram to refresh it. The separate web account and its Supabase project are unchanged.

The function reads and replaces a versioned JSON workspace in a private Postgres schema. A write must match the current revision. Reopen on another device to load the latest data. If several devices edit at once, reload the stale device and reapply any unsaved change. Each request is limited to 3 MiB including the signed launch data. Wait for save confirmation before closing. Internet is required. The running focus timer and local theme preference stay on the device.

In a regular browser, records remain local to the current browser profile and origin in IndexedDB. Clearing site data removes them. Telegram can offer to copy existing records from the same webview into the signed-in account. Confirm only if the records belong to you. The original copy stays on that device. Existing cloud record IDs take precedence. No records are automatically uploaded from a shared device.

Settings offers a JSON export. Check that the download completed before clearing data. Some Telegram clients restrict downloads. Keep exported files private.

This build has no public booking links or chat message handler. The app does not require a bot token.

## Set up a separate backend

1. Apply only [the Mini App schema](../supabase/mini/workspaces.sql) as the database owner in a fresh Supabase project. The Next.js migrations target a different database.
2. Set the production bot ID and allowed origin in [pos-sync](../supabase/functions/pos-sync/index.mjs). Deploy its contents as a Supabase Edge Function named `pos-sync`. Use the built-in server-side `SUPABASE_DB_URL`. Configure [custom authentication](https://supabase.com/docs/guides/functions/function-configuration) for this function only. The handler validates every data request with Telegram before querying Postgres.
3. Update the function URL in `mini/client.js` and the matching CSP in `demo/build.mjs`. Never bundle server credentials. Check that a POST from the configured origin without signed launch data returns HTTP 401.

## Build and publish

1. Run `npm ci`, `npm test` and `npm run mini` from the repository root.
2. Serve `dist/app/` over HTTPS on an origin you control. Keep the HTML, CSS, JS and license file together. Use a dedicated origin when hosting alongside unrelated apps, since browser storage is shared across paths.
3. In BotFather, set **Main App** and **Menu Button** to the same HTTPS directory URL with a trailing slash. Select **Fullsize** and name the menu button **Открыть**.
4. Open the bot in Telegram. Check that **Модули → Задачи** opens and the Telegram back button returns to the catalog. In a disposable browser profile, add a task and reload to check persistence.

The separate `npm run demo` command builds the sample-data preview. Deploying that preview alone does not update the Mini App.
