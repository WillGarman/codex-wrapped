# Query onboarding and sharing

## Web dashboard

Open [Codex Wrapped Analytics](https://codexwrapped.com/admin) and sign in. **Refresh** rereads the private report and highlights new or updated visits. The dashboard uses Pacific calendar days. The command line uses rolling time windows. Opening the dashboard sends no visit events.

The dashboard uses a separate password. Sign-in sets a secure, HTTP-only cookie for 24 hours. The private Blob store holds a digest of the random session token and an expiry under `admin/sessions/v1/`. Signing out deletes the session. Refresh reads the session and lists the visit snapshots. Neither the dashboard nor its API needs the CLI read key.

To rotate the password, run this in a trusted checkout with a fresh output filename.

```sh
node --env-file-if-exists=.env.analytics.local scripts/admin-password.mjs .env.admin.new.local
```

Save the generated password from the local file in your password manager. Set the printed `ADMIN_PASSWORD_HASH` in Vercel Production and redeploy. This invalidates existing sessions. Set `METRICS_EXCLUDE` to the same hashed test browser ID as the CLI to omit that browser. Keep both settings server-side. Without a valid verifier the admin API is disabled.

## Command line

Run from a trusted checkout on the machine with the read key. Node 22.18+ runs the SQL locally in an in-memory SQLite database. The API never accepts SQL.

```sh
npm run analytics
npm run analytics -- --days 7
npm run analytics -- --journeys --days 7
```

The default report covers the last 30 days. `views` counts page loads. All other counts are distinct browser IDs within the requested window. `returning_browsers` counts browsers with another page load at least 30 minutes after their first observed load in the retained history. Quick reloads increase views without immediately counting a return.

`clicked_demo` counts browsers that clicked **View example** on the landing page. The journey records `demo_clicked` once per page. Direct demo links and individual chapter previews are excluded. Demo clicks alone leave the onboarding and generation counts unchanged.

`copied_prompt` counts successful clipboard writes. `chose_folder` counts nonempty folder selections, including failed imports. `tried_both` counts browsers that did both, even across visits. `built_from_folder` requires a successful local build. `built_from_any_logs` also includes loose session files. Opening a saved JSON summary counts separately. An offline skill run sends nothing, so a copy cannot confirm a build.

## Sharing

Each action has a demo and personal column in both the report and the `visits` table. The source comes from the recap on screen at the time of the click. One browser can appear in both groups.

| Action | Demo | Personal Wrapped |
| --- | --- | --- |
| Click Share in the story header | `demo_share_shortcut` | `personal_share_shortcut` |
| Click Share on the final card | `demo_share_clicked` | `personal_share_clicked` |
| Successfully copy a card link | `demo_link_copied` | `personal_link_copied` |

Advancing from the last chapter opens the card without counting a click. A Share click counts even if the person cancels the share sheet. When the browser lacks native sharing, Share can also copy the link. A successful fallback records both actions. The app can only confirm its own clipboard writes. The report excludes manual copies, share destinations and the links themselves.

Chapter previews use demo cards. Recaps opened from local logs or imported summaries use personal cards. Direct demo URLs, incoming card URLs and the standalone offline player skip analytics.

## Custom queries

For daily counts of unique browsers, run

```sh
npm run analytics -- --sql '
  SELECT date(seen_utc) AS day, count(DISTINCT browser_id) AS browsers,
    count(DISTINCT browser_id) FILTER (WHERE prompt_copied) AS copied,
    count(DISTINCT browser_id) FILTER (WHERE folder_selected) AS selected,
    count(DISTINCT browser_id) FILTER (WHERE folder_ready) AS built
  FROM visits GROUP BY day ORDER BY day DESC'
```

For the most common paths, run

```sh
npm run analytics -- --days 7 --sql '
  SELECT steps, count(*) AS views, count(DISTINCT browser_id) AS browsers
  FROM visits GROUP BY steps ORDER BY views DESC'
```

Each row in `visits` has `browser_id`, `view_id`, `seen_utc` (first received batch, rounded to the minute), `is_return`, and `steps` in first-occurrence order. Boolean columns are `demo_clicked`, `start`, `prompt_copied`, `folder_selected`, `folder_ready`, `logs_ready`, `summary_loaded`, `recap_opened`, and `generated` (either ready flag). Each milestone counts once per page. A browser can represent multiple people and someone using different browsers can appear more than once. Clearing storage resets the ID. To exclude one browser from local reports, set `METRICS_EXCLUDE` to its full hashed `browser_id` in the local key file.

## Collection and access

The production landing page stores a random UUID and a fixed expiration under `cw.metrics` in local storage. The browser replaces an expired value on the next visit. A second UUID exists only for the current page. Neither ID comes from Vercel Web Analytics. Turning off analytics replaces the browser ID with `off` and cancels unsent events. Enabling it again starts fresh on the next load. Earlier events expire normally.

The browser batches milestones on tab hide or after a short delay. The server accepts only two UUIDs and a fixed list of steps. It hashes the IDs and writes private Blob paths with a 30-day TTL. The report merges snapshots by page and filters out anything older than 30 days. The app stores no IP address, user agent or page URL in this report. Vercel may retain its own platform logs. Treat the report as private. Opt-outs, dropped requests and automated traffic can affect counts.

Connect a dedicated private Vercel Blob store to Production with the default `BLOB_STORE_ID` and OIDC. To set up or rotate report access, generate a new local key file in the repository root. This command prints only the verifier.

```sh
node --input-type=module <<'NODE'
import { randomBytes, createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
const key = randomBytes(32).toString('hex')
writeFileSync('.env.analytics.new.local', 'METRICS_READ_KEY=' + key + '\n', { mode: 0o600, flag: 'wx' })
console.log(createHash('sha256').update(key).digest('hex'))
NODE
```

Set `METRICS_READ_SHA256` to the printed verifier in the production environment and redeploy. Verify with `node --env-file=.env.analytics.new.local scripts/analytics.mjs` before replacing `.env.analytics.local` with the new file. Keep the key out of Git, logs, and frontend variables.

[Hobby includes 2,000 advanced Blob operations per month](https://vercel.com/docs/vercel-blob/usage-and-pricing). A snapshot costs two operations including its TTL. A report costs one per listing page. At most about 1,000 snapshots fit before other usage. A visit can produce multiple snapshots. Reaching the limit can interrupt analytics. Recap generation works independently.

For a local production-mode test, run `npm run build` and `TEST_METRICS=1 npx playwright test -g 'production metrics|only the production landing'`. The tests serve the build from disk and intercept both analytics endpoints.
