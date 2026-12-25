import { useRef, useState } from 'react'
import { ArrowRight, ArrowLeft, ChevronDown, Play, LockKeyhole, CircleHelp, Check } from 'lucide-react'
import { demo, derive } from './report'
export const currentYear = new Date().getFullYear()
export const years = Array.from({ length: Math.max(1, currentYear - 2024) }, (_, i) => currentYear - i)
export function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button className="brand" onClick={onClick} aria-label="Codex Wrapped home">
      <img width="35" height="35" alt="" src="/mark.svg" />
      Codex Wrapped
    </button>
  )
}
export function YearSelect({ year, change }: { year: number; change: (y: number) => void }) {
  const [open, set] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  return (
    <div
      className="year"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false)
      }}
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          e.preventDefault()
          set(false)
          toggle.current?.focus()
          e.stopPropagation()
        }
      }}
    >
      <button
        ref={toggle}
        className="yearBtn"
        aria-expanded={open}
        aria-label={'Year ' + year}
        onClick={() => set(!open)}
      >
        {year}
        <ChevronDown size={15} strokeWidth={2.6} />
      </button>
      {open && (
        <div className="years">
          {years.map((y) => (
            <button
              key={y}
              onClick={() => {
                set(false)
                change(y)
                toggle.current?.focus()
              }}
            >
              {y}
              {y === year && <Check size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
export function Spark({ className = '' }: { className?: string }) {
  return (
    <svg className={'spark ' + className} aria-hidden="true" viewBox="0 0 48 48">
      <path
        d="M21 0h6v10h3v5h3v3h5v3h10v6H38v3h-5v3h-3v5h-3v10h-6V38h-3v-5h-3v-3h-5v-3H0v-6h10v-3h5v-3h3v-5h3z"
        fill="currentColor"
      />
    </svg>
  )
}
export function Pattern({ count = 80 }: { count?: number }) {
  return (
    <div className="checkers" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  )
}
export const cardClasses = ['blue', 'lime', 'orange']
export function Cover({ index, year }: { index: number; year: number }) {
  const sample = demo(year),
    d = derive(sample)
  const titles = ['Prompts sent', 'Day streak', 'Agents spawned']
  return (
    <div className={'cover ' + cardClasses[index]}>
      <div className="micro cardtitle">
        <b>
          <span>❯_</span> Codex Wrapped
        </b>
        <b>{year}</b>
      </div>
      <div className="coverstat">
        {[sample.prompts, d.streak, sample.agents][index].toLocaleString('en-US')}
      </div>
      <div className="coverlabel">{titles[index]}</div>
      <div className={'sprite sprite' + index}>
        <Spark className="s1" />
        <Spark className="s2" />
        <Spark className="s3" />
        <Spark className="s4" />
        <span className="botshadow" />
        <img draggable="false" src={['/bot.svg', '/flame.svg', '/bolt.svg'][index]} alt="" />
      </div>
      <Pattern />
    </div>
  )
}
function Deck({ year, play }: { year: number; play: () => void }) {
  const [front, set] = useState(0)
  const start = useRef(0)
  const swiped = useRef(false)
  const move = (i: number) => set((f) => (f + i + 3) % 3)
  return (
    <div className="showcase" aria-label="Sample recap cards">
      <div
        className="deck"
        onTouchStart={(e) => {
          start.current = e.touches[0].clientX
          swiped.current = false
        }}
        onTouchEnd={(e) => {
          let df = e.changedTouches[0].clientX - start.current
          if (Math.abs(df) > 38) {
            swiped.current = true
            move(df < 0 ? 1 : -1)
          }
        }}
      >
        <Spark className="outStar one" />
        <Spark className="outStar two" />
        <Spark className="outStar three" />
        {[0, 1, 2].map((i) => (
          <button
            key={i}
            onClick={() => {
              if (swiped.current) {
                swiped.current = false
                return
              }
              i === front ? play() : set(i)
            }}
            className={'deckcard pos' + ((i - front + 3) % 3)}
            aria-label={
              i === front
                ? 'Play demo story'
                : 'Show sample ' + ['prompts', 'streak', 'agents'][i] + ' card'
            }
          >
            <Cover index={i} year={year} />
          </button>
        ))}
      </div>
      <div className="deckControls">
        <button aria-label="Previous sample card" onClick={() => move(-1)}>
          <ArrowLeft size={18} />
        </button>
        <div className="dots">
          {[0, 1, 2].map((i) => (
            <i key={i} className={i === front ? 'active' : ''} />
          ))}
        </div>
        <button aria-label="Next sample card" onClick={() => move(1)}>
          <ArrowRight size={18} />
        </button>
      </div>
    </div>
  )
}
export type ModalName = 'start' | 'help' | 'privacy' | null
export function Landing({
  year,
  change,
  open,
  play,
}: {
  year: number
  change: (year: number) => void
  open: (s: ModalName) => void
  play: () => void
}) {
  return (
    <div className="landing">
      <header className="topbar shell">
        <Brand
          onClick={() => {
            change(currentYear)
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        />
        <nav>
          <button className="help" onClick={() => open('help')}>
            <CircleHelp size={17} />
            <span>How it works</span>
          </button>
          <YearSelect year={year} change={change} />
        </nav>
      </header>
      <main className="hero shell">
        <div className="intro">
          <div className="kicker micro">
            <i />
            {year} Year in review
          </div>
          <h1>
            Your year
            <br />
            in Codex<span>.</span>
          </h1>
          <p>
            From your first prompt to your longest streak. Relive your year with Codex and share the
            highlights.
          </p>
          <div className="ctas">
            <button className="primary" onClick={() => open('start')}>
              Get my Wrapped <ArrowRight strokeWidth={2.4} size={21} />
            </button>
            <button className="secondary" onClick={play}>
              <span>
                <Play size={11} fill="currentColor" />
              </span>
              Watch demo
            </button>
          </div>
          <button className="private" onClick={() => open('privacy')}>
            <LockKeyhole size={14} strokeWidth={2.1} />
            Your data stays on your device
          </button>
        </div>
        <Deck year={year} play={play} />
      </main>
      <footer className="shell">
        <span>Independent project. Unaffiliated with OpenAI.</span>
        <div>
          <button onClick={() => open('privacy')}>Privacy</button>
          <button onClick={() => open('help')}>FAQ</button>
        </div>
      </footer>
    </div>
  )
}
