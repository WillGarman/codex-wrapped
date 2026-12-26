import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { derive, type Summary } from './report'

const day = (key: string) =>
  new Date(key + 'T12:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })

function calendar(s: Summary) {
  const start = Date.UTC(s.year, 0, 1),
    total = (Date.UTC(s.year + 1, 0, 1) - start) / 86400000
  const offset = (new Date(start).getUTCDay() + 6) % 7
  let best = 0,
    run = 0,
    end = 0
  const days = Array.from({ length: total }, (_, i) => {
    const key = new Date(start + i * 86400000).toISOString().slice(0, 10),
      n = s.days[key] ?? 0
    run = n ? run + 1 : 0
    if (run > best) {
      best = run
      end = i
    }
    return { n, key, i, week: Math.floor((i + offset) / 7), row: (i + offset) % 7 }
  })
  return { days, first: end - best + 1, end }
}
// A single projection sets both the cell pitch and the face corners. Paint
// nearer rows last, then the left neighbor, so no rear wall crosses a cap.
const across = [15.55, -2.06]
const along = [5.35, 13.7]
const fillRatio = 0.846
const [ux, uy] = across.map((v) => v * fillRatio)
const [vx, vy] = along.map((v) => v * fillRatio)
const cap = `M0 0 l${ux} ${uy} ${vx} ${vy} ${-ux} ${-uy} Z`
const wall = (h: number) => `M0 0 l${vx} ${vy} ${ux} ${uy} v${-h} l${-ux} ${-uy} ${-vx} ${-vy} Z`
const shade = (h: number) => `M0 0 l${vx} ${vy} v${-h} l${-vx} ${-vy} Z`

// Lay the streak out on the same axes as the year. Short runs fit on one row,
// longer runs wrap, and the entire run stays within the artwork.
function runLayout(length: number, narrow: boolean) {
  const rows = Math.min(Math.ceil(length / (narrow ? 9 : 19)), Math.ceil(Math.sqrt(length / 7)))
  const columns = Math.ceil(length / rows)
  const rowPitch = rows > 1 ? 16.2 : along[1]
  const width = columns * across[0] + rows * along[0]
  const height = -columns * across[1] + rows * rowPitch + 6
  const scale = Math.min(5, 815 / width, 260 / height)
  const at = (col: number, row: number) => ({
    x: 450 + scale * (across[0] * col + along[0] * row - width / 2),
    y: 158 + scale * (across[1] * (col - columns / 2) + rowPitch * (row - rows / 2) + 3),
  })
  const guides: string[] = []
  for (const r of [-0.5, rows + 0.35]) {
    const a = at(-0.55, r),
      b = at(columns + 0.4, r)
    guides.push('M' + a.x + ' ' + a.y + 'L' + b.x + ' ' + b.y)
    for (const { x, y } of [a, b])
      guides.push('M' + (x - 5) + ' ' + y + 'h10 M' + x + ' ' + (y - 5) + 'v10')
  }
  return {
    scale,
    guides: guides.join(' '),
    position: (index: number) => at(index % columns, Math.floor(index / columns)),
  }
}

const ease = (t: number) => t * t * (3 - 2 * t)
const blend = (a: number, b: number, t: number) => a + (b - a) * t
const phase = (v: number) => Math.min(1, Math.max(0, v))
const baseHeight = 1.35

export function Calendar({ s, streak }: { s: Summary; streak: boolean }) {
  const { days, first, end } = useMemo(() => calendar(s), [s])
  const max = Math.max(1, ...Object.values(s.days))
  const peakDay = useMemo(() => derive(s).peakDay, [s])
  const surface = useRef<SVGSVGElement>(null)
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 600px)').matches)
  useLayoutEffect(() => {
    const media = matchMedia('(max-width: 600px)')
    const update = () => setNarrow(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const layout = useMemo(() => runLayout(end - first + 1, narrow), [end, first, narrow])
  const tiles = useMemo(
    () =>
      [...days]
        .sort((a, b) => a.row - b.row || b.week - a.week)
        .map((cell) => {
          const { week, row, i, n } = cell
          const x = 20 + across[0] * week + along[0] * row,
            y = 169 + across[1] * week + along[1] * row
          const strength = n / max
          const rank = i >= first && i <= end ? i - first : -1
          return { ...cell, x, y, rank, strength, height: baseHeight + 19 * strength }
        }),
    [days, first, end, max],
  )

  // Keep the actual rendered pose of each key. If someone scrubs back in the
  // middle of a move, the return journey starts from that precise frame.
  const poses = useRef<{ x: number; y: number; scale: number; h: number }[]>([])
  useLayoutEffect(() => {
    const svg = surface.current!
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const opening = poses.current.length === 0
    const groups = svg.querySelectorAll('g')
    const cells = tiles.map(({ x, y, rank, height, week, row }, k) => {
      const group = groups[k]
      const [side, edge, top, stamp] = Array.from(group.children)
      const pose = (poses.current[k] ??= { x, y, h: baseHeight, scale: 1 })
      const extracted = streak && rank >= 0
      const target = extracted
        ? { ...layout.position(rank), scale: layout.scale, h: 5.5 }
        : { x, y, scale: 1, h: streak ? baseHeight : height }
      const delay =
        rank >= 0 && (streak || !opening)
          ? (streak ? 230 : 0) +
            160 * (streak ? 1 - rank / Math.max(1, end - first) : rank / Math.max(1, end - first))
          : opening
            ? week * 10 + row * 21
            : (streak ? 0 : 300) + Math.abs(week - 26) * 9 + row * 8
      const duration = rank >= 0 && (streak || !opening) ? 850 : opening ? 680 : 520
      return {
        side,
        edge,
        top,
        stamp,
        group,
        from: { ...pose },
        pose,
        delay,
        duration,
        target,
        rank,
        done: false,
      }
    })
    let id = 0
    const start = performance.now()
    function frame(now: number) {
      let pending = false
      for (const cell of cells) {
        if (cell.done) continue
        const { from, target, pose, group, side, edge, top, stamp, rank } = cell
        const t = motion.matches ? 1 : phase((now - start - cell.delay) / cell.duration)
        if (t < 1) pending = true
        if (!t) continue
        const u = ease(t),
          lift = Math.sin(Math.PI * t) ** 2
        const moving = rank >= 0 && (streak || !opening)
        if (moving) {
          pose.x = blend(from.x, target.x, u)
          pose.y = blend(from.y, target.y, u) - lift * 36
          pose.scale = blend(from.scale, target.scale, u)
          group.setAttribute(
            'transform',
            'translate(' + pose.x + ' ' + pose.y + ') scale(' + pose.scale + ')',
          )
        }
        pose.h = blend(from.h, target.h, u) + lift * (moving ? 6 : opening ? 8 : 3)
        side.setAttribute('d', wall(pose.h))
        edge.setAttribute('d', shade(pose.h))
        top.setAttribute('transform', 'translate(0 ' + -pose.h + ')')
        if (stamp)
          stamp.setAttribute(
            'transform',
            'matrix(1 -.132 .36 .91 ' + (ux + vx) / 2 + ' ' + ((uy + vy) / 2 - pose.h) + ')',
          )
        cell.done = t === 1
      }
      if (pending) id = requestAnimationFrame(frame)
    }
    frame(start)
    return () => cancelAnimationFrame(id)
  }, [tiles, streak, layout, first, end])

  const [selected, select] = useState<number | null>(null)
  useLayoutEffect(() => select(null), [streak])
  const active = selected !== null ? days[selected] : undefined
  const prompts = (n: number) => n.toLocaleString('en-US') + (n === 1 ? ' prompt' : ' prompts')
  return (
    <div className={'calendar' + (streak ? ' showingRun' : '')}>
      <svg
        viewBox="0 0 900 316"
        ref={surface}
        aria-label={
          streak
            ? 'Longest streak from ' + day(days[first].key) + ' to ' + day(days[end].key)
            : 'Prompts per day'
        }
        role="img"
        onMouseLeave={() => select(null)}
        strokeLinejoin="round"
      >
        <path className="runGuides" d={layout.guides} fill="none" stroke="#cfdae9" />
        {tiles.map(({ n, key, x, y, i, rank, strength, week, row }) => {
          const color = Math.pow(strength, 0.64)
          const face = strength ? 'hsl(213 96% ' + (92 - 42 * color) + '%)' : '#eaf0f7'
          const side = strength ? 'hsl(215 83% ' + (81 - 40 * color) + '%)' : '#d6e0ec'
          return (
            <g
              key={key}
              className={rank >= 0 ? 'runDay' : 'otherDay'}
              transform={'translate(' + x + ' ' + y + ')'}
              style={{
                transitionDelay:
                  rank < 0
                    ? (streak ? 0 : 300) + Math.abs(week - 26) * 9 + row * 8 + 'ms'
                    : undefined,
              }}
              onMouseMove={() => select(i)}
              onTouchStart={() => select(i)}
            >
              <path
                className="wall"
                d={wall(baseHeight)}
                fill={side}
                stroke="white"
                strokeWidth=".68"
              />
              <path d={shade(baseHeight)} fill="#0e3d77" opacity=".19" />
              <path
                className="cap"
                d={cap}
                transform={'translate(0 ' + -baseHeight + ')'}
                stroke="white"
                strokeWidth=".66"
                fill={face}
              />
              {rank >= 0 && (
                <text
                  display={layout.scale < 1.6 ? 'none' : undefined}
                  textAnchor="middle"
                  y="2.15"
                  fill="white"
                  fontSize="6.2"
                  fontWeight="540"
                >
                  {Number(key.slice(-2))}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      <div key={String(streak)} className="calendarHint">
        {active
          ? day(active.key) + ' · ' + prompts(active.n)
          : streak
            ? first === end
              ? day(days[first].key)
              : day(days[first].key) + ' – ' + day(days[end].key)
            : day(peakDay) + ' · ' + prompts(max) + ' on your busiest day'}
      </div>
    </div>
  )
}
