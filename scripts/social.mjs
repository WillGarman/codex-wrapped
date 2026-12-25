import { chromium } from '@playwright/test'
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' })
  await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:5173/')
  await page.locator('h1').waitFor()
  await page.addStyleTag({
    content: `
   .topbar nav,.deckControls,footer.shell,.private,.ctas,.kicker,.intro p{display:none}
   .shell{width:90%}.topbar{height:120px}.brand{font-size:28px}
   .hero{margin:0 auto; padding:0; min-height:0; flex:0;height:420px}
   .intro{padding-bottom:32px}.intro:after{content:"codexwrapped.com";display:block; margin-top:46px; font:600 22px Plex;color:var(--blue)}
   .showcase{padding:0;transform:translate(-15px,-4px) scale(1.04)}
   .deck{width:54%;max-width:none}.deckcard{border-width:3px}
   h1{font-size:100px}
 `,
  })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'public/preview.png' })
} finally {
  await browser.close()
}
