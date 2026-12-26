/** Read existing v1 links. New cards omit profile labels. */
export const CARD_PERSONAS = [
  'Night Owl',
  'Early Bird',
  'The Architect',
  'Toolsmith',
  'Steady Builder',
  'Sprint Pilot',
] as const

export type Card = {
  year: number
  prompts: number
  agents: number
  tools: number
  sessions: number
  activeDays: number
  streak: number
  tokens: number | null
  persona?: string
  color: number
  style: number
  format: number
  demo: boolean
}

function integer(n: unknown, min: number, max: number): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max
}

function valid(card: Card): boolean {
  if (!card || typeof card !== 'object') return false
  const daysInYear =
    card.year % 4 === 0 && (card.year % 100 !== 0 || card.year % 400 === 0) ? 366 : 365
  return (
    integer(card.year, 1900, 9999) &&
    [card.prompts, card.agents, card.tools, card.sessions].every((n) =>
      integer(n, 0, 1_000_000_000),
    ) &&
    integer(card.activeDays, 0, daysInYear) &&
    integer(card.streak, 0, card.activeDays) &&
    (card.tokens === null || integer(card.tokens, 0, Number.MAX_SAFE_INTEGER)) &&
    (card.persona === undefined || CARD_PERSONAS.some((p) => p === card.persona)) &&
    integer(card.color, 0, 4) &&
    integer(card.style, 0, 4) &&
    integer(card.format, 0, 2) &&
    typeof card.demo === 'boolean'
  )
}

/** Versioned, fixed-position integers only; the fragment never contains report details. */
export function encodeCard(card: Card): string {
  if (!valid(card)) throw new Error('Invalid share card.')
  const data = [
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
  ]
  return (
    '#card=' + btoa(JSON.stringify(data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  )
}

/** Reject malformed, oversized, noncanonical, and unsupported fragments. */
export function decodeCard(hash: string): Card | null {
  if (typeof hash !== 'string' || hash.length > 256 || !/^#card=[A-Za-z0-9_-]+$/.test(hash))
    return null
  try {
    const encoded = hash.slice(6)
    const json = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'))
    const data: unknown = JSON.parse(json)
    if (
      !Array.isArray(data) ||
      !((data.length === 14 && data[0] === 1) || (data.length === 13 && data[0] === 2)) ||
      !data.every(Number.isSafeInteger)
    )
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
    if (!valid(card) || encodeCard(card) !== hash) return null
    return card
  } catch {
    return null
  }
}
