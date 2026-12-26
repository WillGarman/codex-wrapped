const sessionExtension = /\.jsonl(?:\.zst)?$/
const unrelatedLog = /^(?:history|session[_-]index|logs?|feedback|auth)(?:$|[._-])/

export function isSessionLog(filename) {
  const name = filename.toLowerCase()
  return !name.startsWith('.') && sessionExtension.test(name) && !unrelatedLog.test(name)
}
