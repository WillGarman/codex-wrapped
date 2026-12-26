import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Play, Pause, X, Share } from 'lucide-react'
import { derive, type Summary, compact } from './report'
import { Brand } from './Landing'
import './story.css'

const names = ['Prompts', 'Streak', 'Peak month', 'Peak hour', 'Agents', 'Models', 'Summary']
const NUM = names.length
const fmt = (n: number) => n.toLocaleString('en-US')
const count = (n: number, label: string) => fmt(n) + ' ' + label + (n === 1 ? '' : 's')
const months = Array.from({ length: 12 }, (_, i) =>
  new Date(2026, i, 1).toLocaleDateString('en-US', { month: 'long' }),
)
const hour = (h: number) => (h % 12 || 12) + (h % 24 >= 12 ? ' PM' : ' AM')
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
function Calendar({ s, streak }: { s: Summary; streak: boolean }) {
  const { days, first, end } = useMemo(() => calendar(s), [s])
  const max = Math.max(1, ...Object.values(s.days))
  const peakDay = useMemo(() => derive(s).peakDay, [s])
  const [selected, select] = useState<number | null>(null)
  const active = selected !== null ? days[selected] : undefined
  return (
    <div className="calendar">
      <svg
        viewBox="0 0 900 316"
        aria-label={streak ? 'Longest streak highlighted on calendar' : 'Prompts per day'}
        role="img"
        onMouseLeave={() => select(null)}
      >
        {days.map(({ n, key, week, row, i }) => {
          const x = 17 + week * 15.5 + row * 6.1,
            y = 174 + row * 12.9 - week * 2.02
          const inRun = i >= first && i <= end
          const fraction = streak ? (inRun ? 1 : 0) : Math.sqrt(n / max)
          const h = streak ? (inRun ? 31 : 2) : 2 + fraction * 34
          const face =
            selected === i
              ? '#162b44'
              : fraction
                ? 'hsl(212 95% ' + (95 - 46 * fraction) + '%)'
                : n
                  ? '#cfdbeb'
                  : '#ebeff4'
          const side = fraction ? 'hsl(214 86% ' + (85 - 44 * fraction) + '%)' : '#dce4ed'
          return (
            <g
              key={key}
              transform={'translate(' + x + ' ' + y + ')'}
              onMouseEnter={() => select(i)}
            >
              <g className="block" style={{ animationDelay: week * 11 + row * 16 + 'ms' }}>
                <path
                  d={'M0 0 l5.4 11.5 13.9 -1.8 v-' + h + ' l-13.9 1.8 -5.4 -11.5 Z'}
                  fill={side}
                />
                <path d={'M0 0 l5.4 11.5 v-' + h + ' l-5.4 -11.5Z'} fill="#022869" opacity=".14" />
                <path
                  d={'M0 ' + -h + ' l13.9 -1.8 5.4 11.5 -13.9 1.8Z'}
                  stroke="#fff"
                  strokeWidth=".58"
                  fill={face}
                />
              </g>
            </g>
          )
        })}
      </svg>
      <div className="calendarHint">
        {active
          ? day(active.key) + ' · ' + count(active.n, 'prompt')
          : streak
            ? first === end
              ? day(days[first].key)
              : day(days[first].key) + ' – ' + day(days[end].key)
            : day(peakDay) + ' · ' + count(max, 'prompt') + ' on your busiest day'}
      </div>
    </div>
  )
}
function Timeline({ values, clock = false }: { values: number[]; clock?: boolean }) {
  const [hover, set] = useState<number | null>(null)
  const peak = Math.max(1, ...values),
    active = hover ?? values.indexOf(peak)
  const label = (i: number) => (clock ? hour(i) + ' – ' + hour(i + 1) : months[i])
  return (
    <div className="timeline" onMouseLeave={() => set(null)}>
      <div className="columns">
        {values.map((n, i) => (
          <div
            className={i === active ? 'emphasis' : ''}
            key={i}
            onMouseEnter={() => set(i)}
            onTouchStart={() => set(i)}
          >
            <i
              style={{
                height: Math.max(1, (100 * n) / peak) + '%',
                animationDelay: i * (clock ? 26 : 48) + 'ms',
              }}
            />
            <span>{clock ? (i % 6 === 0 ? hour(i) : '') : months[i].slice(0, 3)}</span>
          </div>
        ))}
      </div>
      <div className="calendarHint">
        {label(active)} · {count(values[active], 'prompt')}
      </div>
    </div>
  )
}
function Agents() {
  return (
    <div className="routes">
      <svg viewBox="0 0 660 196" fill="none" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => {
          const y = i * 21 + 14
          const path =
            'M40 98 H176 C272 98 233 ' + y + ' 350 ' + y + ' H370 C484 ' + y + ' 440 98 533 98 H620'
          return (
            <g key={i}>
              <path d={path} stroke="#d4deec" strokeWidth="1.5" />
              <path
                className="pulse"
                d={path}
                stroke="#1474ff"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray="72 700"
                style={{ animationDelay: -0.27 * i + 's' }}
              />
              <circle cx="359" cy={y} r="5" fill="#1c79f5" stroke="white" strokeWidth="2" />
            </g>
          )
        })}
        {[40, 620].map((x) => (
          <g key={x}>
            <rect
              x={x - 24}
              y="74"
              width="48"
              height="48"
              rx="13"
              fill="white"
              stroke="#c4d3e9"
              strokeWidth="1.6"
            />
            <path
              d={'M' + (x - 10) + ' 91l7 7 -7 7m12 0h9'}
              stroke="#116feb"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ))}
      </svg>
    </div>
  )
}
function Models({ s }: { s: Summary }) {
  return (
    <div className="modelList">
      {Object.entries(s.models)
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([name, n], i) => (
          <div key={name} title={count(n, 'prompt')}>
            <span>{name}</span>
            <div>
              <i style={{ width: (n * 100) / s.prompts + '%', animationDelay: i * 130 + 'ms' }} />
            </div>
            <span>{Math.round((n * 100) / s.prompts)}%</span>
          </div>
        ))}
      <p className="calendarHint">Share of prompts by model</p>
    </div>
  )
}
function Page({ i, s }: { i: number; s: Summary }) {
  const d = useMemo(() => derive(s), [s])
  const peak = months[d.peakMonth],
    h = d.peakHour
  const content = [
    {
      value: s.prompts,
      title: s.prompts === 1 ? 'prompt' : 'prompts',
      desc: count(s.sessions, 'session') + ' across ' + count(d.activeDays, 'day'),
      chart: <Calendar s={s} streak={false} />,
    },
    {
      value: d.streak,
      title: d.streak === 1 ? 'day' : 'days in a row',
      desc: 'Your longest streak in ' + s.year,
      chart: <Calendar s={s} streak />,
    },
    {
      value: peak,
      title: '',
      desc: 'Your busiest month for prompts',
      chart: <Timeline values={d.months} />,
    },
    {
      value: hour(h),
      title: '',
      desc: 'Your busiest hour in local time',
      chart: <Timeline clock values={s.hours} />,
    },
    {
      value: s.agents || s.tools,
      title: s.agents
        ? s.agents === 1
          ? 'agent launch'
          : 'agent launches'
        : s.tools === 1
          ? 'tool call'
          : 'tool calls',
      desc: s.agents
        ? count(s.tools, 'tool call') + ' in total'
        : count(s.projects, 'working folder'),
      chart: <Agents />,
    },
    {
      value: s.tokens ?? s.prompts,
      title: s.tokens !== null ? 'tokens' : 'prompts',
      desc: s.tokens !== null ? 'Including cached input' : '',
      chart: <Models s={s} />,
    },
    {
      value: s.year.toString(),
      title: 'in Codex',
      desc: '',
      chart: (
        <dl className="totals">
          {[
            ['Prompts', s.prompts],
            ['Sessions', s.sessions],
            ['Active days', d.activeDays],
            ['Longest streak', count(d.streak, 'day')],
            ['Tool calls', s.tools],
            ['Agent launches', s.agents],
            ['Projects', s.projects],
            ['Tokens', s.tokens],
          ].map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{typeof value === 'number' ? fmt(value) : (value ?? '—')}</dd>
            </div>
          ))}
        </dl>
      ),
    },
  ][i]
  const val =
    typeof content.value === 'string'
      ? content.value
      : content.value > 99999
        ? compact(content.value)
        : fmt(content.value)
  return (
    <article className="chapter" aria-live="polite">
      <h2>
        <span>{val}</span>
        {content.title && ' ' + content.title}
      </h2>
      {content.desc && <p>{content.desc}</p>}
      {content.chart}
    </article>
  )
}
export function Story({
  s,
  isDemo,
  close,
  share,
}: {
  s: Summary
  isDemo: boolean
  close: () => void
  share: () => void
}) {
  const [idx, setIdx] = useState(0)
  const [paused, setPaused] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [hidden, setHidden] = useState(document.hidden)
  const prog = useRef<HTMLElement>(null)
  const startX = useRef<number | null>(null)
  const elapsed = useRef(0)
  const duration = 6800
  function go(n: number) {
    if (n >= NUM) {
      share()
      return
    }
    if (n === idx || n < 0) return
    elapsed.current = 0
    setIdx(Math.max(0, n))
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.altKey || e.metaKey || e.ctrlKey) return
      if (e.key === 'Escape') close()
      if (e.key === 'ArrowLeft') go(idx - 1)
      if (e.key === 'ArrowRight') go(idx + 1)
      if (e.code === 'Space' && !(document.activeElement instanceof HTMLButtonElement)) {
        e.preventDefault()
        setPaused((p) => !p)
      }
    }
    const visibility = () => setHidden(document.hidden)
    document.addEventListener('keydown', key)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('visibilitychange', visibility)
    }
  })
  useEffect(() => {
    if (paused || hidden) return
    let prev = performance.now(),
      id: number
    function tick(t: number) {
      elapsed.current += Math.max(0, t - prev)
      prev = t
      if (prog.current)
        prog.current.style.transform = 'scaleX(' + Math.min(1, elapsed.current / duration) + ')'
      if (elapsed.current >= duration) {
        go(idx + 1)
        return
      }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [idx, paused, hidden])
  return (
    <main className="theater" tabIndex={-1} aria-label="Year in Codex">
      <header className="shell topbar">
        <div className="origin">
          <Brand onClick={close} />
          <span>
            {isDemo ? 'Example · ' : ''}
            {s.year}
          </span>
        </div>
        <nav>
          <button className="shareButton" onClick={share} aria-label="Share recap">
            <Share size={16} />
            <span>Share</span>
          </button>
          <button className="round" aria-label="Close story" onClick={close}>
            <X size={20} />
          </button>
        </nav>
      </header>
      <div
        className="tap"
        onPointerDown={(e) => {
          startX.current = e.clientX
        }}
        onPointerCancel={() => (startX.current = null)}
        onPointerUp={(e) => {
          const x = startX.current
          startX.current = null
          if (x === null) return
          const dx = e.clientX - x,
            r = e.currentTarget.getBoundingClientRect()
          if (Math.abs(dx) > 40) go(idx + (dx < 0 ? 1 : -1))
          else if (e.target instanceof Element && e.target.closest('.calendar, .timeline')) return
          else if (x - r.left < r.width * 0.18) go(idx - 1)
          else if (x - r.left > r.width * 0.82) go(idx + 1)
        }}
      >
        <Page key={idx} i={idx} s={s} />
      </div>
      <div className="controls">
        <button className="round" disabled={!idx} onClick={() => go(idx - 1)} aria-label="Back">
          <ArrowLeft size={19} />
        </button>
        <div className="segments">
          {names.map((n, k) => (
            <button
              key={n}
              aria-label={'Go to ' + n}
              title={n}
              aria-current={k === idx ? 'step' : undefined}
              onClick={() => go(k)}
            >
              <span>
                <i
                  ref={idx === k ? prog : undefined}
                  style={{
                    transform:
                      'scaleX(' +
                      (k < idx ? 1 : k === idx ? (paused ? 1 : elapsed.current / duration) : 0) +
                      ')',
                  }}
                />
              </span>
            </button>
          ))}
        </div>
        <button
          className="round"
          aria-label={paused ? 'Play story' : 'Pause story'}
          onClick={() => setPaused(!paused)}
        >
          {paused ? (
            <Play size={15} fill="currentColor" />
          ) : (
            <Pause size={15} fill="currentColor" />
          )}
        </button>
        <button
          className="round advance"
          onClick={() => go(idx + 1)}
          aria-label={idx === NUM - 1 ? 'Share summary' : 'Next'}
        >
          {idx === NUM - 1 ? <Share size={17} /> : <ArrowRight size={18} />}
        </button>
      </div>
    </main>
  )
}
