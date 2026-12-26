import { useEffect, useState, useRef, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Analytics } from '@vercel/analytics/react'
import './base.css'
import { Landing, currentYear, type ModalName, type PreviewChapter } from './Landing'
import { ImportPanel } from './Import'
import { Story, type StoryPosition } from './Story'
import { Share } from './Share'
import { demo, derive, type Summary } from './report'
import { decodeCard, sharePrefix, type Card } from './links'

const query = new URLSearchParams(location.search)
const storyMode = query.has('story')
const autoDemo = query.get('story') === 'demo' && location.pathname === '/' && !location.hash

function cardLocation() {
  return location.pathname.startsWith(sharePrefix) ? location.pathname : location.hash
}

type Recap = {
  data: Summary
  demo: boolean
  excerpts?: string[]
  startAt?: PreviewChapter
  position?: StoryPosition
  lastCard?: Card
}
function cardFor({ data, demo }: Recap, showAgents = false): Card {
  const { year, prompts, sessions, tokens, agents, tools } = data
  const { streak, activeDays } = derive(data)
  return {
    year,
    prompts,
    sessions,
    tokens,
    agents,
    tools,
    streak,
    activeDays,
    color: 0,
    swarm: data.swarm,
    style: showAgents && data.swarm ? 4 : 0,
    format: matchMedia('(max-width: 780px) and (min-height: 720px)').matches ? 1 : 0,
    demo,
  }
}
function example(year: number, startAt?: PreviewChapter): Recap {
  return {
    data: demo(year),
    demo: true,
    startAt,
    excerpts: [
      'It still flickers on Safari.',
      'Move the dashboard to Next.js.',
      'Make search work offline.',
    ],
  }
}
function App() {
  const [year, change] = useState(currentYear)
  const [modal, setModal] = useState<ModalName>(null)
  const [recap, setRecap] = useState<Recap | null>(() => (autoDemo ? example(year) : null))
  const [card, setCard] = useState<Card | null>(() => decodeCard(cardLocation()))
  const [opponent, setOpponent] = useState<Card | null>(null)
  const [files, setFiles] = useState<File[] | null>(null)
  const [drag, setDrag] = useState(false)
  const [invalid, setInvalid] = useState(() => cardLocation().startsWith('#card=') && !card)
  const opener = useRef<HTMLElement | null>(null)
  const previousView = useRef('home')
  const view = modal ?? (card ? 'card' : recap ? 'story' : 'home')
  useLayoutEffect(() => {
    const prev = previousView.current
    previousView.current = view
    if (view === prev) return
    if (view === 'home' && prev !== 'home') {
      const target = opener.current?.isConnected
        ? opener.current
        : document.querySelector<HTMLElement>(
            opener.current?.dataset.key !== undefined
              ? '[data-key="' + opener.current.dataset.key + '"]'
              : opener.current?.classList.contains('secondary')
                ? '.ctas .secondary'
                : '.ctas .primary',
          )
      target?.focus({ preventScroll: true })
    } else if (!modal) document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true })
  }, [view, modal])
  function rememberOpener() {
    if (
      view === 'home' &&
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
    )
      opener.current = document.activeElement
  }
  function clearCardLink() {
    if (cardLocation()) {
      history.replaceState(null, '', '/')
      document.title = 'Codex Wrapped — Your year in Codex'
    }
    setInvalid(false)
  }
  function open(n: ModalName) {
    if (n) rememberOpener()
    if (!n) setOpponent(null)
    setDrag(false)
    setFiles(null)
    setModal(n)
  }
  function home() {
    clearCardLink()
    setCard(null)
    setRecap(null)
    open(null)
    window.scrollTo(0, 0)
  }
  function create() {
    home()
    if (card && !recap) {
      setOpponent(card)
      if (card.year >= 2025 && card.year <= currentYear) change(card.year)
    }
    open('start')
  }
  function play(data?: Summary, excerpts?: string[], startAt?: PreviewChapter) {
    rememberOpener()
    open(null)
    clearCardLink()
    setRecap(data ? { data, demo: false, startAt, excerpts } : example(year, startAt))
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    const onHash = () => {
      const c = decodeCard(cardLocation())
      setInvalid(!c && location.hash.startsWith('#card='))
      setCard(c)
      setRecap(null)
      open(null)
    }
    const drop = (e: DragEvent) => {
      e.preventDefault()
      setDrag(false)
      if (!e.dataTransfer?.files.length || recap || card) return
      setModal('start')
      setFiles(Array.from(e.dataTransfer.files))
    }
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault()
        setDrag(true)
      }
    }
    const leave = (e: DragEvent) => {
      if (e.relatedTarget === null) setDrag(false)
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('drop', drop)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    return () => {
      window.removeEventListener('drop', drop)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('hashchange', onHash)
    }
  }, [recap, card])
  if (card)
    return (
      <Share
        key={cardLocation()}
        initial={card}
        stepCount={recap?.position?.total}
        home={home}
        back={(lastCard) => {
          if (!recap) return home()
          setRecap({ ...recap, lastCard })
          setCard(null)
          window.scrollTo(0, 0)
        }}
        replay={() => {
          if (!recap) return
          setRecap({ ...recap, startAt: undefined, position: undefined, lastCard: undefined })
          setCard(null)
          window.scrollTo(0, 0)
        }}
        create={create}
      />
    )
  if (recap)
    return (
      <Story
        s={recap.data}
        excerpts={recap.excerpts}
        isDemo={recap.demo}
        narrated={storyMode}
        startAt={recap.startAt}
        close={home}
        position={recap.position}
        share={(position) => {
          setRecap({ ...recap, position })
          setCard(
            recap.lastCard && recap.position?.chapter === position.chapter
              ? recap.lastCard
              : cardFor(recap, position.chapter === 'Agents'),
          )
          window.scrollTo(0, 0)
        }}
      />
    )
  return (
    <>
      {invalid && (
        <div role="alert" className="warning">
          This card link is incomplete.{' '}
          <button className="textbtn" onClick={clearCardLink}>
            Dismiss
          </button>
        </div>
      )}
      <Landing
        year={year}
        change={change}
        open={open}
        play={(chapter) => play(undefined, undefined, chapter)}
      />
      {modal && (
        <ImportPanel
          name={modal}
          year={year}
          change={change}
          close={() => open(null)}
          open={open}
          play={play}
          files={files}
          opponent={opponent}
        />
      )}
      {drag && !modal && <div className="dropOverlay heavy">Drop your Wrapped JSON</div>}
    </>
  )
}

// Decide once, before a card or recap can navigate back to the landing page.
const landingVisit =
  import.meta.env.PROD &&
  !autoDemo &&
  location.origin === 'https://codexwrapped.com' &&
  location.pathname === '/' &&
  !location.hash

createRoot(document.querySelector('#root')!).render(
  <>
    <App />
    {landingVisit && (
      <Analytics
        route="/"
        path="/"
        viewEndpoint="/_vercel/insights/view"
        beforeSend={({ type }) =>
          type === 'pageview' ? { type, url: location.origin + '/' } : null
        }
      />
    )}
  </>,
)
