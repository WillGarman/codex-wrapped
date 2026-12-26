import { type RefObject, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { compact, derive, type Summary } from './report'
import {
  animateCalendar,
  initialFrame,
  baseHeight,
  keyDepth,
  rowPitch,
  lineLimit,
  across,
  along,
  cap,
  shade,
  wall,
} from './calendarMotion'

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
// Lay the streak out on the same axes as the year. Short runs fit on one row,
// longer runs wrap, and the entire run stays within the artwork.
function runLayout(length: number, narrow: boolean) {
  const rows = Math.min(Math.ceil(length / (narrow ? 9 : 19)), Math.ceil(Math.sqrt(length / 7)))
  const columns = Math.ceil(length / rows)
  const pitch = rows > 1 ? rowPitch : along[1]
  const width = columns * across[0] + rows * along[0]
  const height = -columns * across[1] + rows * pitch + keyDepth
  const scale = Math.min(5, 815 / width, 260 / height)
  const at = (col: number, row: number) => ({
    x: 450 + scale * (across[0] * col + along[0] * row - width / 2),
    y: 158 + scale * (across[1] * (col - columns / 2) + pitch * (row - rows / 2) + keyDepth / 2),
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
    rows,
    columns,
    scale,
    guides: guides.join(' '),
    position: (index: number) =>
      length > lineLimit
        ? at(Math.floor(index / rows), index % rows)
        : at(index % columns, Math.floor(index / columns)),
  }
}

const prompts = (n: number) => n.toLocaleString('en-US') + (n === 1 ? ' prompt' : ' prompts')

export function Calendar({
  s,
  streak,
  holding = false,
  openingDay,
  counter,
}: {
  s: Summary
  streak: boolean
  holding?: boolean
  openingDay?: string
  counter?: RefObject<HTMLSpanElement | null>
}) {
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
      // Paint nearer rows last so no rear wall crosses a cap.
      [...days]
        .sort((a, b) => a.row - b.row || b.week - a.week)
        .map((cell) => {
          const { week, row, i, n } = cell
          const x = 20 + across[0] * week + along[0] * row,
            y = 172 + across[1] * week + along[1] * row
          const strength = n / max
          const rank = i >= first && i <= end ? i - first : -1
          return { ...cell, x, y, rank, strength, height: baseHeight + 13 * strength }
        }),
    [days, first, end, max],
  )

  const frame = useRef(initialFrame())
  const hint = useRef<HTMLDivElement>(null)
  const [selected, select] = useState<number | null>(null)
  const active = selected !== null ? days[selected] : undefined
  const hintText = streak
    ? first === end
      ? day(days[first].key)
      : day(days[first].key) + ' – ' + day(days[end].key)
    : 'Busiest day · ' + day(peakDay) + ' · ' + prompts(max)

  useLayoutEffect(() => {
    select(null)
    return animateCalendar({
      svg: surface.current!,
      state: frame.current,
      tiles,
      layout,
      streak,
      holding,
      openingDay,
      count: counter?.current ?? null,
      hint: hint.current!,
      hintText,
      prompts: s.prompts,
      number: (n) => (n > 99999 ? compact(n) : n.toLocaleString('en-US')),
      date: day,
    })
  }, [tiles, layout, streak, holding, openingDay, counter, hintText, s.prompts])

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
        <defs>
          <radialGradient id="ignitionHalo">
            <stop stopColor="#ff6900" stopOpacity=".64" />
            <stop offset=".5" stopColor="#ffae43" stopOpacity=".27" />
            <stop offset="1" stopColor="#ffbf52" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="flame" x1="0" y1="1" x2="0" y2="0">
            <stop stopColor="#ff6800" />
            <stop offset=".62" stopColor="#ff9400" />
            <stop offset="1" stopColor="#ffc424" stopOpacity=".68" />
          </linearGradient>
        </defs>
        <ellipse className="halo" opacity="0" fill="url(#ignitionHalo)" />
        <path className="runGuides" d={layout.guides} fill="none" stroke="#cfdae9" opacity="0" />
        {tiles.map(({ key, x, y, i, rank }) => (
          <g
            key={key}
            className={rank >= 0 ? 'runDay' : 'otherDay'}
            transform={'translate(' + x + ' ' + y + ')'}
            onMouseMove={() => select(i)}
            onTouchStart={() => select(i)}
          >
            <path className="wall" d={wall(baseHeight)} stroke="white" strokeWidth=".68" />
            <path d={shade(baseHeight)} fill="#0e3d77" opacity=".19" />
            <path
              className="cap"
              d={cap}
              transform={'translate(0 ' + -baseHeight + ')'}
              stroke="white"
              strokeWidth=".66"
            />
            {rank >= 0 && (
              <text
                opacity="0"
                textAnchor="middle"
                y="2.3"
                fill="white"
                fontSize="6.4"
                fontWeight="540"
              >
                {Number(key.slice(-2))}
              </text>
            )}
            {(openingDay ? key === openingDay : i === 0) && (
              <path
                className="startGlyph"
                d="M-3 -2l2 2-2 2M.5 2H3.5"
                opacity="0"
                fill="none"
                stroke="white"
                strokeLinecap="round"
                strokeWidth=".92"
                strokeLinejoin="round"
                strokeDasharray="11"
                pointerEvents="none"
              />
            )}
          </g>
        ))}
        <svg className="heat" width="900" height="316" opacity="0" pointerEvents="none">
          <path fill="url(#flame)" />
          <path fill="#ffe581" />
          <path stroke="#ff9619" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      </svg>
      <div key={String(streak)} ref={hint} className="calendarHint">
        {active ? day(active.key) + ' · ' + prompts(active.n) : hintText}
      </div>
    </div>
  )
}
