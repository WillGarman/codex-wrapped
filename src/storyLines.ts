import { compact, type Derived, type Summary } from './report.ts'

export const chapters = [
  'Prompts',
  'Streak',
  'Peak month',
  'Peak hour',
  'Top prompts',
  'Agents',
  'Runtime',
  'Models',
] as const
export type Chapter = (typeof chapters)[number]

const date = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })
const when = (day: string) => date.format(new Date(day + 'T00:00Z'))
const count = (n: number, noun: string) =>
  (n >= 10000000 ? compact(n) : n.toLocaleString('en-US')) + ' ' + noun + (n === 1 ? '' : 's')

function line(first: string, second: string, hours?: readonly [number, number]) {
  const words = (first + ' ' + second).split(' ').length
  const readingTime = Math.max(2450, 1350 + 155 * words)
  return { first, second, hours, duration: readingTime + 500 }
}
export type StoryLine = ReturnType<typeof line>

const periods = [
  [0, 6, 'between midnight and 6 AM.'],
  [6, 12, 'between 6 AM and noon.'],
  [12, 17, 'between noon and 5 PM.'],
  [17, 20, 'between 5 and 8 PM.'],
  [20, 24, 'after 8 PM.'],
] as const

function hourLine(s: Summary, peak: number) {
  const total = (a: number, b: number) => s.hours.slice(a, b).reduce((sum, n) => sum + n, 0)
  // Use a comparison only when the shorter window really did win.
  if (peak >= 20 && total(20, 24) > total(0, 12) && total(0, 12) > 0)
    return line('You sent more prompts', 'after 8 PM than before noon.', [20, 24])
  if (peak >= 5 && peak < 9 && total(5, 9) > total(12, 24) && total(12, 24) > 0)
    return line('You sent more prompts', 'from 5 to 9 AM than after noon.', [5, 9])
  const [start, end, label] = periods.find(([a, b]) => peak >= a && peak < b)!
  return line('You sent ' + count(total(start, end), 'prompt'), label, [start, end])
}

// The setup gives a clue without giving away a quiz answer. Omit a setup
// when a sparse year doesn't have enough information to tell that story.
export function storyLines(s: Summary, d: Derived): Partial<Record<Chapter, StoryLine>> {
  const { peakParallel, maxInSession } = s.swarm ?? {}
  const top = s.topPrompts?.[0]
  const modelCount = s.models[d.topModel]
  const lines: Partial<Record<Chapter, StoryLine>> = {
    Prompts: line('Your first prompt of ' + s.year, 'came on ' + when(d.firstDay) + '.'),
    'Peak hour': hourLine(s, d.peakHour),
    Runtime: line('What if Codex worked', 'eight-hour days?'),
  }
  if (d.streak > 1) {
    lines.Streak = line('Your longest streak', 'started on ' + when(d.streakStart) + '.')
  }
  if (s.tokens && s.monthlyTokens) {
    lines['Peak month'] = line(
      'Your total for ' + s.year + '?',
      compact(s.tokens) + (s.tokens === 1 ? ' token.' : ' tokens.'),
    )
  } else if (d.activeDays > 1) {
    lines['Peak month'] = line('You used Codex on', count(d.activeDays, 'different day') + '.')
  }
  if (top && s.prompts > 1) {
    lines['Top prompts'] = line('One prompt alone used', count(top.tokens, 'token') + '.')
  }
  if (peakParallel && peakParallel > 1) {
    lines.Agents = line('You had ' + count(peakParallel, 'subagent'), 'working at once.')
  } else if (maxInSession && maxInSession > 1) {
    lines.Agents = line('In one session, Codex', 'started ' + count(maxInSession, 'subagent') + '.')
  } else if (s.sessions > 1) {
    lines.Agents = line(
      'You and Codex worked together',
      'across ' + count(s.sessions, 'session') + '.',
    )
  }
  if (d.topModel !== 'Other' && modelCount > 1) {
    lines.Models =
      modelCount === s.prompts
        ? line('One model handled', 'all ' + count(s.prompts, 'prompt') + '.')
        : line(
            'Of your ' + count(s.prompts, 'prompt') + ',',
            modelCount.toLocaleString('en-US') + ' went to one model.',
          )
  }
  return lines
}
