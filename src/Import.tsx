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
      We count local prompts in the selected calendar year, using this device’s time zone. Streaks
      count consecutive days with prompts. Projects are distinct working folders. Tool calls include
      subagent activity. Token totals include cached input when recorded.
    </>,
  ],
  [
    'How are top prompts ranked?',
    <>
      We count recorded main agent tokens for turns with one user prompt, including cached input. We
      skip ambiguous turns and separate subagent threads. Open a sessions folder to reveal short
      excerpts on your device. Summary files omit the text.
    </>,
  ],
  [
    'How are subagents counted?',
    <>
      We count each confirmed child thread once. “Most at once” counts overlapping subagent turns
      within one session. The token split uses recorded usage only. Other includes internal or
      unidentified threads. Missing logs can lower the totals. Older reports may show agent calls
      instead, including requests without a recorded result.
    </>,
  ],
  [
    'How are agent hours counted?',
    <>
      We add the recorded time for each agent, including waits during a turn. If two agents run for
      one hour together, that counts as two hours. Gaps between turns are excluded. The workday
      comparison uses eight hours per day. Reports without timing data skip this chapter.
    </>,
  ],
  [
    'Does this include every Codex chat?',
    <>
      Only the history available in the files you choose. Cloud-only chats, removed logs, or
      sessions on other devices may be missing. The skill also checks archived sessions. Missing
      model names appear as “Other.”
    </>,
  ],
  [
    'Why does the browser say “upload”?',
    <>
      Some browsers use that label whenever a page opens a folder. This site reads your files on
      your device. Select only your Codex sessions folder or a year inside it.
    </>,
  ],
  [
    'Can I use my phone?',
    <>
      Yes. Run the skill on your computer and transfer the summary JSON to your phone. Then choose
      the JSON file on this page. The demo and share cards work on mobile too.
    </>,
  ],
  [
    'Is this made by OpenAI?',
    <>
      Codex Wrapped is a free, independent project. You don’t need to sign in or provide an API key.
    </>,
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
  const cmd =
    '$codex-wrapped Make my ' +
    year +
    ' recap. Use five parallel agents to interpret the summary stats.'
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
        <p>
          Open a local sessions folder or a summary from the Codex skill. The browser calculates
          your totals and draws the charts on this device.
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
            Your browser reads the files you pick and calculates totals in memory. No sessions,
            prompts or reports are uploaded. Up to three prompt excerpts stay in memory for the
            optional reveal. Reload to clear the recap.
          </p>
          <h3>Page views</h3>
          <p>
            We use Vercel Web Analytics to count visits to the landing page. We exclude shared cards
            and URL parameters. We don’t track your imports, answers or recap activity.
          </p>
          <h3>Using the skill</h3>
          <p>
            The exporter reads local sessions and writes a summary file on your computer. Codex sees
            the summary when it previews your totals. The optional agents see aggregate stats only.
            Keep your original files private.
          </p>
          <h3>Sharing</h3>
          <p>
            Anyone with a card link can read the totals on it. The stats are encoded in the link
            after the #, without prompts, paths, account details or daily history. Shared cards are
            self-reported.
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
        <p>Only you can see these numbers until you share them.</p>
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
        <p>
          {opponent
            ? 'Choose your local data to compare with the shared ' +
              opponent.year +
              ' card. Your results stay private.'
            : 'Choose a folder or import a summary from the Codex skill.'}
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
            <p className="stepdesc">Select the sessions folder or the {year} folder inside it.</p>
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
                Move <code>codex-wrapped</code> into <code>~/.agents/skills/</code> and restart
                Codex.
              </li>
              <li>Paste this in Codex for a five-agent recap.</li>
            </ol>
            <div className="path prompt">
              <code>{cmd}</code>
              <Copy value={cmd} />
            </div>
            <p className="small">
              The skill gives Codex and its agents aggregate stats. Raw sessions stay local. Drop
              the JSON from Downloads here.
            </p>
          </>
        )}
        {picker}
        <button
          className={'fileBtn ' + (method === 'skill' ? 'primary fill' : '')}
          onClick={() => single.current?.click()}
        >
          <FileJson size={17} />{' '}
          {method === 'skill' ? 'Choose summary JSON' : 'Import summary JSON'}
        </button>
        {error && (
          <div className="warning" role="alert">
            {error}
          </div>
        )}
        <div className="panelFoot">
          <LockKeyhole size={13} /> Processed locally{' '}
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
