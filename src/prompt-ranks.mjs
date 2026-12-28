const entities = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['nbsp', ' '],
  ['quot', '"'],
  ['apos', "'"],
  ['lsquo', '‘'],
  ['rsquo', '’'],
  ['ldquo', '“'],
  ['rdquo', '”'],
  ['ndash', '–'],
  ['mdash', '—'],
])

// Treat rich-text escapes as plain text, including in the DOM-free import worker.
function decodeEntity(match, name) {
  if (!name.startsWith('#')) return entities.get(name) ?? match
  const code = Number(name.slice(1).replace(/^x/i, '0x'))
  return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
    ? String.fromCodePoint(code)
    : ' '
}

function requestText(input) {
  const parts = Array.isArray(input)
    ? input.filter((part) => ['input_text', 'text'].includes(part?.type)).map((part) => part.text)
    : [input]
  let first = ''
  for (const text of parts) {
    if (typeof text !== 'string') continue
    // Codex puts file references and IDE context before the actual request.
    const marker = /^## My request(?: for Codex)?:[ \t]*/im.exec(text)
    if (marker) {
      const start = marker.index + marker[0].length
      return text.slice(start, start + 1024)
    }
    if (!first) first = text.slice(0, 1024).trim()
  }
  return first
}

// Only direct session imports use excerpts. Select the opening request before
// shortening it so pasted replies, terminal output and command payloads stay out.
export function excerptOf(input) {
  const text = requestText(input)
    .replace(/&amp;(?=#(?:x[\da-f]+|\d+);)/gi, '&')
    .replace(/(?:&#x20;|&#32;|&nbsp;)\s*(?=(?:yes|no|sure)[,.!:]|here[’']s\s)/gi, '\n')
    .replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi, decodeEntity)
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\\(?=\s|$)/g, '\n')
    .trim()
    .replace(/^```(?:bash|sh|shell|zsh|console)?[ \t]*\r?\n/i, '')
    .trimStart()
  if (
    !text ||
    /^(?:<|# (?:Context from my IDE|Files mentioned|AGENTS\.md)|-----BEGIN |```|~~~|\{\s*["'])/i.test(
      text,
    )
  )
    return ''
  const line = text
    .split(/[\r\n]|(?:^|\s)(?:(?:zsh|bash|sh|fish):\s|npm ERR!|Traceback \(most recent)/i, 1)[0]
    .replace(/^(?:[$%>]\s+|[-*]\s+)/, '')
    .replace(/\s+['"]?\{\s*["'].*$/, '')
    .replace(/`+/g, '')
    .trim()
  const clean = line
    .replace(/(?:https?:\/\/|www\.|(?:~|[a-z]:)?[\\/])\S+/gi, '…')
    .replace(/\S+@\S+\.[^\s]+/g, '…')
    .replace(
      /(?:\b(?:\w+_)?(?:password|api[_ -]?key|secret|token|authorization)["']?\s*[:=]|\bbearer\s+|--(?:token|password|api-key)[=\s]).*$/i,
      '…',
    )
    .replace(/(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)\S+|[a-zA-Z0-9_-]{32,}/g, '…')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean || clean === '…') return ''
  const chars = Array.from(clean)
  if (chars.length <= 96) return clean
  const prefix = chars.slice(0, 95).join('')
  const end = prefix.lastIndexOf(' ')
  return (end > 60 && chars[95] !== ' ' ? prefix.slice(0, end) : prefix.trimEnd()) + '…'
}

// Keep a bounded shortlist in each file. Final selection happens only after
// reconciling archive copies and identifying children using parent evidence.
export function consider(rows, row) {
  rows.push(row)
  rows.sort((a, b) => b.tokens - a.tokens || a.time - b.time || a.model.localeCompare(b.model))
  if (rows.length > 3) rows.pop()
}
