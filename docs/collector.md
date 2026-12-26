# Local Codex Wrapped collector

Download [wrap.mjs](https://codexwrapped.com/wrap.mjs) from Codex Wrapped. Run it with Node.js 20 or later on macOS, Linux, or Windows.

```sh
node wrap.mjs --year 2026 --out codex-wrapped-2026.html
```

Open the HTML file directly in a browser to play your recap offline. Use `--out codex-wrapped-2026.json` instead for a summary you can import on the site or compare with a shared card. Both formats contain the same aggregate data.

The collector uses the current calendar year by default. Set `CODEX_HOME` in your environment if your Codex installation stores its history outside `~/.codex`. The collector looks for plain `.jsonl` and Zstandard-compressed `.jsonl.zst` logs inside `sessions` and `archived_sessions`. It skips symbolic links and unreadable files.

`--out` writes a new file and refuses to replace an existing one. Omit it to print JSON to stdout. Progress goes to stderr. If the collector finds zero prompts, choose a year with user activity when creating a Wrapped report. Run `node wrap.mjs --help` for the command options.

## What the report contains

- **Sessions** counts distinct user threads with a recorded start or activity in the year, including threads resumed from earlier years. Copies with the same thread ID are reconciled using the most complete readable rollout.
- **Prompts** counts user messages. The collector recognizes both legacy events and newer completed user message items. It falls back to stored user-role messages when available.
- **Projects** counts distinct working directories associated with those threads. Several directories from the same repository can count separately.
- **Tools** counts observed tool invocations, combining call and lifecycle records that share a call ID. **Agent calls** (`agents`) includes spawn requests without a completion record. Known failures are excluded.
- **Subagents spawned** (`swarm.spawned`) counts distinct confirmed child thread IDs created in the chosen year. The collector matches creation events to child headers, including nested spawns. Resuming a child does not create another spawn.
- **Most in one session** (`maxInSession`) groups those launches under their root thread. **Most at once** (`peakParallel`) uses overlapping subagent turns in one root, including resumed agents. Each needs a matching start and end with a turn ID. Adjacent turns do not overlap. Unmatched turns and unlinked agents are excluded from peak counts.
- **Runtime** uses the recorded duration of each completed or interrupted turn, falling back to matching start and end timestamps. It counts each turn once per thread, clips to the local calendar year and merges intervals that overlap within a thread. Parallel threads contribute independently. The optional `runtime` object holds only `mainMs` and `subagentMs`, with `null` for missing data. The total includes waits during turns and excludes gaps between turns and internal tasks. One workday means eight hours of recorded runtime. This comparison does not estimate productivity or labor saved.
- **Token split** assigns each thread’s reconciled total once to `mainTokens`, `subagentTokens`, or `otherTokens` for internal or unidentified threads. Missing categories use `null`. Shares describe recorded tokens only and appear when both main and subagent usage are present. The optional `swarm` object is omitted without evidence of subagent activity. Older reports still work.
- **Tokens** totals observed input and output usage, including cached input. The collector reconciles per-response usage with changes in older cumulative snapshots. Missing records, counter resets, and changes to log formats can affect the estimate. A report with no observed token counts uses `null`.
- **Top prompts** (`topPrompts`) ranks up to three main agent turns with positive usage and a single attributable user prompt in the year. A turn includes all recorded model responses, including cached input. Subagent threads, ambiguous turns and usage without a turn boundary or identifier are excluded. The report contains the day, normalized model and token total only. The browser can separately display short excerpts in memory for direct session imports. No excerpts are exported.
- **Monthly tokens** (`monthlyTokens`) contains twelve totals from January through December in local time. The collector uses the timestamp of each usage record and prefers per-response timestamps over mirrored snapshots. A cumulative change is counted in the month it was recorded. The buckets sum to the annual total and stay out of share links. Older reports without this field use prompt activity for the month question.
- **Days, hours, and models** count prompts. Daily and hourly buckets use your machine’s local time zone. Model labels come from a fixed list of public OpenAI names, with `Other` for custom or unknown models.

Internal and subagent threads can contribute tools and tokens. Session, prompt, and project counts describe user threads. Rollout references are not followed, and the collector excludes copied history when it can identify the originating thread.

## Privacy

The collector reads local logs and computes the report on your machine. It makes no network calls. The report contains aggregate counts and public model labels. The exporter excludes prompt text, commands, credentials, URLs from logs, thread IDs, local paths and project names. Working directories and record IDs are used in memory to deduplicate counts. The collector does not open the directories named inside logs or read Codex account and configuration files.

## Development

```sh
node scripts/build-cli.mjs
node --test tests/collector.test.mjs
```

The CLI bundle includes the Zstandard decoder. The browser and CLI share the report builder in `src/aggregate.mjs`. For each file, call `startFile()`, pass complete JSONL lines to `line()`, then call `finish()`. After the last file, call `result()` to get the version 1 summary.

Codex’s rollout storage and types are documented in the [rollout recorder](https://github.com/openai/codex/blob/main/codex-rs/rollout/src/recorder.rs), the [persisted history schema](https://github.com/openai/codex/blob/main/codex-rs/history/src/lib.rs), the [event retention policy](https://github.com/openai/codex/blob/main/codex-rs/rollout/src/policy.rs), and the [session protocol](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/protocol.rs).
