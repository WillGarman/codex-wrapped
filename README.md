# Codex Wrapped

[Open codexwrapped.com](https://codexwrapped.com) to turn a calendar year of local Codex activity into a story of up to eight chapters and a shareable image.

![Codex Wrapped sample recap](public/preview.png)

## Use it

Choose a year and click **Open sessions**. Select the sessions folder in your Codex home, usually `~/.codex/sessions`. You can also run the [Codex skill](docs/skill.md) or the [standalone Node exporter](docs/collector.md) to include archived sessions. Drop the summary JSON onto the site. The demo uses synthetic data. Open a shared card and select **Open sessions** to compare the two recaps locally.

Select a number on the landing page to preview prompts, streaks, subagents or runtime for the selected year. The blue key opens the session picker. Scroll down to **How it works** for a rotating three-part guide. The guide pauses off screen and with reduced motion, and you can select a step directly.

Each chapter opens with a short introduction when the data supports one. Tap or click the right half of the screen to skip the introduction or advance from a result. Tap the left half to go back. The arrow keys work too. On a question, pick an answer to reveal the result. Each card stays open until you move on. Tapping right on the last result opens the share page. Swipe the card or choose a layout, then pick a color and format. **Share** opens the device share sheet when available and otherwise copies a link. **Save image** downloads a PNG. Going back returns to the same chapter. Guesses stay in the current story and never appear in a share card.

On **Top prompts**, choose **Show prompt text** to see local excerpts. Pick A, B or C to reveal the ranking. The counts cover each prompt’s main agent turn, including cached input. Reports from the skill or command line show the ranking by date and model without excerpts. The chapter only appears with attributable usage.

On the Agents chapter, choose **Share** to export confirmed subagents spawned, the most in one session, the most active at once and recorded tokens by agent type. The Agents layout appears when the report contains subagent activity. Its links omit your general recap metrics.

The **Runtime** chapter stacks recorded main agent and subagent time, then groups it into eight-hour workdays. Parallel agents count separately and runtime can include waiting. The comparison measures time only. Reports without timing data skip this chapter.

## Data boundaries

- The recap runs locally and needs no account. On codexwrapped.com, Vercel Web Analytics counts the initial landing page view. It receives the root URL without query parameters. Card links, imports, answers and recap navigation are excluded. The production content security policy allows connections only to the page view endpoint. Local builds and previews skip analytics.
- The browser worker returns normalized statistics and, separately, up to three short excerpts held in memory. Excerpts are hidden by default and excluded from reports, cards and links. They may contain private details, so check your screen before revealing them. The Node exporter uses the same collector, reads active and archived sessions and never overwrites its output.
- The optional skill shows the aggregate summary to Codex. Its parallel review mode gives five reviewers selected statistics. The standalone browser flow needs no agents or model access.
- Copying a link locally encodes the card’s exact totals and design settings in its URL. Anyone with the link can read or edit the numbers. Links cannot be revoked. They exclude prompts, paths, account details and activity history.
- When a person or preview service requests a `/share/` link, a Vercel function reads the numbers from the URL and generates metadata and PNGs on demand. The Open Graph image uses the selected format. X gets the same design in a wide frame. Responses request no caching. The app keeps no card database or image files. Vercel may log request paths and other apps may cache previews. Earlier `#card=` links still open locally and retain the generic preview.
- The project is independent of OpenAI. Coverage depends on local retention and Codex log formats. Cloud-only activity is unavailable. See the [counting method](docs/collector.md) for details.

## Develop

Use Node 22.18+ and npm. Run `npm ci`, then `npm run build:tools` and `npm run dev`. Run `npm test`, `npx tsc --noEmit` and `npm run build`. Use `npx playwright install chromium` then `npx playwright test` with the dev server on port 5173, or set BASE_URL for a preview. Fixtures contain no customer data.

Vercel builds the skill ZIP and exporter before running Vite. The last build step bundles the share renderer with the built HTML and Inter font. Deploy the repository root with the Vite preset. No environment variables are needed. Keep secrets, real session files, generated reports and walkthrough recordings out of Git.

## Credits

Inspired by [Git Wrapped](https://git-wrapped.com/). The artwork, app and story are original. Fonts are Inter and IBM Plex Mono under the SIL Open Font License. Icons are from Lucide. The exporter bundles fzstd with its license.
