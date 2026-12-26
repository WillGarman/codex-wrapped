import { drawCard, palettes, sizes } from '../src/artwork.ts'
import { decodeCard, sharePrefix, type Card } from '../src/links.ts'
import { compact } from '../src/report.ts'

const meta = /<!-- social:start -->[\s\S]*?<!-- social:end -->/
const privacy = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}

function page(shell: string, canonical: string, card: Card) {
  const [w, h] = sizes[card.format]
  const image = canonical + '/card.png'
  const title = (card.demo ? 'Example · ' : '') + 'Codex Wrapped ' + card.year
  const count = (n: number, name: string) =>
    n.toLocaleString('en-US') + ' ' + name + (n === 1 ? '' : 's')
  const stats =
    card.style === 4 && card.swarm
      ? [
          count(card.swarm.spawned, 'subagent') + ' spawned',
          card.swarm.maxInSession !== null && card.swarm.maxInSession + ' in one session',
          card.swarm.peakParallel !== null && card.swarm.peakParallel + ' at once',
        ]
      : 'prompts' in card
        ? [
            count(card.prompts, 'prompt'),
            count(card.activeDays, 'active day'),
            card.tokens !== null && compact(card.tokens) + ' tokens',
          ]
        : []
  const description = stats.filter(Boolean).join(' · ')
  // All metadata is built from a canonical numeric payload and a fixed origin.
  const tags = `<title>${title}</title>
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${canonical}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Codex Wrapped" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${image}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="${w}" />
    <meta property="og:image:height" content="${h}" />
    <meta property="og:image:alt" content="${title} — ${description}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${canonical}/x.png" />
    <meta name="twitter:image:alt" content="${title} — ${description}" />`
  return shell
    .replace(meta, tags)
    .replace(
      /<noscript>.*?<\/noscript>/,
      `<noscript><img src="${image}" alt="${title} — ${description}" style="display:block;max-width:100%;max-height:100vh;margin:auto" /></noscript>`,
    )
}

let fontReady = false
async function png(card: Card, forX: boolean, font: Uint8Array) {
  const { createCanvas, GlobalFonts } = await import('@napi-rs/canvas')
  if (!fontReady) {
    if (!GlobalFonts.register(Buffer.from(font), 'Inter')) throw new Error('Missing Inter font')
    fontReady = true
  }
  // X uses a landscape frame. Reflow the selected layout in Wide with 2:1 margins.
  const design = forX ? { ...card, format: 2 } : card
  const [w, h] = sizes[design.format]
  const width = forX ? h * 2 : w
  const canvas = createCanvas(width, h)
  const ctx = canvas.getContext('2d')
  if (forX) {
    ctx.fillStyle = palettes[design.color][1]
    ctx.fillRect(0, 0, width, h)
    ctx.translate((width - w) / 2, 0)
  }
  drawCard(ctx as unknown as CanvasRenderingContext2D, design)
  return new Uint8Array(await canvas.encode('png'))
}

export async function shareResponse(
  path: string,
  method: string,
  origin: string,
  shell: string,
  font: Uint8Array,
) {
  if (method !== 'GET' && method !== 'HEAD')
    return new Response(null, { status: 405, headers: { ...privacy, Allow: 'GET, HEAD' } })
  const match = /^\/share\/([A-Za-z0-9_-]{1,250})(?:\/(card|x)\.png)?$/.exec(path)
  const card = match && decodeCard(sharePrefix + match[1])
  const htmlHeaders = { ...privacy, 'Content-Type': 'text/html; charset=utf-8' }
  if (!card)
    return new Response(
      method === 'HEAD'
        ? null
        : '<!doctype html><title>Invalid card</title><p>This card link is invalid. <a href="/">Open Codex Wrapped</a></p>',
      { status: 404, headers: htmlHeaders },
    )
  if (match[2]) {
    return new Response(method === 'HEAD' ? null : await png(card, match[2] === 'x', font), {
      headers: { ...privacy, 'Content-Type': 'image/png' },
    })
  }
  return new Response(method === 'HEAD' ? null : page(shell, origin + path, card), {
    headers: htmlHeaders,
  })
}
