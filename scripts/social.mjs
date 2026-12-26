import { chromium } from '@playwright/test'
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    reducedMotion: 'reduce',
  })
  await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:5173/')
  await page.locator('h1').waitFor()
  await page.addStyleTag({
    content: `
   .topbar, footer, .ctas, .hero p, .localNote {display:none}
   .hero {padding:0 0 55px}
   .yearKeys {width:775px;margin-bottom:12px}
   h1{font-size:79px}
   .hero::after{content:"codexwrapped.com";margin-top:27px;font:450 25px Inter;color:#68696e}
  `,
  })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'public/preview.png' })
} finally {
  await browser.close()
}
