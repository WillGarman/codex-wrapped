import { clean, report, fmt, changes } from './stats.mjs'
const $ = (id) => document.getElementById(id),
  num = (n) => n.toLocaleString('en-US')
const icon = (name) => __ADMIN_ICONS__[name] || ''
for (const tag of document.querySelectorAll('i[data-icon]')) tag.outerHTML = icon(tag.dataset.icon)
const series = [
  ['visit', 'Visitors', 'UsersRound'],
  ['views', 'Page views', 'Eye'],
  ['demo_clicked', 'Demo clicks', 'CirclePlay'],
  ['start', 'Started', 'MousePointer2'],
  ['generated', 'Recaps built', 'FolderCheck'],
]
const labels = {
  demo_clicked: 'Viewed demo',
  start: 'Started',
  prompt_copied: 'Copied prompt',
  folder_selected: 'Selected folder',
  folder_ready: 'Built from folder',
  logs_ready: 'Built from files',
  summary_loaded: 'Imported summary',
  recap_opened: 'Opened recap',
  demo_share_shortcut: 'Demo shortcut',
  demo_share_clicked: 'Demo share',
  demo_link_copied: 'Copied demo link',
  personal_share_shortcut: 'Personal shortcut',
  personal_share_clicked: 'Personal share',
  personal_link_copied: 'Copied personal link',
}
const shortDate = { month: 'short', day: 'numeric' }
const smallDate = (t) => fmt(t, shortDate, true)
const clock = (t) => fmt(t, { hour: 'numeric', minute: '2-digit' })
const pct = (v, max) => (max ? (100 * v) / max : 0)
let data = null,
  now = null,
  summary,
  range = 7,
  key = 'visit',
  limit = 8,
  delta = new Map(),
  busy = false
const metric = $('metrics')
metric.innerHTML = series
  .map(
    ([id, label, ic]) =>
      '<button data-key="' +
      id +
      '" aria-pressed="false"><span>' +
      icon(ic) +
      label +
      '</span><strong></strong></button>',
  )
  .join('')
function updateMetrics() {
  for (const button of metric.querySelectorAll('button')) {
    const code = button.dataset.key
    button.setAttribute('aria-pressed', code === key)
    button.querySelector('strong').textContent = num(summary.counts[code])
  }
  draw()
}
const hLabel = (h) => (h % 12 || 12) + (h < 12 ? 'am' : 'pm')
function draw() {
  const host = $('chart'),
    width = Math.round(host.clientWidth)
  if (!summary || !width) return
  const { bins, hourly } = summary
  const label = series.find((m) => m[0] === key)[1]
  const max = Math.max(0, ...bins.filter((b) => !b.future).map((b) => b.counts[key]))
  const target = Math.max(1, max / 3),
    factor = 10 ** Math.floor(Math.log10(target))
  const step = [1, 2, 2.5, 3, 4, 5, 10]
    .map((x) => x * factor)
    .find((s) => s >= target && Number.isInteger(s))
  const h = 175,
    top = 14,
    base = h - 32,
    l = 21 + String(3 * step).length * 7,
    r = width - 25
  const show = bins.map((b, i) => ({
    x: l + ((r - l) * i) / (bins.length - 1),
    y: base - ((base - top) * b.counts[key]) / (3 * step),
    v: b.counts[key],
    date: b.date,
    caption: hourly ? hLabel(i) : smallDate(b.date),
    future: b.future,
    i,
  }))
  const points = show.filter((b) => !b.future)
  const gap = (r - l) / (bins.length - 1)
  const plot = points
    .map(({ x, y }, i) => {
      if (i === 0) return 'M' + x + ' ' + y
      const last = points[i - 1]
      return (
        'C' +
        (last.x + gap * 0.41) +
        ' ' +
        last.y +
        ' ' +
        (x - gap * 0.41) +
        ' ' +
        y +
        ' ' +
        x +
        ' ' +
        y
      )
    })
    .join(' ')
  const end = points.at(-1)
  const tickGap = Math.max(1, Math.ceil((hourly ? 43 : 62) / gap))
  const grid = [0, 1, 2, 3]
    .map((t) => {
      const y = base - ((base - top) * t) / 3
      return (
        '<path class="grid" d="M' +
        l +
        ' ' +
        y +
        ' H' +
        r +
        '"/><text x="' +
        (l - 12) +
        '" y="' +
        (y + 4) +
        '" text-anchor="end">' +
        num(t * step) +
        '</text>'
      )
    })
    .join('')
  const axis = show
    .map(({ x, caption, i }) =>
      i === show.length - 1 || (i % tickGap === 0 && show.length - 1 - i >= tickGap * 0.76)
        ? '<text x="' + x + '" y="' + (base + 24) + '" text-anchor="middle">' + caption + '</text>'
        : '',
    )
    .join('')
  const dots = points
    .map((p) => '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + (p === end ? 4.6 : 3.7) + '"/>')
    .join('')
  host.innerHTML =
    '<svg width="' +
    width +
    '" height="' +
    h +
    '" aria-hidden="true"><defs><linearGradient id="fill" x2="0" y2="1"><stop offset="0%" stop-color="currentColor" stop-opacity=".19"/><stop offset="100%" stop-color="currentColor" stop-opacity=".014"/></linearGradient></defs>' +
    grid +
    axis +
    '<path fill="url(#fill)" d="' +
    plot +
    ' L' +
    end.x +
    ' ' +
    base +
    ' H' +
    l +
    ' Z"/><path class="line" d="' +
    plot +
    '"/><g class="dots">' +
    dots +
    '</g></svg><div class="hit"></div><div id="detail" hidden></div>'
  const hit = host.querySelector('.hit'),
    detail = $('detail')
  const reveal = (p) => {
    detail.hidden = false
    detail.innerHTML =
      '<span>' +
      (hourly
        ? smallDate(p.date) + ' · ' + p.caption
        : fmt(p.date, { weekday: 'short', ...shortDate }, true)) +
      '</span><b>' +
      label +
      ' &nbsp; ' +
      num(p.v) +
      '</b>'
    detail.style.left =
      Math.max(2, Math.min(width - detail.offsetWidth - 2, p.x - detail.offsetWidth / 2)) + 'px'
    detail.style.top = (p.y < 69 ? p.y + 12 : p.y - 68) + 'px'
    host.querySelectorAll('circle').forEach((c, i) => c.classList.toggle('active', i === p.i))
  }
  const hide = () => {
    detail.hidden = true
    host.querySelector('.active')?.classList.remove('active')
  }
  for (const p of points) {
    const button = document.createElement('button')
    const a = Math.max(0, p.x - gap / 2)
    button.style.left = a + 'px'
    button.style.width = Math.min(width, p.x + gap / 2) - a + 'px'
    button.setAttribute('aria-label', p.caption + ' · ' + label + ' ' + num(p.v))
    button.onmouseenter = button.onfocus = button.onclick = () => reveal(p)
    button.onblur = hide
    button.onkeydown = (e) => {
      if (e.key === 'Escape') hide()
    }
    hit.appendChild(button)
  }
  hit.onmouseleave = hide
}
new ResizeObserver(draw).observe($('chart'))
function flows() {
  const s = summary.counts
  const steps = [
    ['start', 'Started'],
    ['prompt_copied', 'Copied prompt'],
    ['folder_selected', 'Selected folder'],
    ['folder_ready', 'Built from folder'],
    ['logs_ready', 'Built from files'],
    ['summary_loaded', 'Imported summary'],
    ['recap_opened', 'Opened recap'],
  ]
  $('onboarding').innerHTML = steps
    .filter(([k]) => (k !== 'logs_ready' && k !== 'summary_loaded') || s[k] > 0)
    .map(
      ([id, label]) =>
        '<div class="bar"><span>' +
        label +
        '</span><div><div style="width:' +
        pct(s[id], s.start) +
        '%"></div></div><b>' +
        num(s[id]) +
        '</b></div>',
    )
    .join('')
  $('sharing').innerHTML = [
    ['share_shortcut', 'Story shortcut', 'ArrowUpRight'],
    ['share_clicked', 'Share clicks', 'Share'],
    ['link_copied', 'Link copies', 'Link2'],
  ]
    .map(
      ([k, label, id]) =>
        '<tr><td>' +
        icon(id) +
        label +
        '</td>' +
        ['demo', 'personal'].map((prefix) => '<td>' + num(s[prefix + '_' + k]) + '</td>').join('') +
        '</tr>',
    )
    .join('')
}
function link(r, file, label) {
  const from = Math.floor(r.seen / 60000) * 60 - 60
  const url = new URL('https://vercel.com/happy-industries/codex-wrapped/firewall/traffic')
  url.searchParams.set(
    'range',
    from + '-' + Math.max(from + 60, Math.min(from + 1860, Math.ceil(Date.now() / 60000) * 60)),
  )
  url.searchParams.set('filters', "requestPath eq '/" + file + "'")
  return (
    '<a target="_blank" rel="noopener noreferrer" href="' +
    url.href.replaceAll('&', '&amp;') +
    '">' +
    label +
    icon('ArrowUpRight') +
    '</a>'
  )
}
function activity() {
  const filter = $('filter').value
  const selected = summary.rows.filter((r) => !filter || r.flags.has(filter))
  $('total').textContent = num(selected.length)
  const visible = selected.slice(0, limit)
  $('visits').innerHTML =
    visible
      .map((r) => {
        const text = r.steps
          .slice(1)
          .map(
            (k) =>
              '<span class="' +
              (k === 'prompt_copied' || k === 'folder_ready' || k === 'logs_ready' ? 'em' : '') +
              '">' +
              labels[k] +
              '</span>',
          )
          .join(icon('ChevronRight'))
        const d = r.day === summary.today ? 'Today' : smallDate(r.day)
        const info = delta.get(r.view)
        const isCopy = r.flags.has('prompt_copied')
        const repeats = data.filter((item) => item.browser === r.browser)
        return (
          '<details><summary><time>' +
          d +
          ' <span>' +
          clock(r.seen) +
          '</span></time><div class="path">' +
          (text || '<span class="muted">Landing page only</span>') +
          '</div><div class="meta">' +
          (info ? '<span class="change">' + info + '</span>' : '') +
          (r.flags.has('return') ? '<span>Returning</span>' : '') +
          icon('ChevronRight') +
          '</div></summary><div class="extra"><span>Browser <code>' +
          r.browser.slice(0, 6) +
          '</code> · ' +
          repeats.length +
          ' visit' +
          (repeats.length !== 1 ? 's' : '') +
          ' in the last 30 days</span>' +
          (isCopy
            ? '<div class="links">Vercel traffic ' +
              link(r, 'skill.md', 'Skill') +
              link(r, 'wrap.mjs', 'Exporter') +
              '</div><small>Check for requests within 30 minutes of the visit. Older traffic may have expired.</small>'
            : '') +
          '</div></details>'
        )
      })
      .join('') ||
    '<div class="empty">' +
      (filter ? 'No matching visits in this period.' : 'No visits recorded in this period.') +
      '</div>'
  $('more').hidden = selected.length <= limit
}
function render() {
  summary = report(data, now, range)
  for (const b of $('ranges').querySelectorAll('button'))
    b.setAttribute('aria-pressed', Number(b.dataset.days) === range)
  $('dates').textContent =
    (summary.hourly ? '' : smallDate(summary.start) + ' – ') +
    fmt(summary.last, { ...shortDate, year: 'numeric' }, true) +
    ' · PT'
  updateMetrics()
  flows()
  activity()
}
$('ranges').onclick = (e) => {
  const b = e.target.closest('button')
  if (!b) return
  range = Number(b.dataset.days)
  limit = 8
  render()
}
metric.onclick = (e) => {
  const b = e.target.closest('button')
  if (!b) return
  key = b.dataset.key
  updateMetrics()
}
$('filter').onchange = () => {
  limit = 8
  activity()
}
$('more').onclick = () => {
  limit += 12
  activity()
}
for (const b of document.querySelectorAll('.info'))
  b.onclick = () => {
    const note = $(b.getAttribute('aria-controls'))
    note.hidden = !note.hidden
    b.setAttribute('aria-expanded', !note.hidden)
  }

const password = $('password')
const message = $('message')
const signin = $('signin')
const logout = $('logout')
const error = $('error')
const status = $('status')
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('cw-admin') : null
let timeout

function request(method, body) {
  return fetch('/api/admin', {
    method,
    headers: { 'X-Wrapped-Admin': '1', ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  })
}

function showLogin(text = '') {
  clearTimeout(timeout)
  data = summary = now = null
  delta.clear()
  $('dashboard').hidden = true
  $('content').hidden = true
  for (const id of ['visits', 'sharing', 'onboarding', 'chart', 'dates', 'total'])
    $(id).replaceChildren()
  for (const count of metric.querySelectorAll('strong')) count.textContent = ''
  error.hidden = true
  status.textContent = ''
  $('checking').hidden = true
  $('fields').hidden = false
  $('gate').hidden = false
  message.hidden = !text
  message.textContent = text
}

function visibility(visible) {
  password.type = visible ? 'text' : 'password'
  $('reveal').innerHTML = icon(visible ? 'EyeOff' : 'Eye')
  $('reveal').setAttribute('aria-label', visible ? 'Hide password' : 'Show password')
}
$('reveal').onclick = () => visibility(password.type === 'password')

$('login').onsubmit = async (event) => {
  event.preventDefault()
  if (busy || signin.disabled) return
  signin.disabled = true
  message.hidden = true
  signin.textContent = 'Signing in…'
  try {
    const response = await request('POST', { password: password.value })
    if (response.status === 401) {
      showLogin('Incorrect password. Try again.')
      password.select()
      return
    }
    if (response.status === 429) return showLogin('Too many attempts. Try again in a minute.')
    if (!response.ok) throw Error()
    password.value = ''
    visibility(false)
    await refresh(true)
  } catch {
    showLogin('Couldn’t sign in. Check your connection and try again.')
  } finally {
    signin.disabled = false
    signin.textContent = 'Sign in'
  }
}

async function refresh(afterLogin = false) {
  if (busy) return
  busy = true
  const button = $('refresh')
  button.disabled = true
  button.setAttribute('aria-busy', 'true')
  status.textContent = 'Refreshing…'
  try {
    const response = await request('GET')
    if (response.status === 401) {
      return showLogin(
        afterLogin
          ? 'Allow cookies for this site to sign in.'
          : data
            ? 'Session expired. Sign in again.'
            : '',
      )
    }
    if (!response.ok) throw Error()
    const payload = await response.json()
    const next = clean(payload)
    clearTimeout(timeout)
    timeout = setTimeout(() => location.reload(), payload.expiresAt - payload.at)
    delta = data ? changes(data, next) : new Map()
    data = next
    now = payload.at
    $('gate').hidden = true
    $('dashboard').hidden = false
    $('content').hidden = false
    render()
    error.hidden = true
    const added = [...delta.values()].filter((value) => value === 'New visit').length
    const updated = delta.size - added
    const info = added
      ? num(added) + ' new visit' + (added === 1 ? '' : 's')
      : updated
        ? num(updated) + ' visit' + (updated === 1 ? '' : 's') + ' updated'
        : ''
    status.textContent =
      (info ? info + ' · ' : '') +
      'Updated ' +
      fmt(now, { hour: 'numeric', minute: '2-digit', second: '2-digit' }) +
      ' PT'
  } catch {
    if (!data) return showLogin('Couldn’t load analytics. Try signing in again.')
    error.textContent = 'Couldn’t refresh. Showing the previous results.'
    error.hidden = false
    status.textContent = 'Last updated ' + clock(now) + ' PT'
  } finally {
    busy = false
    button.disabled = false
    button.removeAttribute('aria-busy')
  }
}

logout.onclick = async () => {
  logout.disabled = true
  try {
    const response = await request('DELETE')
    if (!response.ok) throw Error()
    channel?.postMessage('logout')
    location.reload()
  } catch {
    error.hidden = false
    error.textContent = 'Couldn’t sign out. Check your connection and try again.'
    logout.disabled = false
  }
}
if (channel) channel.onmessage = () => location.reload()
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload()
})
$('refresh').onclick = () => refresh()
refresh()
