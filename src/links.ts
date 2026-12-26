import { readSwarm, type Swarm } from './report.ts'
/** Read existing v1 links. New cards omit profile labels. */
export const CARD_PERSONAS = [
  'Night Owl',
  'Early Bird',
  'The Architect',
  'Toolsmith',
  'Steady Builder',
  'Sprint Pilot',
] as const

type Appearance = {
  year: number
  color: number
  style: number
  format: number
  demo: boolean
}

export type Card = Appearance &
  (
    | {
        swarm?: Swarm
        prompts: number
        agents: number
        tools: number
        sessions: number
        activeDays: number
        streak: number
        tokens: number | null
        persona?: string
      }
    | { style: 4; swarm: Swarm }
  )

function integer(n: unknown, min: number, max: number): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max
}

function valid(card: Card): boolean {
  if (!card || typeof card !== 'object') return false
  if (
    !integer(card.year, 1900, 9999) ||
    !integer(card.color, 0, 4) ||
    !integer(card.style, 0, 4) ||
    !integer(card.format, 0, 2) ||
    typeof card.demo !== 'boolean'
  )
    return false
  if (card.style === 4 && card.swarm) {
    readSwarm(card.swarm)
    return true
  }
  if (!('prompts' in card)) return false
  const daysInYear =
    card.year % 4 === 0 && (card.year % 100 !== 0 || card.year % 400 === 0) ? 366 : 365
  return (
    [card.prompts, card.agents, card.tools, card.sessions].every((n) =>
      integer(n, 0, 1_000_000_000),
    ) &&
    integer(card.activeDays, 0, daysInYear) &&
    integer(card.streak, 0, card.activeDays) &&
    (card.tokens === null || integer(card.tokens, 0, Number.MAX_SAFE_INTEGER)) &&
    (card.persona === undefined || CARD_PERSONAS.some((p) => p === card.persona))
  )
}

export const sharePrefix = '/share/'

/** Share only versioned, fixed-position integers. */
export function encodeCard(card: Card): string {
  if (!valid(card)) throw new Error('Invalid share card.')
  if (card.style === 4 && card.swarm) {
    const s = card.swarm
    return sharePath([
      3,
      card.year,
      s.spawned,
      s.maxInSession ?? -1,
      s.peakParallel ?? -1,
      s.mainTokens ?? -1,
      s.subagentTokens ?? -1,
      s.otherTokens ?? -1,
      card.color,
      card.format,
      Number(card.demo),
    ])
  }
  if (!('prompts' in card)) throw new Error('Invalid share card.')
  return sharePath([
    card.persona === undefined ? 2 : 1,
    card.year,
    card.prompts,
    card.agents,
    card.tools,
    card.sessions,
    card.activeDays,
    card.streak,
    card.tokens ?? -1,
    ...(card.persona === undefined ? [] : [CARD_PERSONAS.findIndex((p) => p === card.persona)]),
    card.color,
    card.style,
    card.format,
    Number(card.demo),
  ])
}

function sharePath(data: number[]) {
  return (
    sharePrefix +
    btoa(JSON.stringify(data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  )
}

/** Keep old fragments readable locally, without redirecting them to the server. */
export function decodeCard(location: string): Card | null {
  if (typeof location !== 'string' || location.length > 257) return null
  const encoded = location.match(/^(?:\/share\/|#card=)([A-Za-z0-9_-]{1,250})$/)?.[1]
  if (!encoded) return null
  const path = sharePrefix + encoded
  try {
    const json = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'))
    const data: unknown = JSON.parse(json)
    if (!Array.isArray(data) || !data.every(Number.isSafeInteger)) return null
    if (data[0] === 3 && data.length === 11) {
      const [, year, spawned, max, peak, main, sub, other, color, format, demo] = data
      const optional = (n: number) => (n === -1 ? null : n)
      const swarm = readSwarm({
        spawned,
        maxInSession: optional(max),
        peakParallel: optional(peak),
        mainTokens: optional(main),
        subagentTokens: optional(sub),
        otherTokens: optional(other),
      })
      const card: Card = { year, swarm, style: 4, color, format, demo: demo === 1 }
      return valid(card) && encodeCard(card) === path ? card : null
    }
    if (!((data.length === 14 && data[0] === 1) || (data.length === 13 && data[0] === 2)))
      return null
    if (data[0] === 2) data.splice(9, 0, -1)
    const [
      version,
      year,
      prompts,
      agents,
      tools,
      sessions,
      activeDays,
      streak,
      tokens,
      persona,
      color,
      style,
      format,
      demo,
    ] = data
    if (
      (version === 1 && !integer(persona, 0, CARD_PERSONAS.length - 1)) ||
      (demo !== 0 && demo !== 1)
    )
      return null
    const card: Card = {
      year,
      prompts,
      agents,
      tools,
      sessions,
      activeDays,
      streak,
      tokens: tokens === -1 ? null : tokens,
      ...(version === 1 ? { persona: CARD_PERSONAS[persona] } : {}),
      color,
      style,
      format,
      demo: demo === 1,
    }
    if (!valid(card) || encodeCard(card) !== path) return null
    return card
  } catch {
    return null
  }
}
