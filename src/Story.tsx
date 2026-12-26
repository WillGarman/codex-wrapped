import { useEffect, useMemo, useRef, useState, Fragment, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { Timeline, hour, months, type Quiz } from './Timeline'
import { ArrowRight, X, Share } from 'lucide-react'
import { derive, type Summary, type Swarm, tokenParts, compact } from './report'
import { Brand } from './Landing'
import { TopPrompts } from './TopPrompts'
import { Calendar } from './Calendar'
import { RuntimeChapter } from './RuntimeChapter'
import { chapters, storyLines, type Chapter, type StoryLine } from './storyLines'
import './story.css'

export type StoryPosition = {
  chapter: Chapter
  total: number
  furthest: number
  answers: Partial<Record<Chapter, string>>
}
const fmt = (n: number) => n.toLocaleString('en-US')
const plural = (n: number, label: string) => label + (n === 1 ? '' : 's')
const count = (n: number, label: string) => fmt(n) + ' ' + plural(n, label)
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
      {guess && (
        <p className="calendarHint" role="status">
          {correct
            ? 'You got it'
            : 'You picked ' + guess + ' · ' + count(s.models[guess], 'prompt')}
        </p>
      )}
    </div>
  )
}

function Narration({ line }: { line: StoryLine }) {
  return (
    <section className="storyLine" style={{ animationDelay: line.duration - 270 + 'ms' }}>
      {[line.first, line.second].map((phrase, i) => (
        <span key={i}>
          {phrase.split(' ').map((word, j) => (
            <Fragment key={j}>
              {j > 0 && ' '}
              <span style={{ animationDelay: i * 670 + j * 47 + 'ms' }}>{word}</span>
            </Fragment>
          ))}
        </span>
      ))}
    </section>
  )
}

function Page({
  chapter,
  cue,
  narrated,
  s,
  data,
  quiz,
}: {
  chapter: Exclude<Chapter, 'Top prompts' | 'Runtime'>
  cue?: StoryLine
  narrated: boolean
  s: Summary
  data: RecapData
  quiz: Quiz
}) {
  const counter = useRef<HTMLSpanElement>(null)
  // Start closing in on day one as the last words leave the screen.
  const [zooming, setZooming] = useState(false)
  useEffect(() => {
    if (chapter !== 'Streak' || !cue) return
    const timer = window.setTimeout(() => setZooming(true), cue.duration - 1380)
    return () => window.clearTimeout(timer)
  }, [chapter, cue])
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
      title: plural(s.prompts, 'prompt'),
      desc: '',
      chart: (
        <Calendar
          s={s}
          streak={false}
          openingDay={narrated ? d.firstDay : undefined}
          holding={!!cue}
          counter={counter}
        />
      ),
    },
    Streak: {
      value: d.streak,
      title: d.streak === 1 ? 'day' : 'days in a row',
      desc: '',
      chart: (
        <Calendar
          s={s}
          streak={!cue || zooming}
          openingDay={narrated ? d.firstDay : undefined}
          counter={counter}
        />
      ),
    },
    'Peak month': {
      value: month,
      title: '',
      desc:
        (tokens ? compact(peak) + ' ' + plural(peak, 'token') : count(peak, 'prompt')) +
        (tied ? ' · Tied for first' : ''),
      chart: <Timeline values={monthly} tokens={tokens} quiz={quiz} />,
    },
    'Peak hour': {
      value: hour(h),
      title: '',
      desc: 'Busiest hour · ' + count(s.hours[h], 'prompt'),
      chart: <Timeline clock values={s.hours} highlight={cue?.hours} quiz={quiz} />,
    },
    Agents: stats
      ? {
          value: stats.spawned,
          title: stats.spawned === 1 ? 'subagent spawned' : 'subagents spawned',
          desc: highlights.join(' · ') || count(s.tools, 'tool call'),
          chart: <Agents data={stats} />,
        }
      : {
          value: s.agents || s.tools,
          title: s.agents ? plural(s.agents, 'agent call') : plural(s.tools, 'tool call'),
          desc: s.agents ? count(s.tools, 'tool call') : count(s.projects, 'project'),
          chart: <Agents />,
        },
    Models: {
      value: questions.Models ? topModel : (s.tokens ?? s.prompts),
      title: questions.Models
        ? ''
        : s.tokens !== null
          ? plural(s.tokens, 'token')
          : plural(s.prompts, 'prompt'),
      desc: questions.Models
        ? fmt(models[0][1]) +
          ' of ' +
          count(s.prompts, 'prompt') +
          (models[0][1] === models[1]?.[1] ? ' · Tied for first' : '')
        : s.tokens !== null
          ? 'Prompts by model'
          : '',
      chart: <Models s={s} data={data} quiz={quiz} />,
    },
  }[chapter]
  const val =
    typeof content.value === 'string'
      ? content.value
      : content.value > 99999
        ? compact(content.value)
        : fmt(content.value)
  return (
    <article
      className={'chapter' + (asking ? ' question' : '') + (cue ? ' telling' : '')}
      data-scene={chapter}
    >
      <div className="chapterTitle" aria-live="polite" aria-atomic="true">
        {cue && <Narration key={chapter} line={cue} />}
        {(!cue || chapter === 'Streak') && (
          <div key={chapter + '-' + asking} hidden={!!cue}>
            <h2
              aria-label={
                chapter === 'Prompts' || chapter === 'Streak'
                  ? val + ' ' + content.title
                  : undefined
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
        )}
      </div>
      {content.chart}
    </article>
  )
}
export function Progress({
  chapter,
  step,
  total,
}: {
  chapter: string
  step: number
  total: number
}) {
  return (
    <div
      role="progressbar"
      aria-label="Recap progress"
      aria-valuemin={1}
      aria-valuenow={step}
      aria-valuemax={total}
      aria-valuetext={chapter + ', ' + step + ' of ' + total}
    >
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={i < step ? 'filled' : undefined} />
      ))}
    </div>
  )
}
export function Story({
  s,
  isDemo,
  narrated,
  position,
  startAt = 'Prompts',
  excerpts,
  close,
  share,
}: {
  s: Summary
  isDemo: boolean
  narrated: boolean
  position?: StoryPosition
  startAt?: Chapter
  excerpts?: string[]
  close: () => void
  share: (position: StoryPosition) => void
}) {
  const data = useMemo(() => recapData(s, excerpts), [s, excerpts])
  const names = chapters.filter(
    (name) => (name !== 'Top prompts' || s.topPrompts) && (name !== 'Runtime' || s.runtime),
  )
  const [idx, setIdx] = useState(() => Math.max(0, names.indexOf(position?.chapter ?? startAt)))
  const chapter = names[idx]
  const lines = useMemo(() => (narrated ? storyLines(s, data.d) : undefined), [narrated, s, data])
  const furthest = useRef(position?.furthest ?? idx)
  const [reading, setReading] = useState(
    () =>
      narrated && !position && idx === 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const cue = reading ? lines?.[chapter] : undefined
  useEffect(() => {
    if (!cue) return
    const timer = window.setTimeout(() => setReading(false), cue.duration)
    return () => window.clearTimeout(timer)
  }, [cue])
  const [answers, setAnswers] = useState<StoryPosition['answers']>(position?.answers ?? {})
  const asking = !!data.questions[chapter] && !Object.hasOwn(answers, chapter)
  const transition = useRef<ViewTransition | null>(null)
  const quiz = { asking, guess: answers[chapter], answer }
  function answer(choice: string) {
    if (!asking) return
    setAnswers((a) => ({ ...a, [chapter]: choice }))
  }
  function openShare() {
    share({ chapter, answers, total: names.length + 1, furthest: furthest.current })
  }
  function move(direction: -1 | 1) {
    if (direction === 1 && cue) {
      setReading(false)
      return
    }
    if (direction === 1 && asking) return
    const n = idx + direction
    if (n >= names.length) {
      openShare()
      return
    }
    if (n < 0) return
    const connected =
      (idx <= 1 && n <= 1) ||
      (idx === 2 && n === 3 && !asking) ||
      (idx === 3 && n === 2 && Object.hasOwn(answers, 'Peak month'))
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const change = () => {
      setReading(narrated && !reduced && n > furthest.current)
      furthest.current = Math.max(furthest.current, n)
      setIdx(n)
    }
    transition.current?.skipTransition()
    transition.current = null
    if (connected || !document.startViewTransition || reduced) change()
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
  function tap(event: MouseEvent<HTMLElement>) {
    // Delegate taps so charts still receive hover and touch events.
    if (
      (event.target as Element).closest('button, a') ||
      window.getSelection()?.isCollapsed === false
    )
      return
    const { left, width } = event.currentTarget.getBoundingClientRect()
    move(event.clientX < left + width / 2 ? -1 : 1)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.altKey || e.metaKey || e.ctrlKey || e.repeat) return
      if (e.key === 'Escape') close()
      if (e.key === 'ArrowLeft') move(-1)
      if (e.key === 'ArrowRight') move(1)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  return (
    <main
      className={narrated ? 'theater narrated' : 'theater'}
      tabIndex={-1}
      aria-label="Year in Codex"
      onClick={tap}
    >
      <div className="segments shell">
        <Progress chapter={chapter} step={idx + 1} total={names.length + 1} />
        {/* The two halves of the progress strip also work with a screen reader. */}
        <button
          aria-label={idx ? 'Previous chapter, ' + names[idx - 1] : 'Previous chapter'}
          aria-keyshortcuts="ArrowLeft"
          disabled={idx === 0}
          onClick={() => move(-1)}
        />
        <button
          aria-label={
            cue
              ? 'Reveal ' + chapter
              : names[idx + 1]
                ? 'Next chapter, ' + names[idx + 1]
                : 'Open share editor'
          }
          aria-keyshortcuts="ArrowRight"
          disabled={asking && !cue}
          onClick={() => move(1)}
        />
      </div>
      <header className="shell topbar">
        <div className="origin">
          <Brand onClick={close} />
          <span>
            {isDemo ? 'Example · ' : ''}
            {s.year}
          </span>
        </div>
        <nav>
          <button className="shareButton" onClick={openShare} aria-label="Share recap">
            <Share size={16} />
            <span>Share</span>
          </button>
          <button className="round" aria-label="Close story" onClick={close}>
            <X size={20} />
          </button>
        </nav>
      </header>
      <div className="stage">
        {cue &&
        (chapter === 'Runtime' ||
          chapter === 'Top prompts' ||
          chapter === 'Models' ||
          chapter === 'Peak month') ? (
          <article className="chapter" aria-live="polite">
            <Narration key={chapter} line={cue} />
          </article>
        ) : chapter === 'Runtime' ? (
          <RuntimeChapter runtime={s.runtime!} />
        ) : chapter === 'Top prompts' ? (
          <TopPrompts
            question={data.questions[chapter]}
            rows={s.topPrompts!}
            excerpts={excerpts}
            demo={isDemo}
            quiz={quiz}
          />
        ) : (
          <Page
            key={idx < 2 ? 'opening' : idx < 4 ? 'time' : idx}
            chapter={chapter}
            cue={cue}
            narrated={narrated}
            s={s}
            data={data}
            quiz={quiz}
          />
        )}
      </div>
      {idx === 0 && !cue && (
        <div className="tapHint shell" aria-hidden="true">
          <ArrowRight size={17} />
        </div>
      )}
    </main>
  )
}
