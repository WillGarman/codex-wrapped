import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Check, FolderOpen, CircleHelp } from 'lucide-react'
import { drawKeys, keyWidth, keyHeight } from './keys'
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
function Keys({ year }: { year: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const hovered = useRef(-1)
  useEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext('2d')!
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const pressures = Array<number>(5).fill(0)
    const start = performance.now()
    let id = 0,
      last = -Infinity,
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
        drawKeys(c, year, motion.matches ? -1 : (now - start) / 1000, pressures)
        last = now
      }
      if (!motion.matches && !document.hidden) id = requestAnimationFrame(draw)
    }
    function reset() {
      cancelAnimationFrame(id)
      last = -Infinity
      draw(performance.now())
    }
    void document.fonts.load('510 58px Inter').then(reset)
    motion.addEventListener('change', reset)
    document.addEventListener('visibilitychange', reset)
    return () => {
      alive = false
      cancelAnimationFrame(id)
      motion.removeEventListener('change', reset)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [year])
  return (
    <canvas
      aria-hidden="true"
      className="keys"
      ref={ref}
      width={keyWidth * 2}
      height={keyHeight * 2}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect(),
          x = ((e.clientX - r.left) * keyWidth) / r.width,
          y = ((e.clientY - r.top) * keyHeight) / r.height
        const i = Math.round((x - keyWidth / 2) / 118) + 2
        hovered.current = Math.abs(y - (218 - i * 21.24)) < 65 ? i : -1
      }}
      onPointerLeave={() => (hovered.current = -1)}
    />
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
        <Brand onClick={() => change(currentYear)} />
        <nav>
          <button className="help" aria-label="How it works" onClick={() => open('help')}>
            <CircleHelp size={19} />
            <span>How it works</span>
          </button>
          <YearSelect year={year} change={change} />
        </nav>
      </header>
      <main className="hero">
        <Keys year={year} />
        <h1>Your year in Codex</h1>
        <p>Your sessions stay on this device.</p>
        <div className="ctas">
          <button className="primary" onClick={() => open('start')}>
            <FolderOpen size={18} strokeWidth={1.8} />
            Open sessions
          </button>
          <button className="secondary" onClick={play}>
            View example
          </button>
        </div>
      </main>
      <footer className="shell">
        <span>Independent project. Unaffiliated with OpenAI.</span>
        <button onClick={() => open('privacy')}>Privacy</button>
      </footer>
    </div>
  )
}
