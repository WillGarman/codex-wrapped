import { steps, uuid } from './metric-steps.mjs'

// Only the production landing page can start a visit. No event accepts a value.
type Step = (typeof steps)[number]

const key = 'cw.metrics'
const lifetime = 30 * 86400000
let visit: { browser: string; view: string; steps: Step[]; expires: number } | undefined
let timer: number | undefined
let dirty = false

export function analyticsPreference() {
  try {
    if (
      navigator.doNotTrack === '1' ||
      (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl
    ) {
      return 'blocked'
    }
    return localStorage.getItem(key) === 'off' ? 'off' : 'on'
  } catch {
    return 'blocked'
  }
}

function stop() {
  window.clearTimeout(timer)
  dirty = false
  visit = undefined
}

export function setAnalytics(enabled: boolean) {
  stop()
  try {
    if (enabled) localStorage.removeItem(key)
    else localStorage.setItem(key, 'off')
  } catch {
    return 'blocked'
  }
  return analyticsPreference()
}

export function startMetrics() {
  try {
    if (analyticsPreference() !== 'on') {
      if (localStorage.getItem(key) !== 'off') localStorage.removeItem(key)
      return
    }
    const now = Date.now()
    const [saved, until] = (localStorage.getItem(key) ?? '').split('/')
    const reuse = uuid.test(saved) && Number(until) > now && Number(until) <= now + lifetime
    const browser = reuse ? saved : crypto.randomUUID()
    const expires = reuse ? Number(until) : now + lifetime
    if (!reuse) localStorage.setItem(key, browser + '/' + expires)
    visit = { browser, view: crypto.randomUUID(), steps: [], expires }
    window.addEventListener('storage', (e) => {
      if (e.key === key || e.key === null) stop()
    })
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) flush()
    })
    track('visit')
  } catch {
    stop()
  }
}

// Batch nearby actions into one small snapshot. A later snapshot includes earlier
// steps so a dropped or out-of-order request can't inflate conversion counts.
export function track(step: Step) {
  if (!visit || visit.steps.includes(step)) return
  visit.steps.push(step)
  dirty = true
  window.clearTimeout(timer)
  timer = window.setTimeout(
    flush,
    ['visit', 'start', 'folder_selected'].includes(step) ? 20000 : 1500,
  )
}

function flush() {
  if (!dirty || !visit) return
  if (Date.now() >= visit.expires || analyticsPreference() !== 'on') return stop()
  dirty = false
  const { browser, view, steps } = visit
  void fetch('/api/metrics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    mode: 'same-origin',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    keepalive: true,
    body: JSON.stringify({ browser, view, steps }),
  }).catch(() => {})
}
