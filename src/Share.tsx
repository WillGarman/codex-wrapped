import { useEffect, useState } from 'react'
import {
  Check,
  Download,
  Link2,
  RotateCcw,
  Share as ShareIcon,
  X,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react'
import { type Card, encodeCard } from './links'
import { formats, layouts, palettes, sizes } from './artwork'
import { Brand } from './Brand'
import { CardDeck } from './CardDeck'
import { Progress } from './Story'
import './share.css'

export type CardAction = 'share_clicked' | 'link_copied'
type Props = {
  initial: Card
  stepCount?: number
  home: () => void
  back: (card: Card) => void
  replay: () => void
  create: () => void
  onAction?: (action: CardAction) => void
}
export function Share({ initial, stepCount, home, back, replay, create, onAction }: Props) {
  const [card, setCard] = useState(initial)
  const [png, setPng] = useState<Blob | null>()
  const [note, setNote] = useState('')
  const [fallback, setFallback] = useState('')
  const origin = location.protocol === 'file:' ? 'https://codexwrapped.com' : location.origin
  const url = origin + encodeCard(card)
  const filename = 'codex-wrapped-' + card.year + '.png'
  const visitor = !stepCount
  const available = layouts.slice(0, card.swarm ? layouts.length : 4)

  function patch(field: 'style' | 'format' | 'color', value: number) {
    if (visitor || !('prompts' in card) || card[field] === value) return
    setPng(undefined)
    setNote('')
    setFallback('')
    setCard({ ...card, [field]: value })
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') back(card)
      if (e.altKey || e.metaKey || e.ctrlKey || e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const dir = e.key === 'ArrowLeft' ? -1 : 1
        patch('style', (card.style + available.length + dir) % available.length)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => setNote(''), 2600)
    return () => clearTimeout(id)
  }, [note])
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      setFallback(url)
      return
    }
    setNote('Link copied')
    onAction?.('link_copied')
  }
  function download() {
    if (!png) return
    const a = document.createElement('a')
    const href = URL.createObjectURL(png)
    a.href = href
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(href), 30000)
  }
  async function share() {
    onAction?.('share_clicked')
    if (!navigator.share) return copy()
    const title = 'Codex Wrapped ' + card.year
    try {
      const files = png && [new File([png], filename, { type: 'image/png' })]
      if (files && navigator.canShare?.({ files })) await navigator.share({ files, title })
      else await navigator.share({ url, title })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNote('Try Copy link or Save image.')
    }
  }

  return (
    <div className={visitor ? 'sharing visitor' : 'sharing'}>
      {stepCount && (
        <div className="segments shell">
          <Progress chapter="Share" step={stepCount} total={stepCount} />
        </div>
      )}
      <header className="topbar shell">
        {visitor ? (
          <>
            <Brand onClick={home} />
            <button className="round" aria-label="Close share card" onClick={home}>
              <X size={19} />
            </button>
          </>
        ) : (
          <>
            <button className="backToStory" aria-label="Back to recap" onClick={() => back(card)}>
              <ArrowLeft size={17} /> Back
            </button>
            <div className="formatChoice" role="group" aria-label="Format">
              {formats.map((name, i) => (
                <button
                  key={name}
                  aria-pressed={card.format === i}
                  onClick={() => patch('format', i)}
                >
                  <i style={{ aspectRatio: String(sizes[i][0] / sizes[i][1]) }} />
                  {name}
                </button>
              ))}
            </div>
          </>
        )}
      </header>
      <main className="editor shell" tabIndex={-1} aria-label="Share card">
        <CardDeck
          card={card}
          count={visitor ? 0 : available.length}
          select={(style) => patch('style', style)}
          ready={setPng}
        />
        <div className="options">
          <h2>{visitor ? 'A year in Codex' : 'Share your recap'}</h2>
          {visitor ? (
            <>
              <p>Your comparison stays private.</p>
              <button className="primary" onClick={create}>
                Compare my year <ArrowRight size={19} />
              </button>
            </>
          ) : (
            <>
              <div className="layoutChoice" role="group" aria-label="Layout">
                {available.map((name, i) => (
                  <button
                    key={name}
                    aria-label={name}
                    aria-pressed={card.style === i}
                    onClick={() => patch('style', i)}
                  >
                    <span>{name}</span>
                  </button>
                ))}
              </div>
              <div className="layoutName" aria-live="polite">
                {layouts[card.style]}
              </div>
              <div className="colors" role="group" aria-label="Color">
                {palettes.map(([name, c, fg], i) => (
                  <button
                    key={name}
                    aria-label={name}
                    aria-pressed={card.color === i}
                    onClick={() => patch('color', i)}
                  >
                    <span style={{ background: c, color: fg }}>
                      {card.color === i && <Check size={17} strokeWidth={3} />}
                    </span>
                  </button>
                ))}
              </div>
              <div className="actions" aria-busy={png === undefined}>
                <button className="primary" onClick={share} disabled={png === undefined}>
                  <ShareIcon size={17} /> Share
                </button>
                <button className="secondary" onClick={download} disabled={!png}>
                  <Download size={17} />
                  Save image
                </button>
              </div>
              <div className="lastRow">
                <button onClick={replay}>
                  <RotateCcw size={15} /> Replay
                </button>
                <button onClick={copy}>
                  {note === 'Link copied' ? <Check size={15} /> : <Link2 size={15} />}Copy link
                </button>
                {card.demo && (
                  <button onClick={create}>
                    See my Wrapped <ArrowRight size={15} />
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
              <div role="status" className="shareNotice">
                {note}
              </div>
            </>
          )}
          {png === null && <p role="alert">The image didn’t load. Reload the page to try again.</p>}
        </div>
      </main>
    </div>
  )
}
