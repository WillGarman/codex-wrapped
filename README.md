# Codex Wrapped

See your longest streak, which prompts used the most tokens, and how many hours your agents worked.

[**Make your Wrapped**](https://codexwrapped.com) · [Try the demo](https://codexwrapped.com/?story=demo)

## Get started

Pick a year, click **See my Wrapped**, then choose how to read your sessions.

- **Choose folder** — Select `~/.codex/sessions` to see your recap in the browser.
- **Copy prompt** — Paste it into Codex to include archived sessions and get an offline HTML recap. [Requires Node.js 20+](docs/skill.md).

At the end, pick a card design, then save a PNG or share a link.

## Privacy

Your session files stay on your device. No sign-in required.

- **Prompts** can appear on screen during a folder recap. Cards and shared links exclude prompt text.
- **Share links** contain the exact numbers on your card. Anyone with the link can read them, and links can’t be revoked.
- **[Site analytics](docs/analytics.md)** count visits and actions. You can turn them off under **Privacy**.

## Run locally

Use Node.js 22.18+ and npm. No environment variables are needed for recaps.

```sh
npm ci
npm run dev
```

<details>
<summary>Tests and deployment</summary>

```sh
npm test
npm run build
npx playwright install chromium
npx playwright test
```

Keep the dev server running on port 5173 for Playwright, or set `BASE_URL` to a preview. The build also generates the offline exporter, hosted skill, and share preview renderer.

Deploy the repository root with Vercel’s Vite preset. [Analytics setup](docs/analytics.md) is optional.

</details>

[CLI and counting method](docs/collector.md) · [Codex skill](docs/skill.md) · [MIT license](LICENSE) · [Third-party licenses](public/licenses.txt)

Inspired by [Git Wrapped](https://git-wrapped.com/). Independent of OpenAI.
