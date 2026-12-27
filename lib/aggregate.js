/**
 * Pure usage extraction and time-bucket aggregation for the usage dashboard.
 *
 * The only source of truth is the DSH session log. This module turns durable
 * `assistant/message` and `compaction/summary` events into compact usage calls
 * and rolls them into local-time hourly, daily, weekly, and monthly buckets.
 */

/** Number of buckets shown in each time window. */
export const WINDOW_SIZES = Object.freeze({
  hour: 24,
  day: 30,
  week: 12,
  month: 12,
})

const UNKNOWN = 'unknown'
const HOUR_MS = 60 * 60 * 1000

/** Whether a value is a finite number. */
function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

/** Whether a value is a non-empty string. */
function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== ''
}

/** Pad a number to two digits. */
function pad2(value) {
  return String(value).padStart(2, '0')
}

/** Normalize a possibly missing token counter. */
function tokenCount(value) {
  return isFiniteNumber(value) && value > 0 ? value : 0
}

/**
 * Read a provider-reported TokenUsage object.
 *
 * DSH token buckets are disjoint: uncached input, output, cache read, and cache
 * write. A usage object without finite input and output counters is treated as
 * unreported rather than silently zero-filled.
 * @param usage - candidate `usage` value from a session event.
 * @returns normalized counters, or null when no usable report exists.
 */
export function readUsage(usage) {
  if (usage === null || typeof usage !== 'object' || Array.isArray(usage)) return null
  if (!isFiniteNumber(usage.inputTokens) || usage.inputTokens < 0) return null
  if (!isFiniteNumber(usage.outputTokens) || usage.outputTokens < 0) return null
  return {
    inputTokens: tokenCount(usage.inputTokens),
    outputTokens: tokenCount(usage.outputTokens),
    cacheReadTokens: tokenCount(usage.cacheReadTokens),
    cacheWriteTokens: tokenCount(usage.cacheWriteTokens),
  }
}

/** Sum the four disjoint token buckets. */
export function totalTokensOf(route) {
  return route.inputTokens + route.outputTokens + route.cacheReadTokens + route.cacheWriteTokens
}

/**
 * Extract usage-bearing calls from one session's own event range.
 *
 * Events at or below `inheritedEventCount` belong to a fork ancestor and are
 * skipped so a forked child never double-counts the parent's usage. Route state
 * is tracked from `model/selection`, `request/context`, `request/header`,
 * `assistant/message`, and `compaction/summary`; a call's own source wins.
 * @param events - raw session events, in sequence order.
 * @param inheritedEventCount - count of fork-inherited events at the start.
 * @param sessionId - optional session id retained on each call.
 * @returns calls, unmetered call count, and own events inspected.
 */
export function extractCallsFromEvents(events, inheritedEventCount = 0, sessionId) {
  const calls = []
  let provider = ''
  let model = ''
  let unmetered = 0
  let eventsScanned = 0
  const inherited = Number.isFinite(Number(inheritedEventCount)) ? Number(inheritedEventCount) : 0

  const remember = (nextProvider, nextModel) => {
    if (isNonEmptyString(nextProvider)) provider = nextProvider.trim()
    if (isNonEmptyString(nextModel)) model = nextModel.trim()
  }
  const routeOf = () => ({
    provider: provider || UNKNOWN,
    model: model || UNKNOWN,
  })

  for (const event of Array.isArray(events) ? events : []) {
    if (event === null || typeof event !== 'object') continue
    const seq = Number(event.seq)
    if (Number.isFinite(seq) && seq < inherited) continue
    eventsScanned += 1

    const data = event.data
    switch (event.type) {
      case 'model/selection':
        remember(data?.provider, data?.model)
        break
      case 'request/context':
        remember(data?.provider, data?.model)
        break
      case 'request/header':
        remember(data?.header?.config?.provider, data?.header?.config?.model)
        break
      case 'assistant/message': {
        const source = data?.message?.source
        if (source?.kind === 'model') remember(source.provider, source.model)
        const usage = readUsage(data?.usage)
        if (usage === null) {
          unmetered += 1
          break
        }
        if (!isFiniteNumber(event.time)) break
        calls.push({
          time: event.time,
          sessionId,
          ...routeOf(),
          ...usage,
        })
        break
      }
      case 'compaction/summary': {
        remember(data?.provider, data?.model)
        const usage = readUsage(data?.usage)
        if (usage === null) {
          unmetered += 1
          break
        }
        if (!isFiniteNumber(event.time)) break
        calls.push({
          time: event.time,
          sessionId,
          ...routeOf(),
          ...usage,
        })
        break
      }
      default:
        break
    }
  }

  return { calls, unmetered, eventsScanned }
}

/**
 * Resolve and validate an IANA time zone, defaulting to UTC when absent.
 * @param input - candidate time zone.
 * @returns canonical IANA time zone.
 * @throws RangeError when a supplied time zone is unsupported.
 */
export function resolveTimeZone(input) {
  if (input === null || input === undefined || input === '') return 'UTC'
  if (typeof input !== 'string') throw new RangeError('Time zone must be a string.')
  const candidate = input.trim()
  if (candidate === '') return 'UTC'
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: candidate }).resolvedOptions().timeZone || 'UTC'
  } catch {
    throw new RangeError(`Unsupported time zone: ${candidate}`)
  }
}

/** Create the local-parts formatter for one time zone. */
function partsFormatter(timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
}

/** Read calendar parts of one instant in the formatter's time zone. */
function localParts(formatter, time) {
  const parts = {}
  for (const part of formatter.formatToParts(new Date(time))) {
    if (part.type !== 'literal') parts[part.type] = part.value
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  }
}

/** Calendar date arithmetic in the local wall-clock domain. */
function shiftDate(year, month, day, deltaDays) {
  const date = new Date(Date.UTC(year, month - 1, day + deltaDays))
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  }
}

/** Local calendar day key. */
function dateKey(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`
}

/** Local month key. */
function monthKey(year, month) {
  return `${year}-${pad2(month)}`
}

/** Add calendar months without relying on the process time zone. */
function shiftMonth(year, month, deltaMonths) {
  const total = year * 12 + (month - 1) + deltaMonths
  return {
    year: Math.floor(total / 12),
    month: ((total % 12) + 12) % 12 + 1,
  }
}

/** Monday of the local calendar week containing the date. */
function mondayOf(year, month, day) {
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return shiftDate(year, month, day, -((weekday + 6) % 7))
}

/** Local wall-clock ISO-like string, without an offset suffix. */
function localStamp(year, month, day, hour = 0) {
  return `${dateKey(year, month, day)}T${pad2(hour)}:00:00`
}

/** Add a local-day bucket to a series map. */
function createBucket(key, start, end) {
  return { key, start, end, routes: new Map() }
}

/** Add one call to one bucket's provider/model route table. */
function addToBucket(bucket, call) {
  if (bucket === undefined) return
  const routeKey = `${call.provider}\u0000${call.model}`
  let route = bucket.routes.get(routeKey)
  if (route === undefined) {
    route = {
      provider: call.provider,
      model: call.model,
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      totalTokens: 0,
    }
    bucket.routes.set(routeKey, route)
  }
  route.requests += 1
  route.inputTokens += call.inputTokens
  route.outputTokens += call.outputTokens
  route.cacheReadTokens += call.cacheReadTokens
  route.cacheWriteTokens += call.cacheWriteTokens
  route.totalTokens += totalTokensOf(call)
}

/** Sort routes by token total, then calls, then provider/model. */
function sortedRoutes(map) {
  return [...map.values()].sort((left, right) =>
    right.totalTokens - left.totalTokens
    || right.requests - left.requests
    || left.provider.localeCompare(right.provider)
    || left.model.localeCompare(right.model))
}

/** Finalize a bucket for JSON transport. */
function finalizeBucket(bucket) {
  return {
    key: bucket.key,
    start: bucket.start,
    end: bucket.end,
    routes: sortedRoutes(bucket.routes),
  }
}

/** Build the empty bucket sequence for one granularity. */
function buildBuckets(granularity, nowParts) {
  const buckets = []
  if (granularity === 'hour') {
    const base = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day, nowParts.hour)
    for (let offset = WINDOW_SIZES.hour - 1; offset >= 0; offset -= 1) {
      const instant = new Date(base - offset * HOUR_MS)
      const year = instant.getUTCFullYear()
      const month = instant.getUTCMonth() + 1
      const day = instant.getUTCDate()
      const hour = instant.getUTCHours()
      const key = `${dateKey(year, month, day)} ${pad2(hour)}:00`
      const next = new Date(base - (offset - 1) * HOUR_MS)
      const nextStamp = localStamp(
        next.getUTCFullYear(),
        next.getUTCMonth() + 1,
        next.getUTCDate(),
        next.getUTCHours(),
      )
      buckets.push(createBucket(key, localStamp(year, month, day, hour), nextStamp))
    }
    return buckets
  }
  if (granularity === 'day') {
    for (let offset = WINDOW_SIZES.day - 1; offset >= 0; offset -= 1) {
      const date = shiftDate(nowParts.year, nowParts.month, nowParts.day, -offset)
      const next = shiftDate(date.year, date.month, date.day, 1)
      buckets.push(createBucket(
        dateKey(date.year, date.month, date.day),
        localStamp(date.year, date.month, date.day),
        localStamp(next.year, next.month, next.day),
      ))
    }
    return buckets
  }
  if (granularity === 'week') {
    const current = mondayOf(nowParts.year, nowParts.month, nowParts.day)
    for (let offset = WINDOW_SIZES.week - 1; offset >= 0; offset -= 1) {
      const monday = shiftDate(current.year, current.month, current.day, -offset * 7)
      const nextMonday = shiftDate(monday.year, monday.month, monday.day, 7)
      buckets.push(createBucket(
        dateKey(monday.year, monday.month, monday.day),
        localStamp(monday.year, monday.month, monday.day),
        localStamp(nextMonday.year, nextMonday.month, nextMonday.day),
      ))
    }
    return buckets
  }
  if (granularity === 'month') {
    for (let offset = WINDOW_SIZES.month - 1; offset >= 0; offset -= 1) {
      const month = shiftMonth(nowParts.year, nowParts.month, -offset)
      const next = shiftMonth(month.year, month.month, 1)
      buckets.push(createBucket(
        monthKey(month.year, month.month),
        localStamp(month.year, month.month, 1),
        localStamp(next.year, next.month, 1),
      ))
    }
    return buckets
  }
  throw new RangeError(`Unknown granularity: ${granularity}`)
}

/** Build the full report from extracted calls. */
export function buildReport(calls, options = {}) {
  const timeZone = resolveTimeZone(options.timeZone)
  const now = isFiniteNumber(options.now) ? options.now : Date.now()
  const formatter = partsFormatter(timeZone)
  const nowParts = localParts(formatter, now)

  const series = {}
  const indexes = {}
  for (const granularity of ['hour', 'day', 'week', 'month']) {
    const buckets = buildBuckets(granularity, nowParts)
    series[granularity] = buckets
    indexes[granularity] = new Map(buckets.map(bucket => [bucket.key, bucket]))
  }

  for (const call of Array.isArray(calls) ? calls : []) {
    if (call === null || typeof call !== 'object' || !isFiniteNumber(call.time)) continue
    const parts = localParts(formatter, call.time)
    const dayKey = dateKey(parts.year, parts.month, parts.day)
    const monday = mondayOf(parts.year, parts.month, parts.day)
    const keys = {
      hour: `${dayKey} ${pad2(parts.hour)}:00`,
      day: dayKey,
      week: dateKey(monday.year, monday.month, monday.day),
      month: monthKey(parts.year, parts.month),
    }
    for (const granularity of ['hour', 'day', 'week', 'month']) {
      addToBucket(indexes[granularity].get(keys[granularity]), call)
    }
  }

  const resultSeries = {}
  for (const granularity of ['hour', 'day', 'week', 'month']) {
    const buckets = series[granularity]
    resultSeries[granularity] = {
      from: buckets[0]?.start ?? null,
      to: buckets[buckets.length - 1]?.end ?? null,
      buckets: buckets.map(finalizeBucket),
    }
  }

  const scan = options.scan && typeof options.scan === 'object'
    ? {
      sessions: Number(scanValue(options.scan, 'sessions')),
      sessionsWithUsage: Number(scanValue(options.scan, 'sessionsWithUsage')),
      eventsScanned: Number(scanValue(options.scan, 'eventsScanned')),
      calls: Number(scanValue(options.scan, 'calls')),
      unmetered: Number(scanValue(options.scan, 'unmetered')),
      failedSessions: Number(scanValue(options.scan, 'failedSessions')),
    }
    : undefined

  return {
    generatedAt: now,
    timeZone,
    windowSizes: { ...WINDOW_SIZES },
    series: resultSeries,
    ...(scan === undefined ? {} : { scan }),
  }
}

/** Read a non-negative integer scan counter. */
function scanValue(scan, key) {
  const value = scan[key]
  return isFiniteNumber(value) && value >= 0 ? Math.floor(value) : 0
}
