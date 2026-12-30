import { steps } from '../src/metric-steps.mjs'

const zone = 'America/Los_Angeles',
  dayMs = 86400000
const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: zone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const hour = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' })
const dayOf = (ms) => {
  const fields = Object.fromEntries(calendar.formatToParts(ms).map((p) => [p.type, p.value]))
  return Date.UTC(+fields.year, +fields.month - 1, +fields.day)
}
export const fmt = (ms, opts, utc = false) =>
  new Intl.DateTimeFormat('en-US', { timeZone: utc ? 'UTC' : zone, ...opts }).format(ms)
export function clean(data) {
  if (!Array.isArray(data.rows) || !Number.isFinite(data.at)) throw Error('server')
  const seenViews = new Set()
  const first = new Map()
  const entries = []
  for (const row of [...data.rows].sort((a, b) => a.seen - b.seen)) {
    const { browser, view, seen, steps: path } = row
    if (
      !/^[a-f0-9]{12}$/.test(browser) ||
      !/^[a-f0-9]{16}$/.test(view) ||
      !Number.isSafeInteger(seen) ||
      !Array.isArray(path) ||
      path[0] !== 'visit' ||
      path.some((k) => !steps.includes(k))
    )
      throw Error('server')
    if (seenViews.has(view) || seen < data.at - 30 * dayMs) continue
    seenViews.add(view)
    if (!first.has(browser)) first.set(browser, seen)
    const flags = new Set(path)
    if (flags.has('folder_ready') || flags.has('logs_ready')) flags.add('generated')
    if (path.length > 1) flags.add('active')
    if (seen - first.get(browser) >= 1800000) flags.add('return')
    for (const source of ['demo', 'personal']) {
      if (path.some((x) => x.startsWith(source + '_share_') || x === source + '_link_copied'))
        flags.add(source + '_share')
    }
    entries.push({
      browser,
      view,
      seen,
      steps: path,
      flags,
      day: dayOf(seen),
      hr: Number(hour.format(seen)),
    })
  }
  return entries.reverse()
}
export function stats(rows) {
  const result = { views: rows.length }
  const byStep = new Map()
  for (const row of rows)
    for (const flag of row.flags) {
      if (!byStep.has(flag)) byStep.set(flag, new Set())
      byStep.get(flag).add(row.browser)
    }
  for (const key of [...steps, 'return', 'generated']) result[key] = byStep.get(key)?.size || 0
  return result
}
export function report(all, at, range) {
  const today = dayOf(at)
  const last = range === -1 ? today - dayMs : today
  const start = last - (Math.abs(range) - 1) * dayMs
  const rows = all.filter((r) => r.day >= start && r.day <= last)
  const hourly = start === last
  const bins = Array.from({ length: hourly ? 24 : range }, (_, i) => ({
    date: hourly ? start : start + i * dayMs,
    hour: hourly ? i : null,
    future: range === 1 && i > Number(hour.format(at)),
    rows: [],
  }))
  for (const r of rows) bins[hourly ? r.hr : (r.day - start) / dayMs].rows.push(r)
  return {
    rows,
    start,
    last,
    hourly,
    today,
    counts: stats(rows),
    bins: bins.map((b) => ({ ...b, counts: stats(b.rows) })),
  }
}
export function changes(previous, rows) {
  const known = new Map(previous.map((r) => [r.view, r.steps]))
  const diff = new Map()
  for (const row of rows) {
    const old = known.get(row.view)
    if (!old) diff.set(row.view, 'New visit')
    else if (row.steps.some((s) => !old.includes(s))) diff.set(row.view, 'Updated')
  }
  return diff
}
