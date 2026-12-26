import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { formats, layouts, paint, palettes, sizes } from './artwork'
import type { Card } from './links'

function describe(card: Card) {
  return card.style === 4 && card.swarm
    ? [
        card.swarm.spawned + ' subagents spawned',
        (card.swarm.maxInSession ?? 'unknown') + ' most in one session',
        (card.swarm.peakParallel ?? 'unknown') + ' most at once',
        (card.swarm.mainTokens ?? 'unrecorded') + ' main agent tokens',
        (card.swarm.subagentTokens ?? 'unrecorded') + ' subagent tokens',
        ...(card.swarm.otherTokens === null ? [] : [card.swarm.otherTokens + ' other tokens']),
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

// Paint over the last frame so a second color can interrupt a sweep without a flash.
// The PNG is always encoded from the finished artwork, never from this animation.
function sweep(canvas: HTMLCanvasElement, art: HTMLCanvasElement, color: number) {
  const pen = canvas.getContext('2d')!
  const { width: w, height: h } = art
  const start = performance.now()
  const origin = 0.15 + (0.7 * color) / (palettes.length - 1)
  let frame: number
  function draw(now: number) {
    const t = Math.min(1, Math.max(0, (now - start) / 560))
    if (t === 1) {
      pen.drawImage(art, 0, 0)
      return
    }
    const p = 1 - (1 - t) ** 2
    const y = h * (1 - p) - h * 0.26 * p
    const lift = h * 0.075 * Math.sin(t * Math.PI)
    const x = w * (origin + (0.5 - origin) * p)
    pen.save()
    pen.beginPath()
    pen.moveTo(0, h)
    pen.lineTo(0, y + h * 0.26 * origin)
    pen.bezierCurveTo(0.36 * x, y + lift, 0.52 * x, y - lift, x, y)
    pen.bezierCurveTo(
      x + (w - x) * 0.46,
      y + lift,
      w * 0.93,
      y - lift,
      w,
      y + h * 0.26 * (1 - origin),
    )
    pen.lineTo(w, h)
    pen.closePath()
    pen.clip()
    pen.drawImage(art, 0, 0)
    pen.restore()
    frame = requestAnimationFrame(draw)
  }
  frame = requestAnimationFrame(draw)
  return () => cancelAnimationFrame(frame)
}

type Props = {
  card: Card
  count: number
  select: (index: number) => void
  ready: (image: Blob | null) => void
}

function Artwork({ card, active, ready }: Pick<Props, 'card' | 'ready'> & { active: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const previous = useRef<Card | null>(null)
  useEffect(() => {
    let alive = true
    let stop: (() => void) | undefined
    const art = document.createElement('canvas')
    void paint(art, card, active ? 1 : 0.35)
      .then(() => {
        if (!alive) return
        const c = ref.current!
        const old = previous.current
        previous.current = card
        if (
          old &&
          old.color !== card.color &&
          old.format === card.format &&
          c.width === art.width &&
          !matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
          stop = sweep(c, art, card.color)
        } else {
          c.width = art.width
          c.height = art.height
          c.getContext('2d')!.drawImage(art, 0, 0)
        }
        if (active)
          art.toBlob((blob) => {
            if (alive) ready(blob)
          }, 'image/png')
      })
      .catch(() => {
        if (alive && active) ready(null)
      })
    return () => {
      alive = false
      stop?.()
    }
  }, [card, active, ready])
  return <canvas role="img" ref={ref} aria-label={active ? describe(card) : undefined} />
}

export function CardDeck({ card, count, select, ready }: Props) {
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [w, h] = sizes[card.format]
  const index = (offset: number) => (card.style + offset + count) % count
  const previews = useMemo(
    () =>
      (count ? [-1, 0, 1] : [0]).map((offset) => ({
        offset,
        image: offset && 'prompts' in card ? { ...card, style: index(offset) } : card,
      })),
    [card, count],
  )
  return (
    <div
      className="deckViewport"
      onTouchStart={(event) => {
        const first = event.touches[0]
        touch.current = event.touches.length === 1 ? { x: first.clientX, y: first.clientY } : null
      }}
      onTouchCancel={() => {
        touch.current = null
      }}
      onTouchEnd={(event) => {
        const start = touch.current
        touch.current = null
        if (!start || !count) return
        const { clientX, clientY } = event.changedTouches[0]
        const dx = clientX - start.x
        if (Math.abs(dx) > 36 && Math.abs(dx) > 1.5 * Math.abs(clientY - start.y)) {
          select(index(dx < 0 ? 1 : -1))
        }
      }}
    >
      <div
        className={'deck fmt-' + formats[card.format].toLowerCase()}
        style={{ '--ratio': w / h } as CSSProperties}
      >
        {previews.map(({ offset, image }) => {
          const { style } = image
          return (
            <div
              key={style}
              className={'print ' + (offset < 0 ? 'before' : offset ? 'after' : 'current')}
              aria-hidden={offset !== 0}
            >
              <Artwork card={image} active={!offset} ready={ready} />
              {offset !== 0 && (
                <button tabIndex={-1} aria-label={layouts[style]} onClick={() => select(style)} />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
