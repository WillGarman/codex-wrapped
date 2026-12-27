import { useLayoutEffect, useState } from 'react'
import { Story, type StoryPosition } from './Story'
import { Share, type CardAction } from './Share'
import { derive, type Summary } from './report'
import type { Card } from './links'
import type { PreviewChapter } from './Landing'

export type Recap = {
  data: Summary
  demo: boolean
  excerpts?: string[]
  startAt?: PreviewChapter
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

// The website and the standalone file use the same story and share editor.
export function Viewer({
  recap,
  home,
  create,
  onShareAction,
}: {
  recap: Recap
  home: () => void
  create: () => void
  onShareAction?: (action: 'share_shortcut' | CardAction) => void
}) {
  const [startAt, setStartAt] = useState(recap.startAt)
  const [editor, setEditor] = useState<{
    position: StoryPosition
    card: Card
    open: boolean
  } | null>(null)
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
    document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true })
  }, [editor?.open])

  if (editor?.open)
    return (
      <Share
        initial={editor.card}
        onAction={onShareAction}
        stepCount={editor.position.total}
        home={home}
        back={(card) => setEditor({ ...editor, card, open: false })}
        replay={() => {
          setStartAt(undefined)
          setEditor(null)
        }}
        create={create}
      />
    )
  return (
    <Story
      s={recap.data}
      excerpts={recap.excerpts}
      isDemo={recap.demo}
      startAt={startAt}
      close={home}
      position={editor?.position}
      share={(position, from) => {
        if (from === 'shortcut') onShareAction?.('share_shortcut')
        const card =
          editor?.position.chapter === position.chapter
            ? editor.card
            : cardFor(recap, position.chapter === 'Agents')
        setEditor({ position, card, open: true })
      }}
    />
  )
}
