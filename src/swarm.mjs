// Only explicit agent threads count as spawns. Internal reviews and compaction
// may have their own usage but aren't agents launched by the user.
export function roleOf({ source, thread_source: thread }) {
  if (
    source?.subagent?.thread_spawn ||
    source?.subagent === 'thread_spawn' ||
    source === 'subagent'
  )
    return 'subagent'
  if (
    source?.subagent ||
    source?.internal ||
    ['guardian_review', 'memory_consolidation'].includes(thread)
  )
    return 'other'
  if (thread === 'subagent') return 'subagent'
  if (thread === 'user' || ['cli', 'vscode', 'exec', 'mcp'].includes(source)) return 'main'
  return 'unknown'
}

// Merge intervals within a thread before counting overlaps across threads.
// Endpoints are exclusive: back-to-back turns never count as parallel.
function addIntervals(events, intervals) {
  let end = -Infinity
  let duration = 0
  for (const [a, b] of intervals.sort(([x], [y]) => x - y)) {
    if (b <= end) continue
    duration += b - Math.max(a, end)
    if (a <= end) events?.pop()
    else events?.push([a, 1])
    events?.push([b, -1])
    end = b
  }
  return duration
}

export function summarizeAgents(files, year, tokens) {
  const start = new Date(year, 0, 1).getTime()
  const end = new Date(year + 1, 0, 1).getTime()
  const parents = new Map()
  const created = new Map()
  const roots = new Map()
  for (const [id, file] of files) {
    for (const [child, time] of file.launches) {
      if (child === id) continue
      if (!parents.has(child)) parents.set(child, id)
      created.set(child, Math.min(created.get(child) ?? Infinity, time))
    }
  }
  for (const [id, file] of files) {
    if (file.role !== 'subagent' && !created.has(id)) continue
    if (file.parent && file.parent !== id) parents.set(id, file.parent)
    if (file.root && file.root !== id) roots.set(id, file.root)
    if (typeof id === 'string' && Number.isFinite(file.sessionTime))
      created.set(id, file.sessionTime)
  }

  function rootFor(id) {
    if (!parents.has(id) && !roots.has(id)) return
    const path = new Set()
    let node = id
    while (parents.has(node) && !roots.has(node)) {
      if (path.has(node)) return
      path.add(node)
      node = parents.get(node)
    }
    const root = roots.get(node) ?? node
    for (const key of path) roots.set(key, root)
    return root
  }

  const perSession = new Map()
  let spawned = 0,
    maxInSession = null,
    peakParallel = null
  for (const [id, time] of created) {
    if (time < start || time >= end) continue
    spawned++
    const root = rootFor(id)
    if (root === undefined) continue
    const n = (perSession.get(root) ?? 0) + 1
    perSession.set(root, n)
    maxInSession = Math.max(maxInSession ?? 0, n)
  }
  const timelines = new Map()
  const times = { main: 0, subagent: 0 }
  const totals = { main: null, subagent: null, other: null }
  for (const [id, file] of files) {
    let role = file.role
    if (created.has(id)) role = 'subagent'
    if (role === 'unknown') role = file.prompts ? 'main' : 'other'
    if (file.tokens !== null) totals[role] = (totals[role] ?? 0) + file.tokens
    // Merge overlaps in each thread, but concurrent agents each contribute.
    if (role !== 'other') times[role] += addIntervals(null, file.runtime)
    if (role !== 'subagent' || !file.intervals.length) continue
    const root = rootFor(id)
    if (root === undefined) continue
    if (!timelines.has(root)) timelines.set(root, [])
    addIntervals(timelines.get(root), file.intervals)
  }
  for (const events of timelines.values()) {
    let active = 0
    for (const [, delta] of events.sort(([a, x], [b, y]) => a - b || x - y)) {
      active += delta
      peakParallel = Math.max(peakParallel ?? 0, active)
    }
  }
  const measured = times.main + times.subagent
  const result =
    measured > 0 && Number.isSafeInteger(measured)
      ? { runtime: { mainMs: times.main || null, subagentMs: times.subagent || null } }
      : {}
  if (!spawned && totals.subagent === null && peakParallel === null) return result
  // A saturated overall counter can't support an exact breakdown.
  if ((totals.main ?? 0) + (totals.subagent ?? 0) + (totals.other ?? 0) !== (tokens ?? 0))
    return result
  const swarm = {
    spawned,
    maxInSession,
    peakParallel,
    mainTokens: totals.main,
    subagentTokens: totals.subagent,
    otherTokens: totals.other,
  }
  return { ...result, swarm }
}
