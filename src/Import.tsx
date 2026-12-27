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
import { analyticsPreference, setAnalytics, track } from './metrics'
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
      The folder option only reads the files you select. The prompt also includes archived sessions.
      Missing model names appear as “Other.”
    </>,
  ],
  [
    'Why does the browser say “upload”?',
    <>That’s the browser’s label for folder access. Your files stay on your device.</>,
  ],
  [
    'Can I use my phone?',
    <>
      Paste the prompt into Codex on your computer. You can open a saved JSON summary on your phone.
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
function CopyBlock({
  value,
  mode,
  onCopied,
}: {
  value: string
  mode: 'path' | 'prompt' | 'mobilePrompt'
  onCopied?: () => void
}) {
  const prompt = mode !== 'path'
  const mobile = mode === 'mobilePrompt'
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
      onCopied?.()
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
      className={mobile ? 'primary fill' : prompt ? 'secondary copyPrompt' : 'copy'}
      aria-label={prompt ? 'Copy prompt' : 'Copy folder path'}
      onClick={copy}
    >
      {status === 'Copied' ? <Check size={16} /> : <Copy size={16} />}
      <span role="status">{status || (prompt ? 'Copy prompt' : '')}</span>
    </button>
  )
  if (!prompt)
    return (
      <div className="path">
        <code ref={text}>{value}</code>
        {button}
      </div>
    )
  return (
    <div className="prompt">
      <div className="promptHeading">
        <h3>{mobile ? 'Paste into Codex on your computer' : 'Paste into Codex'}</h3>
        {!mobile && button}
      </div>
      <code ref={text}>{value}</code>
      {mobile && button}
    </div>
  )
}
function AnalyticsSettings() {
  const [preference, change] = useState(analyticsPreference)
  return (
    <>
      <h3>Analytics</h3>
      <p>
        Vercel Web Analytics counts landing page views. We use a random browser ID for 30 days to
        count return visits, demo clicks, prompt copies, imports and recap opens. We count Share
        clicks and link copies separately for demos and personal recaps. Analytics exclude links,
        file contents, prompts, paths and recap numbers.
      </p>
      <label className="analyticsChoice">
        <input
          type="checkbox"
          checked={preference === 'on'}
          disabled={preference === 'blocked'}
          onChange={(e) => change(setAnalytics(e.target.checked))}
        />
        {preference === 'blocked'
          ? 'Analytics disabled by your browser'
          : 'Allow analytics on this browser'}
      </label>
    </>
  )
}
function pathForDevice() {
  return /Windows/i.test(navigator.userAgent)
    ? '%USERPROFILE%\\.codex\\sessions'
    : '~/.codex/sessions'
}
export function ImportPanel({ name, year, change, open, close, play, files, opponent }: Props) {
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
  async function start(chosen: File[], fromFolder = false) {
    if (!chosen.length) return
    if (fromFolder && !opponent) track('folder_selected')
    reset()
    const controller = new AbortController()
    abort.current = controller
    setProgress(0)
    try {
      const r = await readFiles(chosen, year, setProgress, controller.signal)
      if (!controller.signal.aborted) {
        if (!opponent)
          track(
            r.source === 'aggregate'
              ? 'summary_loaded'
              : fromFolder
                ? 'folder_ready'
                : 'logs_ready',
          )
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
    if (name === 'start' && !opponent) track('start')
  }, [name, opponent])
  useEffect(() => {
    if (name === 'start')
      document.querySelector<HTMLElement>('.panel h2')?.focus({ preventScroll: true })
  }, [name, result, progress === 0, error])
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
        aria-label="Sessions folder"
        onChange={(e) => {
          void start(Array.from(e.target.files ?? []), true)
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
  const title = opponent ? 'Compare activity' : 'Your Wrapped'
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
          See my Wrapped <ArrowRight size={18} />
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
          <AnalyticsSettings />
          <h3>Using the prompt</h3>
          <p>
            Codex saves an offline recap on your computer. Codex sees the output path and totals.
            The file contains aggregate stats and excludes prompt text.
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
        <button
          className="primary fill"
          onClick={() => {
            if (!opponent) track('recap_opened')
            play(r, result.excerpts)
          }}
        >
          View recap <Play size={16} />
        </button>
        <button className="textbtn center" onClick={reset}>
          Choose different files
        </button>
      </>
    )
  } else {
    const mobile =
      /iPhone|Android|iPad/i.test(navigator.userAgent) ||
      (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
    const folderOption = (
      <div className="importOption">
        {!mobile && (
          <>
            <h3>Use your sessions folder</h3>
            <CopyBlock value={pathForDevice()} mode="path" />
            <p>
              {/Windows/i.test(navigator.userAgent) ? (
                'Paste this path in the folder picker’s address bar.'
              ) : /Macintosh/i.test(navigator.userAgent) ? (
                <>
                  In the picker, press <kbd>⇧⌘G</kbd> and paste this path.
                </>
              ) : (
                <>
                  In the picker, press <kbd>Ctrl+H</kbd> to show hidden folders.
                </>
              )}
            </p>
          </>
        )}
        <button
          className={mobile ? 'secondary fill' : 'primary fill'}
          onClick={() => folder.current?.click()}
        >
          <FolderOpen size={18} /> {mobile ? 'Choose sessions folder' : 'Choose folder'}
        </button>
      </div>
    )
    const promptOption = (
      <div className="importOption">
        <CopyBlock
          key={cmd}
          value={cmd}
          mode={mobile ? 'mobilePrompt' : 'prompt'}
          onCopied={opponent ? undefined : () => track('prompt_copied')}
        />
        {opponent && <p>Import the JSON here to compare with the {opponent.year} card.</p>}
      </div>
    )
    body = (
      <>
        <div className="panelTitle">
          <h2 tabIndex={-1}>{title}</h2>
          <YearSelect
            year={year}
            change={(v) => {
              setError('')
              change(v)
            }}
          />
        </div>
        {mobile ? promptOption : folderOption}
        <div className="orDivider">or</div>
        {mobile ? folderOption : promptOption}
        {picker}
        {error && (
          <div className="warning" role="alert">
            {error}
          </div>
        )}
        <div className="panelFoot">
          <LockKeyhole size={15} /> Files stay local
          <button onClick={() => single.current?.click()}>
            <FileJson size={15} /> Import JSON
          </button>
        </div>
      </>
    )
  }
  return (
    <Panel
      label={name === 'start' ? title : name === 'help' ? 'How it works' : 'Privacy'}
      close={close}
    >
      {body}
    </Panel>
  )
}
