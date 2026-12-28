---
name: codex-wrapped
description: Build an interactive yearly Codex Wrapped recap or export a JSON summary from local Codex sessions when the user requests it.
---

# Codex Wrapped

Return one ready-to-open local HTML file for the requested year. Default to the current local year. Use JSON instead only for an explicit summary export or comparison.

## Run locally

Use a computer with the user's Codex history and Node.js 20 or newer. No installation, sign-in or restart is needed. Leave `CODEX_HOME` unchanged. The exporter reads `sessions` and `archived_sessions` under that directory or `~/.codex`. Let the exporter read the files. Keep raw logs and the finished file out of network requests and agent messages.

Use the bundled `scripts/wrap.mjs` if this skill is installed. For the hosted skill, download https://codexwrapped.com/wrap.mjs to a fresh temporary directory over HTTPS. Check its SHA-256 against the digest below before running it. If it differs, fetch https://codexwrapped.com/skill.md and the exporter again once. Stop if they still disagree.

<!-- exporter-digest -->

Run the downloaded or bundled file with the selected year and an unused output filename. For example, from the temporary directory on macOS or Linux:

```sh
node wrap.mjs --year 2026 --out "$HOME/Downloads/codex-wrapped-2026.html"
```

On Windows use `node .\wrap.mjs --year 2026 --out "$HOME\Downloads\codex-wrapped-2026.html"` in PowerShell. Substitute the requested year in both places. For a summary use the `.json` extension. Prefer the user's chosen destination, then Downloads or another writable local folder. Never overwrite an existing report.

## Deliver

On success, link directly to the local file and include the year. For HTML, leave activity counts, rankings and prompt excerpts out of progress updates and the delivery message so the user can discover them in the recap. The HTML contains the complete animated recap and opens offline in a browser. It needs no import. For JSON only, tell the user to select **Import JSON** in the comparison window or drop it on https://codexwrapped.com. Surface any incomplete-data warning. Do not publish the file or create a public link.

If the computer lacks local history or Node, point to **See my Wrapped → Choose folder** at https://codexwrapped.com on the computer with the sessions. If a year has no prompts, report that and suggest another year. Do not substitute demo data.

If the user separately requests interpretation, use only the aggregate JSON. If they explicitly request parallel reviewers, give each reviewer only the required totals. Never share logs, prompt excerpts, paths or identifiers with reviewers.
