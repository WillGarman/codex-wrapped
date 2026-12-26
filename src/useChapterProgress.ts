import { useLayoutEffect, useRef } from 'react'
import type { Chapter, StoryLine } from './storyLines'

// The calendar and runtime charts draw their own frames. The other charts
// expose their timing through the browser, including staggered start delays.
function remainingTime(stage: HTMLElement, now: number) {
  const chart = stage.querySelector<HTMLElement>('[data-motion-end]')
  let remaining = Math.max(0, Number(chart?.dataset.motionEnd ?? 0) - now)
  for (const animation of stage.getAnimations({ subtree: true })) {
    const end = animation.effect?.getComputedTiming().endTime
    // Decorative loops (the moving dots on agent paths) never end.
    if (typeof end === 'number' && Number.isFinite(end))
      remaining = Math.max(remaining, end - Number(animation.currentTime))
  }
  return remaining
}

// Reserve more of the segment for long reveals. A quiz stops at the same
// point whether the reader lets the introduction play or taps through it.
function phaseEnd(chapter: Chapter, cue: StoryLine | undefined, asking: boolean) {
  if (asking) return cue ? 0.5 : 0.7
  if (!cue) return 1
  if (chapter === 'Runtime') return 1 / 3
  if (chapter === 'Prompts' || chapter === 'Streak') return 0.5
  return 0.75
}

export function useChapterProgress(chapter: Chapter, cue: StoryLine | undefined, asking: boolean) {
  const stage = useRef<HTMLDivElement>(null)
  const fill = useRef<HTMLElement>(null)
  const previous = useRef({ chapter, amount: 0 })

  useLayoutEffect(() => {
    const bar = fill.current!
    const position = previous.current
    const from = position.chapter === chapter ? position.amount : 0
    position.chapter = chapter
    const to = phaseEnd(chapter, cue, asking)
    const start = performance.now()
    const duration = cue?.duration ?? remainingTime(stage.current!, start)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    function draw(now: number) {
      const t = motion.matches || !duration ? 1 : Math.min(1, Math.max(0, now - start) / duration)
      position.amount = from + (to - from) * t
      bar.style.transform = 'scaleX(' + position.amount + ')'
      if (t < 1) frame = requestAnimationFrame(draw)
    }
    draw(start)
    return () => cancelAnimationFrame(frame)
  }, [chapter, cue, asking])

  return { stage, fill }
}
