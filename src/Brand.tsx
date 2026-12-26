import mark from '../public/mark.svg?url'

export function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button className="brand" onClick={onClick} aria-label="Codex Wrapped home">
      <img width="27" height="27" alt="" src={mark} />
      Codex Wrapped
    </button>
  )
}
