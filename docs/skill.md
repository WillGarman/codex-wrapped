# Codex Wrapped skill

Download [codex-wrapped.zip](https://codexwrapped.com/codex-wrapped.zip). The archive contains the skill and its local exporter. Node.js is required on the computer running Codex.

## Install

1. Extract the ZIP.
2. Move the extracted `codex-wrapped` folder into your Codex skills folder. By default this is `~/.agents/skills/` on macOS and Linux, or `%USERPROFILE%\.agents\skills\` on Windows. You can also use the `.agents/skills` folder in a project to install it for that project.
3. Restart Codex if the skill does not appear immediately.
4. In Codex, type `$codex-wrapped Make my Codex Wrapped for 2026.`

The skill runs its bundled exporter locally, writes a summary to Downloads by default, and previews the totals. You can choose a different year or output location. The exporter does not upload your logs or summary. Codex sees the previewed aggregates. To view your Wrapped, visit https://codexwrapped.com and drop the generated JSON file onto the page yourself. The website processes the import locally in your browser.

## More prompts

- `$codex-wrapped Make my Wrapped for last year.`
- `$codex-wrapped Export my 2026 summary to my Downloads folder.`
- `$codex-wrapped Explain my yearly totals with parallel reviewers.`

Parallel interpretation is optional. When available, subagents receive relevant aggregate counts and model names to review timing, models, projects and sessions, agents and tools, and active days and streaks.
