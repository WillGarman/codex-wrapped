import { normalizeModelName } from './models.mjs'

export { normalizeModelName }

export type Swarm = {
  spawned: number
  maxInSession: number | null
  peakParallel: number | null
  mainTokens: number | null
  subagentTokens: number | null
  otherTokens: number | null
}

export function readSwarm(value: unknown): Swarm {
  if (!record(value) || Object.keys(value).length !== 6) throw new Error('Invalid agent breakdown.')
  const spawned = count(value.spawned)
  const maxInSession = value.maxInSession === null ? null : count(value.maxInSession, spawned)
  const peakParallel = value.peakParallel === null ? null : count(value.peakParallel)
  const readTokens = (n: unknown) => (n === null ? null : count(n, Number.MAX_SAFE_INTEGER))
  const swarm = {
    spawned,
    maxInSession,
    peakParallel,
    mainTokens: readTokens(value.mainTokens),
    subagentTokens: readTokens(value.subagentTokens),
    otherTokens: readTokens(value.otherTokens),
  }
  if (
    maxInSession === 0 ||
    peakParallel === 0 ||
    (swarmTotal(swarm) ?? 0) > Number.MAX_SAFE_INTEGER
  )
    throw new Error('Invalid agent totals.')
  return swarm
}

export function swarmTotal(s: Swarm) {
  const values = [s.mainTokens, s.subagentTokens, s.otherTokens]
  return values.every((v) => v === null)
    ? null
    : values.reduce<number>((sum, n) => sum + (n ?? 0), 0)
}

export function tokenParts(s: Swarm) {
  const total = swarmTotal(s)
  const rows: [string, number | null][] = [
    ['Main agent', s.mainTokens],
    ['Subagents', s.subagentTokens],
  ]
  if (s.otherTokens !== null) rows.push(['Other', s.otherTokens])
  const complete = total && rows.every(([, v]) => v !== null)
  return rows.map(([name, value]) => ({
    name,
    value,
    ratio: complete && value !== null ? value / total : null,
  }))
}

export type Runtime = { mainMs: number | null; subagentMs: number | null }

function readRuntime(input: unknown): Runtime {
  if (!record(input) || Object.keys(input).length !== 2) throw new Error('Invalid agent runtime.')
  const duration = (n: unknown) => (n === null ? null : count(n, Number.MAX_SAFE_INTEGER))
  const mainMs = duration(input.mainMs)
  const subagentMs = duration(input.subagentMs)
  const total = (mainMs ?? 0) + (subagentMs ?? 0)
  if (!total || !Number.isSafeInteger(total)) throw new Error('Invalid total runtime.')
  return { mainMs, subagentMs }
}

export type PromptRank = { day: string; model: string; tokens: number }
export type Summary = {
  topPrompts?: PromptRank[]
  monthlyTokens?: number[]
  swarm?: Swarm
  runtime?: Runtime
  version: 1
  year: number
  sessions: number
  prompts: number
  projects: number
  tools: number
  agents: number
  tokens: number | null
  days: Record<string, number>
  hours: number[]
  models: Record<string, number>
}

export type Derived = {
  firstDay: string
  streakStart: string
  streak: number
  activeDays: number
  peakHour: number
  peakDay: string
  peakMonth: number
  months: number[]
  topModel: string
  persona: string
  description: string
}

const dangerousKeys = new Set(['__proto__', 'prototype', 'constructor'])
const fields = new Set([
  'version',
  'year',
  'sessions',
  'prompts',
  'projects',
  'tools',
  'agents',
  'tokens',
  'monthlyTokens',
  'topPrompts',
  'swarm',
  'runtime',
  'days',
  'hours',
  'models',
])

function record(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function count(value: unknown, max = 1_000_000_000): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > max) {
    throw new Error('Report contains an invalid count.')
  }
  return value
}

function dateKey(value: string, year: number): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) !== year) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Accept only the aggregate format. Never copy arbitrary fields or model labels. */
export function normalize(input: unknown): Summary {
  if (
    !record(input) ||
    Object.keys(input).some((key) => !fields.has(key) || dangerousKeys.has(key))
  ) {
    throw new Error('Expected a Codex Wrapped aggregate report.')
  }
  if (input.version !== 1) throw new Error('Unsupported report version.')
  const year = count(input.year, 9999)
  if (year < 1900) throw new Error('Invalid report year.')
  const sessions = count(input.sessions)
  const prompts = count(input.prompts)
  const projects = count(input.projects)
  const tools = count(input.tools)
  const agents = count(input.agents)
  const tokens = input.tokens === null ? null : count(input.tokens, Number.MAX_SAFE_INTEGER)
  if (!prompts || !sessions) throw new Error('Report has no activity.')
  if (
    !record(input.days) ||
    !record(input.models) ||
    !Array.isArray(input.hours) ||
    input.hours.length !== 24
  ) {
    throw new Error('Report is missing activity breakdowns.')
  }
  const dayEntries = Object.entries(input.days)
  const modelEntries = Object.entries(input.models)
  if (dayEntries.length > 366 || modelEntries.length > 128)
    throw new Error('Report has too many entries.')
  const days: Record<string, number> = {}
  let dayTotal = 0
  for (const [key, value] of dayEntries.sort(([a], [b]) => a.localeCompare(b))) {
    if (!dateKey(key, year)) throw new Error('Report contains an invalid date.')
    const n = count(value)
    if (n) days[key] = n
    dayTotal += n
  }
  const hours = Array.from(input.hours, (n) => count(n))
  const models: Record<string, number> = {}
  let modelTotal = 0
  for (const [key, value] of modelEntries) {
    if (dangerousKeys.has(key) || key.length > 120)
      throw new Error('Report contains an invalid model label.')
    const n = count(value)
    const name = normalizeModelName(key)
    if (n) models[name] = (models[name] || 0) + n
    modelTotal += n
  }
  if (
    dayTotal !== prompts ||
    hours.reduce((a, b) => a + b, 0) !== prompts ||
    modelTotal !== prompts
  ) {
    throw new Error('Activity breakdowns do not match the prompt count.')
  }
  let monthlyTokens: number[] | undefined
  if (input.monthlyTokens !== undefined) {
    if (!Array.isArray(input.monthlyTokens) || input.monthlyTokens.length !== 12)
      throw new Error('Expected twelve monthly token totals.')
    monthlyTokens = Array.from(input.monthlyTokens, (n) => count(n, Number.MAX_SAFE_INTEGER))
    if (monthlyTokens.reduce((a, b) => a + b, 0) !== tokens)
      throw new Error('Monthly token totals do not match the year.')
  }
  const runtime = input.runtime === undefined ? undefined : readRuntime(input.runtime)
  const swarm = input.swarm === undefined ? undefined : readSwarm(input.swarm)
  if (swarm && swarmTotal(swarm) !== tokens)
    throw new Error('Agent breakdown does not match the token count.')
  let topPrompts: PromptRank[] | undefined
  if (input.topPrompts !== undefined) {
    const entries = input.topPrompts
    if (
      !Array.isArray(entries) ||
      !entries.length ||
      entries.length > Math.min(3, prompts) ||
      tokens === null
    )
      throw new Error('Invalid prompt ranking.')
    let remaining = swarm?.mainTokens ?? tokens
    let previous = remaining
    const dayCounts = { ...days },
      modelCounts = { ...models }
    topPrompts = Array.from(entries, (entry) => {
      if (
        !record(entry) ||
        Object.keys(entry).length !== 3 ||
        typeof entry.day !== 'string' ||
        !dateKey(entry.day, year) ||
        !dayCounts[entry.day] ||
        typeof entry.model !== 'string' ||
        normalizeModelName(entry.model) !== entry.model ||
        !modelCounts[entry.model]
      )
        throw new Error('Invalid prompt entry.')
      const used = count(entry.tokens, Math.min(remaining, previous))
      if (!used) throw new Error('Missing prompt usage.')
      dayCounts[entry.day]--
      modelCounts[entry.model]--
      remaining -= used
      previous = used
      return { day: entry.day, model: entry.model, tokens: used }
    })
  }
  return {
    version: 1,
    year,
    sessions,
    prompts,
    projects,
    tools,
    agents,
    tokens,
    days,
    hours,
    models,
    ...(swarm ? { swarm } : {}),
    ...(runtime ? { runtime } : {}),
    ...(monthlyTokens ? { monthlyTokens } : {}),
    ...(topPrompts ? { topPrompts } : {}),
  }
}

export function derive(s: Summary): Derived {
  const dates = Object.keys(s.days)
    .filter((day) => s.days[day] > 0)
    .sort()
  const months = Array<number>(12).fill(0)
  let streak = 0,
    run = 0
  let previous: number | null = null
  let peakDay = dates[0] || ''
  let streakStart = dates[0]
  for (const [i, day] of dates.entries()) {
    const stamp = Date.parse(day + 'T00:00:00Z')
    run = previous !== null && stamp - previous === 86_400_000 ? run + 1 : 1
    if (run > streak) {
      streak = run
      streakStart = dates[i - run + 1]
    }
    previous = stamp
    months[Number(day.slice(5, 7)) - 1] += s.days[day]
    if (s.days[day] > s.days[peakDay]) peakDay = day
  }
  const peakHour = s.hours.indexOf(Math.max(...s.hours))
  const peakMonth = months.indexOf(Math.max(...months))
  const topModel =
    Object.entries(s.models).sort(([a, x], [b, y]) => y - x || a.localeCompare(b))[0]?.[0] ||
    'Other'
  const night = s.hours.reduce((sum, n, h) => sum + (h >= 20 || h < 4 ? n : 0), 0)
  const morning = s.hours.slice(5, 10).reduce((a, b) => a + b, 0)
  let persona: string, description: string
  if (night / s.prompts >= 0.35) {
    persona = 'Night Owl'
    description = 'You keep the code humming long after sunset. The late shift is your prime time.'
  } else if (morning / s.prompts >= 0.35) {
    persona = 'Early Bird'
    description = 'You get a head start on the day, with a fresh prompt before the world wakes up.'
  } else if (s.agents >= Math.max(2, s.sessions * 0.6)) {
    persona = 'The Architect'
    description = 'You bring the agents together and turn big ideas into coordinated builds.'
  } else if (s.tools >= s.prompts * 2) {
    persona = 'Toolsmith'
    description = 'You put every tool to work, turning prompts into hands-on progress.'
  } else if (dates.length >= 100) {
    persona = 'Steady Builder'
    description = 'You showed up across the calendar, building momentum one session at a time.'
  } else {
    persona = 'Sprint Pilot'
    description = 'You make your active days count, diving into focused bursts of coding.'
  }
  return {
    firstDay: dates[0],
    streakStart,
    streak,
    activeDays: dates.length,
    peakHour,
    peakDay,
    peakMonth,
    months,
    topModel,
    persona,
    description,
  }
}

/** A seeded, fictional year of local-calendar activity. */
export function demo(year: number): Summary {
  if (!Number.isInteger(year) || year < 1900 || year > 9999) throw new Error('Invalid demo year.')
  let seed = (year * 2654435761) >>> 0
  const random = () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return (seed >>> 0) / 4294967296
  }
  const now = new Date()
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
  const days: Record<string, number> = {}
  const hours = Array<number>(24).fill(0)
  const monthlyTokens = Array<number>(12).fill(0)
  const models: Record<string, number> = {
    'gpt-5.4': 0,
    'gpt-5.3-codex': 0,
    'gpt-5.4-mini': 0,
    Other: 0,
  }
  const weights = [
    5, 3, 2, 1, 1, 1, 2, 3, 5, 9, 12, 13, 10, 12, 16, 14, 11, 8, 7, 9, 13, 19, 23, 17,
  ]
  const weightTotal = weights.reduce((a, b) => a + b, 0)
  let prompts = 0,
    sessions = 0,
    tools = 0,
    agents = 0,
    tokens = 0
  const end = year === today[0] ? Date.UTC(year, today[1] - 1, today[2]) : Date.UTC(year, 11, 31)
  for (let stamp = Date.UTC(year, 0, 1); stamp <= end; stamp += 86_400_000) {
    const date = new Date(stamp)
    const weekday = date.getUTCDay()
    const month = date.getUTCMonth()
    const chance = (weekday === 0 || weekday === 6 ? 0.65 : 0.87) + 0.035 * Math.sin(month * 1.3)
    if (random() > chance && prompts > 0) continue
    const burst = random() < 0.13 ? 1.8 : 1
    const n = Math.max(
      1,
      Math.round((5 + random() * 17) * burst * (weekday === 0 || weekday === 6 ? 0.75 : 1)),
    )
    days[date.toISOString().slice(0, 10)] = n
    prompts += n
    sessions += Math.max(1, Math.round(n / (3.5 + random() * 3)))
    tools += Math.round(n * (1.4 + random() * 2.5))
    agents += Math.round(n * (random() < 0.22 ? 0.9 : 0.19))
    const usage = Math.round(n * (34_000 + random() * 52_000))
    tokens += usage
    monthlyTokens[month] += usage
    for (let i = 0; i < n; i++) {
      let pick = random() * weightTotal
      for (let h = 0; h < 24; h++) {
        pick -= weights[h]
        if (pick < 0) {
          hours[h]++
          break
        }
      }
      const model = random()
      models[
        model < 0.68
          ? 'gpt-5.4'
          : model < 0.89
            ? 'gpt-5.3-codex'
            : model < 0.97
              ? 'gpt-5.4-mini'
              : 'Other'
      ]++
    }
  }
  const mainTokens = agents ? Math.round(tokens * 0.41) : tokens
  const dates = Object.keys(days)
  const topPrompts =
    dates.length >= 12 && models['gpt-5.4'] >= 2 && models['gpt-5.3-codex'] >= 1
      ? [0.54, 0.18, 0.86].map((fraction, i) => ({
          day: dates[Math.floor(fraction * dates.length)],
          model: i === 1 ? 'gpt-5.3-codex' : 'gpt-5.4',
          tokens: Math.min(
            [1482316, 937422, 412051][i],
            Math.floor(mainTokens * [0.08, 0.052, 0.023][i]),
          ),
        }))
      : undefined
  return normalize({
    topPrompts,
    monthlyTokens,
    runtime: { mainMs: prompts * 185000, subagentMs: agents ? agents * 548000 : null },
    ...(agents
      ? {
          swarm: {
            spawned: agents,
            maxInSession: Math.min(18, agents),
            peakParallel: Math.min(6, agents),
            mainTokens,
            subagentTokens: tokens - mainTokens,
            otherTokens: null,
          },
        }
      : {}),
    version: 1,
    year,
    sessions,
    prompts,
    projects: Math.min(24, Math.max(1, Math.round(prompts / 175))),
    tools,
    agents,
    tokens,
    days,
    hours,
    models,
  })
}

export function compact(n: number): string {
  const abs = Math.abs(n)
  const units = ['', 'K', 'M', 'B', 'T']
  let unit = abs < 1000 ? 0 : Math.min(4, Math.floor(Math.log10(abs) / 3))
  let scaled = n / 1000 ** unit
  if (unit && Math.abs(Math.round(scaled * 10) / 10) >= 1000 && unit < 4) {
    unit++
    scaled = n / 1000 ** unit
  }
  return (unit ? String(Math.round(scaled * 10) / 10) : String(n)) + units[unit]
}
