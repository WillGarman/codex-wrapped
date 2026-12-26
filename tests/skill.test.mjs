import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { unzipSync } from 'fflate'

const read = (name) => readFile(new URL('../public/' + name, import.meta.url))

test('the hosted and installable skills use the same verified local exporter', async () => {
  const skill = await read('skill.md')
  const exporter = await read('wrap.mjs')
  const digest = createHash('sha256').update(exporter).digest('hex')
  assert.ok(skill.includes(digest))
  assert.ok(skill.includes('https://codexwrapped.com/wrap.mjs'))
  const archive = unzipSync(await read('codex-wrapped.zip'))
  assert.ok(skill.equals(archive['codex-wrapped/SKILL.md']))
  assert.ok(exporter.equals(archive['codex-wrapped/scripts/wrap.mjs']))
})
