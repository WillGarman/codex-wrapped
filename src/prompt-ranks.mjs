// Only direct folder imports ask for private excerpts. Avoid displaying IDE
// context, attachment markup or common secret formats, even after opting in.
export function excerptOf(input) {
  const text = Array.isArray(input)
    ? input.find(
        (part) => ['input_text', 'text'].includes(part?.type) && typeof part.text === 'string',
      )?.text
    : input
  if (typeof text !== 'string') return ''
  const marker = '## My request for Codex:'
  const start = text.lastIndexOf(marker)
  const line = text
    .slice(start < 0 ? 0 : start + marker.length, start < 0 ? 512 : start + marker.length + 512)
    .trim()
  if (!line || /^(?:<|# Context from my IDE|# AGENTS\.md|-----BEGIN )/i.test(line)) return ''
  const clean = line
    .replace(/(?:https?:\/\/|www\.|(?:~|[a-z]:)?[\\/])\S+/gi, '…')
    .replace(/\S+@\S+\.[^\s]+/g, '…')
    .replace(/\b(?:(?:password|api[_ -]?key|secret|token)\s*[:=]\s*|bearer\s+)\S+.*$/is, '…')
    .replace(/(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)\S+|[a-zA-Z0-9_-]{32,}/g, '…')
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean || clean === '…') return ''
  const chars = Array.from(clean)
  return chars.length <= 96 ? chars.join('') : chars.slice(0, 95).join('').trimEnd() + '…'
}

// Keep a bounded shortlist in each file. Final selection happens only after
// reconciling archive copies and identifying children using parent evidence.
export function consider(rows, row) {
  rows.push(row)
  rows.sort((a, b) => b.tokens - a.tokens || a.time - b.time || a.model.localeCompare(b.model))
  if (rows.length > 3) rows.pop()
}
