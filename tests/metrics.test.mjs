import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createHash, randomBytes } from 'node:crypto'
import { metrics } from '../server/metrics.mjs'
import { queryVisits } from '../scripts/analytics.mjs'
import { steps } from '../src/metric-steps.mjs'

const origin = 'https://codexwrapped.com'
const endpoint = origin + '/api/metrics'
const key = randomBytes(32).toString('hex')
const env = {
  VERCEL_ENV: 'production',
  METRICS_READ_SHA256: createHash('sha256').update(key).digest('hex'),
}
const snapshot = { browser: randomUUID(), view: randomUUID(), steps: ['visit', 'start'] }
function post(data, headers = {}) {
  return new Request(endpoint, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(data),
  })
}
const get = (token = key) =>
  new Request(endpoint, { headers: { authorization: 'Bearer ' + token } })

test('the private report requires the read key and fails closed without configuration', async () => {
  let reads = 0
  const store = {
    list: async () => {
      reads++
      return { blobs: [] }
    },
  }
  for (const req of [new Request(endpoint), get('0'.repeat(64)), get(env.METRICS_READ_SHA256)]) {
    assert.equal((await metrics(req, store, env)).status, 401)
  }
  assert.equal((await metrics(get(), store, { VERCEL_ENV: 'production' })).status, 401)
  assert.equal((await metrics(get(), store, { ...env, VERCEL_ENV: 'preview' })).status, 404)
  assert.equal((await metrics(new Request(endpoint + '?key=fake'), store, env)).status, 404)
  assert.equal(reads, 0)
  const response = await metrics(get(), store, env)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await response.json(), [])
  assert.equal(reads, 1)
})

test('rejects untrusted origins, extra fields, free text and invalid flows before writing', async () => {
  let writes = 0
  const store = {
    put: async () => {
      writes++
    },
  }
  for (const req of [
    post({ ...snapshot, file: 'secret' }),
    post({ ...snapshot, browser: 'real name' }),
    post({ ...snapshot, view: [snapshot.view] }),
    post({ ...snapshot, steps: ['visit', 'start', 'private prompt'] }),
    post({ ...snapshot, steps: ['visit', 'start', 'start'] }),
    post({ ...snapshot, steps: ['visit', 'start', 'folder_ready'] }),
    post({ ...snapshot, steps: ['visit', 'start', 'prompt_copied', 'recap_opened'] }),
    post({ ...snapshot, steps: ['visit', 'folder_selected'] }),
    post({ ...snapshot, steps: ['visit', 'demo_clicked', 'prompt_copied'] }),
    post({ ...snapshot, steps: ['visit', 'demo_clicked', 'personal_share_clicked'] }),
    post({
      ...snapshot,
      steps: ['visit', 'start', 'folder_selected', 'folder_ready', 'personal_link_copied'],
    }),
    post({
      ...snapshot,
      steps: ['visit', 'start', 'summary_loaded', 'personal_share_shortcut', 'recap_opened'],
    }),
    post({
      ...snapshot,
      steps: ['visit', 'demo_link_copied'],
      url: 'https://example.com/share/test',
    }),
    post(snapshot, { origin: 'https://other.example' }),
    post(snapshot, { origin: 'null' }),
    post(snapshot, { 'sec-fetch-site': 'cross-site' }),
    post(snapshot, { 'content-type': 'text/plain' }),
    post('x'.repeat(400)),
  ])
    assert.ok((await metrics(req, store, env)).status >= 400)
  for (const headers of [{ dnt: '1' }, { 'sec-gpc': '1' }]) {
    assert.equal((await metrics(post(snapshot, headers), store, env)).status, 204)
  }
  assert.equal(writes, 0)
  assert.equal(
    (await metrics(post(snapshot, { origin: 'null', 'sec-fetch-site': 'same-origin' }), store, env))
      .status,
    204,
  )
  assert.equal(writes, 1)
  assert.equal(
    (
      await metrics(
        post(snapshot),
        {
          put() {
            throw Error('storage failure')
          },
        },
        env,
      )
    ).status,
    503,
  )
})

test('demo clicks stand alone or accompany onboarding without inflating recap totals', async () => {
  const blobs = []
  const store = {
    async put(pathname) {
      blobs.push({ pathname, uploadedAt: new Date() })
    },
    async list() {
      return { blobs }
    },
  }
  for (const steps of [
    ['visit', 'demo_clicked'],
    ['visit', 'demo_clicked', 'start', 'prompt_copied'],
    ['visit', 'start', 'demo_clicked'],
  ]) {
    const data = { ...snapshot, view: randomUUID(), steps }
    assert.equal((await metrics(post(data), store, env)).status, 204)
  }
  const rows = await (await metrics(get(), store, env)).json()
  const totals = queryVisits(rows)
  assert.equal(totals.views, 3)
  assert.equal(totals.clicked_demo, 1)
  assert.equal(totals.copied_prompt, 1)
  assert.equal(totals.built_from_any_logs, 0)
  assert.equal(totals.opened_recap, 0)
  assert.equal(queryVisits(rows, { sql: 'SELECT sum(start) AS n FROM visits' })[0].n, 2)
})

test('share actions retain their own source across demos, previews and personal recaps', async () => {
  const blobs = []
  const store = {
    async put(pathname) {
      blobs.push({ pathname, uploadedAt: new Date() })
    },
    async list() {
      return { blobs }
    },
  }
  const paths = [
    ['visit', 'demo_share_shortcut', 'demo_link_copied'],
    ['visit', 'start', 'summary_loaded', 'recap_opened', 'personal_share_clicked'],
    [
      'visit',
      'demo_clicked',
      'demo_share_clicked',
      'start',
      'logs_ready',
      'recap_opened',
      'personal_link_copied',
    ],
    steps, // Even a visit with every milestone must fit the request size limit.
  ]
  for (const path of paths) {
    const req = post({ browser: randomUUID(), view: randomUUID(), steps: path })
    assert.equal((await metrics(req, store, env)).status, 204)
  }
  const rows = await (await metrics(get(), store, env)).json()
  assert.deepEqual(
    rows.map((row) => row.steps),
    paths,
  )
  const totals = queryVisits(rows)
  assert.equal(totals.demo_share_shortcut, 2)
  assert.equal(totals.demo_share_clicked, 2)
  assert.equal(totals.demo_link_copied, 2)
  assert.equal(totals.personal_share_shortcut, 1)
  assert.equal(totals.personal_share_clicked, 2)
  assert.equal(totals.personal_link_copied, 2)
})

test('private snapshots expire, paginate and merge once per page even in reverse order', async () => {
  const records = []
  const now = Date.now()
  const store = {
    async put(pathname, body, options) {
      assert.equal(options.access, 'private')
      assert.equal(options.ttlDays, 30)
      assert.equal(body, '1')
      assert.ok(!pathname.includes(snapshot.browser) && !pathname.includes(snapshot.view))
      records.unshift({ pathname, uploadedAt: new Date(now + records.length * 60000) })
    },
    async list({ prefix, cursor }) {
      assert.equal(prefix, 'visits/v1/')
      const i = Number(cursor ?? 0)
      return {
        blobs: records.slice(i, i + 1),
        hasMore: i + 1 < records.length,
        cursor: String(i + 1),
      }
    },
  }
  const ready = {
    ...snapshot,
    steps: [...snapshot.steps, 'folder_selected', 'folder_ready', 'recap_opened'],
  }
  for (const row of [snapshot, ready, ready])
    assert.equal((await metrics(post(row), store, env)).status, 204)
  records.push({ ...records[0], uploadedAt: new Date(now - 31 * 86400000) })
  const rows = await (await metrics(get(), store, env)).json()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].seen, Math.floor(now / 60000) * 60000)
  assert.deepEqual(rows[0].steps, ready.steps)
  assert.deepEqual(Object.keys(rows[0]).sort(), ['browser', 'seen', 'steps', 'view'])
})

test('counts unique browsers per path, handles overlap and separates reloads from returns', () => {
  const now = Date.now()
  const row = (browser, age, ...steps) => ({
    browser,
    view: randomUUID(),
    seen: now - age * 60000,
    steps: ['visit', 'start', ...steps],
  })
  const rows = [
    row('a', 1, 'folder_selected', 'folder_ready', 'recap_opened'),
    row('a', 70, 'prompt_copied'),
    row('a', 68, 'prompt_copied'),
    row('b', 10, 'prompt_copied'),
    row('b', 11, 'prompt_copied'),
    row('c', 1, 'folder_selected'),
    row('d', 2, 'summary_loaded', 'recap_opened'),
    row('d', 1500, 'prompt_copied'),
  ]
  assert.deepEqual(queryVisits(rows, { days: 1, now }), {
    days: 1,
    views: 7,
    browsers: 4,
    returning_browsers: 2,
    clicked_demo: 0,
    started: 4,
    copied_prompt: 2,
    chose_folder: 2,
    tried_both: 1,
    built_from_folder: 1,
    built_from_any_logs: 1,
    loaded_summary: 1,
    opened_recap: 2,
    demo_share_shortcut: 0,
    demo_share_clicked: 0,
    demo_link_copied: 0,
    personal_share_shortcut: 0,
    personal_share_clicked: 0,
    personal_link_copied: 0,
  })
  assert.equal(
    queryVisits(rows, { sql: 'SELECT count(*) AS n FROM visits WHERE generated' })[0].n,
    1,
  )
  assert.throws(() => queryVisits(rows, { sql: 'DELETE FROM visits' }), /readonly/)
})
