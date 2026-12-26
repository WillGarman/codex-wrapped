import type { Card } from './links'
import { compact, tokenParts } from './report.ts'
import { drawKeys, keyWidth, keyHeight } from './keys.ts'
export const palettes = [
  ['White', '#ffffff', '#13161a', '#136ae1'],
  ['Ice', '#eaf3ff', '#102349', '#1162d1'],
  ['Blue', '#0f68e7', '#ffffff', '#ffffff'],
  ['Slate', '#253148', '#f4f8ff', '#acccff'],
  ['Black', '#161719', '#ffffff', '#93bfff'],
]
export const formats = ['Square', 'Story', 'Wide']
export const layouts = ['Keys', 'Type', 'List', 'Grid', 'Agents']
export const sizes = [
  [1200, 1200],
  [1080, 1920],
  [1600, 900],
] as const
export async function paint(canvas: HTMLCanvasElement, data: Card, resolution = 1) {
  await Promise.all(['440', '510', '560'].map((w) => document.fonts.load(w + ' 58px Inter')))
  const [w, h] = sizes[data.format]
  canvas.width = Math.round(w * resolution)
  canvas.height = Math.round(h * resolution)
  const c = canvas.getContext('2d')!
  c.scale(resolution, resolution)
  drawCard(c, data)
}

// Browser exports and server-rendered link previews use the same artwork.
export function drawCard(c: CanvasRenderingContext2D, data: Card) {
  const [w, h] = sizes[data.format],
    portrait = data.format === 1,
    wide = data.format === 2
  const [, bg, ink, accent] = palettes[data.color],
    style = data.style,
    pad = wide ? 80 : 70
  function label(
    str: string,
    x: number,
    y: number,
    size: number,
    space: number,
    align: CanvasTextAlign = 'left',
    col = ink,
    weight = 510,
  ) {
    c.fillStyle = col
    c.textAlign = align
    c.textBaseline = 'middle'
    function setFont(px: number) {
      c.font = weight + ' ' + px + 'px Inter'
      c.letterSpacing = -px * (px > 70 ? 0.052 : 0.025) + 'px'
    }
    setFont(size)
    const actual = c.measureText(str).width
    if (actual > space) setFont((size * space) / actual)
    c.fillText(str, x, y)
  }
  function rule(x: number, y: number, width: number) {
    c.fillStyle = ink + '30'
    c.fillRect(x, y, width, 2)
  }
  c.fillStyle = bg
  c.fillRect(0, 0, w, h)
  const sy = portrait ? 152 : 93
  label('Codex Wrapped', pad, sy, 42, w * 0.52, 'left', ink, 560)
  label((data.demo ? 'Example · ' : '') + data.year, w - pad, sy, 37, w * 0.38, 'right')
  const footer = h - (portrait ? 138 : 72)
  label('codexwrapped.com', pad, footer, portrait ? 35 : 30, w * 0.48, 'left', ink + 'a9', 440)
  if (style === 4 && data.swarm) {
    const s = data.swarm
    const width = w - 2 * pad
    const heroY = portrait ? 435 : wide ? 265 : 333
    const left = portrait ? w / 2 : pad
    const align = portrait ? 'center' : 'left'
    const space = portrait ? width : width * 0.52
    label(
      s.spawned.toLocaleString('en-US'),
      left,
      heroY,
      portrait ? 220 : wide ? 145 : 159,
      space,
      align,
      accent,
    )
    label(
      s.spawned === 1 ? 'subagent spawned' : 'subagents spawned',
      left,
      heroY + (portrait ? 168 : wide ? 106 : 124),
      portrait ? 59 : wide ? 46 : 47,
      space,
      align,
      ink,
      440,
    )

    // The same fan of paths as the chapter, fitted to each export ratio.
    const lines = Math.min(12, s.peakParallel ?? s.maxInSession ?? Math.max(1, s.spawned))
    const x0 = portrait ? pad + 45 : pad + width * 0.56,
      x1 = w - pad - (portrait ? 45 : 14)
    const cy = portrait ? 855 : heroY + 24,
      dx = x1 - x0
    const spacing = Math.min(
      portrait ? 56 : wide ? 41 : 49,
      (portrait ? 310 : wide ? 195 : 235) / Math.max(1, lines - 1),
    )
    c.lineWidth = portrait ? 5 : 3.5
    c.strokeStyle = accent + '98'
    for (let i = 0; i < lines; i++) {
      const y = cy + (i - (lines - 1) / 2) * spacing
      c.beginPath()
      c.moveTo(x0, cy)
      c.bezierCurveTo(x0 + 0.33 * dx, cy, x0 + 0.22 * dx, y, x0 + 0.5 * dx, y)
      c.bezierCurveTo(x0 + 0.78 * dx, y, x0 + 0.67 * dx, cy, x1, cy)
      c.stroke()
      c.fillStyle = accent
      c.beginPath()
      c.arc(x0 + dx * 0.5, y, Math.min(spacing * 0.36, portrait ? 14 : 10), 0, Math.PI * 2)
      c.fill()
    }
    for (const x of [x0, x1]) {
      c.fillStyle = accent
      c.beginPath()
      c.arc(x, cy, portrait ? 19 : 13, 0, Math.PI * 2)
      c.fill()
    }

    const line = portrait ? 1105 : wide ? 454 : 588
    rule(pad, line, width)
    const rows = tokenParts(s)
    const missing = rows.every((r) => r.value === null)
    const y = missing ? (line + footer) / 2 - 40 : line + (portrait ? 111 : wide ? 76 : 106)
    const values = [s.maxInSession, s.peakParallel]
    const names = ['Most in one session', 'Most at once']
    values.forEach((n, i) => {
      const x = pad + i * width * 0.52
      label(
        n === null ? '—' : n.toLocaleString('en-US'),
        x,
        y,
        portrait ? 93 : wide ? 64 : 79,
        width * 0.45,
      )
      label(
        names[i],
        x,
        y + (portrait ? 83 : wide ? 56 : 69),
        portrait ? 38 : wide ? 32 : 34,
        width * 0.45,
        'left',
        ink + 'b9',
        440,
      )
    })
    if (missing) return

    const bar = portrait ? 1415 : wide ? 657 : 865
    const colors = [data.color < 2 ? '#a3caff' : accent + '68', accent, ink + '92']
    if (rows[0].ratio !== null) {
      let x = pad
      c.save()
      c.beginPath()
      c.roundRect(pad, bar, width, portrait ? 25 : 19, 13)
      c.clip()
      rows.forEach(({ ratio }, i) => {
        c.fillStyle = colors[i]
        c.fillRect(x, bar, width * (ratio ?? 0) + 0.5, 26)
        x += width * (ratio ?? 0)
      })
      c.restore()
    } else rule(pad, bar, width)
    const step = width * (rows.length === 2 ? 0.52 : 0.346)
    rows.forEach(({ name, value, ratio }, i) => {
      const x = pad + step * i,
        y = bar + (portrait ? 104 : wide ? 62 : 80)
      c.fillStyle = colors[i]
      c.beginPath()
      c.arc(x + 11, y, 10, 0, Math.PI * 2)
      c.fill()
      label(name, x + 38, y, portrait ? 37 : wide ? 31 : 34, step - 70, 'left', ink + 'c4', 440)
      const text =
        value === null
          ? 'Unavailable'
          : compact(value) +
            ' tokens' +
            (ratio === null ? '' : ' · ' + Math.round(100 * ratio) + '%')
      label(
        text,
        x,
        y + (portrait ? 70 : wide ? 50 : 61),
        portrait ? 45 : wide ? 36 : 42,
        step * 0.91,
      )
    })
    return
  }
  if (!('prompts' in data)) throw new Error('Invalid card layout.')
  const metrics = [
    ['Prompts', data.prompts],
    ['Sessions', data.sessions],
    ['Active days', data.activeDays],
    ['Agent calls', data.agents],
    ['Tool calls', data.tools],
    ['Longest streak', data.streak],
    ['Tokens', data.tokens],
  ] as const
  function fmt(n: number | null, key: string) {
    if (n === null) return '—'
    const v = n > 999999 ? compact(n) : n.toLocaleString('en-US')
    return key === 'Longest streak' ? v + (n === 1 ? ' day' : ' days') : v
  }
  if (style === 2) {
    const start = sy + (portrait ? 155 : wide ? 78 : 110),
      r = (footer - start - (portrait ? 112 : 55)) / 7
    metrics.forEach(([key, n], i) => {
      const y = start + i * r
      rule(pad, y, w - 2 * pad)
      label(key, pad, y + r * 0.52, portrait ? 54 : wide ? 36 : 43, w * 0.46, 'left', ink, 440)
      label(
        fmt(n, key),
        w - pad,
        y + r * 0.52,
        portrait ? 68 : wide ? 42 : 58,
        w * 0.4,
        'right',
        accent,
      )
    })
  } else {
    const top = portrait ? 881 : wide ? 398 : 578
    const bottom = footer - (portrait ? 100 : 45)
    const total = data.prompts.toLocaleString('en-US')
    const y = (sy + top) * 0.5
    if (style === 0 || style === 4) {
      const scale = ((portrait ? 1.04 : wide ? 0.78 : 0.9) * w) / (2 * keyWidth * 0.82)
      const k = portrait ? 1.23 : scale
      c.save()
      c.translate(
        (portrait ? w / 2 : w * 0.74) - (keyWidth * k) / 2,
        (portrait ? y - 154 : y) - (keyHeight * k) / 2,
      )
      c.scale(k, k)
      drawKeys(c, data.year, -1, [], false)
      c.restore()
      const left = portrait ? w / 2 : pad,
        align = portrait ? 'center' : 'left'
      label(
        total,
        left,
        portrait ? y + 113 : y - 30,
        portrait ? 163 : wide ? 146 : 142,
        portrait ? w * 0.92 : w * 0.46,
        align,
        accent,
      )
      label(
        data.prompts === 1 ? 'prompt' : 'prompts',
        left,
        portrait ? y + 251 : y + (wide ? 81 : 91),
        portrait ? 58 : 49,
        w * 0.45,
        align,
        ink,
        440,
      )
    } else {
      label(
        total,
        w / 2,
        y - (portrait ? 42 : 32),
        portrait ? 310 : wide ? 177 : 228,
        w - pad * 2,
        'center',
        accent,
      )
      label(
        data.prompts === 1 ? 'prompt' : 'prompts',
        w / 2,
        y + (portrait ? 187 : wide ? 108 : 130),
        portrait ? 64 : 47,
        w * 0.7,
        'center',
        ink,
        440,
      )
    }
    const cols = portrait ? 2 : 3,
      dx = (w - 2 * pad) / cols,
      dy = (bottom - top) / (6 / cols)
    if (style !== 3) rule(pad, top, w - 2 * pad)
    metrics.slice(1).forEach(([key, n], i) => {
      const x = pad + (i % cols) * dx,
        y = top + Math.floor(i / cols) * dy
      if (style === 3) {
        c.fillStyle = ink + '12'
        c.beginPath()
        c.roundRect(x + 6, y + 6, dx - 12, dy - 12, 26)
        c.fill()
      }
      const point = style === 3 ? x + dx / 2 : x + 3,
        align = style === 3 ? 'center' : 'left'
      label(fmt(n, key), point, y + dy * 0.415, portrait ? 80 : wide ? 61 : 63, dx - 39, align)
      label(
        key,
        point,
        y + dy * 0.714,
        portrait ? 36 : wide ? 31 : 30,
        dx - 20,
        align,
        ink + 'b9',
        440,
      )
    })
  }
}
