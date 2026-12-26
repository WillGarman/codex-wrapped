// Project one rounded square for the top, base and shadow. The two visible
// sidewalls start at the vertical tangents of the projected corners.
export const across = [15.55, -2.06]
export const along = [4.55, 12.55]
export const baseHeight = 1.35
export const keyDepth = 3.45
export const rowPitch = 15.7
export const lineLimit = 32
const fillRatio = 0.846
const [ux, uy] = across.map((v) => v * fillRatio)
const [vx, vy] = along.map((v) => v * fillRatio)
const midX = (ux + vx) / 2,
  midY = (uy + vy) / 2
const corner = 0.16
const tangent = vx / (ux + vx)
const leftX = corner * ((1 - tangent) ** 2 * vx + tangent ** 2 * ux)
const leftY = corner * ((1 - tangent) ** 2 * vy + tangent ** 2 * uy)
const point = (a: number, b: number) => `${a * ux + b * vx} ${a * uy + b * vy}`
const rim = (a: number, b: number) => `Q${point(a, b)} `
export const cap = `M${point(corner, 0)}
  L${point(1 - corner, 0)} ${rim(1, 0)}${point(1, corner)}
  L${point(1, 1 - corner)} ${rim(1, 1)}${point(1 - corner, 1)}
  L${point(corner, 1)} ${rim(0, 1)}${point(0, 1 - corner)}
  L${point(0, corner)} ${rim(0, 0)}${point(corner, 0)} Z`
const side = `M${leftX} ${leftY} ${rim(0, corner * (1 - tangent))}${point(0, corner)} L${point(0, 1 - corner)}`
const front = `${side} ${rim(0, 1)}${point(corner, 1)} L${point(1 - corner, 1)}
  ${rim(1 - corner * tangent, 1)}${2 * midX - leftX} ${2 * midY - leftY}`
const shadow = `${side} ${rim(0, 1 - corner / 2)}${point(corner / 4, 1 - corner / 4)}`
const extrude = (path: string, h: number) => `${path} v${-h} L${leftX} ${leftY - h} Z`
export const wall = (h: number) => extrude(front, h)
export const shade = (h: number) => extrude(shadow, h)
const engraving = (height: number) =>
  `matrix(1 ${uy / ux} ${vx / ux} ${vy / ux} ${midX} ${midY - height})`
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
function smooth(v: number) {
  const t = clamp(v)
  return t * t * (3 - 2 * t)
}
const wave = (v: number) => (v <= 0 || v >= 1 ? 0 : Math.sin(Math.PI * v) ** 2)
const coords = (x: number, y: number, s: number) =>
  `translate(${x} ${y})` + (s === 1 ? '' : ` scale(${s})`)

type Point = { x: number; y: number }
type Tile = Point & {
  i: number
  week: number
  rank: number
  height: number
  strength: number
  n: number
  key: string
}
type Pose = Point & {
  scale: number
  h: number
  opacity: number
  blue: number
  heat: number
  stamp: number
}
type Layout = {
  rows: number
  columns: number
  position: (index: number) => Point
  scale: number
  guides: string
}
type FrameState = { poses: Pose[]; scene?: boolean; zoom: number; left: number; top: number }

export const initialFrame = (): FrameState => ({ poses: [], zoom: 1, left: 0, top: 0 })
const home = (tile: Tile): Pose => ({
  x: tile.x,
  y: tile.y,
  scale: 1,
  h: tile.height,
  opacity: 1,
  blue: 0,
  heat: 0,
  stamp: 0,
})

function paint(group: SVGGElement, tile: Tile) {
  const [side, edge, face] = group.children
  const stamp = group.querySelector('text')
  const contrast = Math.pow(tile.strength, 0.64)
  let last: Pose | undefined
  return (pose: Pose) => {
    const { x, y, h, scale, opacity, blue, heat } = pose
    if (opacity !== last?.opacity) group.setAttribute('opacity', String(opacity))
    if (!opacity) {
      last = pose
      return
    }
    if (!last?.opacity) last = undefined
    if (x !== last?.x || y !== last.y || scale !== last.scale) {
      group.setAttribute('transform', coords(x, y, scale))
    }
    if (last?.h !== h) {
      side.setAttribute('d', wall(h))
      edge.setAttribute('d', shade(h))
      face.setAttribute('transform', 'translate(0 ' + -h + ')')
      stamp?.setAttribute('transform', engraving(h))
    }
    if (last?.stamp !== pose.stamp) stamp?.setAttribute('opacity', String(pose.stamp))
    if (last?.blue !== blue || last?.heat !== heat) {
      const lit = heat > 0
      const faceLight = mix(tile.n ? 92 - 42 * contrast : 94, 53, blue)
      const sideLight = mix(tile.n ? 81 - 40 * contrast : 88, 42, blue)
      const flare = Math.max(0, heat - 1)
      face.setAttribute(
        'fill',
        lit
          ? 'hsl(' + (20 + 21 * flare) + ' 100% ' + (50 + 15 * flare) + '%)'
          : 'hsl(213 ' + (tile.n ? 96 : 45 + blue * 51) + '% ' + faceLight + '%)',
      )
      side.setAttribute(
        'fill',
        lit
          ? 'hsl(' + (14 + 11 * flare) + ' 99% ' + (40 + 11 * flare) + '%)'
          : 'hsl(216 ' + (tile.n ? 83 : 44 + blue * 39) + '% ' + sideLight + '%)',
      )
      edge.setAttribute('fill', lit ? '#9c2301' : '#0e3d77')
      const stroke = String(mix(0.66, 0.23, blue))
      side.setAttribute('stroke-width', stroke)
      face.setAttribute('stroke-width', stroke)
    }
    last = pose
  }
}

const introTime = 3050
const ignition = 1320
function streakTiming(length: number) {
  const travel = length === 1 ? 0 : Math.min(2720, 520 + (length - 1) * 148)
  const pull = ignition + travel + 315
  return { travel, pull, finish: pull + 1060 }
}

function track(length: number, layout: Layout) {
  // Long streaks travel in columns to limit camera speed. For the usual
  // streak, every date is in a single line during the tracking shot.
  const rows = length > lineLimit ? layout.rows : 1
  const columns = Math.ceil(length / rows)
  const position = (index: number) => {
    const col = Math.floor(index / rows),
      row = index % rows
    return { x: col * across[0] + row * along[0], y: col * across[1] + row * rowPitch }
  }
  const zoom = Math.max(layout.scale * 1.38, Math.min(6.85, 120 / columns, 14 / rows))
  return { rows, position, zoom }
}

type Settings = {
  svg: SVGSVGElement
  state: FrameState
  tiles: Tile[]
  layout: Layout
  streak: boolean
  holding: boolean
  openingDay: string
  count: HTMLSpanElement | null
  hint: HTMLDivElement
  prompts: number
  hintText: string
  number: (n: number) => string
  date: (s: string) => string
}

export function animateCalendar({
  svg,
  state,
  tiles,
  layout,
  streak,
  holding,
  openingDay,
  count,
  hint,
  prompts,
  hintText,
  number,
  date,
}: Settings) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const opening = !streak && state.scene === undefined
  const resized = state.scene === streak
  if (!holding) state.scene = streak
  const groups = svg.querySelectorAll<SVGGElement>(':scope > g')
  const terminal = svg.querySelector<SVGPathElement>('.startGlyph')!
  const guides = svg.querySelector<SVGPathElement>('.runGuides')!
  const heat = svg.querySelector<SVGSVGElement>('.heat')!
  const halo = svg.querySelector<SVGEllipseElement>('.halo')!
  const days = [...tiles].sort((a, b) => a.i - b.i)
  const start = days.findIndex((day) => day.key === openingDay)
  const run = days.filter((cell) => cell.rank >= 0)
  const length = run.length
  const timing = streakTiming(length)
  // If the reader advances mid-intro, finish pulling back first. The first day
  // of the streak may still be far outside the magnified viewBox.
  const rewind = streak && state.zoom > 1 ? 440 : 0
  const before = { ...state, poses: state.poses.slice() }
  const glyphAlpha = Number(terminal.getAttribute('opacity'))
  const duration = opening ? introTime : streak ? timing.finish : 1100
  const route = track(length, layout)
  const starts = days.map((tile) => (rewind ? home(tile) : (state.poses[tile.i] ?? home(tile))))
  const origin = starts[run[0].i]
  const firstX = origin.x + midX * origin.scale,
    firstY = origin.y + midY * origin.scale
  const cells = tiles.map((tile, k) => {
    const { i, rank } = tile
    const moment =
      ignition +
      (rank >= 0 && length > 1
        ? (timing.travel * Math.acos(1 - (2 * rank) / (length - 1))) / Math.PI
        : 0)
    return {
      tile,
      from: starts[i],
      rest: home(tile),
      paint: paint(groups[k], tile),
      moment,
      stage: rank >= 0 ? route.position(rank) : null,
      final: rank >= 0 ? layout.position(rank) : null,
    }
  })
  // Focus on the first date, follow the wave with a short lag, then frame
  // the whole streak. All positions use the centers of the keys at the base.
  function streakCamera(ms: number) {
    const zoomIn = smooth(ms / 1170)
    const pullTime = (ms - timing.pull) / 1060
    const pull = smooth(pullTime)
    // Unfold adjacent rows vertically before sliding them into alignment.
    const split = route.rows !== layout.rows
    const spread = split ? smooth(pullTime / 0.46) : pull
    const close = split ? smooth((pullTime - 0.21) / 0.79) : pull
    const advance = timing.travel ? clamp((ms - ignition - 120) / timing.travel) : 0
    const cursor = (length - 1) * (0.5 - 0.5 * Math.cos(Math.PI * advance))
    const widening = smooth((ms - ignition) / (route.rows === 1 ? 870 : 430))
    const trackingZoom = mix(8.2, route.zoom, widening)
    const zoom = mix(origin.scale, trackingZoom, zoomIn)
    const trackX = (cursor / route.rows) * across[0] + (widening * (route.rows - 1) * along[0]) / 2
    const trackY = (cursor / route.rows) * across[1] + (widening * (route.rows - 1) * rowPitch) / 2
    const focusX = mix(firstX, 450, zoomIn)
    const focusY = mix(firstY, 178 + keyDepth * trackingZoom, zoomIn)

    function project(
      { tile: { rank }, from, rest, stage, final, moment }: (typeof cells)[number],
      live: Flare[],
    ): Pose {
      if (!stage && ms >= 910) return { ...rest, opacity: 0 }
      // Isolate day one while the calendar recedes, then bring the next
      // dates into focus only as they approach their places in the line.
      const fan = stage ? smooth((ms - 545) / 530) : 0
      const reveal = rank === 0 ? zoomIn : smooth((ms - 825 - Math.min(135, rank * 36)) / 295)
      const backdrop = from.opacity * (1 - smooth((ms - 205) / 620))
      const originX = (from.x + midX * from.scale - firstX) / origin.scale
      const originY = (from.y + midY * from.scale - firstY) / origin.scale
      const age = ms - moment
      const lit = rank >= 0 && age >= 0
      const power = lit ? wave((age + 45) / 392) : 0
      const height = mix(from.h, keyDepth, zoomIn)
      const scale = mix(mix(from.scale, trackingZoom, zoomIn), layout.scale, pull)
      const dx = mix(originX, stage?.x ?? 0, fan) - trackX
      const dy = mix(originY, stage?.y ?? 0, fan) - trackY
      const x = focusX + dx * zoom
      const y = focusY + dy * zoom - 1.55 * power * scale
      const projectedX = final ? final.x + midX * layout.scale : 0
      const projectedY = final ? final.y + midY * layout.scale : 0
      const row = split ? Math.floor(rank / layout.columns) - (layout.rows - 1) / 2 : 0
      const gap = row * rowPitch * scale * (spread - close)
      const pose: Pose = {
        x: mix(x, projectedX, close) - midX * scale + (gap * along[0]) / rowPitch,
        y: mix(y, projectedY, close) - midY * scale + gap,
        h: height,
        scale,
        opacity:
          rank === 0 ? mix(from.opacity, 1, zoomIn) : stage ? mix(backdrop, 1, reveal) : backdrop,
        blue: stage ? mix(from.blue, 1, smooth(ms / (rank === 0 ? 365 : 900))) : from.blue,
        heat: lit ? 1 + power : 0,
        stamp: stage
          ? mix(from.stamp, 1, smooth((ms - 780) / 445)) * (layout.scale < 1.6 ? 1 - pull : 1)
          : 0,
      }
      if (power > 0 && rank % route.rows === 0 && x > -100 && x < 1000)
        live.push({ x, y: y - height * scale, size: scale, power, rank })

      return pose
    }
    return { project, pull, fade: zoomIn * (1 - pull) }
  }
  function openingKey(ms: number, front: number, retreat: number, tile: Tile, rest: Pose): Pose {
    const i = tile.i
    let pose: Pose
    const t = clamp((front - i + 2) / 32)
    const build = smooth(t)
    if (i === start) {
      const settle = smooth((ms - 520) / 450)
      pose = {
        ...rest,
        blue: 1 - settle,
        h: mix(keyDepth, rest.h, settle) - 1.45 * wave((ms - 220) / 365),
        opacity: smooth(ms / 180),
      }
      terminal.setAttribute('transform', engraving(pose.h))
    } else if (i < start) {
      return { ...rest, opacity: retreat }
    } else {
      const bounce = wave(t)
      pose = {
        ...rest,
        h: mix(baseHeight, rest.h, build) + bounce * 5.5,
        blue: tile.n ? bounce * 0.83 : 0,
        opacity: mix(0.13 * retreat, 1, smooth(t * 2)),
      }
    }

    return pose
  }
  function returnKey(ms: number, tile: Tile, from: Pose): Pose {
    const rank = tile.rank
    const t = clamp((ms - (rank >= 0 ? 0 : 100 + tile.week * 5)) / 725)
    const u = smooth(t)
    return {
      x: mix(from.x, tile.x, u),
      y: mix(from.y, tile.y, u) - wave(t) * 20,
      scale: mix(from.scale, 1, u),
      h: mix(from.h, tile.height, u) + wave(t) * 4,
      opacity: mix(from.opacity, 1, u),
      blue: mix(from.blue, 0, u),
      heat: t < 0.27 ? from.heat : 0,
      stamp: from.stamp * (1 - smooth(t * 3)),
    }
  }
  const totals = [0]
  for (const { n } of days) totals.push(totals[totals.length - 1] + n)
  // After the rest of the year fades away, only the streak moves.
  const streakCells = cells.filter((cell) => cell.stage)
  const mode = opening ? 'opening' : streak ? 'streak' : 'returning'
  svg.dataset.motion = mode
  const area = svg.parentElement!
  area.dataset.motion = mode
  const startingGuides = Number(guides.getAttribute('opacity') ?? 0)
  let id = 0,
    lastTotal = -1,
    lastDate = -2
  let isolated = false
  // Let the opening key draw itself, then wait for the sentence before
  // pressing it and pulling back. Keep the same camera when we resume.
  const holdAt = 220
  const resuming = opening && state.zoom > 1
  const began = performance.now() - (resuming ? holdAt : 0)
  if (!holding) area.dataset.motionEnd = String(began + rewind + duration)
  function update(now: number) {
    const ms =
      resized || motion.matches
        ? duration
        : Math.min(holding ? holdAt : duration, Math.max(0, now - began) - rewind)
    const done = ms === duration
    const rewindProgress = ms < 0 ? smooth(1 + ms / rewind) : 1
    const retreat = smooth((ms - 420) / 1560)
    const pan = smooth((ms - 525) / 1070)
    const front = mix(start, days.length + 32, smooth((ms - 485) / 2210))
    const camera = streak ? streakCamera(ms) : null
    const fade =
      ms < 0
        ? 1 - rewindProgress
        : opening
          ? 1 - retreat ** 2
          : (camera?.fade ?? 1 - smooth(ms / 750))
    svg.style.setProperty('--feather', 13 * fade + '%')
    if (opening) {
      const z = 8.4 ** (1 - retreat)
      const key = days[start]
      state.zoom = z
      state.left = retreat === 1 ? 0 : key.x + midX - mix(450, key.x + midX, pan) / z
      state.top =
        retreat === 1 ? 0 : key.y + midY - keyDepth - mix(158, key.y + midY - keyDepth, retreat) / z
      const sweep = Math.min(days.length, front)
      const progress = Math.min(days.length - 1, Math.floor(sweep))
      const current = Math.round(mix(totals[progress], totals[progress + 1], sweep - progress))
      if (count && current !== lastTotal) {
        count.textContent = number(current)
        lastTotal = current
      }
      const month = ms < 2695 ? Number(days[progress].key.slice(5, 7)) - 1 : -1
      if (month !== lastDate) {
        hint.textContent = months[month] ?? hintText
        lastDate = month
      }
    } else if (ms < 0) {
      state.left = before.left * (1 - rewindProgress)
      state.top = before.top * (1 - rewindProgress)
      state.zoom = before.zoom ** (1 - rewindProgress)
    } else {
      state.left = state.top = 0
      state.zoom = 1
    }
    if (opening || rewind || ms === 0 || done)
      svg.setAttribute(
        'viewBox',
        [state.left, state.top, 900 / state.zoom, 316 / state.zoom].join(' '),
      )
    guides.setAttribute(
      'opacity',
      String(camera ? camera.pull : startingGuides * (1 - smooth(ms / 330))),
    )
    terminal.setAttribute(
      'opacity',
      String(opening ? 1 - smooth((ms - 450) / 290) : glyphAlpha * (1 - rewindProgress)),
    )
    if (opening && ms < 800) {
      terminal.setAttribute(
        'stroke-dashoffset',
        String((1 - smooth(ms / (holding || resuming ? holdAt : 380))) * 11),
      )
    }
    let lastLit = -1
    const live: Flare[] = []
    for (const cell of isolated ? streakCells : cells) {
      const { tile, rest, from, paint } = cell
      const { i, rank } = tile
      let pose: Pose
      if (ms < 0) {
        const old = before.poses[i]
        pose = {
          ...rest,
          h: mix(old.h, rest.h, rewindProgress),
          opacity: mix(old.opacity, 1, rewindProgress),
          blue: old.blue * (1 - rewindProgress),
        }
      } else if (opening) {
        pose = openingKey(ms, front, retreat, tile, rest)
      } else if (!camera) {
        pose = returnKey(ms, tile, from)
      } else {
        pose = camera.project(cell, live)
        if (pose.heat > 0) lastLit = Math.max(lastLit, rank)
      }
      state.poses[i] = pose
      paint(pose)
    }
    isolated = streak && ms >= 910
    if (streak && lastLit !== lastDate) {
      if (count) {
        count.textContent =
          lastLit < 0
            ? 'Your longest streak'
            : lastLit === 0
              ? '1 day'
              : number(lastLit + 1) + ' days in a row'
      }
      hint.textContent =
        lastLit > 0 ? date(run[0].key) + ' – ' + date(run[lastLit].key) : date(run[0].key)
      lastDate = lastLit
    }
    drawFire(heat, halo, live, ms)
    if (done) {
      hint.textContent = hintText
      delete svg.dataset.motion
      delete area.dataset.motion
      delete area.dataset.motionEnd
      if (count && !streak) count.textContent = number(prompts)
    } else if (!holding || ms < holdAt) id = requestAnimationFrame(update)
  }
  update(began + (resuming ? holdAt : 0))
  return () => cancelAnimationFrame(id)
}
const months = Array.from({ length: 12 }, (_, i) =>
  new Date(2000, i, 1).toLocaleDateString('en-US', { month: 'long' }),
)

type Flare = Point & { size: number; power: number; rank: number }

// The flame roots follow the receding edge of each key. Batch the moving
// tips and sparks into three paths, even when many days ignite at once.
function drawFire(heat: SVGSVGElement, halo: SVGEllipseElement, live: Flare[], ms: number) {
  if (!live.length) {
    if (heat.getAttribute('opacity') !== '0') {
      heat.setAttribute('opacity', '0')
      halo.setAttribute('opacity', '0')
    }
    return
  }
  let flames = '',
    cores = '',
    sparks = ''
  let weight = 0,
    centerX = 0,
    centerY = 0,
    peak = 0
  for (const { x, y, size: s, power, rank } of live) {
    weight += power
    centerX += x * power
    centerY += (y - 5 * s) * power
    peak = Math.max(peak, power)
    const phase = ms * 0.018 + rank * 5
    for (let i = 0; i < 3; i++) {
      const q = phase + i * 3.8
      const dx = -vx / 2 + (i - 1) * 3.7
      const bx = x + dx * s,
        by = y + (-vy / 2 + ((dx + vx / 2) * uy) / ux + 0.24) * s
      const h = (i === 1 ? 9 : 5.3) * s * power * (1 + 0.24 * Math.sin(q))
      const w = 2.3 * s * Math.sqrt(power)
      const wind = (Math.sin(q * 0.68) * 0.26 - 0.25) * h
      function tongue(h: number, w: number) {
        return `M${bx - w} ${by + w * 0.132}
          C${bx - w * 1.1} ${by - h * 0.45} ${bx + w * 0.36 + wind} ${by - h * 0.48} ${bx + wind} ${by - h}
          Q${bx + w * 1.35} ${by - h * 0.56} ${bx + w} ${by - w * 0.132}Z`
      }
      flames += tongue(h, w)
      cores += tongue(h * 0.58, w * 0.73)
      const drift = (q * 0.085) % 1
      const px = bx + (Math.sin(phase * 0.45 + i * 4) * 1.2 - 4 * drift) * s
      const py = by - (6 + drift * 9) * s
      const r = wave(drift) * power * s
      if (r < 0.6) continue
      sparks += 'M' + px + ' ' + py + 'l' + -0.5 * r + ' ' + -1.4 * r
    }
  }
  halo.setAttribute('cx', String(centerX / weight))
  halo.setAttribute('cy', String(centerY / weight))
  halo.setAttribute('rx', String(live[0].size * 21))
  halo.setAttribute('ry', String(live[0].size * 16))
  halo.setAttribute('opacity', String(peak))
  heat.setAttribute('opacity', String(Math.min(1, peak * 2)))
  heat.children[0].setAttribute('d', flames)
  heat.children[1].setAttribute('d', cores)
  heat.children[2].setAttribute('stroke-width', String(live[0].size * 0.43))
  heat.children[2].setAttribute('d', sparks)
}
