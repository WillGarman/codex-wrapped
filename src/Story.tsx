import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Timeline, Reveal, hour, months, type Quiz } from './Timeline'
import { ArrowLeft, ArrowRight, Play, Pause, X, Share } from 'lucide-react'
import { derive, type Summary, type Swarm, tokenParts, compact } from './report'
import { Brand } from './Landing'
import { TopPrompts } from './TopPrompts'
import { Calendar } from './Calendar'
import { RuntimeChapter } from './RuntimeChapter'
import './story.css'

const chapters = [
  'Prompts',
  'Streak',
  'Peak month',
  'Peak hour',
  'Top prompts',
  'Agents',
  'Runtime',
  'Models',
  'Summary',
] as const
type Chapter = (typeof chapters)[number]
const fmt = (n: number) => n.toLocaleString('en-US')
const count = (n: number, label: string) => fmt(n) + ' ' + label + (n === 1 ? '' : 's')
function TokenSplit({ data }: { data: Swarm }) {
  const rows = tokenParts(data)
  if (rows.every((r) => r.value === null)) return null
  return (
    <div className="tokenSplit">
      {rows[0].ratio !== null && (
        <div className="tokenBar" aria-hidden="true">
          {rows.map((r) => (
            <i key={r.name} style={{ width: (r.ratio ?? 0) * 100 + '%' }} />
          ))}
        </div>
      )}
      <dl>
        {rows.map(({ name, value, ratio }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd title={value === null ? 'No token records' : fmt(value) + ' tokens'}>
              {value === null ? 'Unavailable' : compact(value) + ' tokens'}
              {ratio !== null && <span> · {Math.round(100 * ratio)}%</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function Agents({ data }: { data?: Swarm }) {
  const lines = Math.min(
    12,
    data?.peakParallel ?? data?.maxInSession ?? (data ? Math.max(1, data.spawned) : 9),
  )
  return (
    <div className={data ? 'routes swarm' : 'routes'}>
      <svg viewBox="0 0 660 196" fill="none" aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => {
          const y = 98 + (i - (lines - 1) / 2) * Math.min(34, 168 / Math.max(1, lines - 1))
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
      {data && <TokenSplit data={data} />}
    </div>
  )
}
function recapData(s: Summary, excerpts?: string[]) {
  const d = derive(s)
  const tokens = !!s.monthlyTokens?.some((n) => n > 0)
  const monthly = tokens ? s.monthlyTokens! : d.months
  const peak = Math.max(...monthly)
  const models = Object.entries(s.models)
    .filter(([, n]) => n > 0)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
  const options = models
    .filter(([name]) => name !== 'Other')
    .slice(0, 4)
    .map(([name]) => name)
    .sort()
  const questions: Partial<Record<Chapter, string>> = {}
  if (monthly.filter((n) => n > 0).length > 1 && monthly.some((n) => n !== peak))
    questions['Peak month'] = tokens
      ? 'When did you use the most tokens?'
      : 'When did you send the most prompts?'
  if (
    s.topPrompts &&
    s.topPrompts.length > 1 &&
    s.topPrompts.some((row) => row.tokens !== s.topPrompts![0].tokens) &&
    excerpts?.some(Boolean)
  )
    questions['Top prompts'] = 'Which prompt used the most tokens?'
  if (
    options.length > 1 &&
    models[0][1] > (s.models.Other ?? 0) &&
    options.some((name) => s.models[name] < models[0][1])
  )
    questions.Models = 'Which model did you prompt most?'
  return { d, tokens, monthly, peak, models, options, questions }
}
type RecapData = ReturnType<typeof recapData>

function Models({ s, data, quiz }: { s: Summary; data: RecapData; quiz: Quiz }) {
  const { models, options } = data
  const { asking, guess, answer } = quiz
  if (asking)
    return (
      <div className="modelQuiz">
        <div className="modelKeys">
          {options.map((name, i) => (
            <button
              key={name}
              className="guessKey"
              style={{ animationDelay: i * 50 + 'ms' }}
              onClick={() => answer(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <Reveal answer={answer} />
      </div>
    )
  const correct = guess && s.models[guess] === models[0][1]
  return (
    <div className="modelList">
      {models.slice(0, 4).map(([name, n], i) => (
        <div key={name} title={count(n, 'prompt')} className={name === guess ? 'modelPick' : ''}>
          <span>{name}</span>
          <div>
            <i style={{ width: (n * 100) / s.prompts + '%', animationDelay: i * 110 + 'ms' }} />
          </div>
          <span>{Math.round((n * 100) / s.prompts)}%</span>
        </div>
      ))}
      <p className="calendarHint">
        {guess
          ? correct
            ? 'You got it'
            : 'You picked ' + guess + ' · ' + count(s.models[guess], 'prompt')
          : 'Share of prompts by model'}
      </p>
    </div>
  )
}

function Page({
  chapter,
  s,
  data,
  quiz,
}: {
  chapter: Exclude<Chapter, 'Top prompts' | 'Runtime'>
  s: Summary
  data: RecapData
  quiz: Quiz
}) {
  const counter = useRef<HTMLSpanElement>(null)
  const { d, monthly, tokens, peak, models, questions } = data
  const { asking, guess } = quiz
  const h = d.peakHour
  const month =
    guess && monthly[months.indexOf(guess)] === peak ? guess : months[monthly.indexOf(peak)]
  const tied = monthly.filter((n) => n === peak).length > 1
  const topModel = guess && s.models[guess] === models[0][1] ? guess : models[0][0]
  const stats = s.swarm
  const highlights = [
    stats?.maxInSession && fmt(stats.maxInSession) + ' in one session',
    stats?.peakParallel && fmt(stats.peakParallel) + ' at once',
  ].filter(Boolean)
  const content = {
    Prompts: {
      value: s.prompts,
      title: s.prompts === 1 ? 'prompt' : 'prompts',
      desc: count(s.sessions, 'session') + ' across ' + count(d.activeDays, 'day'),
      chart: <Calendar s={s} streak={false} counter={counter} />,
    },
    Streak: {
      value: d.streak,
      title: d.streak === 1 ? 'day' : 'days in a row',
      desc: 'Your longest streak in ' + s.year,
      chart: <Calendar s={s} streak counter={counter} />,
    },
    'Peak month': {
      value: month,
      title: '',
      desc:
        (tokens ? compact(peak) + (peak === 1 ? ' token' : ' tokens') : count(peak, 'prompt')) +
        ' · ' +
        (tied ? 'Tied for your busiest month' : 'Your busiest month'),
      chart: <Timeline values={monthly} tokens={tokens} quiz={quiz} />,
    },
    'Peak hour': {
      value: hour(h),
      title: '',
      desc: 'Your busiest hour in local time',
      chart: <Timeline clock values={s.hours} quiz={quiz} />,
    },
    Agents: stats
      ? {
          value: stats.spawned,
          title: stats.spawned === 1 ? 'subagent spawned' : 'subagents spawned',
          desc: highlights.join(' · ') || count(s.tools, 'tool call') + ' in total',
          chart: <Agents data={stats} />,
        }
      : {
          value: s.agents || s.tools,
          title: s.agents
            ? s.agents === 1
              ? 'agent call'
              : 'agent calls'
            : s.tools === 1
              ? 'tool call'
              : 'tool calls',
          desc: s.agents
            ? count(s.tools, 'tool call') + ' in total'
            : count(s.projects, 'working folder'),
          chart: <Agents />,
        },
    Models: {
      value: questions.Models ? topModel : (s.tokens ?? s.prompts),
      title: questions.Models ? '' : s.tokens !== null ? 'tokens' : 'prompts',
      desc: questions.Models ? (
        <>
          {count(models[0][1], 'prompt')}
          {models[0][1] === models[1]?.[1] ? ' · Tied for first' : ''}
          {s.tokens !== null && (
            <span className="allTokens">{compact(s.tokens)} tokens across all models</span>
          )}
        </>
      ) : s.tokens !== null ? (
        'Including cached input'
      ) : (
        ''
      ),
      chart: <Models s={s} data={data} quiz={quiz} />,
    },
    Summary: {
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
            stats ? ['Subagents spawned', stats.spawned] : ['Agent calls', s.agents],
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
  }[chapter]
  const val =
    typeof content.value === 'string'
      ? content.value
      : content.value > 99999
        ? compact(content.value)
        : fmt(content.value)
  return (
    <article className={'chapter' + (asking ? ' question' : '')}>
      <div className="chapterTitle" aria-live="polite" aria-atomic="true">
        <div key={chapter + '-' + asking}>
          <h2
            aria-label={
              chapter === 'Prompts' || chapter === 'Streak' ? val + ' ' + content.title : undefined
            }
          >
            {asking ? (
              questions[chapter]
            ) : chapter === 'Streak' ? (
              <span className="streakCount" ref={counter} aria-hidden="true">
                {val} {content.title}
              </span>
            ) : (
              <>
                {chapter === 'Prompts' ? (
                  <span className="promptCount" ref={counter} aria-hidden="true">
                    {val}
                  </span>
                ) : (
                  <span>{val}</span>
                )}
                {content.title && ' ' + content.title}
              </>
            )}
          </h2>
          {!asking && content.desc && <p>{content.desc}</p>}
        </div>
      </div>
      {content.chart}
    </article>
  )
}
export function Story({
  s,
  isDemo,
  startAt = 'Prompts',
  excerpts,
  close,
  share,
}: {
  s: Summary
  isDemo: boolean
  startAt?: Chapter
  excerpts?: string[]
  close: () => void
  share: (agents?: boolean) => void
}) {
  const data = useMemo(() => recapData(s, excerpts), [s, excerpts])
  const names = chapters.filter(
    (name) => (name !== 'Top prompts' || s.topPrompts) && (name !== 'Runtime' || s.runtime),
  )
  const [idx, setIdx] = useState(() => Math.max(0, names.indexOf(startAt)))
  const chapter = names[idx]
  const [answers, setAnswers] = useState<Partial<Record<Chapter, string | null>>>({})
  const asking = !!data.questions[chapter] && !Object.hasOwn(answers, chapter)
  const transition = useRef<ViewTransition | null>(null)
  const [paused, setPaused] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [hidden, setHidden] = useState(document.hidden)
  const prog = useRef<HTMLElement>(null)
  const startX = useRef<number | null>(null)
  const elapsed = useRef(0)
  const duration = chapter === 'Runtime' ? 9000 : chapter === 'Streak' ? 7800 : 6800
  function answer(choice: string | null) {
    if (!asking) return
    elapsed.current = 0
    setAnswers((a) => ({ ...a, [chapter]: choice }))
  }
  function toggle() {
    if (asking) {
      answer(null)
      setPaused(false)
    } else setPaused((p) => !p)
  }
  function go(n: number) {
    if (n >= names.length) {
      share()
      return
    }
    if (n === idx || n < 0) return
    elapsed.current = 0
    const connected =
      (idx <= 1 && n <= 1) ||
      (idx === 2 && n === 3 && !asking) ||
      (idx === 3 && n === 2 && Object.hasOwn(answers, 'Peak month'))
    const change = () => setIdx(n)
    transition.current?.skipTransition()
    transition.current = null
    if (
      connected ||
      !document.startViewTransition ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      change()
    else {
      const vt = document.startViewTransition(() => {
        if (transition.current === vt) flushSync(change)
      })
      transition.current = vt
      void vt.finished.then(() => {
        if (transition.current === vt) transition.current = null
      })
    }
  }
  function next() {
    if (asking) answer(null)
    else go(idx + 1)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.altKey || e.metaKey || e.ctrlKey) return
      if (e.key === 'Escape') close()
      if (e.key === 'ArrowLeft') go(idx - 1)
      if (e.key === 'ArrowRight') next()
      if (e.code === 'Space' && !(document.activeElement instanceof HTMLButtonElement)) {
        e.preventDefault()
        toggle()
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
    if (paused || hidden || asking) return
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
  }, [idx, paused, hidden, asking])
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
          <button
            className="shareButton"
            onClick={() => share(chapter === 'Agents')}
            aria-label="Share recap"
          >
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
          if (x === null || (e.target instanceof Element && e.target.closest('button'))) return
          const dx = e.clientX - x,
            r = e.currentTarget.getBoundingClientRect()
          if (Math.abs(dx) > 40) dx < 0 ? next() : go(idx - 1)
          else if (e.target instanceof Element && e.target.closest('.calendar, .timeline')) return
          else if (x - r.left < r.width * 0.18) go(idx - 1)
          else if (x - r.left > r.width * 0.82) next()
        }}
      >
        {chapter === 'Runtime' ? (
          <RuntimeChapter runtime={s.runtime!} />
        ) : chapter === 'Top prompts' ? (
          <TopPrompts
            question={data.questions[chapter]}
            rows={s.topPrompts!}
            excerpts={excerpts}
            demo={isDemo}
            quiz={{ asking, guess: answers[chapter], answer }}
          />
        ) : (
          <Page
            key={idx < 2 ? 'opening' : idx < 4 ? 'time' : idx}
            chapter={chapter}
            s={s}
            data={data}
            quiz={{ asking, guess: answers[chapter], answer }}
          />
        )}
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
                      (k < idx
                        ? 1
                        : k === idx
                          ? asking || paused
                            ? 1
                            : elapsed.current / duration
                          : 0) +
                      ')',
                  }}
                />
              </span>
            </button>
          ))}
        </div>
        <button
          className="round"
          aria-label={asking ? 'Reveal and play story' : paused ? 'Play story' : 'Pause story'}
          onClick={toggle}
        >
          {asking || paused ? (
            <Play size={15} fill="currentColor" />
          ) : (
            <Pause size={15} fill="currentColor" />
          )}
        </button>
        <button
          className="round advance"
          onClick={next}
          aria-label={idx === names.length - 1 ? 'Share summary' : 'Next'}
        >
          {idx === names.length - 1 ? <Share size={17} /> : <ArrowRight size={18} />}
        </button>
      </div>
    </main>
  )
}
