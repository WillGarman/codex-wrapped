import { consider, excerptOf } from './prompt-ranks.mjs'
import { roleOf, summarizeAgents } from './swarm.mjs'
import { normalizeModelName } from './models.mjs'

export const MAX_ROLLOUT_LINE_BYTES = 16 * 1024 * 1024

const responseCalls = new Set([
  'apply_patch_call',
  'code_interpreter_call',
  'computer_call',
  'custom_tool_call',
  'file_search_call',
  'function_call',
  'image_generation_call',
  'local_shell_call',
  'mcp_call',
  'tool_search_call',
  'web_search_call',
])
const toolEvents = new Set([
  'collab_agent_spawn_begin',
  'collab_agent_spawn_end',
  'dynamic_tool_call_request',
  'dynamic_tool_call_response',
  'exec_command_begin',
  'exec_command_end',
  'mcp_tool_call_begin',
  'mcp_tool_call_end',
  'patch_apply_begin',
  'patch_apply_end',
  'web_search_begin',
  'web_search_end',
  'image_generation_end',
  'view_image_tool_call',
])
const toolItems = new Set([
  'CollabAgentToolCall',
  'CommandExecution',
  'DynamicToolCall',
  'FileChange',
  'ImageGeneration',
  'ImageView',
  'McpToolCall',
  'WebSearch',
])
const rolloutTypes = new Set([
  'event_msg',
  'response_item',
  'session_meta',
  'token_usage_record',
  'turn_context',
])

function timestamp(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
  ) {
    return NaN
  }
  return Date.parse(value)
}

function identity(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 ? value : undefined
}

function workspace(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 8192) return undefined
  const path = /^[a-z]:[\\/]|^\\\\/i.test(value) ? value.replaceAll('\\', '/').toLowerCase() : value
  return path.replace(/\/+$/, '') || '/'
}

function count(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

function add(left, right) {
  return Math.min(left + right, Number.MAX_SAFE_INTEGER)
}

function tokens(usage) {
  const total = count(usage?.total_tokens)
  if (total !== undefined) return total
  const input = count(usage?.input_tokens)
  const output = count(usage?.output_tokens)
  return input !== undefined && output !== undefined ? add(input, output) : undefined
}

function sortedRecord(entries) {
  return Object.fromEntries(
    [...entries].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
  )
}

// Assign each reconciled amount to the month of its observation. For mirrored
// entries, prefer the per-response timestamp over a delayed cumulative snapshot.
function tallyUsage({ legacy, responses }, months) {
  const copies = new Map()
  let oldTotal = 0,
    newTotal = 0
  for (const { amount } of responses) {
    newTotal = add(newTotal, amount)
    if (amount > 0) copies.set(amount, (copies.get(amount) ?? 0) + 1)
  }
  const unmatched = legacy.filter(({ amount }) => {
    oldTotal = add(oldTotal, amount)
    const remaining = copies.get(amount)
    if (!remaining) return true
    copies.set(amount, remaining - 1)
    return false
  })
  const matched = unmatched.length < legacy.length
  // With no match a skipped snapshot may span several responses. Keep the
  // larger observed stream, just as for the annual total.
  let total = 0,
    first = Infinity,
    uncertain = false
  function include(records) {
    for (const { amount, time, ambiguous } of records) {
      uncertain ||= ambiguous
      const month = new Date(time).getMonth()
      months[month] = add(months[month], amount)
      total = add(total, amount)
      if (amount > 0) first = Math.min(first, time)
    }
  }
  if (matched || newTotal >= oldTotal) include(responses)
  if (matched || oldTotal > newTotal) include(unmatched)
  return { total, first, uncertain }
}

function summarizeFile(year, captureExcerpts, include) {
  const yearStart = new Date(year, 0, 1).getTime()
  const yearEnd = new Date(year + 1, 0, 1).getTime()
  const turns = new Map()
  const userPrompts = new Map()
  const completedPrompts = new Map()
  const responsePrompts = new Map()
  const calls = new Map()
  const launches = new Map()
  const activity = new Map()
  function recordActivity(id, thread, time) {
    const child = identity(thread)
    if (!child) return
    if (!activity.has(child) || activity.get(child).time > time) {
      activity.set(child, { id: identity(id) ?? child, time })
    }
  }
  const intervals = []
  const runtime = new Map()
  let role = 'unknown',
    parent,
    root
  function launch(value, time) {
    const child = identity(value)
    if (child && Number.isFinite(time))
      launches.set(child, Math.min(time, launches.get(child) ?? Infinity))
  }
  const responseUsage = new Set()
  const usageByTurn = new Map()
  const workspaces = new Set()
  let sessionId
  let sessionTime = NaN
  let sessionWorkspace
  let backgroundSession = false
  let hasMetadata = false
  let copiedHistory = false
  let active = false
  let recognized = 0
  let latestTime = -Infinity
  let previousLegacyUsage
  let lastModel = 'Other'
  let turn

  function getTurn(id) {
    if (!id) return (turn ??= {})
    if (!turns.has(id)) turns.set(id, { scoped: true })
    return turns.get(id)
  }

  function recordPrompt(target, id, time, turnId, input) {
    if (!Number.isFinite(time)) return
    const key = id ?? Symbol()
    if (target.has(key) && target.get(key).time <= time) return
    target.set(key, {
      time,
      context: getTurn(turnId),
      fallbackModel: lastModel,
      excerpt: captureExcerpts && !backgroundSession && isInYear(time) ? excerptOf(input) : '',
    })
  }

  function recordCall(id, spawn, time, outcome) {
    if (!Number.isFinite(time)) return
    const key = id ?? Symbol()
    const previous = calls.get(key)
    if (previous) {
      previous.spawn ||= spawn
      previous.time = Math.min(previous.time, time)
      if (outcome !== undefined) previous.outcome = outcome
      return
    }
    if (time >= yearEnd) return
    calls.set(key, { spawn, time, outcome })
  }

  function recordUsage(source, context, amount, time, ambiguous = false) {
    if (!usageByTurn.has(context)) usageByTurn.set(context, { legacy: [], responses: [] })
    usageByTurn.get(context)[source].push({ amount, time, ambiguous })
    active = true
  }

  function recordLegacyUsage(info, time, turnId) {
    const snapshot = tokens(info?.total_token_usage)
    if (snapshot === undefined) return
    const last = tokens(info?.last_token_usage)
    let delta = 0
    if (previousLegacyUsage !== undefined && snapshot > previousLegacyUsage) {
      delta = snapshot - previousLegacyUsage
    } else if (previousLegacyUsage === undefined) {
      delta = isInYear(sessionTime) ? snapshot : Math.min(last ?? 0, snapshot)
    } else if (snapshot < previousLegacyUsage) {
      delta = Math.min(last ?? 0, snapshot)
    }
    // The first cumulative snapshot may include earlier turns. It still
    // belongs in annual usage but cannot be credited to this prompt alone.
    const ambiguous = previousLegacyUsage === undefined && turns.size > 1 && delta > (last ?? 0)
    previousLegacyUsage = snapshot
    if (isInYear(time)) recordUsage('legacy', getTurn(turnId), delta, time, ambiguous)
  }

  function isInYear(time) {
    return time >= yearStart && time < yearEnd
  }

  function line(input) {
    if (typeof input !== 'string' || input.length > MAX_ROLLOUT_LINE_BYTES) return false
    const content = input.trim()
    if (!content) return true
    let row
    try {
      row = JSON.parse(content)
    } catch {
      return false
    }
    if (!rolloutTypes.has(row?.type) || !row.payload || typeof row.payload !== 'object') return true
    const payload = row.payload
    const time = timestamp(row.timestamp)
    recognized += 1
    if (Number.isFinite(time)) latestTime = Math.max(latestTime, time)

    if (row.type === 'session_meta') {
      const id = identity(payload.id) ?? identity(payload.session_id)
      if (hasMetadata) {
        if (recognized === 2 && sessionId && id && id !== sessionId) copiedHistory = true
        return true
      }
      hasMetadata = true
      sessionId = id
      const started = timestamp(payload.timestamp)
      sessionTime = Number.isFinite(started) ? started : time
      sessionWorkspace = workspace(payload.cwd)
      role = roleOf(payload)
      parent =
        identity(payload.parent_thread_id) ??
        identity(payload.source?.subagent?.thread_spawn?.parent_thread_id)
      root = identity(payload.session_id)
      backgroundSession = role === 'subagent' || role === 'other'
      lastModel = normalizeModelName(payload.model)
      active ||= isInYear(sessionTime)
      return true
    }

    const owner = identity(payload.thread_id)
    // A copied prefix can carry an original timestamp or thread ID. Newer copied
    // rollouts also have an explicit child boundary after the foreign header.
    if (copiedHistory && owner !== sessionId) {
      if (row.type === 'event_msg' && payload.type === 'token_count') {
        previousLegacyUsage = tokens(payload.info?.total_token_usage) ?? previousLegacyUsage
      }
      return true
    }
    if (copiedHistory && owner === sessionId) copiedHistory = false
    if (time < sessionTime || (sessionId && owner && owner !== sessionId)) return true
    const inYear = isInYear(time)
    const turnId = identity(payload.turn_id)

    if (row.type === 'turn_context') {
      turn = getTurn(turnId)
      turn.workspace = workspace(payload.cwd) ?? turn.workspace
      if (typeof payload.model === 'string') {
        lastModel = normalizeModelName(payload.model)
        turn.model = lastModel
      }
      return true
    }

    if (row.type === 'token_usage_record') {
      const context = getTurn(turnId)
      if (context.model === undefined && typeof payload.model === 'string') {
        context.model = normalizeModelName(payload.model)
      }
      const amount = tokens(payload.usage)
      const id = identity(payload.response_id)
      if (inYear && amount !== undefined && (!id || !responseUsage.has(id))) {
        if (id) responseUsage.add(id)
        recordUsage('responses', context, amount, time)
      }
      return true
    }

    if (row.type === 'response_item') {
      if (payload.type === 'message' && payload.role === 'user') {
        // Legacy logs can store prompts as bare response items. Recent versions emit user events.
        const firstText = payload.content?.[0]?.text
        if (
          typeof firstText !== 'string' ||
          !/^\s*<(?:environment_context|user_instructions|permissions)\b/.test(firstText)
        ) {
          recordPrompt(responsePrompts, identity(payload.id), time, turnId, payload.content)
        }
      }
      if (responseCalls.has(payload.type)) {
        const id = identity(payload.call_id) ?? identity(payload.id)
        recordCall(id, payload.name === 'spawn_agent', time)
      }
      return true
    }

    if (payload.type === 'task_started' || payload.type === 'turn_started') {
      turn = turnId ? getTurn(turnId) : { scoped: true }
      if (turnId && Number.isFinite(time)) turn.started = time
    } else if (
      payload.type === 'task_complete' ||
      payload.type === 'turn_complete' ||
      payload.type === 'turn_aborted'
    ) {
      const context = turnId && turns.get(turnId)
      if (turnId && Number.isFinite(time)) {
        const to = Math.min(time, yearEnd)
        // Modern terminal events carry their own measured duration. Earlier
        // logs need both boundaries. Never count time between turns.
        const ms = count(payload.duration_ms)
        const start = ms === undefined ? context?.started : time - ms
        if (start !== undefined && !runtime.has(turnId)) {
          const from = Math.max(start, yearStart)
          if (to > from) runtime.set(turnId, [from, to])
        }
        if (context?.started !== undefined) {
          const from = Math.max(context.started, yearStart)
          if (to > from) intervals.push([from, to])
          context.started = undefined
        }
      }
      turn = undefined
    } else if (payload.type === 'user_message') {
      recordPrompt(
        userPrompts,
        identity(payload.message_id) ?? identity(payload.client_id),
        time,
        turnId,
        payload.message,
      )
    } else if (payload.type === 'item_completed' || payload.type === 'item_started') {
      const item = payload.item
      if (payload.type === 'item_completed' && item?.type === 'UserMessage') {
        recordPrompt(completedPrompts, identity(item.id), time, turnId, item.content)
      } else if (item?.type === 'SubAgentActivity' && item.kind === 'started') {
        recordActivity(item.id, item.agent_thread_id, time)
      } else if (toolItems.has(item?.type)) {
        const spawn = item.type === 'CollabAgentToolCall' && item.tool === 'spawn_agent'
        const outcome =
          spawn && payload.type === 'item_completed' && item.status !== undefined
            ? item.status === 'completed'
            : undefined
        if (outcome && Array.isArray(item.receiver_thread_ids)) {
          for (const id of item.receiver_thread_ids) launch(id, time)
        }
        recordCall(identity(item.id), spawn, time, outcome)
      }
    } else if (payload.type === 'token_count') {
      if (Number.isFinite(time)) recordLegacyUsage(payload.info, time, turnId)
    } else if (payload.type === 'sub_agent_activity' && payload.kind === 'started') {
      recordActivity(payload.event_id, payload.agent_thread_id, time)
    } else if (toolEvents.has(payload.type)) {
      if (payload.type === 'collab_agent_spawn_end') launch(payload.new_thread_id, time)
      const spawn = payload.type.startsWith('collab_agent_spawn_')
      const id = identity(payload.call_id)
      if (id || payload.type.endsWith('_begin') || payload.type.endsWith('_request')) {
        const outcome =
          payload.type === 'collab_agent_spawn_end' && Object.hasOwn(payload, 'new_thread_id')
            ? Boolean(identity(payload.new_thread_id))
            : undefined
        recordCall(id, spawn, time, outcome)
      }
    }
    return true
  }

  let finished = false
  function finish() {
    if (finished) return
    finished = true

    const days = new Map()
    const models = new Map()
    const hours = Array(24).fill(0)
    let prompts = 0
    let tools = 0
    let agents = 0
    // A started activity can mirror a successful spawn with a different event ID.
    for (const [child, { id, time }] of activity) {
      if (!launches.has(child)) recordCall(id, true, time, true)
      launch(child, time)
    }
    for (const call of calls.values()) {
      if (!isInYear(call.time)) continue
      tools += 1
      if (call.spawn && call.outcome !== false) agents += 1
    }
    active ||= tools > 0
    const monthlyTokens = Array(12).fill(0)
    const top = []
    for (const [context, usage] of usageByTurn) {
      context.usage = tallyUsage(usage, monthlyTokens)
    }
    if (!backgroundSession) {
      const seenTurns = new Set()
      for (const source of [userPrompts, completedPrompts, responsePrompts]) {
        const records = [...source.values()].filter(({ context }) => !seenTurns.has(context))
        // Several human messages in one turn share a usage counter. Exclude
        // those turns instead of assigning their total to any one message.
        for (const record of records) record.context.messages = (record.context.messages ?? 0) + 1
        for (const { time, context, fallbackModel, excerpt } of records) {
          seenTurns.add(context)
          if (!isInYear(time)) continue
          const date = new Date(time)
          const day = [year, date.getMonth() + 1, date.getDate()]
            .map((part) => String(part).padStart(2, '0'))
            .join('-')
          const model = context.model ?? fallbackModel
          const usage = context.usage
          if (
            context.scoped &&
            context.messages === 1 &&
            usage?.total > 0 &&
            !usage.uncertain &&
            time <= usage.first
          ) {
            consider(top, { day, time, model, tokens: usage.total, excerpt })
          }
          const project = context.workspace ?? sessionWorkspace
          days.set(day, (days.get(day) ?? 0) + 1)
          models.set(model, (models.get(model) ?? 0) + 1)
          hours[date.getHours()] += 1
          prompts += 1
          if (project) workspaces.add(project)
        }
      }
      active ||= prompts > 0
      if (active && workspaces.size === 0 && sessionWorkspace) workspaces.add(sessionWorkspace)
    }
    const total = usageByTurn.size ? monthlyTokens.reduce(add, 0) : null
    include(sessionId, {
      recognized,
      top,
      role,
      parent,
      root,
      sessionTime,
      launches,
      intervals,
      runtime: [...runtime.values()],
      latestTime,
      prompts,
      days,
      hours,
      models,
      workspaces,
      tools,
      agents,
      tokens: total,
      monthlyTokens,
      session: active && !backgroundSession ? 1 : 0,
    })
  }

  return { line, finish }
}

export function createCollector(year, { captureExcerpts = false } = {}) {
  if (!Number.isInteger(year) || year < 2000 || year > 9999) {
    throw new RangeError('Choose a four-digit year from 2000 to 9999.')
  }
  const files = new Map()

  function startFile() {
    return summarizeFile(year, captureExcerpts, (id, summary) => {
      if (summary.recognized === 0) return
      const key = id ?? Symbol()
      const previous = files.get(key)
      if (
        !previous ||
        summary.recognized > previous.recognized ||
        (summary.recognized === previous.recognized && summary.latestTime > previous.latestTime)
      ) {
        files.set(key, summary)
      }
    })
  }

  function preview() {
    const top = []
    let sessions = 0
    let prompts = 0
    let tools = 0
    let agents = 0
    let tokens = null
    const monthlyTokens = Array(12).fill(0)
    const projects = new Set()
    const days = new Map()
    const hours = Array(24).fill(0)
    const models = new Map()

    // A parent can confirm a child even when its own header omits its role.
    const children = new Set()
    for (const [id, file] of files) {
      for (const child of file.launches.keys()) if (child !== id) children.add(child)
    }
    for (const [id, file] of files) {
      tools += file.tools
      agents += file.agents
      if (file.tokens !== null) {
        tokens = add(tokens ?? 0, file.tokens)
        file.monthlyTokens.forEach((value, i) => {
          monthlyTokens[i] = add(monthlyTokens[i], value)
        })
      }
      if (children.has(id)) continue
      for (const row of file.top) consider(top, row)
      sessions += file.session
      prompts += file.prompts
      for (const project of file.workspaces) projects.add(project)
      for (const [day, amount] of file.days) days.set(day, (days.get(day) ?? 0) + amount)
      for (const [model, amount] of file.models)
        models.set(model, (models.get(model) ?? 0) + amount)
      file.hours.forEach((amount, hour) => {
        hours[hour] += amount
      })
    }

    const agentStats = summarizeAgents(files, year, tokens)
    const topPrompts = top.map(({ day, model, tokens }) => ({ day, model, tokens }))
    const report = {
      version: 1,
      ...(top.length ? { topPrompts } : {}),
      ...agentStats,
      year,
      sessions,
      prompts,
      projects: projects.size,
      tools,
      agents,
      tokens,
      ...(tokens !== null && tokens < Number.MAX_SAFE_INTEGER ? { monthlyTokens } : {}),
      days: sortedRecord(days),
      hours,
      models: sortedRecord(models),
    }
    return { report, excerpts: captureExcerpts ? top.map((row) => row.excerpt) : [] }
  }

  return { startFile, result: () => preview().report, preview }
}
