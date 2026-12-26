import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Check, FolderOpen, CircleHelp, ArrowRight, Play } from 'lucide-react'
import { HowItWorks } from './HowItWorks'
import { drawKeys, keyWidth, keyHeight, keyPosition } from './keys'
export const currentYear = new Date().getFullYear()
export const years = Array.from(
  { length: Math.max(1, currentYear - 2024) },
  (_, i) => currentYear - i,
)
export function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button className="brand" onClick={onClick} aria-label="Codex Wrapped home">
      <img width="27" height="27" alt="" src="/mark.svg" />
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
        <ChevronDown size={15} strokeWidth={1.8} />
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
const previews = [
  ['Prompts', 'Preview prompts'],
  ['Streak', 'Preview streak'],
  ['Agents', 'Preview subagents'],
  ['Runtime', 'Preview agent hours'],
] as const
export type PreviewChapter = (typeof previews)[number][0]

function Keys({
  year,
  preview,
  start,
}: {
  year: number
  preview: (chapter: PreviewChapter) => void
  start: () => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [active, setActive] = useState(-1)
  const hovered = useRef(-1)
  useEffect(() => {
    hovered.current = active
  }, [active])
  useEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext('2d')!
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const pressures = Array<number>(previews.length + 1).fill(0)
    const began = performance.now()
    let id = 0,
      last = -Infinity,
      visible = true,
      alive = true
    function draw(now: number) {
      if (!alive) return
      if (now - last >= 1000 / 60 - 1 || motion.matches) {
        const mix = 1 - Math.exp(-Math.min(34, now - last) / 51)
        pressures.forEach((v, i) => {
          const target = i === hovered.current ? 0.92 : 0
          pressures[i] = v + (target - v) * mix
        })
        c.setTransform(2, 0, 0, 2, 0, 0)
        c.clearRect(0, 0, keyWidth, keyHeight)
        drawKeys(c, year, motion.matches ? -1 : (now - began) / 1000, pressures)
        last = now
      }
      if (!motion.matches && !document.hidden && visible) id = requestAnimationFrame(draw)
    }
    function reset() {
      cancelAnimationFrame(id)
      last = -Infinity
      draw(performance.now())
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      reset()
    })
    observer.observe(canvas)
    void document.fonts.load('510 58px Inter').then(reset)
    motion.addEventListener('change', reset)
    document.addEventListener('visibilitychange', reset)
    return () => {
      alive = false
      observer.disconnect()
      cancelAnimationFrame(id)
      motion.removeEventListener('change', reset)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [year])
  return (
    <div className="yearKeys" role="group" aria-label="Explore Codex Wrapped">
      <canvas
        aria-hidden="true"
        className="keys"
        ref={ref}
        width={keyWidth * 2}
        height={keyHeight * 2}
      />
      {Array.from({ length: previews.length + 1 }, (_, i) => {
        const shortcut = previews[i]
        const label = shortcut?.[1] ?? 'Start your recap'
        const { x, y } = keyPosition(i)
        const centerY = y - 36 - (shortcut ? 0 : 20)
        return (
          <div
            key={i}
            className="keyTarget"
            style={{ left: (x / keyWidth) * 100 + '%', top: (centerY / keyHeight) * 100 + '%' }}
          >
            <button
              type="button"
              aria-label={label}
              data-key={i}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'touch') setActive(i)
              }}
              onPointerLeave={() => setActive(-1)}
              onFocus={(e) => {
                if (e.currentTarget.matches(':focus-visible')) setActive(i)
              }}
              onBlur={() => setActive(-1)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setActive(-1)
              }}
              onClick={() => (shortcut ? preview(shortcut[0]) : start())}
            />
            {active === i && (
              <span aria-hidden="true">
                {label}
                <ArrowRight size={13} />
              </span>
            )}
          </div>
        )
      })}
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
  play: (chapter?: PreviewChapter) => void
}) {
  function showGuide() {
    const guide = document.getElementById('how-it-works')!
    guide.focus({ preventScroll: true })
    guide.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  return (
    <main className="landing">
      <div className="intro">
        <header className="topbar shell">
          <Brand onClick={() => change(currentYear)} />
          <nav>
            <button className="help" aria-label="How it works" onClick={showGuide}>
              <CircleHelp size={19} />
              <span>How it works</span>
            </button>
            <YearSelect year={year} change={change} />
          </nav>
        </header>
        <div className="hero">
          <Keys year={year} preview={play} start={() => open('start')} />
          <h1>Your year in Codex</h1>
          <div className="ctas">
            <button className="primary" onClick={() => open('start')}>
              <FolderOpen size={18} strokeWidth={1.8} />
              Open sessions
            </button>
            <button className="secondary" onClick={() => play()}>
              <Play size={15} strokeWidth={2} />
              View example
            </button>
          </div>
        </div>
        <button className="down" onClick={showGuide} aria-label="Scroll to how it works">
          <ChevronDown size={22} strokeWidth={1.75} />
        </button>
      </div>
      <HowItWorks open={open} />
    </main>
  )
}
