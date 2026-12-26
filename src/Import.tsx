import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Check,
  Copy,
  FolderOpen,
  LockKeyhole,
  FileJson,
  X,
  ChevronDown,
  Play,
} from 'lucide-react'
import { type Summary, compact, derive } from './report'
import { type ModalName, YearSelect } from './Landing'
import { readFiles, type ImportResult } from './read'
import type { Card } from './links'
import './import.css'

type Props = {
  name: ModalName
  opponent: Card | null
  year: number
  change: (v: number) => void
  close: () => void
  open: (n: ModalName) => void
  play: (s?: Summary, excerpts?: string[]) => void
  files: File[] | null
}
const how = [
  [
    'Where do I find my sessions?',
    <>
      On a Mac, press <kbd>⇧⌘G</kbd> in the folder picker and enter <code>~/.codex/sessions</code>.
      On Linux, press Ctrl+H to show hidden folders. On Windows, paste{' '}
      <code>%USERPROFILE%\.codex\sessions</code> in the address bar. If you set CODEX_HOME, use the
      sessions folder there.
    </>,
  ],
  [
    'Which activity counts?',
    <>
      We count prompts from the selected year. A streak is a run of days with at least one prompt.
      Each working folder counts as a project. Tool calls include subagent activity. Token totals
      include cached input when recorded.
    </>,
  ],
  [
    'How are top prompts ranked?',
    <>
      We rank single-prompt turns by main agent tokens, including cached input. Only session folders
      include prompt text.
    </>,
  ],
  [
    'How are subagents counted?',
    <>
      Each confirmed subagent counts once. “Most at once” counts overlapping turns in one session.
      “Other” covers internal or unidentified threads. Older reports may show requests instead of
      confirmed spawns.
    </>,
  ],
  [
    'How are agent hours counted?',
    <>
      Two agents running together for an hour count as two hours. We include waits during a turn and
      skip gaps between turns. One workday is eight hours.
    </>,
  ],
  [
    'Does this include every Codex chat?',
    <>
      Only chats in the files you select. The skill also checks archived sessions. Missing model
      names appear as “Other.”
    </>,
  ],
  [
    'Why does the browser say “upload”?',
    <>That’s the browser’s label for folder access. Your files stay on your device.</>,
  ],
  [
    'Can I use my phone?',
    <>
      Paste the skill prompt into Codex on your computer. You can also import a summary JSON on your
      phone.
    </>,
  ],
  ['Is this made by OpenAI?', <>No. Codex Wrapped is an independent project.</>],
] as const
export function Panel({
  children,
  close,
  label,
}: {
  children: ReactNode
  close: () => void
  label: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      d.close()
      document.body.style.overflow = prev
    }
  }, [])
  return (
    <dialog
      className="panel"
      aria-label={label}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="panelBody">
        <button className="close round" aria-label="Close" onClick={close}>
          <X size={19} />
        </button>
        {children}
      </div>
    </dialog>
  )
}
function CopyBlock({ value, prompt = false }: { value: string; prompt?: boolean }) {
  const text = useRef<HTMLElement>(null)
  const [status, setStatus] = useState('')
  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => setStatus(''), 2500)
    return () => clearTimeout(timer)
  }, [status])
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setStatus('Copied')
    } catch {
      if (!text.current) return
      const range = document.createRange()
      range.selectNodeContents(text.current)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      setStatus('Copy selected text')
    }
  }
  const button = (
    <button
      className={prompt ? 'primary fill' : 'copy'}
      aria-label={prompt ? 'Copy prompt' : 'Copy to clipboard'}
      onClick={copy}
    >
      {status === 'Copied' ? <Check size={17} /> : <Copy size={17} />}
      <span role="status">{status || (prompt ? 'Copy prompt' : '')}</span>
    </button>
  )
  return (
    <>
      <div className={prompt ? 'path prompt' : 'path'}>
        <code ref={text}>{value}</code>
        {!prompt && button}
      </div>
      {prompt && button}
    </>
  )
}
function pathForDevice() {
  return /Windows/i.test(navigator.userAgent)
    ? '%USERPROFILE%\\.codex\\sessions'
    : '~/.codex/sessions'
}
export function ImportPanel({ name, year, change, open, close, play, files, opponent }: Props) {
  const [method, setMethod] = useState<'folder' | 'skill'>('folder')
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)
  const folder = useRef<HTMLInputElement>(null),
    single = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  function reset() {
    abort.current?.abort()
    setResult(null)
    setProgress(null)
    setError('')
  }
  async function start(chosen: File[]) {
    if (!chosen.length) return
    reset()
    const controller = new AbortController()
    abort.current = controller
    setProgress(0)
    try {
      const r = await readFiles(chosen, year, setProgress, controller.signal)
      if (!controller.signal.aborted) {
        setResult(r)
        change(r.report.year)
      }
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error
            ? e.message
            : 'Unable to open that file. Choose a Wrapped summary or Codex session folder.',
        )
    } finally {
      if (!controller.signal.aborted) setProgress(null)
    }
  }
  useEffect(() => {
    if (files) void start(files)
    return () => abort.current?.abort()
  }, [files])
  useEffect(() => {
    if (result || progress === 0 || error)
      document.querySelector<HTMLElement>('.panel h2')?.focus({ preventScroll: true })
  }, [result, progress === 0, error])
  const cmd = opponent
    ? `Export my ${year} Codex Wrapped as a local JSON summary using https://codexwrapped.com/skill.md`
    : `Build my ${year} Codex Wrapped locally using https://codexwrapped.com/skill.md`
  const picker = (
    <>
      <input
        type="file"
        hidden
        ref={folder}
        multiple
        {...{ webkitdirectory: '' }}
        aria-label="Open sessions folder"
        onChange={(e) => {
          void start(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      <input
        hidden
        type="file"
        aria-label="Open summary JSON"
        ref={single}
        accept=".json,.jsonl,.zst"
        onChange={(e) => {
          void start(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
    </>
  )
  let body: ReactNode
  if (name === 'help')
    body = (
      <>
        <h2>How it works</h2>
        <p>Choose your sessions folder or paste a single prompt into Codex.</p>
        <div className="faqs">
          {how.map(([q, a]) => (
            <details name="faq" key={q}>
              <summary>
                {q}
                <ChevronDown size={16} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
        <button className="primary fill" onClick={() => open('start')}>
          Open sessions <ArrowRight size={18} />
        </button>
      </>
    )
  else if (name === 'privacy')
    body = (
      <>
        <h2>Privacy</h2>
        <div className="brief">
          <h3>On this site</h3>
          <p>
            Your files stay on this device. Reload to clear your recap and any prompt excerpts from
            memory.
          </p>
          <h3>Page views</h3>
          <p>
            Vercel Web Analytics counts landing page visits. We exclude URL parameters, shared
            cards, imports, answers and recap activity.
          </p>
          <h3>Using the skill</h3>
          <p>
            The skill saves an offline recap on your computer. Codex sees the output path and
            totals. The file contains aggregate stats and excludes prompt text.
          </p>
          <h3>Sharing</h3>
          <p>
            Anyone with a card link can read its exact totals. When a person or app opens the link,
            Vercel uses those totals to draw the preview. Vercel may log the URL and apps may cache
            the image. We don’t save cards or include prompts, paths or account details.
          </p>
        </div>
        <button className="primary fill" onClick={close}>
          Close
        </button>
      </>
    )
  else if (progress !== null)
    body = (
      <div className="reading">
        <h2 tabIndex={-1}>Reading sessions</h2>
        <p>Your files stay on this device.</p>
        <progress max={100} value={progress} />
        <span className="micro">{Math.round(progress)}%</span>
        <button className="textbtn" onClick={reset}>
          Cancel
        </button>
      </div>
    )
  else if (result) {
    const { report: r, skipped } = result
    const d = derive(r)
    const comparison: [string, number | null, number | null][] = !opponent
      ? []
      : 'prompts' in opponent
        ? [
            ['Prompts', r.prompts, opponent.prompts],
            ['Sessions', r.sessions, opponent.sessions],
            ['Active days', d.activeDays, opponent.activeDays],
            ['Best streak', d.streak, opponent.streak],
            ['Agent calls', r.agents, opponent.agents],
            ['Tool calls', r.tools, opponent.tools],
            ['Tokens', r.tokens, opponent.tokens],
          ]
        : [
            ['Subagents spawned', r.swarm?.spawned ?? null, opponent.swarm.spawned],
            ['Most in one session', r.swarm?.maxInSession ?? null, opponent.swarm.maxInSession],
            ['Most at once', r.swarm?.peakParallel ?? null, opponent.swarm.peakParallel],
            ['Main agent tokens', r.swarm?.mainTokens ?? null, opponent.swarm.mainTokens],
            ['Subagent tokens', r.swarm?.subagentTokens ?? null, opponent.swarm.subagentTokens],
            ['Other tokens', r.swarm?.otherTokens ?? null, opponent.swarm.otherTokens],
          ]
    body = (
      <>
        <h2 tabIndex={-1}>{opponent ? 'Compare activity' : 'Your ' + r.year + ' recap'}</h2>
        {opponent ? (
          <table className="compare">
            <thead>
              <tr>
                <th></th>
                <th>You · {r.year}</th>
                <th>
                  {opponent.demo ? 'Example' : 'Shared'} · {opponent.year}
                </th>
              </tr>
            </thead>
            <tbody>
              {comparison.map(([key, ours, theirs]) => (
                <tr key={key}>
                  <th scope="row">{key}</th>
                  {[ours, theirs].map((n, index) => (
                    <td
                      key={index}
                      className={
                        theirs !== null &&
                        ours !== null &&
                        n !== (index === 0 ? theirs : ours) &&
                        n === Math.max(ours, theirs)
                          ? 'high'
                          : ''
                      }
                    >
                      {n === null ? '—' : n > 999999 ? compact(n) : n.toLocaleString('en-US')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="statGrid">
            {[
              [r.prompts, 'Prompts'],
              [r.sessions, 'Sessions'],
              [r.projects, 'Folders'],
              [d.activeDays, 'Active days'],
              [d.streak, 'Day streak'],
              r.swarm ? [r.swarm.spawned, 'Subagents'] : [r.agents, 'Agent calls'],
              [r.tools, 'Tool calls'],
              [r.tokens, 'Tokens'],
              [d.peakHour, 'Peak hour'],
              ...(r.swarm
                ? [
                    [r.swarm.peakParallel, 'Most at once'],
                    [r.swarm.mainTokens, 'Main tokens'],
                    [r.swarm.subagentTokens, 'Subagent tokens'],
                  ]
                : []),
            ].map(([n, label]) => (
              <div
                key={label}
                title={typeof n === 'number' ? n.toLocaleString('en-US') : 'Unavailable'}
              >
                <b>
                  {typeof n === 'number'
                    ? label === 'Peak hour'
                      ? (n % 12 || 12) + (n < 12 ? 'am' : 'pm')
                      : compact(n)
                    : '—'}
                </b>
                <span>{label}</span>
              </div>
            ))}
          </div>
        )}
        {skipped > 0 && (
          <p className="warning">Some records couldn’t be read. Your totals may be incomplete.</p>
        )}
        <button className="primary fill" onClick={() => play(r, result.excerpts)}>
          View recap <Play size={17} fill="currentColor" />
        </button>
        <button className="textbtn center" onClick={reset}>
          Choose different files
        </button>
      </>
    )
  } else
    body = (
      <>
        <div className="panelTitle">
          <h2 tabIndex={-1}>Open sessions</h2>
          <YearSelect
            year={year}
            change={(v) => {
              setError('')
              change(v)
            }}
          />
        </div>
        {opponent && <p>Compare your activity with the {opponent.year} card.</p>}
        <div className="tabs">
          {(['folder', 'skill'] as const).map((t) => (
            <button
              key={t}
              aria-pressed={method === t}
              onClick={() => {
                setMethod(t)
                setError('')
              }}
            >
              {t === 'folder' ? 'Local folder' : 'Codex skill'}
            </button>
          ))}
        </div>
        {method === 'folder' ? (
          <>
            <CopyBlock value={pathForDevice()} />
            <p className="small">
              {/iPhone|Android|iPad/i.test(navigator.userAgent)
                ? 'On mobile, import a summary or use the Codex skill on your computer.'
                : /Windows/i.test(navigator.userAgent)
                  ? 'Paste this path in the address bar.'
                  : /Macintosh/i.test(navigator.userAgent)
                    ? 'Press ⇧⌘G in the picker and paste this path.'
                    : 'Press Ctrl+H to show hidden folders.'}
            </p>
            <button className="primary fill" onClick={() => folder.current?.click()}>
              <FolderOpen size={19} /> Choose sessions folder
            </button>
          </>
        ) : (
          <>
            <p className="skillHint">
              {opponent
                ? 'Paste this into Codex, then import the JSON here.'
                : 'Paste this into Codex on your computer.'}
            </p>
            <CopyBlock key={cmd} value={cmd} prompt />
          </>
        )}
        {picker}
        {(method === 'folder' || opponent) && (
          <button className="fileBtn" onClick={() => single.current?.click()}>
            <FileJson size={17} /> Import summary JSON
          </button>
        )}
        {error && (
          <div className="warning" role="alert">
            {error}
          </div>
        )}
        <div className="panelFoot">
          <LockKeyhole size={13} /> Files stay local
          <button onClick={() => play()}>
            View example <ArrowRight size={14} />
          </button>
        </div>
      </>
    )
  return (
    <Panel
      label={name === 'start' ? 'Open sessions' : name === 'help' ? 'How it works' : 'Privacy'}
      close={close}
    >
      {body}
    </Panel>
  )
}
