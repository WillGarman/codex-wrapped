import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Reveal, type Quiz } from './Timeline'
import type { PromptRank } from './report'
import './top-prompts.css'

const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

type Props = {
  rows: PromptRank[]
  excerpts?: string[]
  question?: string
  demo: boolean
  quiz: Quiz
}

export function TopPrompts({ rows, excerpts, demo, quiz, question }: Props) {
  const { asking, guess, answer } = quiz
  const [visible, setVisible] = useState(demo)
  const list = useRef<HTMLOListElement>(null)
  const previous = useRef(new Map<string, number>())
  const byDate = useMemo(
    () =>
      rows
        .map((_, i) => i)
        .sort(
          (a, b) =>
            rows[a].day.localeCompare(rows[b].day) ||
            rows[a].model.localeCompare(rows[b].model) ||
            (excerpts?.[a] ?? '').localeCompare(excerpts?.[b] ?? ''),
        ),
    [rows, excerpts],
  )
  const order = asking ? byDate : rows.map((_, i) => i)
  const selected = guess == null ? null : Number(guess)
  const rankOf = (i: number) => rows.findIndex((row) => row.tokens === rows[i].tokens) + 1
  const pickedRank = selected === null ? null : rankOf(selected)
  const best = rows[0].tokens

  function pick(id: string | null) {
    if (!asking) return
    for (const row of list.current!.children)
      previous.current.set(row.id, row.getBoundingClientRect().top)
    answer(id)
  }
  useEffect(() => {
    if (!asking) return
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey || e.repeat) return
      const index = ['a', 'b', 'c'].indexOf(e.key.toLowerCase())
      if (index >= 0 && index < order.length) pick(String(order[index]))
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  useLayoutEffect(() => {
    if (asking || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const elements = Array.from(list.current!.children)
    const positions = elements.map((row) => row.getBoundingClientRect().top)
    const motions = elements.map((row, i) => {
      const before = previous.current.get(row.id)
      if (before === undefined) return
      const y = before - positions[i]
      if (Math.abs(y) < 1) return
      return row.animate(
        [
          { transform: 'translateY(' + y + 'px)' },
          {
            transform: 'translate(' + (y > 0 ? -12 : 12) + 'px,' + 0.55 * y + 'px)',
            opacity: y < 0 ? 0.58 : 1,
            offset: 0.42,
          },
          { transform: 'none' },
        ],
        { duration: 650, easing: 'cubic-bezier(.24,.7,.2,1)' },
      )
    })
    previous.current.clear()
    return () => motions.forEach((animation) => animation?.cancel())
  }, [asking])

  return (
    <article className={'chapter promptChapter' + (asking ? ' question' : '')}>
      <div className="chapterTitle" aria-live="polite" aria-atomic="true">
        <div key={String(asking)}>
          <h2>
            {asking
              ? question
              : rows.length === 1
                ? 'Your top prompt'
                : 'Your top ' + rows.length + ' prompts'}
          </h2>
          {!asking && <p>Main agent tokens per turn, including cached input</p>}
        </div>
      </div>
      <ol className={'promptList' + (asking ? '' : ' ranked')} ref={list}>
        {order.map((i, slot) => {
          const row = rows[i]
          const when = date.format(new Date(row.day + 'T12:00Z'))
          const text = visible && excerpts?.[i]
          const rank = rankOf(i)
          const letter = 'ABC'[slot]
          const label = text || when + ' · ' + (row.model === 'Other' ? 'Codex' : row.model)
          const contents = (
            <>
              <span className="promptKey" aria-hidden="true">
                {asking ? letter : rank}
              </span>
              <span className="promptLine">
                <span className="snippet" dir="auto">
                  {label}
                </span>
                {asking ? (
                  <span className="promptDate">{text ? when : ''}</span>
                ) : (
                  <span className="promptAmount">
                    {row.tokens.toLocaleString('en-US')}{' '}
                    <span>{row.tokens === 1 ? 'token' : 'tokens'}</span>
                  </span>
                )}
                {!asking && (
                  <span className="promptTrack" aria-hidden="true">
                    <i
                      style={{
                        width: (100 * row.tokens) / best + '%',
                        animationDelay: 200 + slot * 115 + 'ms',
                      }}
                    />
                  </span>
                )}
              </span>
            </>
          )
          return (
            <li id={'prompt-' + i} key={i} className={!asking && rank === 1 ? 'highest' : ''}>
              {asking ? (
                <button
                  className="promptRow"
                  aria-keyshortcuts={letter}
                  aria-label={letter + '. ' + label + (text ? ', ' + when : '')}
                  onClick={() => pick(String(i))}
                >
                  {contents}
                </button>
              ) : (
                <div className="promptRow" aria-label={'Rank ' + rank}>
                  {contents}
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <div className="promptTools">
        {!demo && excerpts?.some(Boolean) && (
          <button className="reveal" aria-pressed={visible} onClick={() => setVisible((v) => !v)}>
            {visible ? <EyeOff size={15} /> : <Eye size={15} />}{' '}
            {visible ? 'Hide prompt text' : 'Show prompt text'}
          </button>
        )}
        {asking ? (
          <Reveal answer={pick} />
        ) : pickedRank !== null ? (
          <span className="verdict" role="status">
            {pickedRank === 1 ? 'You got it' : 'Your pick ranked #' + pickedRank}
          </span>
        ) : !excerpts ? (
          <span className="verdict">Open a sessions folder to see prompt text.</span>
        ) : null}
      </div>
    </article>
  )
}
