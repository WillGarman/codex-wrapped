import { useEffect, useRef, useState } from 'react'
import { Check, Download, Link2, RotateCcw, Share2, X, ArrowRight } from 'lucide-react'
import { type Card, encodeCard } from './links'
import { formats, layouts, paint, palettes, sizes } from './artwork'
import { Brand } from './Landing'
import './share.css'
type Props = {
  initial: Card
  visitor: boolean
  home: () => void
  replay: () => void
  create: () => void
}
export function Share({ initial, visitor, home, replay, create }: Props) {
  const [card, setCard] = useState(initial)
  const [ready, setReady] = useState(false),
    [error, setError] = useState(false)
  const [note, setNote] = useState('')
  const [fallback, setFallback] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const url = window.location.origin + '/' + encodeCard(card)
  const size = sizes[card.format]
  const filename = 'codex-wrapped-' + card.year + '.png'
  const patch = (v: Partial<Pick<Card, 'style' | 'color' | 'format'>>) => {
    if (!('prompts' in card)) return
    const preview = canvas.current?.getBoundingClientRect()
    if (preview && preview.bottom < 80)
      canvas.current?.scrollIntoView({
        block: 'start',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
      })
    setReady(false)
    setNote('')
    setFallback('')
    setCard({ ...card, ...v })
  }
  useEffect(() => {
    let alive = true
    const work = document.createElement('canvas')
    void paint(work, card)
      .then(() => {
        if (!alive || !canvas.current) return
        const c = canvas.current
        c.width = work.width
        c.height = work.height
        c.getContext('2d')!.drawImage(work, 0, 0)
        setReady(true)
      })
      .catch(() => {
        if (alive) setError(true)
      })
    return () => {
      alive = false
    }
  }, [card])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') home()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => setNote(''), 3200)
    return () => clearTimeout(id)
  }, [note])
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setNote('Link copied')
    } catch {
      setFallback(url)
    }
  }
  function download() {
    const a = document.createElement('a')
    a.href = canvas.current!.toDataURL('image/png')
    a.download = filename
    a.click()
    setNote('PNG ready')
  }
  async function share() {
    try {
      const blob = await new Promise<Blob | null>((done) =>
        canvas.current!.toBlob(done, 'image/png'),
      )
      if (blob) {
        const files = [new File([blob], filename, { type: 'image/png' })]
        if (navigator.canShare?.({ files })) {
          await navigator.share({ files, title: 'Codex Wrapped ' + card.year })
          return
        }
      }
      await navigator.share({ title: 'Codex Wrapped ' + card.year, url })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNote('Try Copy link or Download PNG.')
    }
  }
  return (
    <div className="sharing">
      <header className="topbar shell">
        <Brand onClick={home} />
        <button className="round" aria-label="Close share card" onClick={home}>
          <X size={19} />
        </button>
      </header>
      <main className="editor shell" tabIndex={-1} aria-label="Share card">
        <div className={'canvasHolder fmt-' + formats[card.format].toLowerCase()}>
          {error ? (
            <p role="alert">The image didn’t load. Reload the page to try again.</p>
          ) : (
            <canvas
              ref={canvas}
              aria-label={
                card.style === 4 && card.swarm
                  ? [
                      card.swarm.spawned + ' subagents spawned',
                      (card.swarm.maxInSession ?? 'unknown') + ' most in one session',
                      (card.swarm.peakParallel ?? 'unknown') + ' most at once',
                      (card.swarm.mainTokens ?? 'unrecorded') + ' main agent tokens',
                      (card.swarm.subagentTokens ?? 'unrecorded') + ' subagent tokens',
                      ...(card.swarm.otherTokens === null
                        ? []
                        : [card.swarm.otherTokens + ' other tokens']),
                    ].join(', ')
                  : 'prompts' in card
                    ? card.prompts +
                      ' prompts, ' +
                      card.sessions +
                      ' sessions, ' +
                      card.activeDays +
                      ' active days, ' +
                      card.streak +
                      ' day streak, ' +
                      card.agents +
                      ' agent calls, ' +
                      card.tools +
                      ' tool calls, ' +
                      (card.tokens ?? 'unrecorded') +
                      ' tokens'
                    : undefined
              }
              role="img"
              style={{ aspectRatio: size[0] + '/' + size[1] }}
            />
          )}
        </div>
        <div className="options">
          <h2>{visitor ? 'A year in Codex' : 'Share your recap'}</h2>
          {visitor ? (
            <>
              <p>
                See how your year compares. Open your local activity for a side-by-side look. Only
                you can see the comparison.
              </p>
              <button className="primary" onClick={create}>
                Open sessions <ArrowRight size={19} />
              </button>
            </>
          ) : (
            <>
              <div className="field">
                <h3>Layout</h3>
                <div className="choice">
                  {layouts.slice(0, card.swarm ? layouts.length : 4).map((name, i) => (
                    <button
                      key={name}
                      aria-pressed={card.style === i}
                      onClick={() => patch({ style: i })}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <h3>Color</h3>
                <div className="choices">
                  {palettes.map(([name, c, fg], i) => (
                    <button
                      key={name}
                      aria-label={name}
                      style={{ background: c, color: fg }}
                      aria-pressed={card.color === i}
                      onClick={() => patch({ color: i })}
                    >
                      {card.color === i && <Check size={17} strokeWidth={3} />}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <h3>Format</h3>
                <div className="choice">
                  {formats.map((name, i) => (
                    <button
                      key={name}
                      aria-pressed={card.format === i}
                      onClick={() => patch({ format: i })}
                    >
                      <i style={{ aspectRatio: String(sizes[i][0] / sizes[i][1]) }} />
                      {name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="actions">
                <button className="primary" onClick={download} disabled={!ready}>
                  <Download size={18} />
                  Download PNG
                </button>
                <button className="outline" onClick={copy}>
                  {note === 'Link copied' ? <Check size={17} /> : <Link2 size={17} />}Copy link
                </button>
                {typeof navigator.share === 'function' && (
                  <button className="round" aria-label="Share" onClick={share} disabled={!ready}>
                    <Share2 size={18} />
                  </button>
                )}
              </div>
              {fallback && (
                <input
                  className="fallback"
                  readOnly
                  aria-label="Card link"
                  value={fallback}
                  onFocus={(e) => e.currentTarget.select()}
                  autoFocus
                />
              )}
              <p className="privacyNote" role="status">
                {note || 'Anyone with the link can see the exact totals.'}
              </p>
              <div className="lastRow">
                <button onClick={replay}>
                  <RotateCcw size={15} /> Replay
                </button>
                {card.demo && (
                  <button onClick={create}>
                    Open sessions <ArrowRight size={16} />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  )
}
