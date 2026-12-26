import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, LockKeyhole, Pause, Play } from 'lucide-react'
import { GuideArt } from './GuideArt'
import type { ModalName } from './Landing'
import './guide.css'

const steps = [
  {
    title: 'Your files stay local',
    text: 'Choose your Codex sessions folder. Your browser reads the files without uploading them or saving a copy.',
  },
  {
    title: 'Just for this tab',
    text: 'Your browser builds the charts in memory. Reload the page or close the tab to clear your recap.',
  },
  {
    title: 'Share just the stats',
    text: 'Images save locally. Links let apps preview your card’s totals. Your prompt text and file paths stay private.',
  },
]

export function HowItWorks({ open }: { open: (name: ModalName) => void }) {
  const [index, setIndex] = useState(0)
  const [visible, setVisible] = useState(false)
  const [paused, setPaused] = useState(false)
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    let inView = false
    const update = () => setVisible(inView && !document.hidden)
    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = entry.intersectionRatio >= 0.35
        update()
      },
      { threshold: 0.35 },
    )
    observer.observe(section.current!)
    document.addEventListener('visibilitychange', update)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return (
    <section
      id="how-it-works"
      className="guide"
      ref={section}
      tabIndex={-1}
      aria-label="How it works"
      data-paused={!visible || paused ? '' : undefined}
      data-away={!visible ? '' : undefined}
    >
      <div className="guideBody">
        <div className="guideCopy">
          <div className="guideText" aria-live={paused ? 'polite' : 'off'}>
            <div key={index}>
              <h2>{steps[index].title}</h2>
              <p>{steps[index].text}</p>
            </div>
          </div>
          <div className="guideSteps">
            {steps.map((step, i) => (
              <button
                key={step.title}
                aria-label={step.title}
                aria-current={i === index ? 'step' : undefined}
                onClick={() => setIndex(i)}
              >
                <span>
                  {i === index && <i onAnimationEnd={() => setIndex((i + 1) % steps.length)} />}
                </span>
              </button>
            ))}
            <button
              className="guidePause"
              aria-label={paused ? 'Resume explanation' : 'Pause explanation'}
              onClick={() => setPaused(!paused)}
            >
              {paused ? (
                <Play size={14} fill="currentColor" />
              ) : (
                <Pause size={14} fill="currentColor" />
              )}
            </button>
          </div>
        </div>
        <div className="guideVisual" aria-hidden="true">
          <GuideArt step={index} />
        </div>
      </div>
      <footer className="shell">
        <button onClick={() => open('help')}>FAQ</button>
        <button onClick={() => open('privacy')}>
          <LockKeyhole size={14} strokeWidth={1.75} /> Privacy
        </button>
        <a
          href="https://github.com/WillGarman/codex-wrapped"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub <ArrowUpRight size={14} />
        </a>
      </footer>
    </section>
  )
}
