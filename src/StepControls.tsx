import { ArrowLeft, ArrowRight, Share } from 'lucide-react'

type Props = {
  labels: readonly string[]
  index: number
  select: (index: number) => void
  next: () => void
  action?: 'Next' | 'Show answer' | 'Share'
}

export function StepControls({ labels, index, select, next, action = 'Next' }: Props) {
  return (
    <div className="stepControls">
      <button
        className="secondary previous"
        aria-label="Back"
        disabled={index === 0}
        onClick={() => select(index - 1)}
      >
        <ArrowLeft size={17} /> <span>Back</span>
      </button>
      <div className="segments">
        {labels.map((label, i) => (
          <button
            key={label}
            aria-label={'Go to ' + label}
            title={label}
            aria-current={i === index ? 'step' : undefined}
            onClick={() => select(i)}
          >
            <span className={i < index ? 'visited' : undefined} />
          </button>
        ))}
      </div>
      <button
        className="primary advance"
        onClick={next}
        aria-label={action === 'Share' ? 'Share summary' : action}
      >
        {action}
        {action === 'Share' ? (
          <Share size={16} />
        ) : action === 'Show answer' ? null : (
          <ArrowRight size={17} />
        )}
      </button>
    </div>
  )
}
