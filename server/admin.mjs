import { createHash, randomBytes } from 'node:crypto'
import { configured, matches } from './admin-password.mjs'
import { readVisits } from './metrics.mjs'

const origin = 'https://codexwrapped.com'
const lifetime = 86400
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cross-Origin-Resource-Policy': 'same-origin',
  Vary: 'Cookie',
}
const empty = (status, extra) => new Response(null, { status, headers: { ...headers, ...extra } })
const cookie = (token) => ({
  'Set-Cookie': `__Host-cw-admin=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${token ? lifetime : 0}`,
})

// Only the digest is stored. Rotating the verifier invalidates every existing session.
function sessionPath(token, verifier) {
  return (
    'admin/sessions/v1/' +
    createHash('sha256')
      .update(verifier + ':' + token)
      .digest('hex')
  )
}

// Bound scrypt work per warm function instance without keeping a list of IPs.
let active = 0
let remaining = 12
let resetAt = 0
async function login(request, store, verifier) {
  if (request.headers.get('content-type') !== 'application/json') return empty(415)
  if (Number(request.headers.get('content-length')) > 256) return empty(413)
  const body = await request.text()
  if (body.length > 256) return empty(413)
  let password
  try {
    password = JSON.parse(body)?.password
  } catch {
    return empty(400)
  }

  if (Date.now() >= resetAt) {
    remaining = 12
    resetAt = Date.now() + 60000
  }
  if (active >= 2 || remaining <= 0) return empty(429, { 'Retry-After': '60' })
  remaining--
  active++
  try {
    if (!(await matches(password, verifier))) return empty(401)
  } finally {
    active--
  }

  const token = randomBytes(32).toString('hex')
  await store.put(sessionPath(token, verifier), String(Date.now() + lifetime * 1000), {
    access: 'private',
    addRandomSuffix: false,
    ttlDays: 1,
  })
  return empty(204, cookie(token))
}

export async function admin(request, store, env) {
  const url = new URL(request.url)
  const verifier = env.ADMIN_PASSWORD_HASH
  if (
    env.VERCEL_ENV !== 'production' ||
    url.origin !== origin ||
    url.search ||
    !configured(verifier)
  )
    return empty(404)

  const site = request.headers.get('sec-fetch-site')
  const from = request.headers.get('origin')
  if (site && site !== 'same-origin') return empty(403)
  if (request.headers.get('x-wrapped-admin') !== '1') return empty(403)
  // Same-origin requests can have a null Origin with the site's no-referrer policy.
  if (
    from !== origin &&
    !(from === 'null' && site === 'same-origin') &&
    !(from === null && request.method === 'GET')
  )
    return empty(403)

  try {
    if (request.method === 'POST') return await login(request, store, verifier)
    const token = request.headers
      .get('cookie')
      ?.match(/(?:^|;\s*)__Host-cw-admin=([a-f0-9]{64})(?:;|$)/)?.[1]
    const path = token && sessionPath(token, verifier)
    if (request.method === 'DELETE') {
      if (path) await store.del(path)
      return empty(204, cookie(''))
    }
    if (request.method !== 'GET') return empty(405)
    if (!path) return empty(401)
    const session = await store.get(path, { access: 'private', useCache: false })
    if (!session || session.statusCode !== 200) return empty(401, cookie(''))
    const expiresAt = Number(await new Response(session.stream).text())
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) return empty(401, cookie(''))

    const rows = (await readVisits(store.list))
      .filter((row) => row.browser !== env.METRICS_EXCLUDE)
      .map(({ browser, view, seen, steps }) => ({
        browser: browser.slice(0, 12),
        view: view.slice(0, 16),
        seen,
        steps,
      }))
    return Response.json({ at: Date.now(), expiresAt, rows }, { headers })
  } catch {
    return empty(503)
  }
}
