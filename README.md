# Codex Wrapped

[Open codexwrapped.com](https://codexwrapped.com) to turn a calendar year of local Codex activity into a seven-chapter story and a shareable image.

![Codex Wrapped sample recap](public/preview.png)

## Use it

Choose a year and click **Get my Wrapped**. Select the sessions folder in your Codex home, usually `~/.codex/sessions`. You can also run the [Codex skill](docs/skill.md) or the [standalone Node exporter](docs/collector.md) to include archived sessions. Drop the summary JSON onto the site. The demo uses synthetic data. Open a shared card and select **Get my Wrapped** to compare the two recaps locally.

Use the arrow keys, tap the sides or swipe to change chapters. The playback control pauses the story. Reduced-motion users start paused. The last chapter opens a card editor with four layouts, five palettes and three export sizes.

## Data boundaries

- The production site serves static files. No accounts, cookies, application backend, analytics or third-party assets are required. The production content security policy blocks network connections from app code.
- The browser worker reads selected session logs and returns only normalized summary statistics. Raw prompts, paths and account identifiers are excluded. The Node exporter uses the same collector, reads active and archived sessions and never overwrites its output.
- The optional skill shows the aggregate summary to Codex. Its parallel review mode gives five reviewers selected statistics. The standalone browser flow needs no agents or model access.
- Card links contain a versioned array of numbers in the URL fragment. They include the exact displayed metrics and persona ID, never hourly or daily records. They are public to anyone who receives them, can be edited and cannot be revoked. No server stores a leaderboard.
- The project is independent of OpenAI. Coverage depends on local retention and Codex log formats. Cloud-only activity is unavailable. See the [counting method](docs/collector.md) for details.

## Develop

Use Node 22.18+ and npm. Run `npm ci`, then `npm run build:tools` and `npm run dev`. Run `npm test`, `npx tsc --noEmit` and `npm run build`. Use `npx playwright install chromium` then `npx playwright test` with the dev server on port 5173, or set BASE_URL for a preview. Fixtures contain no customer data.

Vercel builds the skill ZIP and exporter before running Vite. Deploy the repository root with the Vite preset. No environment variables are needed. Keep secrets, real session files, generated reports and walkthrough recordings out of Git.

## Credits

Inspired by [Git Wrapped](https://git-wrapped.com/). The artwork, app and story are original. Fonts are Archivo, DM Sans and IBM Plex Mono under the SIL Open Font License. Icons are from Lucide. The exporter bundles fzstd with its license.
