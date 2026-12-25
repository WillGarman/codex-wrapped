import type { Card } from './links'
import { compact } from './report'
export const palettes = [
  ['Cobalt', '#1e4aff', '#ffffff', '#cdff52'],
  ['Lime', '#cdff52', '#141416', '#141416'],
  ['Tangerine', '#ff784e', '#151417', '#151417'],
  ['Bubblegum', '#ff96c5', '#16111c', '#16111c'],
  ['Midnight', '#171722', '#faf9f5', '#bdadff'],
]
export const formats = ['Square', 'Story', 'Wide']
export const layouts = ['Poster', 'Stats', 'Ticket', 'Bento']
export const sizes = [
  [1200, 1200],
  [1080, 1920],
  [1600, 900],
] as const
const asset = new Image()
asset.src = '/bot.svg'
export async function paint(canvas: HTMLCanvasElement, data: Card) {
  await Promise.all([
    asset.decode(),
    document.fonts.load('900 80px Archivo'),
    document.fonts.load('600 30px Plex'),
  ])
  const [w, h] = sizes[data.format]
  const portrait = data.format === 1,
    wide = data.format === 2
  const [, bg, fg, accent] = palettes[data.color],
    ticket = data.style === 2,
    bento = data.style === 3,
    stats = data.style === 1
  const ctx = canvas.getContext('2d')!
  canvas.width = w
  canvas.height = h
  const pad = wide ? 70 : 68,
    mid = w / 2
  function box(x: number, y: number, width: number, height: number, c: string, r = 0) {
    ctx.fillStyle = c
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, r)
    ctx.fill()
  }
  function text(
    t: string,
    x: number,
    y: number,
    size: number,
    max: number,
    c = fg,
    align: CanvasTextAlign = 'center',
    mono = false,
  ) {
    ctx.fillStyle = c
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.font = mono ? '600 ' + size + 'px Plex' : '900 ' + size + 'px Archivo'
    ctx.wordSpacing = (mono ? 0 : size * 0.046) + 'px'
    ctx.letterSpacing = (mono ? size * 0.025 : -size * 0.048) + 'px'
    if (ctx.measureText(t).width > max) {
      const n = (size * max) / ctx.measureText(t).width
      ctx.font = mono ? '600 ' + n + 'px Plex' : '900 ' + n + 'px Archivo'
      ctx.wordSpacing = (mono ? 0 : n * 0.046) + 'px'
      ctx.letterSpacing = (mono ? n * 0.025 : -n * 0.048) + 'px'
    }
    ctx.fillText(t, x, y, max)
  }
  function star(x: number, y: number, size: number, color: string) {
    ctx.fillStyle = color
    for (const [i, v] of [1, 1, 3, 5, 9, 5, 3, 1, 1].entries()) {
      ctx.fillRect(x - (size * v) / 18, y + (size * (i - 4.5)) / 9, (size * v) / 9, Math.ceil(size / 9))
    }
  }
  function bot(x: number, y: number, width: number) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-0.095)
    ctx.drawImage(asset, -width / 2, -width * 0.386, width, width * 0.772)
    ctx.restore()
    star(x - width * 0.43, y - width * 0.39, width * 0.16, accent)
    star(x + width * 0.57, y + width * 0.18, width * 0.12, fg)
    star(x + width * 0.47, y - width * 0.32, width * 0.08, accent)
  }
  box(0, 0, w, h, bg)
  const headerY = portrait ? 131 : wide ? 69 : 87
  const brand = ticket ? '>_ WRAPPED / ' + data.year : '>_ CODEX WRAPPED'
  text(brand, pad, headerY, portrait ? 39 : 32, w * 0.57, fg, 'left', true)
  text(
    (data.demo ? 'DEMO  /  ' : '') + (ticket ? 'NO. 01' : data.year),
    w - pad,
    headerY,
    32,
    w * 0.27,
    fg,
    'right',
    true,
  )
  const metrics = [
    ['Prompts', data.prompts],
    ['Sessions', data.sessions],
    ['Active days', data.activeDays],
    ['Best streak', data.streak],
    ['Agents', data.agents],
    ['Tokens', data.tokens],
  ] as const
  const list = stats ? [['Tool calls', data.tools] as const, ...metrics.slice(1)] : metrics
  const key = stats ? data.prompts.toLocaleString('en-US') : data.persona
  const sub = stats
    ? 'PROMPTS   /   ' + data.persona.toUpperCase()
    : data.tools.toLocaleString('en-US') + ' TOOL CALLS'
  const startY = portrait ? 960 : wide ? 395 : 565
  const endY = portrait ? 1595 : wide ? 725 : 990
  const cols = portrait ? 2 : 3
  const dw = (w - pad * 2) / cols,
    dh = (endY - startY) / (6 / cols)
  if (ticket) {
    for (let i = pad; i < w - pad; i += 24) box(i, headerY + 56, 12, 3, fg)
    text(
      key,
      pad,
      portrait ? 420 : wide ? 255 : 306,
      portrait ? 202 : wide ? 144 : 167,
      w * (portrait ? 0.85 : 0.63),
      accent,
      'left',
    )
    text(sub, pad, portrait ? 580 : wide ? 355 : 454, portrait ? 42 : 34, w * 0.67, fg, 'left', true)
    if (portrait) bot(w / 2, 777, 305)
    else bot(w * 0.815, wide ? 250 : 332, wide ? 240 : 272)
  } else if (portrait) {
    text(key, mid, 355, 203, w - 2 * pad, accent)
    text(sub, mid, 491, 36, w - 2 * pad, fg, 'center', true)
    bot(mid, 740, 440)
  } else {
    const keySize = stats ? (wide ? 228 : 215) : wide ? 170 : 183
    text(key, pad, wide ? 231 : 286, keySize, w * (wide ? 0.63 : 0.57), accent, 'left')
    text(sub, pad, wide ? 353 : 442, wide ? 36 : 32, w * 0.57, fg, 'left', true)
    bot(w * (wide ? 0.798 : 0.775), wide ? 230 : 316, wide ? 294 : 318)
  }
  if (!bento && !ticket) box(pad, startY - 3, w - 2 * pad, 3, fg)
  for (let i = 0; i < 6; i++) {
    const col = i % cols,
      row = Math.floor(i / cols),
      x = pad + col * dw,
      y = startY + row * dh
    const [label, n] = list[i]
    const num = n === null ? '—' : n > 99999 ? compact(n) : n.toLocaleString('en-US')
    if (bento) box(x + 6, y + 6, dw - 12, dh - 12, fg, 30)
    if (ticket) {
      for (let j = 0; j < dw - 16; j += 24) box(x + j, y, 12, 3, fg)
    }
    const c = bento ? bg : fg
    const at = ticket ? x : x + dw / 2
    text(num, at, y + dh * 0.43, wide ? 78 : 91, dw - 47, c, ticket ? 'left' : 'center', ticket)
    text(
      label.toUpperCase() + (i === 3 ? ' (DAYS)' : ''),
      at,
      y + dh * 0.756,
      wide ? 25 : 27,
      dw - 30,
      c,
      ticket ? 'left' : 'center',
      true,
    )
  }
  const footerY = portrait ? h - 188 : h - 115
  text('codexwrapped.com', mid, footerY, 31, w * 0.65, fg, 'center', true)
  if (ticket) {
    for (let x = pad; x < w - pad;) {
      const stripe = 3 + ((x * 73) % 13)
      box(x, h - 69, stripe, 50, fg)
      x += stripe + 4 + (x % 7)
    }
  } else {
    const unit = w / (wide ? 38 : 30)
    ctx.globalAlpha = 0.23
    for (let i = 0; i < w / unit; i++)
      box(i * unit, h - unit * ((i % 2) + 1), Math.ceil(unit), Math.ceil(unit), fg)
    ctx.globalAlpha = 1
  }
}
