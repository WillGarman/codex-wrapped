import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { randomBytes, scryptSync } from 'node:crypto'
import { join } from 'node:path'
import { admin } from '../server/admin.mjs'
import { scryptOptions } from '../server/admin-password.mjs'

test.skip(process.env.TEST_METRICS !== '1', 'Uses the production build with simulated storage')

test('admin signs in, refreshes visit data, filters and signs out without tracking', async ({
  page,
}) => {
  const origin = 'https://codexwrapped.com'
  const password = randomBytes(24).toString('base64url')
  const salt = randomBytes(16)
  const env = {
    VERCEL_ENV: 'production',
    ADMIN_PASSWORD_HASH:
      salt.toString('hex') + ':' + scryptSync(password, salt, 32, scryptOptions).toString('hex'),
  }
  const siteHeaders = Object.fromEntries(
    JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers.map(({ key, value }) => [
      key,
      value,
    ]),
  )
  const sessions = new Map<string, string>()
  const blobs = Array.from({ length: 10 }, (_, i) => ({
    pathname:
      'visits/v1/' +
      String(i).repeat(32) +
      '/' +
      String(i).repeat(32) +
      '/visit-' +
      (i % 3 === 0
        ? 'start-prompt_copied'
        : i % 2 === 0
          ? 'start-folder_selected-folder_ready-recap_opened'
          : 'demo_clicked-demo_link_copied'),
    uploadedAt: new Date(Date.now() - i * 36000000),
  }))
  const store = {
    async list() {
      return { blobs }
    },
    async put(path: string, value: string) {
      sessions.set(path, value)
    },
    async get(path: string) {
      return sessions.has(path)
        ? { statusCode: 200, stream: new Response(sessions.get(path)).body }
        : null
    },
    async del(path: string) {
      sessions.delete(path)
    },
  }
  const unexpected: string[] = []
  page.on('pageerror', (err) => unexpected.push(err.message))
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (url.origin === origin && url.pathname === '/api/admin') {
      const response = await admin(
        new Request(req.url(), {
          headers: await req.allHeaders(),
          method: req.method(),
          body: req.postData(),
        }),
        store,
        env,
      )
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: await response.text(),
      })
    } else if (
      url.origin === origin &&
      (url.pathname === '/admin' || url.pathname.startsWith('/assets/'))
    ) {
      await route.fulfill({
        path: join('dist', url.pathname === '/admin' ? 'admin.html' : url.pathname),
        headers: siteHeaders,
      })
    } else {
      unexpected.push(req.url())
      await route.abort()
    }
  })
  await page.setViewportSize({ width: 1160, height: 860 })
  await page.goto(origin + '/admin')
  await expect(page.locator('#password')).toBeVisible()
  await expect(page.locator('#dashboard')).toBeHidden()
  await page.locator('#password').fill('wrong')
  await page.locator('#signin').click()
  await expect(page.locator('#message')).toContainText('Incorrect password')
  await page.locator('#password').fill(password)
  await page.locator('#password').press('Enter')
  await expect(page.locator('#chart svg')).toBeVisible()
  await expect(page.locator('[data-key="visit"] strong')).toHaveText('10')
  await page.getByRole('button', { name: 'Today' }).click()
  await page.getByRole('button', { name: '30 days' }).click()
  await page.locator('#filter').selectOption('prompt_copied')
  await expect(page.locator('summary')).toHaveCount(4)
  await page.locator('summary').first().click()
  await expect(page.locator('a:visible')).toHaveCount(2)
  blobs.push({
    pathname: 'visits/v1/' + 'a'.repeat(32) + '/' + 'b'.repeat(32) + '/visit-start-prompt_copied',
    uploadedAt: new Date(),
  })
  await page.locator('#refresh').click()
  await expect(page.locator('summary')).toHaveCount(5)
  await expect(page.locator('#status')).toContainText('1 new visit')
  await page.reload()
  await expect(page.locator('#chart svg')).toBeVisible()
  for (const width of [320, 390, 530, 650, 710, 860, 1110]) {
    await page.setViewportSize({ width, height: 860 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await page.locator('#logout').click()
  await expect(page.locator('#password')).toBeVisible()
  await expect(page.locator('#dashboard')).toBeHidden()
  expect(sessions.size).toBe(0)
  expect(unexpected).toEqual([])
})
