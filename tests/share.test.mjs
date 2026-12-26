import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { shareResponse } from '../server/share.ts'
import { encodeCard } from '../src/links.ts'
import { sizes, palettes } from '../src/artwork.ts'

const font = readFileSync(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
)
const html = readFileSync('index.html', 'utf8')
const origin = 'https://codexwrapped.com'
const card = {
  year: 2026,
  prompts: 4567,
  sessions: 234,
  tools: 3333,
  agents: 78,
  activeDays: 88,
  streak: 14,
  tokens: 562300,
  style: 0,
  color: 2,
  format: 1,
  demo: false,
  swarm: {
    spawned: 152,
    maxInSession: 12,
    peakParallel: 8,
    mainTokens: 45533,
    subagentTokens: 28992,
    otherTokens: null,
  },
}
const get = (path, method = 'GET') => shareResponse(path, method, origin, html, font)

test('the initial HTML includes exactly one set of card metadata and no landing preview', async () => {
  const path = encodeCard(card)
  const response = await get(path)
  const text = await response.text()
  assert.equal(response.status, 200)
  assert.match(response.headers.get('cache-control'), /no-store/)
  assert.match(response.headers.get('x-robots-tag'), /noindex/)
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(text.match(/property="og:image"/g).length, 1)
  assert.ok(text.includes('rel="canonical" href="' + origin + path + '"'))
  assert.ok(text.includes('property="og:image" content="' + origin + path + '/card.png"'))
  assert.ok(text.includes('name="twitter:image" content="' + origin + path + '/x.png"'))
  assert.match(text, /4,567 prompts · 88 active days · 562.3K tokens/)
  assert.doesNotMatch(text, /preview\.png|Example|subagents spawned/)
  const agent = await (await get(encodeCard({ ...card, style: 4 }))).text()
  assert.match(agent, /152 subagents spawned · 12 in one session · 8 at once/)
  assert.doesNotMatch(agent, /4,567|prompts|562.3K/)
})

test('the PNGs reflect each layout, palette and aspect ratio with an uncropped version for X', async () => {
  for (const style of [0, 1, 2, 3, 4]) {
    const format = style % 3
    const path = encodeCard({ ...card, format, style, color: style })
    for (const name of ['card', 'x']) {
      const res = await get(path + '/' + name + '.png')
      assert.equal(res.headers.get('content-type'), 'image/png')
      assert.match(res.headers.get('cache-control'), /no-store/)
      const png = Buffer.from(await res.arrayBuffer())
      assert.ok(png.length > 15000 && png.length < 1000000)
      const image = await loadImage(png)
      assert.deepEqual([image.width, image.height], name === 'x' ? [1800, 900] : sizes[format])
      const ctx = createCanvas(1, 1).getContext('2d')
      ctx.drawImage(image, 0, 0)
      const rgb = Buffer.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)).toString('hex')
      assert.equal('#' + rgb, palettes[style][1])
    }
  }
})

test('only well-formed share links and the two image paths are served', async () => {
  const path = encodeCard(card)
  for (const invalid of [
    '/share/anything',
    '/share/' + 'x'.repeat(251),
    path + '/test.png',
    path + '/card.png/other',
    path + '=/x.png',
    '#card=' + path.slice(7),
  ]) {
    const res = await get(invalid)
    assert.equal(res.status, 404)
    assert.ok(!(await res.text()).includes(invalid))
  }
  assert.equal((await get(path, 'POST')).status, 405)
  for (const page of [path, path + '/card.png', path + '/x.png']) {
    const head = await get(page, 'HEAD')
    assert.equal(head.status, 200)
    assert.equal(await head.text(), '')
  }
})
