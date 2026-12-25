import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Check,
  Download,
  FolderOpen,
  LockKeyhole,
  FileJson,
  X,
  ChevronDown,
  Play,
} from 'lucide-react'
import { type Summary, compact, derive } from './report'
import { type ModalName, YearSelect } from './Landing'
import { readFiles } from './read'
import type { Card } from './links'
import './import.css'

type Props = {
  name: ModalName
  opponent: Card | null
  year: number
  change: (v: number) => void
  close: () => void
  open: (n: ModalName) => void
  play: (s?: Summary) => void
  files: File[] | null
}
const how = [
  [
    'Where do I find my sessions?',
    <>
      On a Mac, press <kbd>⇧⌘G</kbd> in the folder picker and enter <code>~/.codex/sessions</code>. On
      Linux, press Ctrl+H to show hidden folders. On Windows, paste{' '}
      <code>%USERPROFILE%\.codex\sessions</code> in the address bar. If you set CODEX_HOME, use the
      sessions folder there.
    </>,
  ],
  [
    'Which activity counts?',
    <>
      We count local prompts in the selected calendar year, using this device’s time zone. Streaks count
      consecutive days with prompts. Projects are distinct working folders. Tool calls and agent launches
      include recorded agent activity. Token totals include cached input where logged.
    </>,
  ],
  [
    'Does this include every Codex chat?',
    <>
      Only the history available in the files you choose. Cloud-only chats, removed logs, or sessions on
      other devices may be missing. The skill also checks archived sessions. Missing model names appear
      as “Other.”
    </>,
  ],
  [
    'Why does the browser say “upload”?',
    <>
      Some browsers use that label whenever a page opens a folder. This site reads the files locally,
      with no analytics or data server. Select only your Codex sessions folder or a year inside it.
    </>,
  ],
  [
    'Can I use my phone?',
    <>
      Yes. Run the skill on your computer and transfer the summary JSON to your phone. Then choose the
      JSON file on this page. The demo and share cards work on mobile too.
    </>,
  ],
  [
    'Is this made by OpenAI?',
    <>Codex Wrapped is a free, independent project. You don’t need to sign in or provide an API key.</>,
  ],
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
function Copy({ value }: { value: string }) {
  const [status, set] = useState('')
  return (
    <button
      aria-label="Copy to clipboard"
      className="copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set('Copied')
        } catch {
          set('Select text to copy')
        }
        setTimeout(() => set(''), 2000)
      }}
    >
      {status ? (
        <>
          <span role="status">{status}</span>
          <Check size={16} />
        </>
      ) : (
        <CopyIcon />
      )}
    </button>
  )
}
function CopyIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <rect x="8" y="8" width="13" height="13" rx="2" />
      <path d="M15 4V3H3v12h1" />
    </svg>
  )
}
function pathForDevice() {
  return /Windows/i.test(navigator.userAgent) ? '%USERPROFILE%\\.codex\\sessions' : '~/.codex/sessions'
}
export function ImportPanel({ name, year, change, open, close, play, files, opponent }: Props) {
  const [method, setMethod] = useState<'folder' | 'skill'>('folder')
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ report: Summary; skipped: number } | null>(null)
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
  const cmd =
    '$codex-wrapped Make my ' + year + ' recap. Use five parallel agents to interpret the summary stats.'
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
        <div className="eyebrow micro">Quick guide</div>
        <h2>How it works</h2>
        <p>
          Choose your local Codex sessions or run the skill. Preview your stats, watch your story, then
          make a card to share.
        </p>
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
          Get my Wrapped <ArrowRight size={18} />
        </button>
      </>
    )
  else if (name === 'privacy')
    body = (
      <>
        <div className="eyebrow micro">Privacy</div>
        <h2>Local by design.</h2>
        <div className="brief">
          <h3>On this site</h3>
          <p>
            Your browser reads the files you pick and calculates totals in memory. No sessions, prompts
            or reports are uploaded. There are no tracking scripts or accounts. The host, Vercel,
            receives normal page requests. Reload to clear an imported recap.
          </p>
          <h3>Using the skill</h3>
          <p>
            The exporter reads local sessions and writes a summary file on your computer. Codex sees the
            summary when it previews your totals. The optional agents see aggregate stats only. Keep your
            original files private.
          </p>
          <h3>When you share</h3>
          <p>
            Anyone with a card link can read the totals and persona on it. The stats are encoded in the
            link after the #, without prompts, paths, account details or daily history. Shared cards are
            self-reported.
          </p>
        </div>
        <button className="primary fill" onClick={close}>
          Got it <Check size={18} />
        </button>
      </>
    )
  else if (progress !== null)
    body = (
      <div className="reading">
        <img alt="" width="98" src="/bot.svg" />
        <h2 tabIndex={-1}>Counting your year</h2>
        <p>Reading your files on this device…</p>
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
    body = (
      <>
        <div className="eyebrow micro">{r.year} · Local preview</div>
        <h2 tabIndex={-1}>{opponent ? 'Head to head' : 'Your year is ready.'}</h2>
        <p>Your stats stay in this browser until you share a card.</p>
        {opponent ? (
          <table className="compare">
            <thead>
              <tr>
                <th></th>
                <th>You · {r.year}</th>
                <th>
                  {opponent.demo ? 'Demo' : 'Shared'} · {opponent.year}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Persona</th>
                <td>{d.persona}</td>
                <td>{opponent.persona}</td>
              </tr>
              {(
                [
                  ['Prompts', r.prompts, opponent.prompts],
                  ['Sessions', r.sessions, opponent.sessions],
                  ['Active days', d.activeDays, opponent.activeDays],
                  ['Best streak', d.streak, opponent.streak],
                  ['Agent calls', r.agents, opponent.agents],
                  ['Tool calls', r.tools, opponent.tools],
                  ['Tokens', r.tokens, opponent.tokens],
                ] as const
              ).map(([key, ours, theirs]) => (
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
              [r.agents, 'Agent calls'],
              [r.tools, 'Tool calls'],
              [r.tokens, 'Tokens'],
              [d.peakHour, 'Peak hour'],
            ].map(([n, label]) => (
              <div key={label} title={typeof n === 'number' ? n.toLocaleString('en-US') : 'Unavailable'}>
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
        <button className="primary fill" onClick={() => play(r)}>
          Play my Wrapped <Play size={17} fill="currentColor" />
        </button>
        <button className="textbtn center" onClick={reset}>
          Choose different files
        </button>
      </>
    )
  } else
    body = (
      <>
        <div className="eyebrow micro">Codex Wrapped</div>
        <div className="panelTitle">
          <h2 tabIndex={-1}>Get your recap</h2>
          <YearSelect
            year={year}
            change={(v) => {
              setError('')
              change(v)
            }}
          />
        </div>
        <p>
          {opponent
            ? 'Choose your local data to compare with the shared ' +
              opponent.year +
              ' card. Your results stay private.'
            : 'Your Codex history lives on your computer. Pick how you’d like to read it.'}
        </p>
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
            <p className="stepdesc">
              Select your <strong>sessions</strong> folder or the {year} folder inside it.
            </p>
            <div className="path">
              <code>{pathForDevice()}</code>
              <Copy value={pathForDevice()} />
            </div>
            <p className="small">
              {/iPhone|Android|iPad/i.test(navigator.userAgent)
                ? 'On a phone, import the summary JSON from the desktop skill instead.'
                : /Windows/i.test(navigator.userAgent)
                  ? 'Paste this path in the folder picker’s address bar.'
                  : /Macintosh/i.test(navigator.userAgent)
                    ? 'In the folder picker, press ⇧⌘G and paste this path.'
                    : 'On Linux, press Ctrl+H to show hidden folders.'}{' '}
              If your browser says “Upload,” the files still stay here.
            </p>
            <button className="primary fill" onClick={() => folder.current?.click()}>
              <FolderOpen size={19} /> Choose sessions folder
            </button>
          </>
        ) : (
          <>
            <ol className="steps">
              <li>
                <a download href="/codex-wrapped.zip">
                  Download the skill <Download size={14} />
                </a>{' '}
                and unzip it. Requires Node.js 20+.
              </li>
              <li>
                Move <code>codex-wrapped</code> into <code>~/.agents/skills/</code> and restart Codex.
              </li>
              <li>Paste this in Codex for a five-agent recap.</li>
            </ol>
            <div className="path prompt">
              <code>{cmd}</code>
              <Copy value={cmd} />
            </div>
            <p className="small">
              The skill gives Codex and its agents aggregate stats. Raw sessions stay local. Drop the
              JSON from Downloads here.
            </p>
          </>
        )}
        {picker}
        <button
          className={'fileBtn ' + (method === 'skill' ? 'primary fill' : '')}
          onClick={() => single.current?.click()}
        >
          <FileJson size={17} />{' '}
          {method === 'skill' ? 'Choose summary JSON' : 'Or import a summary JSON'}
        </button>
        {error && (
          <div className="warning" role="alert">
            {error}
          </div>
        )}
        <div className="panelFoot">
          <LockKeyhole size={13} /> Processed locally{' '}
          <button onClick={() => play()}>
            Try the demo <ArrowRight size={14} />
          </button>
        </div>
      </>
    )
  return (
    <Panel
      label={name === 'start' ? 'Get your recap' : name === 'help' ? 'How it works' : 'Privacy'}
      close={close}
    >
      {body}
    </Panel>
  )
}
