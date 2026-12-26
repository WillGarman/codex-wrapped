import { useLayoutEffect, useMemo, useRef } from 'react'
import type { Runtime } from './report'
import './runtime.css'

const hour = 3600000
const day = 8 * hour
const ease = (v: number) => {
  const t = Math.min(1, Math.max(v, 0))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t

function time(ms: number, limit = ms) {
  const minutes = limit >= hour ? Math.round(ms / 60000) : Math.floor(ms / 60000)
  if (limit < 60000) return ms < 1000 && ms > 0 ? '<1s' : Math.floor(ms / 1000) + 's'
  if (limit < hour)
    return minutes + 'm ' + String(Math.floor(ms / 1000) % 60).padStart(2, '0') + 's'
  return (
    Math.floor(minutes / 60).toLocaleString('en-US') +
    'h ' +
    String(minutes % 60).padStart(2, '0') +
    'm'
  )
}

function daysLabel(days: number) {
  if (days < 0.1) return (days < 0.01 ? '<1' : Math.round(days * 100)) + '% of a workday'
  const n = days.toLocaleString('en-US', { maximumFractionDigits: 1 })
  return n + (n === '1' ? ' workday' : ' workdays')
}

// Each plate starts in a stack and flies to its place in the day grid.
// Where the roles share a day, two pieces join on the same square.
function plan(runtime: Runtime) {
  const main = runtime.mainMs ?? 0,
    sub = runtime.subagentMs ?? 0
  const total = main + sub
  const days = total / day
  const unit = Math.max(1, Math.ceil(days / 72))
  const size = unit * day
  const count = Math.ceil(total / size)
  const rows = count <= 8 ? 1 : Math.min(5, Math.round(Math.sqrt(count / 2)))
  const cols = Math.ceil(count / rows)
  const scale = Math.min(1.56, 845 / (cols * 104 + rows * 54), 319 / (cols * 22.6 + rows * 54 + 12))
  const depth = Math.min(36, 218 / (Math.max(main, sub) / size))
  const both = main > 0 && sub > 0
  const roles = [
    { title: 'Main agent', ms: main, start: 0, x: both ? 270 : 450, index: 0 },
    { title: 'Subagents', ms: sub, start: main, x: both ? 630 : 450, index: 1 },
  ].filter((role) => role.ms > 0)
  // Allocate rounding remainders once, so the minute counters always add up.
  const display = (values: number[]) => {
    if (main >= hour && sub >= hour) {
      const minutes = Math.round((values[0] + values[1]) / 60000)
      const a = Math.round(values[0] / 60000)
      return [time(a * 60000, hour), time((minutes - a) * 60000, hour)]
    }
    return values.map((value, i) => time(value, roles[i].ms))
  }
  const labels = display(roles.map((role) => role.ms))
  const plates = roles.flatMap((role) => {
    const first = Math.floor(role.start / size)
    const last = Math.ceil((role.start + role.ms) / size) - 1
    return Array.from({ length: last - first + 1 }, (_, k) => {
      const i = first + k
      const left = Math.max(0, role.start / size - i)
      const right = Math.min(1, (role.start + role.ms) / size - i)
      const col = Math.floor(i / rows) - (cols - 1) / 2
      const row = (i % rows) - (rows - 1) / 2
      return {
        role,
        left,
        right,
        top: i === last,
        x: 450 + scale * (col * 104 + row * 54),
        y: 167 + scale * (-col * 22.6 + row * 54),
        bottom: Math.max(0, i - role.start / size),
        start: Math.max(0, (i * size - role.start) / role.ms),
        end: Math.min(1, ((i + 1) * size - role.start) / role.ms),
      }
    })
  })
  return { roles, plates, days, scale, unit, depth, total, both, labels, display }
}

// Rounded plate in the same projection as the two axes of the day grid.
const face =
  'M-68 -5 Q-76 -10 -65 -12 L11 -28 Q20 -30 27 -25 L68 4 Q76 10 65 12 L-11 28 Q-20 30 -27 25 Z'
const edge = (depth: number) =>
  `M-71 -9 L71 8 v${depth} q0 3 -6 4 L-11 ${28 + depth} Q-20 ${30 + depth} -27 ${25 + depth} L-68 ${-5 + depth} q-3 -2 -3 -4Z`
// A cut crosses the top face diagonally and continues down the wall.
function cut(l: number, r: number) {
  const boundary = (f: number) => [
    `${-72 + 92 * f},-90`,
    `${-72 + 92 * f},${-10 - 20 * f}`,
    `${-20 + 92 * f},${30 - 20 * f}`,
    `${-20 + 92 * f},90`,
  ]
  const left = l <= 0 ? ['-100,-90', '-100,90'] : boundary(l)
  const right = r >= 1 ? ['100,-90', '100,90'] : boundary(r)
  return [...left, ...right.reverse()].join(' ')
}

export function RuntimeChapter({ runtime }: { runtime: Runtime }) {
  const chart = useMemo(() => plan(runtime), [runtime])
  const root = useRef<HTMLElement>(null)
  const { total, roles, plates, unit, days, depth, scale, both, labels, display } = chart
  const title = daysLabel(days)
  const detail = time(total) + ' of agent time at 8 hours a day'
  useLayoutEffect(() => {
    const element = root.current!
    const surface = element.querySelector('svg')!
    const heading = element.querySelector('h2')!
    const caption = element.querySelector('p')!
    const amounts = element.querySelectorAll('dd')
    const groups = surface.querySelectorAll<SVGGElement>('.plate')
    const clips = surface.querySelectorAll('polygon')
    const guides = surface.querySelector<SVGPathElement>('.stackGuides')!
    const base = surface.querySelector<SVGGElement>('.emptyDay')
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const start = performance.now()
    let id = 0,
      converted = false
    function frame(now: number) {
      const ms = motion.matches ? 6000 : now - start
      const progress = roles.map(({ index }) => ease((ms - 320 - (both ? index * 420 : 0)) / 2450))
      const values = roles.map((r, i) => r.ms * progress[i])
      display(values).forEach((text, i) => {
        if (amounts[i].textContent !== text) amounts[i].textContent = text
      })
      if (ms < 4050) {
        const sum = values.reduce((a, b) => a + b, 0)
        const text = time(sum, total)
        if (heading.textContent !== text) heading.textContent = text
        if (ms === 0)
          caption.textContent = both ? 'Combined agent runtime' : 'Recorded agent runtime'
      } else if (!converted) {
        heading.textContent = title
        caption.textContent = detail
        if (!motion.matches) element.classList.add('converted')
        converted = true
      }
      guides.setAttribute('opacity', String(1 - ease((ms - 3500) / 760)))
      base?.setAttribute('opacity', String(ease((ms - 4400) / 800)))
      plates.forEach(({ role, left, right, bottom, x, y, start, end, top }, k) => {
        const group = groups[k]
        const build = ease((progress[roles.indexOf(role)] - start) / Math.min(end - start, 0.09))
        const travel = ease((ms - 3560 - 950 * (1 - end)) / 1150)
        const arc = Math.sin(Math.PI * travel)
        const size = mix(1, scale, travel)
        const thickness = Math.max(2, depth * (right - left))
        const h = mix(thickness, 11, travel)
        const px = mix(role.x, x, travel)
        const py = mix(274 - bottom * depth - thickness, y, travel) - arc * 45 - (1 - build) * 34
        group.setAttribute('opacity', String(build))
        group.setAttribute('transform', `translate(${px} ${py}) scale(${size})`)
        group.children[0].setAttribute('d', edge(h))
        if (top)
          group.lastElementChild!.setAttribute('opacity', String(1 - ease((ms - 3440) / 430)))
        if (left > 0 || right < 1)
          clips[k].setAttribute('points', cut(mix(0, left, travel), mix(1, right, travel)))
      })
      if (ms < 5700) id = requestAnimationFrame(frame)
    }
    frame(start)
    return () => cancelAnimationFrame(id)
  }, [chart])

  const last = plates[plates.length - 1]
  return (
    <article className="chapter runtime" ref={root}>
      <div className="chapterTitle" aria-live="polite">
        <div>
          <h2 aria-label={title}>{title}</h2>
          <p aria-label={detail}>{detail}</p>
        </div>
      </div>
      <div className="runtimeChart">
        <svg viewBox="0 0 900 335" aria-hidden="true">
          <defs>
            {plates.map((_, i) => (
              <clipPath key={i} id={'cut' + i}>
                <polygon points={cut(0, 1)} />
              </clipPath>
            ))}
          </defs>
          <path
            className="stackGuides"
            stroke="#c6d5ea"
            fill="none"
            strokeWidth="1.4"
            d={roles
              .map(
                ({ x }) =>
                  `M${x - 177} 285l290 -63m-290 100l290 -63M${x - 177} 280v10m-5 -5h10M${x + 113} 254v10m-5 -5h10`,
              )
              .join(' ')}
          />
          {last.right < 1 && (
            <g className="emptyDay" transform={`translate(${last.x} ${last.y}) scale(${scale})`}>
              <path d={edge(11)} fill="#dae5f3" />
              <path d={face} fill="#ecf2f9" />
            </g>
          )}
          {plates.map(({ role, top }, k) => (
            <g className={'plate role' + role.index} key={k} clipPath={'url(#cut' + k + ')'}>
              <path className="plateWall" />
              <path
                d={face}
                fill="currentColor"
                stroke="white"
                strokeWidth="1.1"
                strokeLinejoin="round"
              />
              {top && (
                <path
                  d={
                    role.index === 0
                      ? 'M-19 -12l11 12-11 12M0 12H18'
                      : 'M-19 0h10C1 0-3 -13 9 -13h10M-9 0C1 0-3 13 9 13h10M5 0h14'
                  }
                  transform="matrix(1 -.22 .6 .55 0 0)"
                  stroke="white"
                  strokeWidth="5"
                  strokeLinecap="round"
                  fill="none"
                />
              )}
            </g>
          ))}
        </svg>
        <dl>
          {roles.map((role, i) => (
            <div className={'role' + role.index} key={role.index}>
              <dt>{role.title}</dt>
              <dd aria-label={labels[i]}>{labels[i]}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="runtimeNote">
        {unit > 1 && `Each tile represents ${unit} workdays. `}
        {both ? 'Parallel agents count separately. ' : ''}Runtime includes waits.
      </div>
    </article>
  )
}
