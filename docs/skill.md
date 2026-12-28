# Codex Wrapped skill

On [Codex Wrapped](https://codexwrapped.com), choose **See my Wrapped → Copy prompt**. Paste it into Codex on the computer with your sessions and Node.js 20 or later. The prompt follows your selected year.

> Build my 2026 Codex Wrapped locally using https://codexwrapped.com/skill.md

Codex downloads the exporter, checks its SHA-256 against the [hosted skill](https://codexwrapped.com/skill.md), and runs it locally. Open the HTML file it returns in your browser. The story, questions and card editor work offline. You can replay the file at any time.

The exporter reads active and archived sessions. For HTML recaps, Codex sees the output path and any warnings. The file contains your aggregate report, including daily activity, and excludes prompt text. Share a card if you only want to share selected totals. Choosing a folder on the site shows short prompt excerpts automatically during the recap.

## Compare with a friend

Selecting **Compare my year** on a shared card changes the prompt to request a JSON summary. Use **Import JSON** on that page to compare totals. Your browser processes the comparison locally.

## Optional offline installation

The [skill ZIP](https://codexwrapped.com/codex-wrapped.zip) bundles the same instructions and exporter. Place its extracted `codex-wrapped` directory in `~/.agents/skills/` or `%USERPROFILE%\.agents\skills\` on Windows. Invoke it with `$codex-wrapped Make my Codex Wrapped for 2026.`
