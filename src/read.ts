import type { Summary } from './report'

export type ImportRequest =
  { kind: 'aggregate'; file: File } | { kind: 'sessions'; files: File[]; year: number }

export type ImportResult = { report: Summary; skipped: number; excerpts?: string[] }
export type ImportReply =
  | { kind: 'progress'; percent: number }
  | ({ kind: 'complete' } & ImportResult)
  | { kind: 'error'; message: string }

const MAX_REPORT_BYTES = 256 * 1024
const sessionExtension = /\.jsonl(?:\.zst)?$/
const unrelatedLog = /^(?:history|session[_-]index|logs?|feedback|auth)(?:$|[._-])/

function isSessionFile(file: File): boolean {
  const name = file.name.toLowerCase()
  if (name.startsWith('.') || !sessionExtension.test(name)) return false
  if (unrelatedLog.test(name.replace(sessionExtension, ''))) return false

  const folders = file.webkitRelativePath?.toLowerCase().split('/').slice(0, -1) ?? []
  return (
    folders.length === 0 ||
    name.startsWith('rollout-') ||
    /^\d{4}$/.test(folders[0]) ||
    folders.some((folder) => folder === 'sessions' || folder === 'archived_sessions')
  )
}

function chooseImport(files: File[], year: number): ImportRequest {
  const sessions = files.filter(isSessionFile)
  const reports = files.filter(
    (file) => !file.webkitRelativePath && file.name.toLowerCase().endsWith('.json'),
  )
  if (reports.length) {
    if (reports.length > 1 || sessions.length)
      throw new Error('Choose one Codex Wrapped report or a set of session files.')
    if (reports[0].size > MAX_REPORT_BYTES)
      throw new Error('Choose a Codex Wrapped report that is 256 KB or smaller.')
    return { kind: 'aggregate', file: reports[0] }
  }
  if (!sessions.length)
    throw new Error(
      'No Codex session files found. Choose a sessions folder or session JSONL files.',
    )
  return { kind: 'sessions', files: sessions, year }
}

export async function readFiles(
  files: File[],
  year: number,
  progress: (percent: number) => void,
  signal: AbortSignal,
): Promise<ImportResult> {
  const cancelled = () => new DOMException('Import cancelled.', 'AbortError')
  if (signal.aborted) throw cancelled()
  const request = chooseImport(files, year)
  progress(0)
  if (signal.aborted) throw cancelled()

  return new Promise((resolve, reject) => {
    let worker: Worker
    try {
      worker = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      reject(new Error('Could not start the browser import. Reload the page and try again.'))
      return
    }

    function stop() {
      worker.terminate()
      signal.removeEventListener('abort', onAbort)
    }

    function onAbort() {
      stop()
      reject(cancelled())
    }

    function onFailure() {
      stop()
      reject(new Error('The browser could not finish the import. Try selecting the files again.'))
    }

    worker.onmessage = ({ data }: MessageEvent<ImportReply>) => {
      if (data.kind === 'progress') {
        try {
          progress(data.percent)
        } catch (error) {
          stop()
          reject(error)
        }
        return
      }
      stop()
      if (data.kind === 'error') reject(new Error(data.message))
      else resolve({ report: data.report, skipped: data.skipped, excerpts: data.excerpts })
    }
    worker.onerror = (event) => {
      event.preventDefault()
      onFailure()
    }
    worker.onmessageerror = onFailure
    signal.addEventListener('abort', onAbort, { once: true })
    try {
      worker.postMessage(request)
    } catch {
      onFailure()
    }
  })
}
