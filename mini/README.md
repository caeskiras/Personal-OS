# Personal OS in Telegram

[Open the Mini App](https://t.me/personalos_posbot?startapp) or use **Открыть** in the bot chat after pressing **Старт**. The chat button and profile launch the same [static workspace](https://caeskiras.github.io/Personal-OS/app/).

## What stays on the device

The static build uses the same module editors as the web app. It stores records in IndexedDB in the current browser or Telegram webview. A different browser or phone has a separate workspace. People sharing the same browser profile and origin may see each other's entries. Clearing site data removes them.

Settings offers a JSON export. Check that the download completed before clearing data. Some Telegram clients restrict downloads. Keep exported files private.

This build has no account login, cloud sync, public booking links or chat message handler. It uses Telegram launch parameters only for interface features. The app does not require a bot token.

## Build and publish

1. Run `npm ci`, `npm test` and `npm run mini` from the repository root.
2. Serve `dist/app/` over HTTPS on an origin you control. Keep the HTML, CSS, JS and license file together. Use a dedicated origin when hosting alongside unrelated apps, since browser storage is shared across paths.
3. In BotFather, set **Main App** and **Menu Button** to the same HTTPS directory URL with a trailing slash. Select **Fullsize** and name the menu button **Открыть**.
4. Open the bot in Telegram. Check that **Модули → Задачи** opens and the Telegram back button returns to the catalog. In a disposable browser profile, add a task and reload to check persistence.

The separate `npm run demo` command builds the sample-data preview. Deploying that preview alone does not update the Mini App.
