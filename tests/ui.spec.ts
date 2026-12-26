import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test as base, type FileChooser, type Page } from '@playwright/test'

const baseURL = process.env.BASE_URL || 'http://127.0.0.1:5173'
const origin = new URL(baseURL).origin
const socketOrigin = origin.replace(/^http/, 'ws')
const privateMarker = 'SYNTHETIC_PRIVATE_MARKER'
const today = new Date('2026-12-25T12:00:00Z')
const currentYear = today.getUTCFullYear()

const test = base.extend<{ localNetwork: void }>({
  localNetwork: [
    async ({ context }, use) => {
      const unexpected: string[] = []
      await context.route(/^https?:/, async (route) => {
        const request = route.request()
        const isRead = ['GET', 'HEAD'].includes(request.method()) && !request.postData()
        if (
          new URL(request.url()).origin !== origin ||
          !isRead ||
          request.url().includes(privateMarker)
        ) {
          unexpected.push(`${request.method()} ${request.url()}`)
          await route.abort()
          return
        }
        // Keep synthetic visits out of the dashboard, even when testing production.
        if (request.url() === 'https://codexwrapped.com/_vercel/insights/script.js') {
          await route.fulfill({ contentType: 'application/javascript', body: '' })
          return
        }
        await route.continue()
      })
      await context.routeWebSocket('**/*', async (socket) => {
        if (new URL(socket.url()).origin === socketOrigin) {
          socket.connectToServer()
          return
        }
        unexpected.push(`WebSocket ${socket.url()}`)
        await socket.close()
      })
      await use()
      expect(unexpected, 'The recap should only generate local asset reads').toEqual([])
    },
    { auto: true },
  ],
})

test.use({ baseURL, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: 'UTC' })
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(today)
})

const summary = {
  version: 1,
  year: 2025,
  sessions: 3,
  prompts: 7,
  projects: 2,
  tools: 5,
  agents: 2,
  tokens: 900,
  days: { '2025-03-08': 2, '2025-03-09': 5 },
  hours: Array.from({ length: 24 }, (_, hour) => (hour === 14 ? 7 : 0)),
  models: { 'gpt-5.4': 7 },
}

function summaryFile(body: unknown = summary) {
  return {
    name: 'codex-wrapped.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(body)),
  }
}

async function selectFile(
  page: Page,
  button: string,
  files: Parameters<FileChooser['setFiles']>[0],
) {
  const fileChooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: button, exact: true }).click()
  await (await fileChooser).setFiles(files)
}

function row(timestamp: string, type: string, payload: Record<string, unknown>) {
  return JSON.stringify({ timestamp, type, payload })
}

async function writeSessionFolder(sessions: string) {
  const first = `${currentYear}-03-08T12:00:00Z`
  const second = `${currentYear}-03-09T12:00:00Z`
  const prior = `${currentYear - 1}-03-08T12:00:00Z`
  const currentFolder = join(sessions, String(currentYear), '03', '08')
  const priorFolder = join(sessions, String(currentYear - 1), '03', '08')
  await Promise.all([
    mkdir(currentFolder, { recursive: true }),
    mkdir(priorFolder, { recursive: true }),
  ])
  const unrelated = [
    row(prior, 'session_meta', { id: 'synthetic-older-session' }),
    row(prior, 'event_msg', { type: 'user_message', message: privateMarker }),
  ]
  await Promise.all([
    writeFile(
      join(currentFolder, 'rollout-synthetic.jsonl'),
      [
        row(first, 'session_meta', {
          id: 'synthetic-session',
          cwd: `/work/${privateMarker}`,
          model: 'gpt-5.4',
        }),
        row(first, 'event_msg', {
          type: 'user_message',
          message_id: 'first',
          message: privateMarker,
        }),
        row(first, 'response_item', {
          type: 'function_call',
          call_id: 'agent',
          name: 'spawn_agent',
        }),
        row(second, 'event_msg', {
          type: 'user_message',
          message_id: 'second',
          message: privateMarker,
        }),
        row(second, 'token_usage_record', {
          response_id: 'response',
          usage: { total_tokens: 120 },
        }),
        '{',
      ].join('\n'),
    ),
    writeFile(join(priorFolder, 'rollout-synthetic-prior.jsonl'), unrelated.join('\n')),
    writeFile(
      join(sessions, 'history.jsonl'),
      unrelated.map((line) => line.replace(prior, first)).join('\n'),
    ),
  ])
}

test('imports a sessions directory locally and previews the selected year', async ({ page }) => {
  const temp = await mkdtemp(join(tmpdir(), 'codex-wrapped-ui-'))
  try {
    const sessions = join(temp, 'sessions')
    await writeSessionFolder(sessions)
    await page.goto('/')
    await page.getByRole('button', { name: 'Open sessions' }).click()
    await selectFile(page, 'Choose sessions folder', sessions)

    const dialog = page.getByRole('dialog', { name: 'Open sessions' })
    await expect(dialog.getByRole('heading', { name: `Your ${currentYear} recap` })).toBeVisible()
    const stats = dialog.locator('.statGrid > div')
    await expect(stats.filter({ has: page.getByText('Prompts', { exact: true }) })).toHaveText(
      /^2\s*Prompts$/,
    )
    await expect(stats.filter({ has: page.getByText('Sessions', { exact: true }) })).toHaveText(
      /^1\s*Sessions$/,
    )
    await expect(stats.filter({ has: page.getByText('Day streak', { exact: true }) })).toHaveText(
      /^2\s*Day streak$/,
    )
    await expect(stats.filter({ has: page.getByText('Agent calls', { exact: true }) })).toHaveText(
      /^1\s*Agent calls$/,
    )
    await expect(stats.filter({ has: page.getByText('Tokens', { exact: true }) })).toHaveText(
      /^120\s*Tokens$/,
    )
    await expect(dialog.getByText(/Some records couldn’t be read/)).toBeVisible()

    await dialog.getByRole('button', { name: 'View recap' }).click()
    await expect(page.getByRole('heading', { name: /prompts/i })).toBeVisible()
    await expect(page.getByText('2', { exact: true })).toBeVisible()
    await expect(page.locator('body')).not.toContainText(privateMarker)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})

test('reports invalid JSON and allows a valid summary to be selected afterward', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open sessions' }).click()
  const dialog = page.getByRole('dialog', { name: 'Open sessions' })
  await dialog.getByRole('button', { name: 'Codex skill' }).click()
  await selectFile(page, 'Choose summary JSON', summaryFile({ ...summary, version: 2 }))
  await expect(dialog.getByRole('alert')).toContainText(
    'Choose a valid Codex Wrapped aggregate JSON report.',
  )

  await selectFile(page, 'Choose summary JSON', summaryFile())
  await expect(dialog.getByRole('heading', { name: 'Your 2025 recap' })).toBeVisible()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'View recap' }).click()
  await expect(page.getByRole('heading', { name: /prompts/i })).toBeVisible()
  await expect(page.getByText('7', { exact: true })).toBeVisible()
})

test('cancels an in-progress import and can retry', async ({ page }) => {
  await page.addInitScript(() => {
    const NativeWorker = window.Worker
    let holdFirstMessage = true
    window.Worker = class extends NativeWorker {
      postMessage(message: unknown, options?: StructuredSerializeOptions) {
        // Leave the first worker idle so the test can exercise cancellation without a timing race.
        if (holdFirstMessage) {
          holdFirstMessage = false
          return
        }
        super.postMessage(message, options)
      }
    }
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open sessions' }).click()
  const dialog = page.getByRole('dialog', { name: 'Open sessions' })
  await selectFile(page, 'Import summary JSON', summaryFile())
  await expect(dialog.getByRole('heading', { name: 'Reading sessions' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog.getByRole('heading', { name: 'Open sessions' })).toBeVisible()
  await expect(dialog.getByRole('alert')).toHaveCount(0)

  await selectFile(page, 'Import summary JSON', summaryFile())
  await expect(dialog.getByRole('heading', { name: 'Your 2025 recap' })).toBeVisible()
})

test('opens the demo, navigates chapters, and closes it with the keyboard', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'View example' }).click()
  const promptTotal = await page.getByRole('heading', { name: /prompts/i }).innerText()
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeVisible()

  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('heading', { name: 'days in a row' })).toBeVisible()
  // Reduced motion skips both the camera move and the ignition.
  await expect(page.locator('.calendar[data-motion]')).toHaveCount(0)
  await expect(page.locator('.heat')).toHaveAttribute('opacity', '0')
  await expect(page.locator('.runDay text[opacity="1"]')).toHaveCount(16)
  await expect(page.getByRole('button', { name: 'Go to Streak' })).toHaveAttribute(
    'aria-current',
    'step',
  )
  await page.getByRole('button', { name: 'Go to Models' }).click()
  await expect(page.getByRole('heading', { name: /Which model/ })).toBeVisible()
  await page.getByRole('button', { name: 'Show answer' }).click()
  const topCount = await page.locator('.modelList > div').first().getAttribute('title')
  await expect(page.locator('.chapterTitle p')).toHaveText(
    topCount!.split(' ')[0] + ' of ' + promptTotal,
  )
  await expect(page.locator('.modelList .calendarHint')).toHaveCount(0)
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('heading', { name: /workdays/ })).toBeVisible()
  await expect(page.locator('.runtimeChart dd')).toHaveCount(2)
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('heading', { name: 'subagents spawned' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: /Your year.*in Codex/i })).toBeVisible()
})

test('keeps the landing page, import dialog, and demo controls inside a narrow phone viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 667 })
  await page.goto('/')
  const checkPageWidth = () =>
    expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(320)
  await checkPageWidth()

  await page.getByRole('button', { name: 'Open sessions' }).click()
  const dialog = page.getByRole('dialog', { name: 'Open sessions' })
  await expect(dialog).toBeInViewport({ ratio: 1 })
  await checkPageWidth()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  await page.getByRole('button', { name: 'View example' }).click()
  const next = page.getByRole('button', { name: 'Next', exact: true })
  await expect(next).toBeInViewport({ ratio: 1 })
  await next.click()
  await expect(page.getByRole('heading', { name: 'days in a row' })).toBeVisible()
  await checkPageWidth()
  await page.getByRole('button', { name: 'Close story' }).click()
  await expect(page.getByRole('button', { name: 'View example' })).toBeVisible()
})

test('exports and opens the shared card without exposing detailed history', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'View example' }).click()
  await page.getByRole('button', { name: 'Share recap' }).click()
  await page.getByRole('button', { name: 'Grid' }).click()
  await page.getByRole('button', { name: 'Slate' }).click()
  await page.getByRole('button', { name: 'Story', exact: true }).click()
  const getDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download PNG' }).click()
  const download = await getDownload
  expect(download.suggestedFilename()).toBe('codex-wrapped-2026.png')
  const { readFile } = await import('node:fs/promises')
  const buffer = await readFile(await download.path())
  expect(buffer.readUInt32BE(16)).toBe(1080)
  expect(buffer.readUInt32BE(20)).toBe(1920)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.getByRole('button', { name: 'Copy link' }).click()
  await expect(page.getByRole('status')).toHaveText('Link copied')
  const url = await page.evaluate(() => navigator.clipboard.readText())
  const link = new URL(url)
  expect(link.origin).toBe(origin)
  expect(link.search).toBe('')
  expect(link.hash).toMatch(/^#card=[A-Za-z0-9_-]{1,250}$/)
  const payload = JSON.parse(Buffer.from(link.hash.split('=')[1], 'base64url').toString('utf8'))
  expect(payload.every(Number.isSafeInteger)).toBe(true)
  expect(payload[0]).toBe(2)
  expect(payload).toHaveLength(13)
  const visitor = await context.newPage()
  await visitor.goto(url)
  await expect(visitor.getByRole('heading', { name: 'A year in Codex' })).toBeVisible()
  await expect(visitor.locator('script[data-sdkn]')).toHaveCount(0)
  await expect(visitor.locator('canvas')).toHaveAttribute('height', '1920')
  await visitor.getByRole('button', { name: 'Open sessions' }).click()
  await expect(visitor.getByRole('dialog')).toBeVisible()
  await selectFile(visitor, 'Import summary JSON', summaryFile())
  await expect(visitor.getByRole('heading', { name: 'Compare activity' })).toBeVisible()
  await expect(visitor.getByRole('table')).toContainText('You · 2025')
  await expect(visitor.getByRole('table')).toContainText('Example · 2026')
  await visitor.getByRole('button', { name: 'View recap' }).click()
  await expect(visitor.getByRole('heading', { name: /prompts/i })).toBeVisible()
  expect(new URL(visitor.url()).hash).toBe('')
})

test('Escape dismisses only the open year selector before the import dialog', async ({ page }) => {
  await page.goto('/')
  const start = page.getByRole('button', { name: 'Open sessions' })
  await start.click()
  const popup = page.getByRole('dialog')
  const year = popup.getByRole('button', { name: 'Year 2026' })
  await year.click()
  await page.keyboard.press('Escape')
  await expect(year).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('Escape')
  await expect(start).toBeFocused()
})

test('the sample year uses a factual summary and shows the counts behind each chart', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Year 2026' }).click()
  await page.getByRole('button', { name: '2025', exact: true }).click()
  await page.getByRole('button', { name: 'View example' }).click()
  await expect(page.getByText('Example · 2025')).toBeVisible()
  await expect(page.locator('.calendar svg > g')).toHaveCount(365)
  await page.getByRole('button', { name: 'Go to Peak month' }).click()
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(page.locator('.calendarHint')).toBeEmpty()
  await page.locator('.columns > div').first().hover()
  await expect(page.locator('.calendarHint')).toContainText('January')
  await page.getByRole('button', { name: 'Go to Peak hour' }).click()
  await expect(page.locator('.chapterTitle p')).toHaveText(/^Busiest hour · [\d,]+ prompts$/)
  await expect(page.locator('.calendarHint')).toBeEmpty()
  await page.locator('.columns > div').nth(13).hover()
  await expect(page.locator('.calendarHint')).toContainText('1 PM – 2 PM')
  await page.getByRole('button', { name: 'Go to Summary' }).click()
  await expect(page.getByRole('heading', { name: '2025 in Codex' })).toBeVisible()
  await expect(page.locator('.totals dt')).toHaveCount(8)
  await expect(page.locator('body')).not.toContainText(/persona|night owl/i)
  await page.getByRole('button', { name: 'Share summary' }).click()
  await expect(page.getByRole('heading', { name: 'Share your recap' })).toBeVisible()
})

test('shares confirmed agents, compares only those metrics and preserves missing data', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 320, height: 667 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open sessions' }).click()
  const swarm = {
    spawned: 17,
    maxInSession: 4,
    peakParallel: 3,
    mainTokens: 310,
    subagentTokens: 570,
    otherTokens: 20,
  }
  await selectFile(page, 'Import summary JSON', summaryFile({ ...summary, swarm }))
  await page.getByRole('button', { name: 'View recap' }).click()
  await page.getByRole('button', { name: 'Go to Agents' }).click()
  await expect(page.getByRole('heading', { name: '17 subagents spawned' })).toBeVisible()
  await expect(page.locator('.tokenSplit')).toContainText('570 tokens')
  await expect(page.locator('.tokenSplit')).toContainText('20 tokens')
  await expect(page.locator('.routes svg circle')).toHaveCount(3)
  await expect(page.locator('.advance')).toBeInViewport()
  await page.getByRole('button', { name: 'Share recap' }).click()
  await expect(page.getByRole('button', { name: 'Agents', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('canvas')).toHaveAttribute('aria-label', /570 subagent tokens/)
  await expect(page.locator('canvas')).toHaveAttribute('width', '1200')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('button', { name: 'Copy link' }).click()
  await expect(page.getByRole('status')).toHaveText('Link copied')
  const url = await page.evaluate(() => navigator.clipboard.readText())
  expect(JSON.parse(Buffer.from(new URL(url).hash.slice(6), 'base64url').toString())).toEqual([
    3, 2025, 17, 4, 3, 310, 570, 20, 0, 0, 0,
  ])
  const visitor = await context.newPage()
  await visitor.goto(url)
  await expect(visitor.locator('canvas')).toHaveAttribute('aria-label', /17 subagents spawned/)
  await visitor.getByRole('button', { name: 'Open sessions' }).click()
  await selectFile(
    visitor,
    'Import summary JSON',
    summaryFile({
      ...summary,
      swarm: {
        ...swarm,
        mainTokens: 900,
        subagentTokens: null,
        otherTokens: null,
        peakParallel: null,
      },
    }),
  )
  await expect(visitor.getByRole('table')).toContainText('Subagents spawned')
  await expect(visitor.getByRole('table')).not.toContainText('Prompts')
  await expect(visitor.getByRole('row', { name: /Subagent tokens/ })).toContainText('—')
  await visitor.getByRole('button', { name: 'View recap' }).click()
  await visitor.getByRole('button', { name: 'Go to Agents' }).click()
  await expect(visitor.locator('.tokenSplit')).toContainText('Unavailable')
  await expect(visitor.locator('.tokenSplit')).not.toContainText('%')
})

test('raised tiles keep a fixed footprint for the whole animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByRole('button', { name: 'View example' }).click()
  const inspect = () =>
    page.locator('.calendar svg > g').evaluateAll((groups) =>
      groups.map((g) => {
        const cap = g.querySelector('.cap')!
        return [g.getAttribute('transform'), cap.getAttribute('d'), cap.getAttribute('transform')]
      }),
    )
  const start = await inspect()
  await page.waitForTimeout(550)
  const mid = await inspect()
  await page.waitForTimeout(900)
  const end = await inspect()
  expect(start.length).toBe(365)
  for (const sample of [start, mid]) {
    expect(sample.map((row) => row.slice(0, 2))).toEqual(end.map((row) => row.slice(0, 2)))
    expect(sample.some((row, i) => row[2] !== end[i][2])).toBe(true)
  }
  expect(start.some((row, i) => row[2] !== mid[i][2])).toBe(true)
})

test('month and model guesses reveal real answers, stay local and survive back navigation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 667 })
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('View example')
  await click('Go to Peak month')
  await expect(page.getByRole('heading')).toContainText('most tokens')
  await expect(page.locator('.guessKey')).toHaveCount(12)
  await expect(page.locator('.columns i')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeInViewport()
  await click('December')
  await expect(page.getByRole('heading')).toHaveText('January')
  await expect(page.locator('.calendarHint')).toContainText('You picked December')
  await expect(page.locator('.columns i')).toHaveCount(12)
  await click('Next')
  await expect(page.locator('.columns i')).toHaveCount(24)
  await page.locator('.columns > div').last().hover()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.calendarHint')).toContainText('You picked December')
  await click('Go to Models')
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeInViewport()
  await click('gpt-5.4')
  await expect(page.locator('.calendarHint')).toHaveText('You got it')
  await expect(page.getByRole('heading')).toHaveText('gpt-5.4')
  await expect(page.locator('.modelList')).toContainText('68%')
  expect(new URL(page.url()).hash).toBe('')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('a prompt-only history asks a prompt question and credits tied months', async ({ page }) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Open sessions')
  await selectFile(
    page,
    'Import summary JSON',
    summaryFile({ ...summary, days: { '2025-03-21': 3, '2025-04-10': 3, '2025-05-11': 1 } }),
  )
  await click('View recap')
  await click('Go to Peak month')
  await expect(page.getByRole('heading')).toContainText('most prompts')
  await click('April')
  await expect(page.getByRole('heading')).toHaveText('April')
  await expect(page.locator('.calendarHint')).toHaveText('You got it')
  await expect(page.locator('.chapterTitle')).toContainText('Tied')
  await click('Go to Models')
  await expect(page.getByRole('heading')).toHaveText('900 tokens')
  await expect(page.locator('.guessKey')).toHaveCount(0)
})

test('the imported token month wins even when prompts peak in a different month', async ({
  page,
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Open sessions')
  await selectFile(
    page,
    'Import summary JSON',
    summaryFile({ ...summary, monthlyTokens: [0, 300, 100, 500, 0, 0, 0, 0, 0, 0, 0, 0] }),
  )
  await click('View recap')
  await click('Go to Peak month')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('heading')).toHaveText('April')
  await expect(page.locator('.chapterTitle')).toContainText('500 tokens')
  await expect(page.locator('.calendarHint')).not.toContainText('picked')
})

test('rounded date keys retain their proportions when the streak wraps on a phone', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'View example' }).click()
  await page.keyboard.press('ArrowRight')
  const tile = page.locator('.runDay').first()
  const proportions = () =>
    tile.evaluate((el) => {
      const { width, height } = el.getBoundingClientRect()
      return width / height
    })
  await expect(tile.locator('.cap')).toHaveAttribute('d', /Q/)
  const desktop = await proportions()
  expect(desktop).toBeGreaterThan(0.96)
  expect(desktop).toBeLessThan(1.16)
  await page.setViewportSize({ width: 375, height: 730 })
  await expect.poll(proportions).toBeCloseTo(desktop, 2)
  await expect(page.locator('.runDay')).toHaveCount(16)
  for (const date of await page.locator('.runDay').all())
    await expect(date).toBeInViewport({ ratio: 1 })
})

test('the opening counts up and the streak ignites in date order', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install({ time: today })
  await page.clock.pauseAt(new Date(today.getTime() + 1000))
  await page.goto('/')
  await page.getByRole('button', { name: 'View example' }).click()
  const camera = page.locator('.calendar > svg')
  const count = () =>
    page.locator('.promptCount').evaluate((el) => Number(el.textContent!.replaceAll(',', '')))
  await page.clock.fastForward(350)
  await expect(camera).not.toHaveAttribute('viewBox', '0 0 900 316')
  await expect(page.locator('.startGlyph')).toHaveAttribute('opacity', '1')
  await page.clock.fastForward(1000)
  const mid = await count()
  expect(mid).toBeGreaterThan(0)
  await page.clock.fastForward(1900)
  expect(await count()).toBeGreaterThan(mid)
  await expect(camera).toHaveAttribute('viewBox', '0 0 900 316')
  await expect(page.locator('.calendarHint')).toHaveText('Busiest day · Nov 3 · 38 prompts')

  await page.keyboard.press('ArrowRight')
  const orangeDates = () =>
    page.locator('.runDay').evaluateAll((cells) =>
      cells
        .filter((cell) => {
          const [r, , b] = getComputedStyle(cell.querySelector('.cap')!)
            .fill.match(/\d+/g)!
            .map(Number)
          return r > b
        })
        .map((cell) => Number(cell.textContent))
        .sort((a, b) => a - b),
    )
  await page.clock.fastForward(1200)
  expect(await orangeDates()).toEqual([])
  await page.clock.fastForward(270)
  expect(await orangeDates()).toEqual([12])
  await expect(page.locator('.streakCount')).toHaveText('1 day')
  await expect(page.locator('.heat')).not.toHaveAttribute('opacity', '0')
  await page.clock.fastForward(1250)
  const lit = await orangeDates()
  await expect(page.locator('.streakCount')).toHaveText(lit.length + ' days in a row')
  expect(lit.length).toBeGreaterThan(1)
  expect(lit.length).toBeLessThan(16)
  expect(lit).toEqual(Array.from({ length: lit.length }, (_, i) => 12 + i))
  await page.clock.fastForward(3000)
  expect(await orangeDates()).toHaveLength(16)
  await expect(page.locator('.streakCount')).toHaveText('16 days in a row')
  await expect(page.locator('.heat')).toHaveAttribute('opacity', '0')
  await expect(page.locator('.calendarHint')).toHaveText('Jan 12 – Jan 27')
  await page.keyboard.press('ArrowLeft')
  await page.clock.fastForward(1200)
  expect(await orangeDates()).toEqual([])
  await expect(page.locator('.calendarHint')).toContainText('Busiest day')
})

test('the original calendar cells unfold and return, including interrupted motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByRole('button', { name: 'View example' }).click()
  await expect(page.locator('.calendar > svg')).toHaveAttribute('viewBox', '0 0 900 316')
  const day = await page.locator('.runDay').first().elementHandle()
  const scale = () => day!.evaluate((el) => (el as SVGGraphicsElement).getCTM()!.a)
  const start = await scale()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(580)
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowRight')
  await expect.poll(scale).toBeGreaterThan(start * 2)
  await expect(page.locator('.runDay text')).toHaveCount(16)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(scale).toBeCloseTo(start)
  expect(await day!.evaluate((el) => el.isConnected)).toBe(true)
})

test('the recap holds every card, quiz answer and summary until the reader moves on', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install({ time: today })
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('View example')
  const current = page.locator('.segments [aria-current]')
  const hold = async (name: string) => {
    await expect(current).toHaveAttribute('aria-label', 'Go to ' + name)
    await page.clock.fastForward(60000)
    await expect(current).toHaveAttribute('aria-label', 'Go to ' + name)
  }
  await hold('Prompts')
  await page.mouse.click(4, 270)
  await page.mouse.click(1200, 270)
  await expect(current).toHaveAttribute('aria-label', 'Go to Prompts')
  await click('Next')
  await hold('Streak')
  await click('Next')
  await hold('Peak month')
  await click('January')
  await hold('Peak month')
  await expect(page.locator('.calendarHint')).toHaveText('You got it')
  await click('Next')
  await hold('Peak hour')
  await click('Next')
  await hold('Top prompts')
  await click('Show answer')
  await hold('Top prompts')
  await expect(page.locator('.promptAmount')).toHaveCount(3)
  await click('Next')
  await hold('Agents')
  await click('Next')
  await hold('Runtime')
  await click('Next')
  await hold('Models')
  await click('Show answer')
  await hold('Models')
  await click('Next')
  await hold('Summary')
  await click('Share summary')
  await click('Close share card')
  await expect(current).toHaveAttribute('aria-label', 'Go to Summary')
  await click('Back')
  await expect(page.locator('.modelList')).toBeVisible()
  await click('Go to Peak month')
  await expect(page.locator('.calendarHint')).toHaveText('You got it')
})

test('the guide rotates independently and has a direct source link', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByRole('button', { name: 'How it works', exact: true }).click()
  const section = page.getByRole('region', { name: 'How it works' })
  await expect(section.locator('h2')).toHaveText('Your files stay local')
  await expect(section.locator('svg .guidePaper')).toHaveCount(3)
  await expect(section.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/WillGarman/codex-wrapped',
  )
  await expect(section.getByRole('button', { name: /^(Back|Next)$/ })).toHaveCount(0)
  await expect(section.locator('h2')).toHaveText('Just for this tab', { timeout: 11500 })
  await section.getByRole('button', { name: 'Pause explanation' }).click()
  await expect(section.locator('.guideSteps i')).toHaveCSS('animation-play-state', 'paused')
  await section.getByRole('button', { name: 'Share just the stats' }).click()
  await expect(section.locator('h2')).toHaveText('Share just the stats')
  await expect(section.locator('.shareKey')).toBeVisible()
  await section.getByRole('button', { name: 'Resume explanation' }).click()
  await expect(section.locator('.guideSteps i')).toHaveCSS('animation-play-state', 'running')
})

test('answers with the keyboard and reorders the example into a ranked list', async ({ page }) => {
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('View example')
  await click('Go to Top prompts')
  await expect(page.getByRole('heading')).toHaveText('Which prompt used the most tokens?')
  await expect(page.locator('.promptRow')).toHaveCount(3)
  await expect(page.locator('.promptAmount')).toHaveCount(0)
  await expect(page.locator('.snippet').nth(1)).toHaveText('It still flickers on Safari.')
  await page.keyboard.press('b')
  await expect(page.getByRole('heading')).toHaveText('Your top 3 prompts')
  await expect(page.getByRole('status')).toHaveText('You got it')
  await expect(page.locator('.snippet').first()).toHaveText('It still flickers on Safari.')
  await expect(page.locator('.promptAmount')).toHaveText([
    '1,482,316 tokens',
    '937,422 tokens',
    '412,051 tokens',
  ])
  await click('Next')
  await expect(page.getByRole('heading')).toContainText('subagents spawned')
  await click('Back')
  await expect(page.locator('.promptAmount')).toHaveCount(3)
})

test('local prompt excerpts require a deliberate reveal and never enter a card', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 320, height: 667 })
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const stamp = (n: number) => '2026-04-0' + n + 'T12:00:00Z'
  const lines = [
    row(stamp(1), 'session_meta', { id: 'synthetic', source: 'cli', model: 'gpt-5.4' }),
  ]
  for (const [i, message] of [
    'First choice',
    privateMarker + ' token=do-not-display',
    'Third choice',
  ].entries()) {
    const turn_id = 'q' + i,
      t = stamp(i + 1)
    lines.push(
      row(t, 'event_msg', { type: 'task_started', turn_id }),
      row(t, 'event_msg', { type: 'user_message', message }),
      row(t, 'token_usage_record', { turn_id, usage: { total_tokens: [50, 440, 120][i] } }),
    )
  }
  await page.goto('/')
  await click('Open sessions')
  await selectFile(page, 'Import summary JSON', {
    name: 'rollout-synthetic.jsonl',
    mimeType: 'application/x-ndjson',
    buffer: Buffer.from(lines.join('\n')),
  })
  await click('View recap')
  await click('Go to Top prompts')
  await expect(page.locator('body')).not.toContainText(privateMarker)
  await expect(page.getByRole('button', { name: 'Show prompt text' })).toBeInViewport()
  await click('Show prompt text')
  await expect(page.locator('.snippet').nth(1)).toContainText(privateMarker)
  await expect(page.locator('body')).not.toContainText('do-not-display')
  await expect(page.locator('.advance')).toBeInViewport()
  await page.locator('button.promptRow').first().click()
  await expect(page.getByRole('status')).toHaveText('Your pick ranked #3')
  await expect(page.locator('.promptAmount').first()).toHaveText('440 tokens')
  await click('Next')
  await click('Back')
  await expect(page.locator('body')).not.toContainText(privateMarker)
  await click('Show prompt text')
  await click('Share recap')
  await expect(page.locator('body')).not.toContainText(privateMarker)
  await click('Copy link')
  await expect(page.getByRole('status')).toHaveText('Link copied')
  const url = await page.evaluate(() => navigator.clipboard.readText())
  const data = JSON.parse(Buffer.from(new URL(url).hash.slice(6), 'base64url').toString())
  expect(data).toHaveLength(13)
  expect(data.every(Number.isSafeInteger)).toBe(true)
  expect(data).not.toContain(440)
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0])
})

test('a summary shows counts without excerpts or a quiz, and missing rankings omit the slide', async ({
  page,
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  const load = async (body: unknown) => {
    await click('Open sessions')
    await selectFile(page, 'Import summary JSON', summaryFile(body))
    await click('View recap')
  }
  await load(summary)
  await expect(page.getByRole('button', { name: 'Go to Runtime' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Go to Top prompts' })).toHaveCount(0)
  await click('Close story')
  await load({ ...summary, topPrompts: [{ day: '2025-03-08', model: 'gpt-5.4', tokens: 155 }] })
  await click('Go to Top prompts')
  await expect(page.getByRole('heading')).toHaveText('Your top prompt')
  await expect(page.locator('.promptAmount')).toHaveText('155 tokens')
  await expect(page.getByRole('button', { name: 'Show prompt text' })).toHaveCount(0)
  await expect(page.locator('button.promptRow')).toHaveCount(0)
})

test('agent hours build separately and become eight-hour days, including a partial day', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 720 })
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Open sessions')
  await selectFile(
    page,
    'Import summary JSON',
    summaryFile({ ...summary, runtime: { mainMs: 10 * 3600000, subagentMs: 2 * 3600000 } }),
  )
  await click('View recap')
  await click('Go to Runtime')
  await expect(page.getByRole('heading')).toHaveText('1.5 workdays')
  await expect(page.locator('.runtimeChart dd')).toHaveText(['10h 00m', '2h 00m'])
  await expect(page.locator('.runtimeNote')).toHaveCount(0)
  await expect(page.locator('.runtime .chapterTitle p')).toHaveText('12h 00m · 8 hours a day')
  await expect(page.locator('.emptyDay')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeInViewport()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await click('Go to Agents')
  await expect(page.locator('.routes')).toBeVisible()
  await click('Go to Runtime')
  const h = page.locator('.runtime h2')
  await expect(h).toHaveText('12h 00m')
  await expect(h).toHaveText('1.5 workdays')
  await expect(page.locator('.runtime .chapterTitle p')).toContainText('8 hours a day')
})

test('only the production landing page queues a single page view', async ({ page }) => {
  await page.goto('/?source=example')
  await page.getByRole('button', { name: 'Privacy' }).click()
  await expect(page.getByRole('dialog')).toContainText('Vercel Web Analytics')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'View example' }).click()
  await page.getByRole('button', { name: 'Close story' }).click()
  await expect(page.getByRole('button', { name: 'View example' })).toBeVisible()

  const live = origin === 'https://codexwrapped.com'
  const script = page.locator('script[data-sdkn]')
  await expect(script).toHaveCount(live ? 1 : 0)
  if (!live) return
  await expect(script).toHaveAttribute('data-disable-auto-track', '1')
  // The empty script response leaves the SDK queue intact for inspection.
  const queued = await page.evaluate(() => {
    const filter = window.vaq?.find(([name]) => name === 'beforeSend')?.[1]
    if (typeof filter !== 'function') throw new Error('Missing analytics filter')
    const url = location.href + '#card=private'
    return {
      views: window.vaq?.filter(([name]) => name === 'pageview'),
      filtered: filter({ type: 'pageview', url }),
      event: filter({ type: 'event', url }),
    }
  })
  expect(queued.views).toEqual([['pageview', { route: '/', path: '/' }]])
  expect(queued.filtered).toEqual({ type: 'pageview', url: origin + '/' })
  expect(queued.event).toBeNull()
})

test('keeps explanations in help and the file picker', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.hero')).toHaveText('Your year in Codex Open sessions View example', {
    useInnerText: true,
  })
  await page.getByRole('button', { name: 'How it works', exact: true }).click()
  await expect(page.locator('.guideSteps i')).toHaveCSS('animation-name', 'none')
  await page.getByRole('button', { name: 'FAQ' }).click()
  const help = page.getByRole('dialog')
  await help.getByText('How are agent hours counted?').click()
  await expect(help.getByText(/Two agents running together/)).toBeVisible()
  await help.getByRole('button', { name: 'Open sessions' }).click()
  await expect(help.getByText('Files stay local')).toBeVisible()
  await help.getByRole('button', { name: 'View example' }).click()
  await expect(page.locator('.chapterTitle p')).toHaveCount(0)
  await page.getByRole('button', { name: 'Go to Streak' }).click()
  await expect(page.locator('.chapterTitle p')).toHaveCount(0)
  await expect(page.locator('.calendarHint')).toHaveText('Jan 12 – Jan 27')
})

test('landing keys preview the selected example year and return focus to the same key', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Year 2026' }).click()
  await page.getByRole('button', { name: '2025', exact: true }).click()
  for (const [label, chapter] of [
    ['Preview prompts', 'Prompts'],
    ['Preview streak', 'Streak'],
    ['Preview subagents', 'Agents'],
    ['Preview agent hours', 'Runtime'],
  ]) {
    const key = page.getByRole('button', { name: label, exact: true })
    await key.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Example · 2025')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Go to ' + chapter })).toHaveAttribute(
      'aria-current',
      'step',
    )
    await page.keyboard.press('Escape')
    await expect(key).toBeFocused()
  }
  const start = page.getByRole('button', { name: 'Start your recap' })
  await start.click()
  const dialog = page.getByRole('dialog', { name: 'Open sessions' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Year 2025' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(start).toBeFocused()
})

test.describe('mobile landing', () => {
  test.use({
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
  })
  test('the landing keyboard fits narrow screens and accepts taps', async ({ page: p }) => {
    await p.goto('/')
    await expect(p.locator('.down')).toBeInViewport({ ratio: 1 })
    for (const key of await p.locator('.keyTarget button').all())
      await expect(key).toBeInViewport({ ratio: 1 })
    await p.getByRole('button', { name: 'Preview agent hours' }).tap()
    await expect(p.locator('.runtime')).toBeVisible()
    await p.getByRole('button', { name: 'Close story' }).tap()
    await p.getByRole('button', { name: 'Start your recap' }).tap()
    await expect(p.getByRole('dialog', { name: 'Open sessions' })).toBeVisible()
  })
})
