import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, scryptSync } from 'node:crypto'
import { admin } from '../server/admin.mjs'
import { scryptOptions } from '../server/admin-password.mjs'
import { clean, report, changes } from '../admin/stats.mjs'

const origin = 'https://codexwrapped.com'
const password = randomBytes(24).toString('base64url')
const salt = randomBytes(16)
const env = {
  VERCEL_ENV: 'production',
  ADMIN_PASSWORD_HASH:
    salt.toString('hex') + ':' + scryptSync(password, salt, 32, scryptOptions).toString('hex'),
  METRICS_EXCLUDE: 'e'.repeat(32),
}
function request(method, { cookie = '', headers = {}, body, url = origin + '/api/admin' } = {}) {
  return new Request(url, {
    method,
    headers: {
      'x-wrapped-admin': '1',
      'content-type': 'application/json',
      cookie,
      ...(method === 'GET' ? {} : { origin }),
      ...headers,
    },
    body: method === 'POST' ? (body ?? JSON.stringify({ password })) : undefined,
  })
}

function storage() {
  const sessions = new Map()
  let reads = 0
  return {
    sessions,
    get reads() {
      return reads
    },
    async put(path, value, options) {
      assert.deepEqual(options, { access: 'private', addRandomSuffix: false, ttlDays: 1 })
      assert.match(path, /^admin\/sessions\/v1\/[0-9a-f]{64}$/)
      sessions.set(path, value)
    },
    async get(path, options) {
      assert.deepEqual(options, { access: 'private', useCache: false })
      return sessions.has(path)
        ? { statusCode: 200, stream: new Response(sessions.get(path)).body }
        : null
    },
    async del(path) {
      sessions.delete(path)
    },
    async list({ prefix }) {
      assert.equal(prefix, 'visits/v1/')
      reads++
      return {
        blobs: ['a'.repeat(32), env.METRICS_EXCLUDE].map((browser, i) => ({
          pathname: prefix + browser + '/' + String(i).repeat(32) + '/visit-start-prompt_copied',
          uploadedAt: new Date(),
        })),
      }
    },
  }
}

test('access fails closed before loading any private data', async () => {
  const store = storage()
  for (const config of [
    {},
    { ...env, VERCEL_ENV: 'preview' },
    { ...env, ADMIN_PASSWORD_HASH: 'invalid' },
  ]) {
    assert.equal((await admin(request('GET'), store, config)).status, 404)
  }
  for (const [req, status] of [
    [request('GET'), 401],
    [request('GET', { cookie: '__Host-cw-admin=' + 'b'.repeat(64) }), 401],
    [request('GET', { url: origin + '/api/admin?password=no' }), 404],
    [request('GET', { url: 'https://example.org/api/admin' }), 404],
    [request('GET', { headers: { 'x-wrapped-admin': '' } }), 403],
    [request('DELETE', { headers: { origin: 'https://other.test' } }), 403],
    [request('POST', { headers: { 'sec-fetch-site': 'cross-site' } }), 403],
    [request('POST', { headers: { origin: 'null' } }), 403],
    [request('POST', { headers: { 'content-type': 'text/plain' } }), 415],
    [request('POST', { body: 'x'.repeat(257) }), 413],
    [request('POST', { body: '{' }), 400],
    [request('POST', { body: JSON.stringify({ password: 'wrong' }) }), 401],
    [request('POST', { body: JSON.stringify({ password: 'x'.repeat(32) }) }), 401],
  ]) {
    const response = await admin(req, store, env)
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    if (req.headers.get('cookie')) assert.match(response.headers.get('set-cookie'), /Max-Age=0$/)
    else assert.equal(response.headers.get('set-cookie'), null)
    assert.equal(await response.text(), '')
  }
  assert.equal(store.reads, 0)
  assert.equal(store.sessions.size, 0)
})

test('login, fresh filtered reports, expiry, rotation and revocation', async () => {
  const store = storage()
  const login = await admin(
    request('POST', { headers: { origin: 'null', 'sec-fetch-site': 'same-origin' } }),
    store,
    env,
  )
  assert.equal(login.status, 204)
  const set = login.headers.get('set-cookie')
  assert.match(
    set,
    /^__Host-cw-admin=[a-f0-9]{64}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=86400$/,
  )
  const cookie = set.split(';')[0]
  const [[path, expiry]] = store.sessions
  assert.equal(path.includes(cookie.split('=')[1]), false)
  const get = () => request('GET', { cookie: 'existing=other; ' + cookie + '; another=foo' })
  for (let i = 0; i < 2; i++) {
    const response = await admin(get(), store, env)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const { at, rows, expiresAt } = await response.json()
    assert.equal(expiresAt, Number(expiry))
    assert.ok(expiresAt > at)
    assert.equal(rows.length, 1)
    assert.deepEqual(rows[0], {
      browser: 'a'.repeat(12),
      view: '0'.repeat(16),
      seen: rows[0].seen,
      steps: ['visit', 'start', 'prompt_copied'],
    })
  }
  assert.equal(store.reads, 2)
  assert.equal(
    (
      await admin(get(), store, {
        ...env,
        ADMIN_PASSWORD_HASH: '1'.repeat(32) + ':' + '1'.repeat(64),
      })
    ).status,
    401,
  )
  store.sessions.set(path, String(Date.now() - 1))
  assert.equal((await admin(get(), store, env)).status, 401)
  store.sessions.set(path, expiry)
  const logout = await admin(request('DELETE', { cookie }), store, env)
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/)
  assert.equal(store.sessions.size, 0)
  assert.equal((await admin(get(), store, env)).status, 401)
  assert.equal(store.reads, 2)
})

test('Pacific day boundaries, distinct browsers and new activity on refresh', () => {
  const at = Date.parse('2026-12-30T08:10:00Z')
  const row = {
    browser: 'b'.repeat(12),
    view: 'a'.repeat(16),
    seen: at - 3600000,
    steps: ['visit', 'demo_clicked'],
  }
  const second = {
    ...row,
    view: 'b'.repeat(16),
    seen: at,
    steps: [
      'visit',
      'start',
      'folder_selected',
      'folder_ready',
      'recap_opened',
      'personal_share_clicked',
    ],
  }
  const first = clean({ at, rows: [row] })
  const next = clean({ at, rows: [{ ...row, steps: [...row.steps, 'demo_link_copied'] }, second] })
  assert.equal(report(next, at, 1).counts.generated, 1)
  assert.equal(report(next, at, -1).counts.demo_link_copied, 1)
  const weekly = report(next, at, 7).counts
  assert.equal(weekly.views, 2)
  assert.equal(weekly.visit, 1)
  assert.equal(weekly.return, 1)
  assert.equal(weekly.personal_share_clicked, 1)
  assert.equal(changes(first, next).get(row.view), 'Updated')
  assert.equal(changes(first, next).get(second.view), 'New visit')
})
