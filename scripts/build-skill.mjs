import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { zipSync, strToU8 } from 'fflate'

const read = (path) => readFile(new URL('../' + path, import.meta.url))
const exporter = await read('public/wrap.mjs')
const digest = createHash('sha256').update(exporter).digest('hex')
const source = (await read('skill/codex-wrapped/SKILL.md')).toString('utf8')
const skill = source.replace('<!-- exporter-digest -->', '`' + digest + '`')
if (source === skill) throw new Error('Missing exporter digest in the skill')
const entries = {
  'codex-wrapped/SKILL.md': strToU8(skill),
  'codex-wrapped/agents/openai.yaml': await read('skill/codex-wrapped/agents/openai.yaml'),
  'codex-wrapped/scripts/wrap.mjs': exporter,
}
await writeFile(new URL('../public/skill.md', import.meta.url), skill)
await writeFile(
  new URL('../public/codex-wrapped.zip', import.meta.url),
  zipSync(entries, { level: 9, mtime: new Date(2025, 0, 1) }),
)
