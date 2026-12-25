#!/usr/bin/env node
import { constants } from 'node:fs'
import { lstat, open, opendir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { Decompress } from 'fzstd'
import { createCollector, MAX_ROLLOUT_LINE_BYTES } from '../src/aggregate.mjs'

const help = `Codex Wrapped · Local activity collector

Usage
  node wrap.mjs --year 2026 --out codex-wrapped-2026.json

Options
  --year YYYY     Calendar year in your local time zone (default: current year)
  --out FILE      Save to a new JSON file (default: write JSON to stdout)
  --help, -h      Show this help

Reads .jsonl and .jsonl.zst in sessions and archived_sessions under CODEX_HOME or ~/.codex.
The report contains aggregate counts. Everything runs locally.
`

class CliError extends Error {}

async function* logFiles(roots, skipped) {
  const pending = roots.map((path) => ({ path, root: true })).reverse()
  while (pending.length) {
    const { path, root } = pending.pop()
    try {
      if (!(await lstat(path)).isDirectory()) {
        skipped.locations += 1
        continue
      }
      const directory = await opendir(path)
      for await (const entry of directory) {
        const child = join(path, entry.name)
        if (entry.isDirectory()) pending.push({ path: child, root: false })
        if (entry.isFile() && /\.jsonl(?:\.zst)?$/.test(entry.name)) yield child
      }
    } catch (error) {
      if (!root || error?.code !== 'ENOENT') skipped.locations += 1
    }
  }
}

async function readLines(handle, size, compressed, onLine) {
  if (size === 0) return
  let blocks = []
  let length = 0
  function emit() {
    onLine(length <= MAX_ROLLOUT_LINE_BYTES ? Buffer.concat(blocks, length).toString('utf8') : null)
    blocks = []
    length = 0
  }

  function feed(chunk) {
    let start = 0
    while (start < chunk.length) {
      const newline = chunk.indexOf(10, start)
      const end = newline === -1 ? chunk.length : newline
      const block = chunk.subarray(start, end)
      length += block.length
      if (length <= MAX_ROLLOUT_LINE_BYTES) {
        blocks.push(block)
      } else {
        blocks = []
      }
      if (newline === -1) break
      emit()
      start = end + 1
    }
  }

  const stream = handle.createReadStream({ autoClose: false, end: size - 1 })
  if (compressed) {
    const decoder = new Decompress(feed)
    for await (const chunk of stream) decoder.push(chunk)
    decoder.push(new Uint8Array(0), true)
  } else {
    for await (const chunk of stream) feed(chunk)
  }
  if (length > 0) emit()
}

function inDirectory(path, directory) {
  const remainder = relative(directory, path)
  return (
    remainder === '' ||
    (!isAbsolute(remainder) && remainder !== '..' && !remainder.startsWith(`..${sep}`))
  )
}

async function writeReport(output, json, roots) {
  const requested = resolve(output)
  let parent
  try {
    parent = await realpath(dirname(requested))
  } catch {
    throw new CliError('The output directory could not be opened.')
  }
  const path = resolve(parent, relative(dirname(requested), requested))
  for (const root of roots) {
    const canonical = await realpath(root).catch(() => root)
    if (inDirectory(requested, root) || inDirectory(path, canonical)) {
      throw new CliError('Choose an output path outside the Codex session directories.')
    }
  }
  try {
    const handle = await open(path, 'wx', 0o600)
    try {
      await handle.writeFile(json, 'utf8')
    } finally {
      await handle.close()
    }
  } catch (error) {
    if (error?.code === 'EEXIST') {
      throw new CliError('The output file already exists. Choose a new filename.')
    }
    throw new CliError('The report could not be written. Check the output location.')
  }
}

async function main() {
  let options
  try {
    ;({ values: options } = parseArgs({
      options: {
        year: { type: 'string' },
        out: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    }))
  } catch {
    throw new CliError('Invalid arguments. Run with --help to see the supported options.')
  }
  if (options.help) {
    process.stdout.write(help)
    return
  }
  const year = options.year === undefined ? new Date().getFullYear() : Number(options.year)
  if (options.year !== undefined && !/^[2-9]\d{3}$/.test(options.year)) {
    throw new CliError('Choose a four-digit year from 2000 to 9999.')
  }
  if (options.out !== undefined && options.out.trim() === '') {
    throw new CliError('Choose a filename for --out.')
  }
  const collector = createCollector(year)
  const home = resolve(process.env.CODEX_HOME || join(homedir(), '.codex'))
  const roots = [join(home, 'sessions'), join(home, 'archived_sessions')]
  const skipped = { locations: 0, lines: 0 }
  let files = 0
  let lastProgress = Date.now()
  process.stderr.write(`Collecting Codex activity for ${year}…\n`)
  for await (const path of logFiles(roots, skipped)) {
    try {
      const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
      const handle = await open(path, flags)
      try {
        const details = await handle.stat()
        if (!details.isFile()) {
          skipped.locations += 1
          continue
        }
        const file = collector.startFile()
        await readLines(handle, details.size, path.endsWith('.zst'), (line) => {
          if (line === null || !file.line(line)) skipped.lines += 1
          if (Date.now() - lastProgress >= 2000) {
            process.stderr.write(`Read ${files} complete session files…\n`)
            lastProgress = Date.now()
          }
        })
        file.finish()
        files += 1
      } finally {
        await handle.close()
      }
    } catch {
      skipped.locations += 1
    }
  }

  if (skipped.locations > 0) {
    process.stderr.write(
      `Skipped ${skipped.locations} unreadable ${skipped.locations === 1 ? 'location' : 'locations'}.\n`,
    )
  }
  if (skipped.lines > 0) process.stderr.write(`Skipped ${skipped.lines} malformed or oversized lines.\n`)
  if (files === 0)
    throw new CliError('No readable Codex JSONL session files were found. Check CODEX_HOME.')
  const report = collector.result()
  if (report.prompts === 0)
    throw new CliError(`No user prompts were found for ${year}. Choose a year with local activity.`)
  const json = `${JSON.stringify(report, null, 2)}\n`
  if (options.out !== undefined) {
    await writeReport(options.out, json, roots)
    process.stderr.write(
      `Wrote a local report with ${report.sessions} sessions and ${report.prompts} prompts.\n`,
    )
  } else {
    process.stdout.write(json)
  }
}

process.stdout.on('error', (error) => {
  if (error?.code !== 'EPIPE') {
    process.stderr.write('The report could not be written to stdout.\n')
    process.exitCode = 1
  }
})
main().catch((error) => {
  const message = error instanceof CliError ? error.message : 'The collector could not finish.'
  process.stderr.write(`${message}\n`)
  process.exitCode = 1
})
