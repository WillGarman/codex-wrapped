import { createHash, timingSafeEqual } from 'node:crypto'
import { steps, uuid } from '../src/metric-steps.mjs'

const origin = 'https://codexwrapped.com'
const prefix = 'visits/v1/'
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Authorization' }
const empty = (status) => new Response(null, { status, headers })
const hash = (value) => createHash('sha256').update(value).digest('hex')

function valid(path) {
  if (!Array.isArray(path) || path[0] !== 'visit' || path.length > steps.length) return false
  if (new Set(path).size !== path.length || !path.every((s) => steps.includes(s))) return false
  // A demo can also start from a chapter preview without a View example click.
  const onboarding = path.find((s) => s !== 'visit' && !s.startsWith('demo_'))
  if (onboarding && onboarding !== 'start') return false
  const before = (step, other) => path.includes(step) && path.indexOf(step) < path.indexOf(other)
  if (path.some((s) => s.startsWith('personal_') && !before('recap_opened', s))) return false
  if (path.includes('folder_ready') && !before('folder_selected', 'folder_ready')) return false
  return (
    !path.includes('recap_opened') ||
    ['folder_ready', 'logs_ready', 'summary_loaded'].some((s) => before(s, 'recap_opened'))
  )
}

function canRead(auth, digest) {
  if (!/^[a-f0-9]{64}$/.test(digest ?? '') || !/^Bearer [a-f0-9]{64}$/.test(auth ?? ''))
    return false
  return timingSafeEqual(Buffer.from(hash(auth.slice(7)), 'hex'), Buffer.from(digest, 'hex'))
}

async function record(request, put) {
  const from = request.headers.get('origin')
  const site = request.headers.get('sec-fetch-site')
  // WebKit sends Origin: null with our no-referrer policy.
  if (site && site !== 'same-origin') return empty(403)
  if (from !== origin && !(from === 'null' && site === 'same-origin')) return empty(403)
  if (request.headers.get('dnt') === '1' || request.headers.get('sec-gpc') === '1')
    return empty(204)
  if (request.headers.get('content-type') !== 'application/json') return empty(415)
  if (Number(request.headers.get('content-length')) > 384) return empty(413)
  const body = await request.text()
  if (body.length > 384) return empty(413)
  let data
  try {
    data = JSON.parse(body)
  } catch {
    return empty(400)
  }
  if (
    !data ||
    Object.keys(data).sort().join(',') !== 'browser,steps,view' ||
    typeof data.browser !== 'string' ||
    !uuid.test(data.browser) ||
    typeof data.view !== 'string' ||
    !uuid.test(data.view) ||
    !valid(data.steps)
  )
    return empty(400)

  // One private listing can read the entire funnel without downloading a file per visit.
  // Each path is immutable and contains only digests and fixed milestone names.
  const browser = hash(data.browser).slice(0, 32)
  const view = hash(data.browser + '/' + data.view).slice(0, 32)
  const name = prefix + browser + '/' + view + '/' + data.steps.join('-')
  await put(name, '1', {
    access: 'private',
    addRandomSuffix: false,
    ttlDays: 30,
    allowOverwrite: true,
  })
  return empty(204)
}

export async function readVisits(list) {
  const visits = new Map()
  const cutoff = Date.now() - 30 * 86400000
  let cursor
  do {
    const page = await list({ prefix, cursor, limit: 1000 })
    for (const { pathname, uploadedAt } of page.blobs) {
      if (uploadedAt.getTime() < cutoff) continue
      const [browser, view, path] = pathname.slice(prefix.length).split('/')
      const events = path?.split('-')
      if (!/^[a-f0-9]{32}$/.test(browser) || !/^[a-f0-9]{32}$/.test(view) || !valid(events))
        continue
      const previous = visits.get(view)
      const minute = Math.floor(uploadedAt.getTime() / 60000) * 60000
      visits.set(view, {
        browser,
        view,
        seen: Math.min(previous?.seen ?? minute, minute),
        steps: previous && previous.steps.length >= events.length ? previous.steps : events,
      })
    }
    cursor = page.hasMore ? page.cursor : undefined
  } while (cursor)
  return [...visits.values()]
}

export async function metrics(request, store, env) {
  const url = new URL(request.url)
  if (env.VERCEL_ENV !== 'production' || url.origin !== origin || url.search) return empty(404)
  try {
    if (request.method === 'GET') {
      if (!canRead(request.headers.get('authorization'), env.METRICS_READ_SHA256)) return empty(401)
      return Response.json(await readVisits(store.list), { headers })
    }
    if (request.method === 'POST') return await record(request, store.put)
    return empty(405)
  } catch {
    // Never log a request or expose storage error details.
    return empty(503)
  }
}
