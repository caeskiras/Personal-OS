# Personal OS

Plan a day, track a routine and review the week in one dashboard. Personal OS brings tasks, habits, focus sessions and personal records together in a Russian-language web app built with Next.js and Supabase.

[Run offline](#try-the-demo) · [Contribute](CONTRIBUTING.md) · [Release notes](CHANGELOG.md) · [MIT license](LICENSE)

![Personal OS in dark mode with today's tasks, habits, calendar and focus time](docs/images/today.png)

## Try the demo

**No account, database or API keys required.** Build the demo locally with Node.js 22.12+ and npm.

```sh
git clone https://github.com/caeskiras/Personal-OS.git
cd Personal-OS
npm ci
npm run demo
```

Open `dist/personal-os.html`. The demo uses the app's dashboard and analytics components with fictional data. It works offline and resets when you reload the page.

1. On **Сегодня** (Today), check off a task and mark a habit complete.
2. Select a date in **Календарь** (Calendar) to see that day's records.
3. Switch to **Аналитика** (Analytics). Compare **Неделя** (Week) with **Месяц** (Month) or **Всё время** (All time).
4. Use the sun or moon button to change the theme.

The demo covers these two screens. The full app adds persistent records, module editors, sign-in and public booking links.

<details>
<summary>See the analytics screen in light mode</summary>

![Monthly analytics for tasks, habits, focus, goals, workouts, sleep, nutrition and finances](docs/images/analytics.png)

</details>

## What you can do

| Workflow | Modules | Example |
| --- | --- | --- |
| Plan a project | Projects, Tasks, Goals | Break a project into tasks, set due dates and track milestones. |
| Build a routine | Habits, Focus | Schedule habits by weekday and record timed focus sessions. |
| Review your health logs | Workouts, Nutrition, Sleep | Compare training time, meals and sleep over the same period. |
| Keep a record | Journal, Finance | Write a tagged entry and track spending by category. |
| Manage your time | Calendar | Combine module events in one view and share available booking slots. |

Choose and reorder all 11 modules. The dashboard follows that order. Eight modules also have trend charts. The interface currently uses Russian labels and a Monday-first calendar.

## Run the app

The demo is the easiest starting point for a new contributor. The full application requires a **compatible Supabase project** with Auth, the application tables and row-level access policies.

> **Database setup is incomplete in this release.** The checked-in SQL files are historical snapshots. The migrations skip 0007–0019 and an early migration disables row-level security. Do not run these files in sequence against a live database. See [development notes](docs/development.md) for what is available.

If you already have a compatible development database, install dependencies with `npm ci`, copy [the example environment file](.env.example) to `.env.local` and fill in the values for that project. Keep the service role key server-side. Run `npm run dev` and open [localhost:3000](http://localhost:3000).

## Help improve Personal OS

Try a task on your phone. Was the completion count clear? Could you find yesterday's entries? [Share one observation](https://github.com/caeskiras/Personal-OS/issues/new?template=feedback.yml) in English or Russian. Use the fictional records in the demo when sharing screenshots.

For code contributions, start with the [contributor guide](CONTRIBUTING.md) and run `npm test`. The tests cover dashboard calculations and booking slots without a Supabase connection.

## License

Personal OS is distributed under the [MIT license](LICENSE). The standalone demo includes notices for its dependencies.
