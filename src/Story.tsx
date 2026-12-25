import { useState, useEffect, useRef, useMemo } from 'react'
import { ArrowLeft, ArrowRight, Play, Pause, X, Share2 } from 'lucide-react'
import { derive, type Summary, compact } from './report'
import { Spark, Pattern } from './Landing'
import './story.css'

const NUM = 7
const names = ['Prompts', 'Streak', 'Peak month', 'Peak hour', 'Agents', 'Models', 'Persona']
const colors = ['blue', 'lime', 'orange', 'ink', 'pink', 'sky', 'blue']
const fm = (n: number) => n.toLocaleString('en-US')
const plural = (n: number, term: string) => fm(n) + ' ' + term + (n === 1 ? '' : 's')
function Ticker({ value }: { value: number }) {
  const [num, set] = useState(value)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const start = performance.now()
    let id: number
    const frame = (t: number) => {
      const progress = Math.min(1, Math.max((t - start) / 780, 0))
      set(Math.round(value * (1 - (1 - progress) ** 4)))
      if (progress < 1) id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [value])
  return <span aria-label={fm(value)}>{value > 99999 ? compact(num) : fm(num)}</span>
}
function Bars({ values, hour = false }: { values: number[]; hour?: boolean }) {
  const peak = Math.max(1, ...values)
  return (
    <div className="bars">
      {values.map((n, i) => (
        <div
          key={i}
          className={n === peak ? 'peak' : ''}
          style={{
            height: Math.max(n > 0 ? 4 : 1, (100 * n) / peak) + '%',
            animationDelay: i * 23 + 'ms',
          }}
        >
          <small>
            {hour ? (i % 6 === 0 ? ['12a', '6a', '12p', '6p'][i / 6] : '') : 'JFMAMJJASOND'[i]}
          </small>
        </div>
      ))}
    </div>
  )
}
function Heat({ s }: { s: Summary }) {
  const max = Math.max(...Object.values(s.days))
  const start = Date.UTC(s.year, 0, 1)
  const offset = new Date(start).getUTCDay()
  const count = (Date.UTC(s.year + 1, 0, 1) - start) / 86400000
  return (
    <div className="heat" aria-hidden="true">
      {Array.from({ length: count + offset }, (_, i) => {
        const n = s.days[new Date(start + (i - offset) * 86400000).toISOString().slice(0, 10)] ?? 0
        return (
          <i
            key={i}
            style={{
              opacity: i < offset ? 0 : n ? 0.32 + 0.68 * Math.sqrt(n / max) : 0.09,
              animationDelay: Math.floor(i / 7) * 12 + 'ms',
            }}
          />
        )
      })}
    </div>
  )
}
function Visual({ img, agents = false }: { img: string; agents?: boolean }) {
  return (
    <div className={'storySprite' + (agents ? ' swarm' : '')}>
      <Spark className="s1" />
      <Spark className="s2" />
      <Spark className="s3" />
      <Spark className="s4" />
      {agents && <img src="/bot.svg" alt="" />}
      <img src={img} alt="" />
      {agents && <img src="/bot.svg" alt="" />}
    </div>
  )
}
function Page({ i, s }: { i: number; s: Summary }) {
  const d = useMemo(() => derive(s), [s])
  const day = new Date(d.peakDay + 'T12:00Z').toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
  })
  const shortMonth = new Date(2026, d.peakMonth, 1).toLocaleDateString('en-US', { month: 'long' })
  const model = d.topModel === 'Other' ? '' : d.topModel
  const agents = s.agents > 0
  const tools = agents ? s.agents : s.tools
  const tokens = s.tokens !== null
  const content = [
    {
      value: <Ticker value={s.prompts} />,
      title: s.prompts === 1 ? 'Prompt sent' : 'Prompts sent',
      art: <Visual img="/bot.svg" />,
      desc: (
        <>
          You worked with Codex on <b>{plural(d.activeDays, 'day')}</b> across{' '}
          {plural(s.sessions, 'session')}
          {s.projects > 0 ? ' in ' + plural(s.projects, 'working folder') : ''}.
        </>
      ),
    },
    {
      value: <Ticker value={d.streak} />,
      title: d.streak === 1 ? 'Day on your best run' : 'Days in a row',
      art: (
        <>
          <img className="streakFire" src="/flame.svg" alt="" />
          <Heat s={s} />
        </>
      ),
      desc: (
        <>
          Your longest streak was <b>{plural(d.streak, 'day')}</b>. Your busiest day was <b>{day}</b>{' '}
          with {plural(s.days[d.peakDay], 'prompt')}.
        </>
      ),
    },
    {
      value: shortMonth,
      title: 'Your busiest month',
      art: <Bars values={d.months} />,
      desc: (
        <>
          You sent <b>{plural(d.months[d.peakMonth], 'prompt')}</b> in {shortMonth}. That’s{' '}
          {Math.round((d.months[d.peakMonth] / s.prompts) * 100)}% of your year.
        </>
      ),
    },
    {
      value: (d.peakHour % 12 || 12) + (d.peakHour >= 12 ? ' PM' : ' AM'),
      title: 'Your peak hour',
      art: <Bars hour values={s.hours} />,
      desc: (
        <>
          You sent <b>{plural(s.hours[d.peakHour], 'prompt')}</b> during this hour.{' '}
          {d.peakHour >= 21 || d.peakHour < 4
            ? 'Apparently, the code couldn’t wait until morning.'
            : d.peakHour < 10
              ? 'An early start to your builds.'
              : 'That’s when the ideas flowed.'}
        </>
      ),
    },
    {
      value: <Ticker value={tools} />,
      title: agents
        ? tools === 1
          ? 'Agent spawned'
          : 'Agents spawned'
        : tools === 1
          ? 'Tool call'
          : 'Tool calls',
      art: <Visual agents={agents} img="/bot.svg" />,
      desc: agents ? (
        <>
          You put a team to work. Codex logged <b>{plural(s.tools, 'tool call')}</b> in total.
        </>
      ) : (
        <>
          Your sessions covered <b>{plural(s.projects, 'working folder')}</b>. No agent launches were
          recorded.
        </>
      ),
    },
    {
      value: <Ticker value={s.tokens ?? s.sessions} />,
      title: tokens ? 'Tokens recorded' : 'Sessions recorded',
      art: (
        <div className="modelList">
          {Object.entries(s.models)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 4)
            .map(([name, num]) => (
              <div key={name}>
                <span>{name}</span>
                <div>
                  <i style={{ width: (num * 100) / s.prompts + '%' }} />
                </div>
                <b>{Math.round((num / s.prompts) * 100)}%</b>
              </div>
            ))}
        </div>
      ),
      desc: (
        <>
          {model ? (
            <>
              <b>{model}</b> handled the most prompts.{' '}
            </>
          ) : (
            'Some prompts have no recorded model. '
          )}
          {tokens ? 'Token counts include cached input.' : 'These logs didn’t record token counts.'}
        </>
      ),
    },
    {
      value: d.persona,
      title: 'Your coding persona',
      art: <Visual img="/bot.svg" />,
      desc: d.description,
    },
  ][i]
  const len =
    typeof content.value === 'string'
      ? content.value.length
      : fm([s.prompts, d.streak, 0, 0, tools, s.tokens ?? s.sessions, 0][i]).length
  return (
    <div className={'chapter ch' + i}>
      <div className="chapterText" aria-live="polite">
        <div
          className="heavy storyNum"
          style={{
            fontSize:
              (i === 6
                ? 14
                : i === 2
                  ? Math.min(20, 133 / len)
                  : i === 3
                    ? 25
                    : i === 5 || len > 5
                      ? 22
                      : 28) + 'cqw',
          }}
        >
          {content.value}
        </div>
        <h2>{content.title}</h2>
      </div>
      <div className="visual" aria-hidden="true">
        {content.art}
      </div>
      <p className="chapterDesc">{content.desc}</p>
    </div>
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
  const prog = useRef<HTMLDivElement>(null)
  const startX = useRef<number | null>(null)
  const elapsed = useRef(0)
  const duration = 6800
  function go(n: number) {
    if (n >= NUM) {
      share()
      return
    }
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
    <main className="theater" tabIndex={-1} aria-label="Your story">
      <button
        className="sideNav"
        aria-label="Previous chapter"
        disabled={!idx}
        onClick={() => go(idx - 1)}
      >
        <ArrowLeft />
      </button>
      <div className={'story ' + colors[idx]}>
        <div className="segments">
          {names.map((name, n) => (
            <button
              key={name}
              aria-label={'Go to ' + name}
              onClick={() => go(n)}
              aria-current={idx === n ? 'step' : undefined}
            >
              <div
                ref={n === idx ? prog : undefined}
                style={{ transform: n < idx ? 'scaleX(1)' : 'scaleX(0)' }}
              />
            </button>
          ))}
        </div>
        <div className="storyHead">
          <div className="micro">
            ❯_ Codex Wrapped {s.year}
            {isDemo && <span>Demo</span>}
          </div>
          <button
            aria-label={paused ? 'Play story' : 'Pause story'}
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}
          </button>
          <button aria-label="Close story" onClick={close}>
            <X />
          </button>
        </div>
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
            go(idx + (Math.abs(dx) > 34 ? (dx > 0 ? -1 : 1) : x - r.left < r.width * 0.34 ? -1 : 1))
          }}
        >
          <Page i={idx} key={idx} s={s} />
        </div>
        <div className="storyFoot">
          <button aria-label="Back" disabled={idx === 0} onClick={() => go(idx - 1)}>
            <ArrowLeft size={20} />
          </button>
          <button className={'shareChip ' + (idx === NUM - 1 ? 'finalChip' : '')} onClick={share}>
            <Share2 size={16} /> Make a share card
          </button>
          <button aria-label="Next" onClick={() => go(idx + 1)}>
            <ArrowRight size={20} />
          </button>
        </div>
        <Pattern count={40} />
      </div>
      <button className="sideNav" aria-label="Next chapter" onClick={() => go(idx + 1)}>
        <ArrowRight />
      </button>
    </main>
  )
}
