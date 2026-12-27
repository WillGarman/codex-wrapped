import { DatabaseSync } from 'node:sqlite'
import { parseArgs } from 'node:util'
import { steps } from '../src/metric-steps.mjs'

const milestones = steps.slice(1)

// Reports are built in memory. User-supplied SQL never runs on Vercel.
export function queryVisits(rows, { days = 30, sql, now = Date.now() } = {}) {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(`CREATE TABLE visits (
      browser_id TEXT, view_id TEXT PRIMARY KEY, seen_utc TEXT, is_return INTEGER, steps TEXT,
      ${milestones.map((name) => name + ' INTEGER').join(', ')},
      generated INTEGER GENERATED ALWAYS AS (folder_ready OR logs_ready)
    )`)
    const insert = db.prepare(
      `INSERT INTO visits VALUES (${Array(5 + milestones.length)
        .fill('?')
        .join(',')})`,
    )
    const first = new Map()
    for (const { browser, view, seen, steps } of rows.toSorted((a, b) => a.seen - b.seen)) {
      if (!first.has(browser)) first.set(browser, seen)
      if (seen < now - days * 86400000) continue
      insert.run(
        browser,
        view,
        new Date(seen).toISOString(),
        Number(seen - first.get(browser) >= 1800000),
        steps.join(' → '),
        ...milestones.map((name) => Number(steps.includes(name))),
      )
    }
    db.exec('PRAGMA query_only=ON')
    if (sql) return db.prepare(sql).all()
    const totals = db
      .prepare(
        `SELECT count(*) AS views, count(DISTINCT browser_id) AS browsers,
      count(DISTINCT CASE WHEN is_return THEN browser_id END) AS returning_browsers FROM visits`,
      )
      .get()
    const funnel = db
      .prepare(
        `WITH browsers AS (
      SELECT browser_id, ${[...milestones, 'generated'].map((name) => 'max(' + name + ') AS ' + name).join(', ')}
      FROM visits GROUP BY browser_id
    ) SELECT
      count(*) FILTER (WHERE demo_clicked) AS clicked_demo,
      count(*) FILTER (WHERE start) AS started,
      count(*) FILTER (WHERE prompt_copied) AS copied_prompt,
      count(*) FILTER (WHERE folder_selected) AS chose_folder,
      count(*) FILTER (WHERE prompt_copied AND folder_selected) AS tried_both,
      count(*) FILTER (WHERE folder_ready) AS built_from_folder,
      count(*) FILTER (WHERE generated) AS built_from_any_logs,
      count(*) FILTER (WHERE summary_loaded) AS loaded_summary,
      count(*) FILTER (WHERE recap_opened) AS opened_recap,
      count(*) FILTER (WHERE demo_share_shortcut) AS demo_share_shortcut,
      count(*) FILTER (WHERE demo_share_clicked) AS demo_share_clicked,
      count(*) FILTER (WHERE demo_link_copied) AS demo_link_copied,
      count(*) FILTER (WHERE personal_share_shortcut) AS personal_share_shortcut,
      count(*) FILTER (WHERE personal_share_clicked) AS personal_share_clicked,
      count(*) FILTER (WHERE personal_link_copied) AS personal_link_copied
      FROM browsers`,
      )
      .get()
    return { days, ...totals, ...funnel }
  } finally {
    db.close()
  }
}

async function run() {
  const { values } = parseArgs({
    options: {
      days: { type: 'string', default: '30' },
      sql: { type: 'string' },
      journeys: { type: 'boolean' },
    },
  })
  const days = Number(values.days)
  if (!Number.isInteger(days) || days < 1 || days > 30) throw Error('Choose 1–30 days.')
  const key = process.env.METRICS_READ_KEY
  if (!/^[a-f0-9]{64}$/.test(key ?? ''))
    throw Error('Missing local read key. See docs/analytics.md.')
  const response = await fetch('https://codexwrapped.com/api/metrics', {
    headers: { Authorization: 'Bearer ' + key },
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw Error('Metrics request failed (' + response.status + ').')
  const rows = await response.json()
  const sql = values.journeys
    ? 'SELECT substr(browser_id,1,12) AS browser, seen_utc, is_return, steps FROM visits ORDER BY seen_utc DESC'
    : values.sql
  const result = queryVisits(
    rows.filter((row) => row.browser !== process.env.METRICS_EXCLUDE),
    { days, sql },
  )
  if (values.journeys) console.table(result)
  else console.log(JSON.stringify(result, null, 2))
}
if (import.meta.main)
  run().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
