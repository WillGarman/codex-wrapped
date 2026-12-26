/// <reference lib="webworker" />

import { Decompress } from 'fzstd'
import { createCollector, MAX_ROLLOUT_LINE_BYTES } from './aggregate.mjs'
import type { ImportReply, ImportRequest } from './read'
import { normalize } from './report'

declare const self: DedicatedWorkerGlobalScope

class ImportError extends Error {}

function reply(message: ImportReply) {
  self.postMessage(message)
}

function splitLines(onLine: (value: string) => boolean) {
  const decoder = new TextDecoder()
  let parts: Uint8Array[] = []
  let length = 0
  let skipped = 0

  function flush() {
    if (length > MAX_ROLLOUT_LINE_BYTES) {
      skipped++
    } else if (length > 0) {
      let line = parts[0]
      if (parts.length > 1) {
        line = new Uint8Array(length)
        let offset = 0
        for (const part of parts) {
          line.set(part, offset)
          offset += part.length
        }
      }
      if (!onLine(decoder.decode(line))) skipped++
    }
    parts = []
    length = 0
  }

  function write(chunk: Uint8Array) {
    let start = 0
    while (start < chunk.length) {
      const newline = chunk.indexOf(10, start)
      const end = newline < 0 ? chunk.length : newline
      length += end - start
      if (length > MAX_ROLLOUT_LINE_BYTES) parts = []
      else if (end > start) parts.push(chunk.subarray(start, end))
      if (newline < 0) break
      flush()
      start = end + 1
    }
  }

  return {
    write,
    finish() {
      flush()
      return skipped
    },
  }
}

async function readSession(
  file: File,
  prefetched: Promise<ArrayBuffer | undefined> | undefined,
  onLine: (value: string) => boolean,
  onBytes: (bytes: number) => void,
) {
  const lines = splitLines(onLine)
  const buffer = await prefetched
  if (buffer) {
    lines.write(new Uint8Array(buffer))
    return lines.finish()
  }
  const compressed = file.name.toLowerCase().endsWith('.zst')
  const decompressor = compressed ? new Decompress(lines.write) : undefined
  const reader = file.stream().getReader()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (decompressor) decompressor.push(value)
      else lines.write(value)
      onBytes(value.byteLength)
    }
    decompressor?.push(new Uint8Array(0), true)
    return lines.finish()
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

async function readSessions({ files, year }: Extract<ImportRequest, { kind: 'sessions' }>) {
  if (!Number.isInteger(year) || year < 2000 || year > 9999)
    throw new ImportError('Choose a year from 2000 to 9999.')
  const collector = createCollector(year, { captureExcerpts: true })
  const size = files.reduce((sum, file) => sum + file.size, 0)
  let processed = 0
  let lastPercent = 0
  let readable = 0
  let skipped = 0

  function updateProgress(bytes: number) {
    const percent = size ? Math.min(99, Math.floor((100 * bytes) / size)) : 0
    if (percent <= lastPercent) return
    lastPercent = percent
    reply({ kind: 'progress', percent })
  }

  // Overlap small disk reads while keeping parsing in file order. Large and
  // compressed rollouts stay on the streaming path.
  function prefetch(file?: File) {
    if (file && file.size <= 512 * 1024 && !file.name.toLowerCase().endsWith('.zst'))
      return file.arrayBuffer().catch(() => undefined)
  }
  const ahead = 6
  const reads = files.slice(0, ahead).map(prefetch)
  for (const [index, file] of files.entries()) {
    const pending = reads.shift()
    reads.push(prefetch(files[index + ahead]))
    const session = collector.startFile()
    let fileBytes = 0
    try {
      const badRows = await readSession(file, pending, session.line, (bytes) => {
        fileBytes += bytes
        updateProgress(processed + fileBytes)
      })
      session.finish()
      skipped += badRows
      readable++
    } catch {
      skipped++
    }
    processed += file.size
    updateProgress(processed)
  }

  if (!readable) throw new ImportError('Could not read the selected Codex session files.')
  const { report: totals, excerpts } = collector.preview()
  if (!totals.sessions || !totals.prompts) {
    const detail = skipped ? ' Some files or rows could not be read.' : ''
    throw new ImportError(`No Codex prompts found for ${year}.${detail}`)
  }
  return { report: normalize(totals), skipped, excerpts }
}

async function readAggregate(file: File) {
  let content: string
  try {
    content = await file.text()
  } catch {
    throw new ImportError('Could not open the Codex Wrapped report.')
  }
  try {
    return { report: normalize(JSON.parse(content)), skipped: 0 }
  } catch {
    throw new ImportError('Choose a valid Codex Wrapped aggregate JSON report.')
  }
}

self.onmessage = async ({ data }: MessageEvent<ImportRequest>) => {
  try {
    const result =
      data.kind === 'aggregate' ? await readAggregate(data.file) : await readSessions(data)
    reply({ kind: 'progress', percent: 100 })
    reply({ kind: 'complete', ...result })
  } catch (error) {
    const message =
      error instanceof ImportError ? error.message : 'Could not finish reading the Codex activity.'
    reply({ kind: 'error', message })
  }
}
