import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { zipSync, strToU8 } from 'fflate'

const root = new URL('../', import.meta.url)
const files = [
  ['codex-wrapped/SKILL.md', 'skill/codex-wrapped/SKILL.md'],
  ['codex-wrapped/agents/openai.yaml', 'skill/codex-wrapped/agents/openai.yaml'],
  ['codex-wrapped/scripts/wrap.mjs', 'public/wrap.mjs'],
]
const entries = {}
for (const [name, source] of files) {
  entries[name] = strToU8(await readFile(new URL(source, root), 'utf8'))
}
await mkdir(new URL('public/', root), { recursive: true })
const output = new URL('public/codex-wrapped.zip', root)
await writeFile(output, zipSync(entries, { level: 9, mtime: new Date(2025, 0, 1) }))
console.log(`Built ${fileURLToPath(output)}`)
