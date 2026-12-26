import test from 'node:test'
import assert from 'node:assert/strict'
import { normalize, derive, demo } from '../src/report.ts'
import { storyLines } from '../src/storyLines.ts'

test('the story uses the first active date and the same earliest winning run as the calendar', () => {
  const s = normalize({
    version: 1,
    year: 2025,
    projects: 1,
    prompts: 7,
    sessions: 5,
    agents: 0,
    tools: 2,
    tokens: null,
    days: { '2025-09-02': 1, '2025-08-15': 1, '2025-09-01': 2, '2025-11-01': 2, '2025-11-02': 1 },
    hours: Array.from({ length: 24 }, (_, i) => ({ 0: 3, 5: 1, 6: 2, 23: 1 })[i] ?? 0),
    models: { Other: 7 },
  })
  const lines = storyLines(s, derive(s))
  assert.match(lines.Prompts.second, /August 15/)
  assert.match(lines.Streak.second, /September 1\./)
  assert.equal(lines['Peak hour'].first, 'You sent 4 prompts')
  assert.deepEqual(lines['Peak hour'].hours, [0, 6])
  assert.match(lines['Peak month'].second, /5 different days/)
  assert.equal(lines.Models, undefined)
  assert.equal(lines['Top prompts'], undefined)
  assert.match(lines.Agents.second, /5 sessions/)
})

test('setups use real totals and do not name the correct choices', () => {
  const s = demo(2025)
  const d = derive(s)
  const lines = storyLines(s, d)
  assert.match(lines.Agents.first, /6 subagents/)
  assert.equal(lines['Top prompts'].second, '1,482,316 tokens.')
  assert.ok(!JSON.stringify(lines).includes(d.topModel))
  assert.ok(!JSON.stringify(lines).includes(s.topPrompts[0].day))
  assert.ok(!JSON.stringify(lines['Peak month']).includes('January'))
  assert.match(lines.Models.second, new RegExp(s.models[d.topModel].toLocaleString('en-US')))
})

test('the hour comparison requires a strict lead and activity in both windows', () => {
  const base = demo(2025)
  const hourLine = (counts) => {
    const hours = Array.from({ length: 24 }, (_, i) => counts[i] ?? 0)
    const s = { ...base, hours }
    return storyLines(s, derive(s))['Peak hour']
  }
  assert.match(hourLine({ 10: 4, 20: 5 }).second, /than before noon/)
  assert.match(hourLine({ 7: 4, 13: 3 }).second, /than after noon/)
  assert.equal(hourLine({ 2: 1, 10: 3, 23: 4 }).second, 'after 8 PM.')
  assert.equal(hourLine({ 22: 17 }).first, 'You sent 17 prompts')
})
