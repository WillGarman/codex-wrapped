# Codex Wrapped

See your year in Codex, from your longest streak to the prompt that used the most tokens.

[**Make your Wrapped**](https://codexwrapped.com) · [Try the demo](https://codexwrapped.com/?story=demo)

<a href="https://github.com/user-attachments/assets/015f4d34-c353-4278-bbe2-fc9ef89f5870" title="Watch in HD with sound">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="public/preview.png">
    <img src="https://github.com/user-attachments/assets/2f61beb2-b447-49fc-86b8-4bf8ce094b70" width="100%" alt="Watch the 28-second Codex Wrapped demo in HD with sound">
  </picture>
</a>

## Get started

Pick a year, click **See my Wrapped**, then choose how to read your sessions.

- **Choose folder** — Select `~/.codex/sessions` to see your recap in the browser.
- **Copy prompt** — Paste it into Codex for an offline HTML recap that includes archived sessions. Requires Node.js 20+.

At the end, pick a card design, then save a PNG or share a link.

## Privacy

Your session files stay on your device. No sign-in required.

- **Prompts** can appear on screen when you use a folder. Cards and links exclude prompt text.
- **Share links** reveal your card’s exact totals to anyone with the link. You can’t revoke them.
- **[Site analytics](docs/analytics.md)** use a random browser ID for 30 days to count visits and actions. Turn them off under **Privacy**.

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
