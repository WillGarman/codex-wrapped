import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { compact } from './report'

export const months = Array.from({ length: 12 }, (_, i) =>
  new Date(2026, i, 1).toLocaleDateString('en-US', { month: 'long' }),
)
export const hour = (h: number) => (h % 12 || 12) + (h % 24 >= 12 ? ' PM' : ' AM')
export type Quiz = {
  asking: boolean
  guess?: string | null
  answer: (choice: string | null) => void
}

export function Reveal({ answer }: Pick<Quiz, 'answer'>) {
  return (
    <button className="reveal" onClick={() => answer(null)}>
      Show answer <ArrowRight size={15} />
    </button>
  )
}

function height(n: number, peak: number) {
  return n ? Math.max(1, (100 * n) / peak) : 0
}

export function Timeline({
  values,
  clock = false,
  tokens = false,
  quiz,
}: {
  values: number[]
  clock?: boolean
  tokens?: boolean
  quiz: Quiz
}) {
  const { asking, guess, answer } = quiz
  const [hover, set] = useState<number | null>(null)
  const peak = Math.max(...values)
  const picked = guess ? months.indexOf(guess) : -1
  const winner = picked >= 0 && values[picked] === peak ? picked : values.indexOf(peak)
  const active = hover !== null && hover < values.length ? hover : winner
  const label = (i: number) => (clock ? hour(i) + ' – ' + hour(i + 1) : months[i])
  const summary = (i: number) =>
    label(i) +
    ' · ' +
    (tokens ? compact(values[i]) : values[i].toLocaleString('en-US')) +
    (tokens ? ' token' : ' prompt') +
    (values[i] === 1 ? '' : 's')
  const columns = useRef<HTMLDivElement>(null)
  const prev = useRef<number[] | null>(null)
  const keyBounds = useRef<DOMRect[]>([])

  const pick = (value: string | null) => {
    keyBounds.current = Array.from(columns.current!.querySelectorAll('button'), (b) =>
      b.getBoundingClientRect(),
    )
    answer(value)
  }
  useLayoutEffect(() => {
    set(null)
    const source = prev.current
    prev.current = asking ? null : values
    const keys = keyBounds.current
    keyBounds.current = []
    if (asking || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const animations: Animation[] = []
    // A key lands on its own axis label. The twelve bars then split into
    // pairs when the next chapter switches to twenty-four hours.
    const split = source?.length === 12 && clock
    const join = source?.length === 24 && !clock
    const oldPeak = source ? Math.max(...source) : 0
    const tracks = Array.from(columns.current!.children)
    const targets = tracks.map((track) => track.querySelector('span')!.getBoundingClientRect())
    const baseline = columns.current!.getBoundingClientRect().bottom
    const barWidth = (columns.current!.getBoundingClientRect().width / values.length) * 0.72
    tracks.forEach((track, i) => {
      const axis = track.querySelector('span')!
      const bar = track.querySelector('i')!
      const key = keys[i],
        to = targets[i]
      const delay = source ? i * 16 : Math.abs(i - (picked >= 0 ? picked : winner)) * 32
      const finalHeight = height(values[i], peak) + '%'
      const ease = 'cubic-bezier(.21,.82,.2,1)'
      if (key) {
        const dx = key.left - to.left + (key.width - to.width) / 2,
          dy = key.top - to.top + (key.height - to.height) / 2
        const selected = i === picked
        const stagger = delay * 0.58
        animations.push(
          axis.animate(
            [
              {
                transform: 'translate(' + dx + 'px,' + dy + 'px) scale(1.25)',
                color: selected ? '#fff' : '#1b2738',
              },
              { transform: 'none' },
            ],
            { duration: 480, easing: ease, delay: stagger, fill: 'backwards' },
          ),
        )
        // Fold the key face down to the baseline before lifting it into a bar.
        animations.push(
          bar.animate(
            [
              {
                height: key.height + 'px',
                transform:
                  'translate(' +
                  dx +
                  'px,' +
                  (key.bottom - baseline) +
                  'px) scaleX(' +
                  key.width / barWidth +
                  ')',
                borderRadius: '14px',
                backgroundColor: selected ? '#1474f6' : '#f1f5fa',
                boxShadow: '0 3px 0 #b4c5d9',
                offset: 0,
                easing: ease,
              },
              {
                height: '7px',
                transform: 'none',
                borderRadius: '5px',
                boxShadow: 'none',
                offset: 0.42,
                easing: 'cubic-bezier(.19,.8,.22,1)',
              },
              { height: finalHeight, transform: 'none', offset: 1 },
            ],
            { duration: 1050, delay: stagger, fill: 'backwards' },
          ),
        )
      } else {
        const from = split
          ? source![Math.floor(i / 2)]
          : join
            ? Math.max(source![i * 2], source![i * 2 + 1])
            : 0
        const x = split ? (i % 2 ? -19.44 : 19.44) : 0
        animations.push(
          bar.animate(
            [
              {
                height: height(from, oldPeak) + '%',
                transform: 'translateX(' + x + '%)',
                backgroundColor: from > 0 && from === oldPeak ? '#1474f6' : '#c8defe',
              },
              { height: finalHeight, transform: 'none' },
            ],
            { duration: 730, easing: ease, delay, fill: 'backwards' },
          ),
        )
      }
    })
    return () => animations.forEach((a) => a.cancel())
  }, [asking, values, clock, picked, winner])
  return (
    <div
      className={'timeline' + (asking ? ' guessing' : '') + (clock ? ' clock' : '')}
      onMouseLeave={() => set(null)}
    >
      <div className="columns" ref={columns}>
        {values.map((n, i) => (
          <div
            className={
              asking
                ? ''
                : (i === winner ? 'winner ' : '') +
                  (i === picked ? 'picked ' : '') +
                  (i === active ? 'emphasis' : '')
            }
            key={i}
            onMouseMove={() => {
              if (!asking) set(i)
            }}
            onTouchStart={() => {
              if (!asking) set(i)
            }}
          >
            {asking ? (
              <button
                className="guessKey"
                aria-label={months[i]}
                onClick={() => pick(months[i])}
                style={{ animationDelay: i * 25 + 'ms' }}
              >
                {months[i].slice(0, 3)}
              </button>
            ) : (
              <>
                <i style={{ height: height(n, peak) + '%' }} />
                <span>{clock ? (i % 6 === 0 ? hour(i) : '') : months[i].slice(0, 3)}</span>
              </>
            )}
          </div>
        ))}
      </div>
      {asking ? (
        <Reveal answer={pick} />
      ) : (
        <div
          className="calendarHint"
          title={values[hover === null && picked >= 0 ? picked : active].toLocaleString('en-US')}
        >
          {hover !== null
            ? summary(active)
            : picked < 0
              ? null
              : picked === winner
                ? 'You got it'
                : 'You picked ' + summary(picked)}
        </div>
      )}
    </div>
  )
}
