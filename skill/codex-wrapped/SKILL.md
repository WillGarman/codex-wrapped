---
name: codex-wrapped
description: Create a private yearly Codex activity summary for Codex Wrapped using the bundled local exporter. Use when explicitly asked to run Codex Wrapped or export yearly Codex usage statistics.
---

# Codex Wrapped

Create a local summary for the year the user chooses, then help them preview and import it at https://codexwrapped.com. The exporter runs on the user's computer.

## Export

1. Use the requested year, or the current local calendar year if none was given. Years from 2025 onward are supported. For an invalid year, explain the supported range and ask for a valid year.
2. Locate this skill's `scripts/wrap.mjs`. Confirm Node.js is available. Use the bundled script only. Do not inspect, copy, or send raw Codex logs to the conversation or any agent.
3. Choose a new file in the user's Downloads folder by default, such as `codex-wrapped-2026.json`. Use the selected year in the filename. Respect a user-specified destination. Avoid overwriting an existing file by choosing an unused name.
4. Run the exporter with the year and output path. Substitute actual absolute paths and quote them for the user's shell. For example, in a POSIX shell:

   ```sh
   node "/absolute/path/to/codex-wrapped/scripts/wrap.mjs" --year 2026 --out "$HOME/Downloads/codex-wrapped-2026.json"
   ```

   On Windows PowerShell, use the installed skill path and `$HOME\Downloads\codex-wrapped-2026.json` as the output path. If Downloads is unavailable, use another accessible local folder and report the location.
5. If the exporter fails, report the error and its suggested remedy without displaying private log contents. Do not install software or run downloaded commands on the user's behalf.

## Preview and share

Read only the generated summary JSON. Show the user a concise preview of its `year`, `sessions`, `prompts`, `projects`, `tools`, and `agents` totals. Label `agents` as agent calls. Include `tokens` when available. When present, show `swarm.spawned` as confirmed subagents, `maxInSession` as the most spawned in one session, and `peakParallel` as the most active at once. Break recorded usage into `mainTokens`, `subagentTokens`, and `otherTokens`. Treat null values as unavailable. Never estimate unrecorded usage. You may also summarize the busiest day or hour using `days` and `hours` when counts are present. Explain that the exporter keeps the file local and Codex sees the previewed aggregates. Give the exact output path and direct them to https://codexwrapped.com to drop the summary JSON into the page themselves. The website processes the import locally in their browser. Do not upload it, open a browser, or send data anywhere.

If the user explicitly asks for parallel interpretation and subagents are available, share only the relevant aggregates with them. These figures are shared with Codex and the selected subagents for interpretation. Assign five short reviews when supported:

- Timing and hours, using the 24 hourly counts.
- Models, using model names and their prompt counts.
- Projects and sessions, using their totals and prompt counts.
- Agents and tools, using their totals.
- Active days and streaks, using daily counts.

Ask each reviewer for a concise interpretation grounded in the supplied figures. Combine the findings and distinguish observations from guesses. Never provide raw logs, prompts, code, paths, session identifiers, or other private content to agents. If delegation is unavailable, interpret the totals yourself.

## Useful prompts

- `$codex-wrapped Make my Codex Wrapped for last year.`
- `$codex-wrapped Export my 2026 summary to my Downloads folder.`
- `$codex-wrapped Explain my yearly totals with parallel reviewers.`
