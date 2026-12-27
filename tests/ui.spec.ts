import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test as base, type FileChooser, type Page } from '@playwright/test'

const mockProduction = process.env.TEST_METRICS === '1'
const siteHeaders = Object.fromEntries(
  JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers.map(
    ({ key, value }: { key: string; value: string }) => [key, value],
  ),
)
const baseURL = mockProduction
  ? 'https://codexwrapped.com'
  : process.env.BASE_URL || 'http://127.0.0.1:5173'
const origin = new URL(baseURL).origin
const socketOrigin = origin.replace(/^http/, 'ws')
const privateMarker = 'SYNTHETIC_PRIVATE_MARKER'
const today = new Date('2026-12-25T12:00:00Z')
const currentYear = today.getUTCFullYear()

const production = 'https://codexwrapped.com'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
type Snapshot = { browser: string; view: string; steps: string[] }
const test = base.extend<{ localNetwork: void; snapshots: Snapshot[] }>({
  snapshots: async ({}, use) => use([]),
  localNetwork: [
    async ({ context, snapshots }, use) => {
      const unexpected: string[] = []
      await context.route(/^https?:/, async (route) => {
        const request = route.request()
        if (origin === production && request.url() === production + '/api/metrics') {
          const body = request.postDataJSON()
          const headers = await request.allHeaders()
          expect(request.method()).toBe('POST')
          expect(headers.referer).toBeUndefined()
          expect(headers.cookie).toBeUndefined()
          expect(body).toEqual({
            browser: expect.stringMatching(uuid),
            view: expect.stringMatching(uuid),
            steps: expect.any(Array),
          })
          for (const step of body.steps)
            expect(step).toMatch(
              /^(visit|demo_clicked|start|prompt_copied|folder_selected|folder_ready|logs_ready|summary_loaded|recap_opened|(demo|personal)_(share_shortcut|share_clicked|link_copied))$/,
            )
          snapshots.push(body)
          await route.fulfill({ status: 204 })
          return
        }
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
        if (mockProduction) {
          const path = new URL(request.url()).pathname
          await route.fulfill({
            path: join('dist', path === '/' ? 'index.html' : path),
            headers: siteHeaders,
          })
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

function clickSide(page: Page, side: 'left' | 'right') {
  const { width, height } = page.viewportSize()!
  return page.mouse.click(width * (side === 'left' ? 0.15 : 0.85), height * 0.86)
}

async function advanceTo(page: Page, chapter: string) {
  const progress = page.getByRole('progressbar')
  const total = Number(await progress.getAttribute('aria-valuemax'))
  for (let i = 0; i < total; i++) {
    const current = await progress.getAttribute('aria-valuetext')
    if (current?.startsWith(chapter + ',')) return
    const choice = page.locator('button.guessKey, button.promptRow').first()
    if (await choice.isVisible()) await choice.click()
    await page.keyboard.press('ArrowRight')
    await expect(progress).not.toHaveAttribute('aria-valuetext', current!)
  }
  throw new Error('Chapter missing: ' + chapter)
}

function expectChapter(page: Page, chapter: string) {
  return expect(page.getByRole('progressbar')).toHaveAttribute(
    'aria-valuetext',
    new RegExp('^' + chapter + ','),
  )
}

function activeFill(page: Page) {
  return page
    .getByRole('progressbar')
    .locator('i')
    .evaluate(
      (bar) => bar.getBoundingClientRect().width / bar.parentElement!.getBoundingClientRect().width,
    )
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

test('the hosted skill gives one copyable prompt for the selected year', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 680 })
  await page.goto('/')
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          document.body.dataset.copied = text
        },
      },
    })
  })
  await page.getByRole('button', { name: 'See my Wrapped' }).click()
  const panel = page.getByRole('dialog')
  await expect(panel.getByRole('button', { name: 'Choose folder' })).toBeInViewport({
    ratio: 1,
  })
  await expect(panel.getByRole('heading')).toHaveText([
    'Your Wrapped',
    'Use your sessions folder',
    'Paste into Codex',
  ])
  await expect(panel.locator('.importOption .primary')).toHaveText('Choose folder')
  await panel.getByRole('button', { name: 'Copy folder path' }).click()
  const folderPath = (await page.evaluate(() => /Windows/i.test(navigator.userAgent)))
    ? '%USERPROFILE%\\.codex\\sessions'
    : '~/.codex/sessions'
  await expect(page.locator('body')).toHaveAttribute('data-copied', folderPath)
  const copy = panel.getByRole('button', { name: 'Copy prompt' })
  const prompt = (year: number) =>
    `Build my ${year} Codex Wrapped locally using https://codexwrapped.com/skill.md`
  await expect(panel.locator('.prompt code')).toHaveText(prompt(currentYear))
  await expect(panel.getByText(/download|install|codex skill/i)).toHaveCount(0)
  await expect(copy).toBeInViewport({ ratio: 1 })
  await copy.click()
  await expect(copy).toHaveText('Copied')
  await expect(page.locator('body')).toHaveAttribute('data-copied', prompt(currentYear))

  await panel.getByRole('button', { name: 'Year 2026' }).click()
  await panel.getByRole('button', { name: '2025', exact: true }).click()
  await expect(copy).toHaveText('Copy prompt')
  await copy.click()
  await expect(page.locator('body')).toHaveAttribute('data-copied', prompt(2025))
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await copy.click()
  await expect(copy).toHaveText('Copy selected text')
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(prompt(2025))
  await expect(panel.getByRole('button', { name: 'Choose folder' })).toBeVisible()
})

test('the skill returns a standalone recap with offline replay and share controls', async ({
  page,
  context,
}) => {
  const temp = await mkdtemp(join(tmpdir(), 'codex-wrapped-standalone-'))
  try {
    await writeSessionFolder(join(temp, 'sessions'))
    const output = join(temp, 'my wrapped.html')
    const run = spawnSync(
      process.execPath,
      ['public/wrap.mjs', '--year', '2026', '--out', output],
      {
        env: { ...process.env, CODEX_HOME: temp, TZ: 'UTC' },
        encoding: 'utf8',
      },
    )
    expect(run.status, run.stderr).toBe(0)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url())
    })
    await context.setOffline(true)
    await page.goto(pathToFileURL(output).href)
    await expect(page.getByRole('heading', { name: /prompts/i })).toBeVisible()
    await expect(page.getByText('2', { exact: true })).toBeVisible()
    await expect(page.locator('html')).not.toContainText(privateMarker)
    await expect(page.locator('html')).not.toContainText('/api/metrics')
    await page.getByRole('button', { name: 'Share recap' }).click()
    await expect(page.getByRole('button', { name: 'Save image' })).toBeEnabled()
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (url: string) => {
            document.body.dataset.url = url
          },
        },
      })
    })
    await page.getByRole('button', { name: 'Copy link' }).click()
    await expect(page.locator('body')).toHaveAttribute(
      'data-url',
      /^https:\/\/codexwrapped\.com\/share\//,
    )
    await page.getByRole('button', { name: 'Replay' }).click()
    await expect(page.getByRole('heading', { name: /prompts/i })).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})

test('imports a sessions directory locally and previews the selected year', async ({ page }) => {
  const temp = await mkdtemp(join(tmpdir(), 'codex-wrapped-ui-'))
  try {
    const sessions = join(temp, 'sessions')
    await writeSessionFolder(sessions)
    await page.goto('/')
    await page.getByRole('button', { name: 'See my Wrapped' }).click()
    await selectFile(page, 'Choose folder', sessions)

    const dialog = page.getByRole('dialog', { name: 'Your Wrapped' })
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
  await page.getByRole('button', { name: 'See my Wrapped' }).click()
  const dialog = page.getByRole('dialog', { name: 'Your Wrapped' })
  await selectFile(page, 'Import JSON', summaryFile({ ...summary, version: 2 }))
  await expect(dialog.getByRole('alert')).toContainText(
    'Choose a valid Codex Wrapped aggregate JSON report.',
  )

  await selectFile(page, 'Import JSON', summaryFile())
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
  await page.getByRole('button', { name: 'See my Wrapped' }).click()
  const dialog = page.getByRole('dialog', { name: 'Your Wrapped' })
  await selectFile(page, 'Import JSON', summaryFile())
  await expect(dialog.getByRole('heading', { name: 'Reading sessions' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog.getByRole('heading', { name: 'Your Wrapped' })).toBeVisible()
  await expect(dialog.getByRole('alert')).toHaveCount(0)

  await selectFile(page, 'Import JSON', summaryFile())
  await expect(dialog.getByRole('heading', { name: 'Your 2025 recap' })).toBeVisible()
})

test('opens the demo, navigates chapters, and closes it with the keyboard', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'View example' }).click()
  const promptTotal = await page.getByRole('heading', { name: /prompts/i }).innerText()
  await expect(page.getByRole('button', { name: /^(Back|Next|Show answer)$/ })).toHaveCount(0)
  await expectChapter(page, 'Prompts')

  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('heading', { name: 'days in a row' })).toBeVisible()
  // Reduced motion skips both the camera move and the ignition.
  await expect(page.locator('.calendar[data-motion]')).toHaveCount(0)
  await expect(page.locator('.heat')).toHaveAttribute('opacity', '0')
  await expect(page.locator('.runDay text[opacity="1"]')).toHaveCount(16)
  await expectChapter(page, 'Streak')
  await advanceTo(page, 'Models')
  await expect(page.getByRole('heading', { name: /Which model/ })).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.modelKeys')).toBeVisible()
  await page.getByRole('button', { name: 'gpt-5.4', exact: true }).press('Enter')
  const topCount = await page.locator('.modelList > div').first().getAttribute('title')
  await expect(page.locator('.chapterTitle p')).toHaveText(
    topCount!.split(' ')[0] + ' of ' + promptTotal,
  )
  await expect(page.locator('.modelList .calendarHint')).toHaveText('You got it')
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

  await page.getByRole('button', { name: 'See my Wrapped' }).click()
  const dialog = page.getByRole('dialog', { name: 'Your Wrapped' })
  await expect(dialog).toBeInViewport({ ratio: 1 })
  await checkPageWidth()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  await page.getByRole('button', { name: 'View example' }).click()
  await expect(page.locator('.tapHint')).toBeInViewport({ ratio: 1 })
  const header = page.locator('.theater header')
  await expect(header.locator(':scope > *')).toHaveText(['Codex Wrapped', 'Share'])
  await expect(header.locator('.brand img')).toBeInViewport({ ratio: 1 })
  await expect(header.getByRole('button', { name: 'Share recap' })).toBeInViewport({ ratio: 1 })
  await clickSide(page, 'right')
  await expect(page.locator('.tapHint')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'days in a row' })).toBeVisible()
  await checkPageWidth()
  await page.getByRole('button', { name: 'Codex Wrapped home' }).click()
  await expect(page.getByRole('button', { name: 'View example' })).toBeVisible()
})

test('exports and opens the shared card without exposing detailed history', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const previews: string[] = []
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/share/')) previews.push(r.url())
  })
  await page.getByRole('button', { name: 'View example' }).click()
  await page.getByRole('button', { name: 'Share recap' }).click()
  await page.getByRole('button', { name: 'Grid' }).click()
  await page.getByRole('button', { name: 'Slate' }).click()
  await page.getByRole('button', { name: 'Story', exact: true }).click()
  const getDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save image' }).click()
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
  expect(link.hash).toBe('')
  expect(link.pathname).toMatch(/^\/share\/[A-Za-z0-9_-]{1,250}$/)
  const payload = JSON.parse(Buffer.from(link.pathname.slice(7), 'base64url').toString('utf8'))
  expect(payload.every(Number.isSafeInteger)).toBe(true)
  expect(payload[0]).toBe(2)
  expect(payload).toHaveLength(13)
  expect(previews).toEqual([])
  const visitor = await context.newPage()
  await visitor.goto(url)
  await expect(visitor.getByRole('heading', { name: 'A year in Codex' })).toBeVisible()
  await expect(visitor.locator('script[data-sdkn]')).toHaveCount(0)
  await expect(visitor.locator('canvas')).toHaveAttribute('height', '1920')
  await expect(visitor.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    url + '/card.png',
  )
  await expect(visitor.locator('meta[name="twitter:image"]')).toHaveAttribute(
    'content',
    url + '/x.png',
  )
  await visitor.getByRole('button', { name: 'Compare my year' }).click()
  await expect(visitor.getByRole('dialog')).toBeVisible()
  await expect(visitor.getByRole('dialog').locator('.prompt code')).toHaveText(
    'Export my 2026 Codex Wrapped as a local JSON summary using https://codexwrapped.com/skill.md',
  )
  await selectFile(visitor, 'Import JSON', summaryFile())
  await expect(visitor.getByRole('heading', { name: 'Compare activity' })).toBeVisible()
  await expect(visitor.getByRole('table')).toContainText('You · 2025')
  await expect(visitor.getByRole('table')).toContainText('Example · 2026')
  await visitor.getByRole('button', { name: 'View recap' }).click()
  await expect(visitor.getByRole('heading', { name: /prompts/i })).toBeVisible()
  expect(visitor.url()).toBe(origin + '/')
})

test('landing icons keep the same stroke at different sizes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const year = page.getByRole('button', { name: 'Year 2026' })
  await year.click()
  await expect(year).toHaveAttribute('aria-expanded', 'true')
  await year.click()
  await expect(year).toHaveAttribute('aria-expanded', 'false')
  await page.getByRole('button', { name: 'See my Wrapped' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  const strokes = await page
    .locator('.landing .lucide > *, .panel .lucide > *')
    .evaluateAll((shapes) =>
      shapes.map((shape) => {
        const style = getComputedStyle(shape)
        const scale =
          style.vectorEffect === 'non-scaling-stroke'
            ? 1
            : (shape as SVGGraphicsElement).getScreenCTM()!.a
        return { width: parseFloat(style.strokeWidth) * scale, fill: style.fill }
      }),
    )
  expect(strokes.length).toBeGreaterThan(0)
  for (const stroke of strokes) {
    expect(stroke.width).toBeCloseTo(1.5)
    expect(stroke.fill).toBe('none')
  }
})

test('Escape dismisses only the open year selector before the import dialog', async ({ page }) => {
  await page.goto('/')
  const start = page.getByRole('button', { name: 'See my Wrapped' })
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
  await expect(page.getByRole('main', { name: 'Example recap for 2025' })).toBeVisible()
  await expect(page.locator('.calendar svg > g')).toHaveCount(365)
  await advanceTo(page, 'Peak month')
  await page.getByRole('button', { name: 'January' }).click()
  await expect(page.locator('.calendarHint')).toContainText(/You (got it|picked January)/)
  await page.locator('.columns > div').first().hover()
  await expect(page.locator('.calendarHint')).toContainText('January')
  await advanceTo(page, 'Peak hour')
  await expect(page.locator('.chapterTitle p')).toHaveText(/^Busiest hour · [\d,]+ prompts$/)
  await expect(page.locator('.calendarHint')).toBeEmpty()
  await page.locator('.columns > div').nth(13).hover()
  await expect(page.locator('.calendarHint')).toContainText('1 PM – 2 PM')
  await advanceTo(page, 'Models')
  await page.locator('.modelKeys button').first().click()
  await expect(page.locator('body')).not.toContainText(/persona|night owl/i)
  await clickSide(page, 'right')
  await expect(page.getByRole('heading', { name: 'Share your recap' })).toBeVisible()
})

test('shares confirmed agents, compares only those metrics and preserves missing data', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 320, height: 667 })
  await page.goto('/')
  await page.getByRole('button', { name: 'See my Wrapped' }).click()
  const swarm = {
    spawned: 17,
    maxInSession: 4,
    peakParallel: 3,
    mainTokens: 310,
    subagentTokens: 570,
    otherTokens: 20,
  }
  await selectFile(page, 'Import JSON', summaryFile({ ...summary, swarm }))
  await page.getByRole('button', { name: 'View recap' }).click()
  await advanceTo(page, 'Agents')
  await expect(page.getByRole('heading', { name: '17 subagents spawned' })).toBeVisible()
  await expect(page.locator('.tokenSplit')).toContainText('570 tokens')
  await expect(page.locator('.tokenSplit')).toContainText('20 tokens')
  await expect(page.locator('.routes svg circle')).toHaveCount(3)
  await page.getByRole('button', { name: 'Share recap' }).click()
  await expect(page.getByRole('button', { name: 'Agents', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('.current canvas')).toHaveAttribute('aria-label', /570 subagent tokens/)
  await expect(page.locator('.current canvas')).toHaveAttribute('width', '1200')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('button', { name: 'Copy link' }).click()
  await expect(page.getByRole('status')).toHaveText('Link copied')
  const url = await page.evaluate(() => navigator.clipboard.readText())
  expect(JSON.parse(Buffer.from(new URL(url).pathname.slice(7), 'base64url').toString())).toEqual([
    3, 2025, 17, 4, 3, 310, 570, 20, 0, 0, 0,
  ])
  const visitor = await context.newPage()
  await visitor.goto(url)
  await expect(visitor.locator('canvas')).toHaveAttribute('aria-label', /17 subagents spawned/)
  await visitor.getByRole('button', { name: 'Compare my year' }).click()
  await selectFile(
    visitor,
    'Import JSON',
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
  await advanceTo(visitor, 'Agents')
  await expect(visitor.locator('.tokenSplit')).toContainText('Unavailable')
  await expect(visitor.locator('.tokenSplit')).not.toContainText('%')
})

test('raised tiles keep a fixed footprint for the whole animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByRole('button', { name: 'View example' }).click()
  await clickSide(page, 'right')
  await expect(page.locator('.promptCount')).toBeVisible()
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
  await advanceTo(page, 'Peak month')
  await expect(page.getByRole('heading')).toContainText('most tokens')
  await expect(page.locator('.guessKey')).toHaveCount(12)
  await expect(page.locator('.columns i')).toHaveCount(0)
  await expect(page.locator('.guessKey').last()).toBeInViewport({ ratio: 1 })
  await expect(page.getByText('Show answer')).toHaveCount(0)
  await click('December')
  await expect(page.getByRole('heading')).toHaveText('January')
  await expect(page.locator('.calendarHint')).toContainText('You picked December')
  await expect(page.locator('.columns i')).toHaveCount(12)
  await clickSide(page, 'right')
  await expect(page.locator('.columns i')).toHaveCount(24)
  await page.locator('.columns > div').last().hover()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.calendarHint')).toContainText('You picked December')
  await advanceTo(page, 'Models')
  await expect(page.locator('.guessKey').last()).toBeInViewport({ ratio: 1 })
  await expect(page.getByText('Show answer')).toHaveCount(0)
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
  await click('See my Wrapped')
  await selectFile(
    page,
    'Import JSON',
    summaryFile({ ...summary, days: { '2025-03-21': 3, '2025-04-10': 3, '2025-05-11': 1 } }),
  )
  await click('View recap')
  await advanceTo(page, 'Peak month')
  await expect(page.getByRole('heading')).toContainText('most prompts')
  await click('April')
  await expect(page.getByRole('heading')).toHaveText('April')
  await expect(page.locator('.calendarHint')).toHaveText('You got it')
  await expect(page.locator('.chapterTitle')).toContainText('Tied')
  await advanceTo(page, 'Models')
  await expect(page.getByRole('heading')).toHaveText('900 tokens')
  await expect(page.locator('.guessKey')).toHaveCount(0)
})

test('the imported token month wins even when prompts peak in a different month', async ({
  page,
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('See my Wrapped')
  await selectFile(
    page,
    'Import JSON',
    summaryFile({ ...summary, monthlyTokens: [0, 300, 100, 500, 0, 0, 0, 0, 0, 0, 0, 0] }),
  )
  await click('View recap')
  await advanceTo(page, 'Peak month')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.guessKey')).toHaveCount(12)
  await click('April')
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
  await page.getByRole('button', { name: 'Reveal Prompts' }).click()
  await page.clock.fastForward(1000)
  const mid = await count()
  expect(mid).toBeGreaterThan(0)
  await page.clock.fastForward(1900)
  expect(await count()).toBeGreaterThan(mid)
  await expect(camera).toHaveAttribute('viewBox', '0 0 900 316')
  await expect(page.locator('.calendarHint')).toHaveText('Busiest day · Nov 3 · 38 prompts')

  await page.keyboard.press('ArrowRight')
  await page.getByRole('button', { name: 'Reveal Streak' }).click()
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
  await clickSide(page, 'right')
  await expect(page.locator('.calendar > svg')).toHaveAttribute('viewBox', '0 0 900 316')
  const day = await page.locator('.runDay').first().elementHandle()
  const scale = () => day!.evaluate((el) => (el as SVGGraphicsElement).getCTM()!.a)
  const start = await scale()
  await page.keyboard.press('ArrowRight')
  await page.getByRole('button', { name: 'Reveal Streak' }).click()
  await page.waitForTimeout(580)
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowRight')
  await expect.poll(scale).toBeGreaterThan(start * 2)
  await expect(page.locator('.runDay text')).toHaveCount(16)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(scale).toBeCloseTo(start)
  expect(await day!.evaluate((el) => el.isConnected)).toBe(true)
})

test('the recap holds each result and ends directly on the share page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install({ time: today })
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('View example')
  const hold = async (name: string) => {
    await expectChapter(page, name)
    await page.clock.fastForward(60000)
    await expectChapter(page, name)
  }
  await hold('Prompts')
  await page.mouse.click(4, 270)
  await expectChapter(page, 'Prompts')
  await page.mouse.click(1200, 270)
  await hold('Streak')
  await clickSide(page, 'right')
  await hold('Peak month')
  await click('January')
  await hold('Peak month')
  await expect(page.locator('.calendarHint')).toHaveText('You got it')
  await clickSide(page, 'right')
  await hold('Peak hour')
  await clickSide(page, 'right')
  await hold('Top prompts')
  await page.locator('button.promptRow').first().click()
  await hold('Top prompts')
  await expect(page.locator('.promptAmount')).toHaveCount(3)
  await clickSide(page, 'right')
  await hold('Agents')
  await clickSide(page, 'right')
  await hold('Runtime')
  await clickSide(page, 'right')
  await hold('Models')
  await click('gpt-5.4')
  await hold('Models')
  await clickSide(page, 'right')
  await hold('Share')
  await expect(page.locator('.segments .filled')).toHaveCount(9)
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toBeVisible()
  await click('Back to recap')
  await expectChapter(page, 'Models')
  await expect(page.locator('.modelList')).toBeVisible()
  for (const name of ['Runtime', 'Agents', 'Top prompts', 'Peak hour', 'Peak month']) {
    await page.keyboard.press('ArrowLeft')
    await expectChapter(page, name)
  }
  await expect(page.locator('.calendarHint')).toHaveText('You got it')
})

test('the guide rotates independently and has a direct source link', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Scroll to how it works', exact: true }).click()
  const section = page.getByRole('region', { name: 'How it works' })
  await expect(section.locator('h2')).toHaveText('Your files stay local')
  await expect(section.locator('svg .guidePaper')).toHaveCount(3)
  await expect(section.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/WillGarman/codex-wrapped',
  )
  await expect(section.getByRole('button', { name: /^(Back|Next)$/ })).toHaveCount(0)
  await expect(section.locator('h2')).toHaveText('Open your recap', { timeout: 11500 })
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
  await advanceTo(page, 'Top prompts')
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
  await clickSide(page, 'right')
  await expect(page.getByRole('heading')).toContainText('subagents spawned')
  await clickSide(page, 'left')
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
  await click('See my Wrapped')
  await selectFile(page, 'Import JSON', {
    name: 'rollout-synthetic.jsonl',
    mimeType: 'application/x-ndjson',
    buffer: Buffer.from(lines.join('\n')),
  })
  await click('View recap')
  await advanceTo(page, 'Top prompts')
  await expect(page.locator('body')).not.toContainText(privateMarker)
  await expect(page.getByRole('button', { name: 'Show prompt text' })).toBeInViewport()
  await click('Show prompt text')
  await expect(page.locator('.snippet').nth(1)).toContainText(privateMarker)
  await expect(page.locator('body')).not.toContainText('do-not-display')
  await page.locator('button.promptRow').first().click()
  await expect(page.getByRole('status')).toHaveText('Your pick ranked #3')
  await expect(page.locator('.promptAmount').first()).toHaveText('440 tokens')
  await clickSide(page, 'right')
  await clickSide(page, 'left')
  await expect(page.locator('body')).not.toContainText(privateMarker)
  await click('Show prompt text')
  await click('Share recap')
  await expect(page.locator('body')).not.toContainText(privateMarker)
  await click('Copy link')
  await expect(page.getByRole('status')).toHaveText('Link copied')
  const url = await page.evaluate(() => navigator.clipboard.readText())
  const data = JSON.parse(Buffer.from(new URL(url).pathname.slice(7), 'base64url').toString())
  expect(data).toHaveLength(13)
  expect(data.every(Number.isSafeInteger)).toBe(true)
  expect(data).not.toContain(440)
  const stored = await page.evaluate(() => ({
    local: { ...localStorage },
    session: { ...sessionStorage },
  }))
  expect(stored.session).toEqual({})
  expect(stored.local).toEqual(
    origin === production ? { 'cw.metrics': expect.stringMatching(/^[0-9a-f-]{36}\/\d{13}$/) } : {},
  )
})

test('a summary shows counts without excerpts or a quiz, and missing rankings omit the slide', async ({
  page,
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  const load = async (body: unknown) => {
    await click('See my Wrapped')
    await selectFile(page, 'Import JSON', summaryFile(body))
    await click('View recap')
  }
  await load(summary)
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '7')
  await advanceTo(page, 'Peak hour')
  await clickSide(page, 'right')
  await expectChapter(page, 'Agents')
  await clickSide(page, 'right')
  await expectChapter(page, 'Models')
  await click('Codex Wrapped home')
  await load({ ...summary, topPrompts: [{ day: '2025-03-08', model: 'gpt-5.4', tokens: 155 }] })
  await advanceTo(page, 'Top prompts')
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
  await click('See my Wrapped')
  await selectFile(
    page,
    'Import JSON',
    summaryFile({ ...summary, runtime: { mainMs: 10 * 3600000, subagentMs: 2 * 3600000 } }),
  )
  await click('View recap')
  await advanceTo(page, 'Runtime')
  await expect(page.getByRole('heading')).toHaveText('1.5 workdays')
  await expect(page.locator('.runtimeChart dd')).toHaveText(['10h 00m', '2h 00m'])
  await expect(page.locator('.runtimeNote')).toHaveCount(0)
  await expect(page.locator('.runtime .chapterTitle p')).toHaveText('12h 00m · 8 hours a day')
  await expect(page.locator('.emptyDay')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.runtimeChart dd').last()).toBeInViewport()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await clickSide(page, 'left')
  await expect(page.locator('.routes')).toBeVisible()
  await page.keyboard.press('ArrowRight')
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
  await page.getByRole('button', { name: 'Codex Wrapped home' }).click()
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
  await expect(page.locator('.hero')).toHaveText('Your year in Codex See my Wrapped View example', {
    useInnerText: true,
  })
  await page.getByRole('button', { name: 'Scroll to how it works', exact: true }).click()
  await expect(page.locator('.guideSteps i')).toHaveCSS('animation-name', 'none')
  await page.getByRole('button', { name: 'FAQ' }).click()
  const help = page.getByRole('dialog')
  await help.getByText('How are agent hours counted?').click()
  await expect(help.getByText(/Two agents running together/)).toBeVisible()
  await help.getByRole('button', { name: 'See my Wrapped' }).click()
  await expect(help.getByText('Files stay local')).toBeVisible()
  await expect(help.getByRole('button', { name: 'Copy prompt' })).toBeVisible()
  await help.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'View example' }).click()
  await expect(page.locator('.chapterTitle p')).toHaveCount(0)
  await advanceTo(page, 'Streak')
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
    await expect(page.getByRole('main', { name: 'Example recap for 2025' })).toBeVisible()
    await expectChapter(page, chapter)
    await page.keyboard.press('Escape')
    await expect(key).toBeFocused()
  }
  const start = page.getByRole('button', { name: 'Start your recap' })
  await start.click()
  const dialog = page.getByRole('dialog', { name: 'Your Wrapped' })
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
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
  })
  test('shows the prompt first on a phone without desktop folder shortcuts', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'See my Wrapped' }).tap()
    const dialog = page.getByRole('dialog', { name: 'Your Wrapped' })
    await expect(dialog.locator('.importOption button')).toHaveText([
      'Copy prompt',
      'Choose sessions folder',
    ])
    await expect(dialog.locator('.importOption .primary')).toHaveText('Copy prompt')
    await expect(dialog.getByRole('button', { name: 'Copy folder path' })).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: 'Import JSON' })).toBeInViewport({ ratio: 1 })
    await expect(dialog.getByRole('button', { name: 'Copy prompt' })).toBeInViewport({ ratio: 1 })
  })
  test('the landing keyboard fits narrow screens and accepts taps', async ({ page: p }) => {
    await p.goto('/')
    await expect(p.locator('.down')).toBeInViewport({ ratio: 1 })
    for (const key of await p.locator('.keyTarget button').all())
      await expect(key).toBeInViewport({ ratio: 1 })
    await p.getByRole('button', { name: 'Preview agent hours' }).tap()
    await expect(p.locator('.runtime')).toBeVisible()
    await p.getByRole('button', { name: 'Codex Wrapped home' }).tap()
    await p.getByRole('button', { name: 'Start your recap' }).tap()
    await expect(p.getByRole('dialog', { name: 'Your Wrapped' })).toBeVisible()
  })
})

test.describe('touch recap', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  test('both halves work over charts and around questions without hijacking answers', async ({
    page,
  }) => {
    await page.goto('/')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await expect(page.locator('.intro header button')).toHaveCount(2)
    await button('View example').tap()
    await page.touchscreen.tap(7, 823)
    await expectChapter(page, 'Prompts')
    await page.touchscreen.tap(258, 435)
    await expectChapter(page, 'Streak')
    await page.touchscreen.tap(140, 190)
    await expectChapter(page, 'Prompts')
    await page.touchscreen.tap(384, 180)
    await page.touchscreen.tap(310, 805)
    await expectChapter(page, 'Peak month')
    await page.touchscreen.tap(366, 727)
    await expect(button('January')).toBeVisible()
    await page.touchscreen.tap(47, 740)
    await expectChapter(page, 'Streak')
    await page.touchscreen.tap(247, 15)
    await button('January').tap()
    await expect(page.locator('.calendarHint')).toHaveText('You got it')
    await expectChapter(page, 'Peak month')
    await page.touchscreen.tap(270, 460)
    await expectChapter(page, 'Peak hour')
    await button('Share recap').tap()
    await expect(button('Save image')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.lastRow')).toBeInViewport({ ratio: 1 })
    await button('Blue').tap()
    await button('Back to recap').tap()
    await expectChapter(page, 'Peak hour')
    await button('Share recap').tap()
    await expect(button('Blue')).toHaveAttribute('aria-pressed', 'true')
    await button('Replay').tap()
    await expectChapter(page, 'Prompts')
  })

  test('swiping the share preview changes layout and Share can copy a link', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('View example').tap()
    await button('Share recap').tap()
    await expect(button('Keys')).toHaveAttribute('aria-pressed', 'true')
    const client = await context.newCDPSession(page)
    for (const [type, x] of [
      ['touchStart', 260],
      ['touchMove', 200],
      ['touchMove', 105],
      ['touchEnd', 0],
    ] as const) {
      await client.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: 320 }] : [] })
    }
    await expect(button('Type')).toHaveAttribute('aria-pressed', 'true')
    await button('Black').tap()
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }).share)
    await button('Share').tap()
    await expect(page.getByRole('status')).toHaveText('Link copied')
    const path = new URL(await page.evaluate(() => navigator.clipboard.readText())).pathname
    expect(JSON.parse(Buffer.from(path.slice(7), 'base64url').toString()).slice(-4)).toEqual([
      4, 1, 1, 1,
    ])
    const pixel = await page
      .locator('.current canvas')
      .evaluate((el: HTMLCanvasElement) =>
        Array.from(el.getContext('2d')!.getImageData(3, 3, 1, 1).data),
      )
    expect(pixel).toEqual([22, 23, 25, 255])
  })
})

test('a palette sweep paints upward while native sharing gets the completed PNG', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install({ time: today })
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('View example')
  await click('Share recap')
  const preview = page.locator('.current canvas')
  await expect(page.getByRole('button', { name: 'Save image' })).toBeEnabled()
  await page.evaluate(() => {
    Object.defineProperties(navigator, {
      canShare: { value: () => true },
      share: {
        value: async ({ files }: ShareData) => {
          const image = await createImageBitmap(files![0])
          const c = document.createElement('canvas').getContext('2d')!
          c.drawImage(image, 0, 0)
          document.body.dataset.sharePixel = Array.from(c.getImageData(5, 5, 1, 1).data).join(',')
          image.close()
        },
      },
    })
  })
  const samples = () =>
    preview.evaluate((canvas: HTMLCanvasElement) => {
      const c = canvas.getContext('2d')!
      return [5, canvas.height - 5].map((y) =>
        Array.from(c.getImageData(canvas.width / 2, y, 1, 1).data),
      )
    })
  const white = [255, 255, 255, 255],
    blue = [15, 104, 231, 255],
    slate = [37, 49, 72, 255]
  await page.clock.pauseAt(new Date(today.getTime() + 60000))
  await click('Blue')
  await expect(page.getByRole('button', { name: 'Save image' })).toBeEnabled()
  await page.clock.runFor(160)
  expect(await samples()).toEqual([white, blue])
  await click('Share')
  await expect(page.locator('body')).toHaveAttribute('data-share-pixel', blue.join(','))
  await click('Slate')
  await expect(page.getByRole('button', { name: 'Save image' })).toBeEnabled()
  await page.clock.runFor(610)
  expect(await samples()).toEqual([slate, slate])
})

test('old card fragments remain local and open without requesting a social preview', async ({
  page,
}) => {
  const token = Buffer.from(
    JSON.stringify([2, 2025, 1200, 42, 3300, 300, 200, 27, 123456789, 4, 3, 0, 0]),
  ).toString('base64url')
  const shared: string[] = []
  page.on('request', (r) => {
    if (r.url().includes(token) || r.url().includes('/share/')) shared.push(r.url())
  })
  await page.goto('/#card=' + token)
  await expect(page.getByRole('heading', { name: 'A year in Codex' })).toBeVisible()
  await expect(page.locator('canvas')).toHaveAttribute('aria-label', /1200 prompts/)
  await expect(page.locator('script[data-sdkn]')).toHaveCount(0)
  expect(shared).toEqual([])
  await page.getByRole('button', { name: 'Close share card' }).click()
  expect(page.url()).toBe(origin + '/')
})

test('a preview client receives the card HTML and both images without running the app', async ({
  request,
}) => {
  const token = Buffer.from(
    JSON.stringify([2, 2026, 1534, 104, 3421, 215, 118, 15, 11001100, 2, 0, 1, 0]),
  ).toString('base64url')
  const path = '/share/' + token
  const res = await request.get(path + '?utm_source=example')
  expect(res.status()).toBe(200)
  const markup = await res.text()
  expect(markup).toContain('1,534 prompts')
  expect(markup).not.toContain('utm_source')
  expect(markup).not.toContain('/preview.png')
  expect(markup).toContain('property="og:url" content="' + origin + path + '"')
  for (const [name, src, w, h] of [
    ['og:image', 'card.png', 1080, 1920],
    ['twitter:image', 'x.png', 1800, 900],
  ] as const) {
    const url = origin + path + '/' + src
    expect(markup).toContain('"' + name + '" content="' + url + '"')
    const image = await request.get(url)
    expect(image.headers()['content-type']).toMatch(/^image\/png/)
    const bytes = await image.body()
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([w, h])
  }
  expect((await request.get('/share/invalid-card')).status()).toBe(404)
})

test('the default example holds the opening key, counts up, and waits for a tap after each reveal', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install({ time: today })
  await page.clock.pauseAt(new Date(today.getTime() + 1000))
  await page.goto('/')
  await page.getByRole('button', { name: 'View example' }).click()
  await expectChapter(page, 'Prompts')
  await expect(page.locator('.theater header > *')).toHaveText(['Codex Wrapped', 'Share'])
  const line = page.locator('.storyLine')
  await expect(line).toContainText('January 1.')
  await page.clock.fastForward(2900)
  const reading = await activeFill(page)
  expect(reading).toBeGreaterThan(0)
  expect(reading).toBeLessThan(1)
  await expect(line).toBeVisible()
  await expect(page.locator('.startGlyph')).toHaveAttribute('opacity', '1')
  await expect(page.locator('.promptCount')).toHaveCount(0)
  await page.clock.fastForward(600)
  await expect(line).toHaveCount(0)
  await page.clock.fastForward(1200)
  const counting = await activeFill(page)
  expect(counting).toBeGreaterThan(reading)
  expect(counting).toBeLessThan(1)
  await page.clock.fastForward(60000)
  expect(await activeFill(page)).toBeCloseTo(1)
  await expectChapter(page, 'Prompts')
  await expect(page.locator('.promptCount')).toHaveText(/^[1-9],\d{3}$/)
  await clickSide(page, 'right')
  await expectChapter(page, 'Streak')
  await expect(line).toContainText('January 12.')
  await expect(page.locator('.segments .filled')).toHaveCount(1)
  expect(await activeFill(page)).toBeCloseTo(0)
  await page.clock.fastForward(1400)
  await expect(page.locator('.showingRun')).toHaveCount(0)
  await page.clock.fastForward(400)
  await expect(page.locator('.showingRun')).toBeVisible()
  await page.clock.fastForward(60000)
  await expectChapter(page, 'Streak')
  await expect(page.locator('.streakCount')).toHaveText('16 days in a row')
})

test('progress waits for a quiz answer, finishes with the chart and resets on back', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install({ time: today })
  await page.clock.pauseAt(new Date(today.getTime() + 1000))
  await page.goto('/?story=demo')
  for (const chapter of ['Prompts', 'Streak']) {
    await expectChapter(page, chapter)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
  }
  await expectChapter(page, 'Peak month')
  await page.keyboard.press('ArrowRight')
  await page.clock.fastForward(2000)
  const paused = await activeFill(page)
  expect(paused).toBeGreaterThan(0)
  expect(paused).toBeLessThan(1)
  await page.clock.fastForward(60000)
  expect(await activeFill(page)).toBe(paused)
  await page.getByRole('button', { name: 'January' }).click()
  await page.clock.fastForward(400)
  const revealing = await activeFill(page)
  expect(revealing).toBeGreaterThan(paused)
  expect(revealing).toBeLessThan(1)
  await page.clock.fastForward(2000)
  expect(await activeFill(page)).toBeCloseTo(1)
  await page.keyboard.press('ArrowLeft')
  await expectChapter(page, 'Streak')
  await expect(page.locator('.segments .filled')).toHaveCount(1)
  expect(await activeFill(page)).toBeCloseTo(0)
})

test('story taps fast-forward a setup, preserve the quiz, and skip setups on revisits', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?story=demo')
  const line = page.locator('.storyLine')
  await expect(line).toBeVisible()
  await clickSide(page, 'right')
  await expectChapter(page, 'Prompts')
  await expect(line).toHaveCount(0)
  await clickSide(page, 'right')
  await expect(line).toContainText('streak')
  await page.keyboard.press('ArrowLeft')
  await expectChapter(page, 'Prompts')
  await expect(line).toHaveCount(0)
  await page.keyboard.press('ArrowRight')
  await expectChapter(page, 'Streak')
  await expect(line).toHaveCount(0)
  await page.keyboard.press('ArrowRight')
  await expectChapter(page, 'Peak month')
  await expect(line).toContainText('tokens')
  await expect(page.locator('.guessKey')).toHaveCount(0)
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.guessKey')).toHaveCount(12)
  await clickSide(page, 'right')
  await expectChapter(page, 'Peak month')
  await page.getByRole('button', { name: 'January' }).click()
  await expect(page.locator('.chapterTitle')).toContainText('January')
  await page.keyboard.press('ArrowRight')
  await expect(line).toContainText('after 8 PM than before noon.')
  await expect(page.locator('.columns .period')).toHaveCount(4)
  await page.getByRole('button', { name: 'Share recap' }).click()
  await page.getByRole('button', { name: 'Back to recap' }).click()
  await expectChapter(page, 'Peak hour')
  await expect(line).toHaveCount(0)
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.chapterTitle')).toContainText('January')
  await expect(page.locator('.guessKey')).toHaveCount(0)
})

test('the story respects reduced motion and uses imported dates by default', async ({ page }) => {
  await page.goto('/?story=demo')
  await expectChapter(page, 'Prompts')
  await expect(page.locator('.storyLine')).toHaveCount(0)
  expect(await activeFill(page)).toBeCloseTo(1)
  await expect(page.locator('.calendar > svg')).toHaveAttribute('viewBox', '0 0 900 316')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByRole('button', { name: 'See my Wrapped' }).click()
  await selectFile(page, 'Import JSON', summaryFile())
  await page.getByRole('button', { name: 'View recap' }).click()
  await expect(page.locator('.theater header > *')).toHaveText(['Codex Wrapped', 'Share'])
  await expect(page.locator('.storyLine')).toContainText('March 8.')
  await expect(page.locator('.runDay .startGlyph')).toHaveCount(1)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('heading', { name: '7 prompts' })).toBeVisible()
})

test.describe('production metrics', () => {
  test.skip(origin !== production, 'Exercise with the production bundle and intercepted requests')
  const flush = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('pagehide')))

  test('only View example records a demo click, once per page', async ({ page, snapshots }) => {
    await page.goto('/')
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    await click('Preview streak')
    await click('Codex Wrapped home')
    await flush(page)
    await expect.poll(() => snapshots.at(-1)?.steps).toEqual(['visit'])
    await click('View example')
    await expect.poll(() => snapshots.at(-1)?.steps).toEqual(['visit', 'demo_clicked'])
    await click('Codex Wrapped home')
    await click('View example')
    await click('Codex Wrapped home')
    await click('See my Wrapped')
    await expect(page.getByRole('dialog')).toBeVisible()
    await flush(page)
    await expect.poll(() => snapshots.at(-1)?.steps).toEqual(['visit', 'demo_clicked', 'start'])
    expect(snapshots.at(-1)?.view).toBe(snapshots[0].view)
  })

  test('attributes share clicks and successful copies to the active recap', async ({
    page,
    snapshots,
  }) => {
    await page.goto('/')
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    await page.evaluate(() => {
      Object.defineProperties(navigator, {
        share: {
          configurable: true,
          value: async () => {
            throw new DOMException('Cancelled', 'AbortError')
          },
        },
        clipboard: { configurable: true, value: undefined },
      })
    })
    await click('View example')
    await click('Share recap')
    await click('Share')
    await click('Copy link')
    await expect(page.getByRole('textbox', { name: 'Card link' })).toBeVisible()
    await flush(page)
    const demo = ['visit', 'demo_clicked', 'demo_share_shortcut', 'demo_share_clicked']
    await expect.poll(() => snapshots.at(-1)?.steps).toEqual(demo)

    await page.evaluate(() => {
      Object.defineProperties(navigator, {
        share: { value: undefined },
        clipboard: { value: { writeText: async () => {} } },
      })
    })
    await click('Copy link')
    await expect(page.getByRole('status')).toHaveText('Link copied')
    await click('Copy link')
    await click('See my Wrapped')
    await selectFile(page, 'Import JSON', summaryFile())
    await click('View recap')
    await click('Share recap')
    await click('Share')
    await expect(page.getByRole('status')).toHaveText('Link copied')
    await flush(page)
    await expect
      .poll(() => snapshots.at(-1)?.steps)
      .toEqual([
        ...demo,
        'demo_link_copied',
        'start',
        'summary_loaded',
        'recap_opened',
        'personal_share_shortcut',
        'personal_share_clicked',
        'personal_link_copied',
      ])
    expect(snapshots.at(-1)?.view).toBe(snapshots[0].view)
  })

  test('finishing a demo by advancing records no Share click', async ({ page, snapshots }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Preview streak' }).click()
    await advanceTo(page, 'Share')
    await flush(page)
    await expect.poll(() => snapshots.at(-1)?.steps).toEqual(['visit'])
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } })
    })
    await page.getByRole('button', { name: 'Copy link' }).click()
    await expect(page.getByRole('status')).toHaveText('Link copied')
    await flush(page)
    await expect.poll(() => snapshots.at(-1)?.steps).toEqual(['visit', 'demo_link_copied'])
  })

  test('separates successful copies, selections, folder builds and repeat visits', async ({
    page,
    snapshots,
  }) => {
    const temp = await mkdtemp(join(tmpdir(), 'codex-metrics-'))
    try {
      const sessions = join(temp, 'sessions')
      await writeSessionFolder(sessions)
      await page.goto('/?ref=private')
      const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
      await click('See my Wrapped')
      await page.evaluate(() =>
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }),
      )
      await click('Copy prompt')
      await flush(page)
      await expect.poll(() => snapshots.at(-1)?.steps).toEqual(['visit', 'start'])
      await page.evaluate(() =>
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } }),
      )
      await click('Copy folder path')
      await click('Copy prompt')
      await click('Copy prompt')
      await selectFile(page, 'Choose folder', sessions)
      await click('View recap')
      await flush(page)
      await expect
        .poll(() => snapshots.at(-1)?.steps)
        .toEqual([
          'visit',
          'start',
          'prompt_copied',
          'folder_selected',
          'folder_ready',
          'recap_opened',
        ])
      expect(snapshots.at(-1)?.view).toBe(snapshots[0].view)
      await page.reload()
      await expect(page.getByRole('button', { name: 'See my Wrapped' })).toBeVisible()
      await flush(page)
      await expect.poll(() => snapshots.at(-1)?.steps).toEqual(['visit'])
      expect(snapshots.at(-1)?.browser).toBe(snapshots[0].browser)
      expect(snapshots.at(-1)?.view).not.toBe(snapshots[0].view)
      await page.evaluate(() =>
        localStorage.setItem(
          'cw.metrics',
          localStorage.getItem('cw.metrics')!.split('/')[0] + '/1',
        ),
      )
      await page.reload()
      await expect(page.getByRole('button', { name: 'See my Wrapped' })).toBeVisible()
      await flush(page)
      await expect.poll(() => snapshots.at(-1)?.browser).not.toBe(snapshots[0].browser)
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  })

  test('keeps demo links, opt-outs and Global Privacy Control out of metrics', async ({
    page,
    snapshots,
  }) => {
    await page.goto('/?story=demo')
    await expect(page.getByRole('progressbar')).toBeVisible()
    await flush(page)
    expect(await page.evaluate(() => localStorage.length)).toBe(0)
    await page.goto('/')
    await page.getByRole('button', { name: 'Privacy' }).click()
    const choice = page.getByRole('checkbox', { name: 'Allow analytics on this browser' })
    await choice.uncheck()
    await flush(page)
    expect(await page.evaluate(() => localStorage.getItem('cw.metrics'))).toBe('off')
    await page.reload()
    await page.getByRole('button', { name: 'Privacy' }).click()
    await expect(choice).not.toBeChecked()
    await expect(page.locator('script[data-sdkn]')).toHaveCount(0)
    await choice.check()
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'globalPrivacyControl', { value: true }),
    )
    await page.reload()
    await page.getByRole('button', { name: 'Privacy' }).click()
    await expect(page.getByRole('checkbox')).toBeDisabled()
    expect(await page.evaluate(() => localStorage.length)).toBe(0)
    await flush(page)
    await page.reload()
    expect(snapshots).toEqual([])
  })

  test('does not count a loaded summary or an invalid folder as a generated recap', async ({
    page,
    snapshots,
  }) => {
    const temp = await mkdtemp(join(tmpdir(), 'codex-empty-'))
    try {
      await writeFile(join(temp, 'README.txt'), privateMarker)
      await page.goto('/')
      await page.getByRole('button', { name: 'See my Wrapped' }).click()
      await selectFile(page, 'Choose folder', temp)
      await expect(page.getByRole('alert')).toBeVisible()
      await selectFile(page, 'Import JSON', summaryFile())
      await page.getByRole('button', { name: 'View recap' }).click()
      await flush(page)
      await expect
        .poll(() => snapshots.at(-1)?.steps)
        .toEqual(['visit', 'start', 'folder_selected', 'summary_loaded', 'recap_opened'])
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  })
})
