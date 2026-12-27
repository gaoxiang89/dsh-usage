import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildReport,
  extractCallsFromEvents,
  readUsage,
  resolveTimeZone,
  totalTokensOf,
  WINDOW_SIZES,
} from '../lib/aggregate.js'

const usage = (inputTokens, outputTokens, cacheReadTokens = 0, cacheWriteTokens = 0) => ({
  inputTokens,
  outputTokens,
  cacheReadTokens,
  cacheWriteTokens,
})

test('readUsage accepts finite disjoint counters and rejects missing counters', () => {
  assert.deepEqual(readUsage(usage(10, 5, 3, 2)), {
    inputTokens: 10,
    outputTokens: 5,
    cacheReadTokens: 3,
    cacheWriteTokens: 2,
  })
  assert.equal(readUsage({ inputTokens: 10 }), null)
  assert.equal(readUsage({ inputTokens: 10, outputTokens: -1 }), null)
  assert.equal(readUsage({ inputTokens: Number.NaN, outputTokens: 1 }), null)
  assert.equal(readUsage(null), null)
  assert.equal(readUsage('usage'), null)
  assert.equal(readUsage([]), null)
})

test('extractCallsFromEvents reads messages, compaction summaries, and route fallback', () => {
  const events = [
    { type: 'request/header', seq: 0, time: 1, data: { header: { config: { provider: 'p1', model: 'm1' } } } },
    {
      type: 'assistant/message', seq: 1, time: 100,
      data: {
        message: { source: { kind: 'model', provider: 'p1', model: 'm1' } },
        usage: usage(100, 20, 30, 5),
      },
    },
    {
      type: 'assistant/message', seq: 2, time: 200,
      data: {
        message: { source: { kind: 'model', provider: 'p2', model: 'm2' } },
        usage: usage(50, 10),
      },
    },
    {
      type: 'assistant/message', seq: 3, time: 300,
      data: { message: { source: { kind: 'model', provider: 'p2', model: 'm2' } } },
    },
    {
      type: 'compaction/summary', seq: 4, time: 400,
      data: { provider: 'p3', model: 'm3', usage: usage(7, 3) },
    },
    {
      type: 'assistant/message', seq: 5, time: 500,
      data: {
        message: { source: { kind: 'model', provider: 'p3', model: 'm3' } },
        usage: { inputTokens: 1 },
      },
    },
    {
      type: 'assistant/message', seq: 6, time: 600,
      data: { message: { source: { kind: 'model' } }, usage: usage(9, 1) },
    },
  ]

  const result = extractCallsFromEvents(events, 0, 's1')
  assert.equal(result.eventsScanned, 7)
  assert.equal(result.unmetered, 2)
  assert.equal(result.calls.length, 4)
  assert.deepEqual(
    result.calls.map(call => ({
      time: call.time,
      provider: call.provider,
      model: call.model,
      total: totalTokensOf(call),
      sessionId: call.sessionId,
    })),
    [
      { time: 100, provider: 'p1', model: 'm1', total: 155, sessionId: 's1' },
      { time: 200, provider: 'p2', model: 'm2', total: 60, sessionId: 's1' },
      { time: 400, provider: 'p3', model: 'm3', total: 10, sessionId: 's1' },
      { time: 600, provider: 'p3', model: 'm3', total: 10, sessionId: 's1' },
    ],
  )
})

test('extractCallsFromEvents skips fork-inherited events and route state', () => {
  const events = [
    { type: 'request/header', seq: 0, time: 1, data: { header: { config: { provider: 'parent', model: 'old' } } } },
    {
      type: 'assistant/message', seq: 1, time: 100,
      data: {
        message: { source: { kind: 'model', provider: 'parent', model: 'old' } },
        usage: usage(100, 20),
      },
    },
    {
      type: 'assistant/message', seq: 2, time: 200,
      data: { message: { source: { kind: 'model' } }, usage: usage(9, 1) },
    },
  ]
  const result = extractCallsFromEvents(events, 2, 'child')
  assert.equal(result.eventsScanned, 1)
  assert.equal(result.calls.length, 1)
  assert.equal(result.calls[0].provider, 'unknown')
  assert.equal(result.calls[0].model, 'unknown')
  assert.equal(result.calls[0].time, 200)
})

test('extractCallsFromEvents uses unknown route when no source exists', () => {
  const result = extractCallsFromEvents([
    { type: 'assistant/message', seq: 0, time: 10, data: { usage: usage(1, 2) } },
  ])
  assert.equal(result.calls[0].provider, 'unknown')
  assert.equal(result.calls[0].model, 'unknown')
})

test('resolveTimeZone canonicalizes valid zones and rejects invalid ones', () => {
  assert.equal(resolveTimeZone(undefined), 'UTC')
  assert.equal(resolveTimeZone(''), 'UTC')
  assert.equal(resolveTimeZone('Asia/Shanghai'), 'Asia/Shanghai')
  assert.equal(resolveTimeZone('UTC'), 'UTC')
  assert.throws(() => resolveTimeZone('Mars/Olympus'), RangeError)
})

test('buildReport buckets by local hour, day, Monday week, and month', () => {
  // 2026-12-28 00:30 in Asia/Shanghai.
  const now = Date.UTC(2026, 11, 27, 16, 30)
  const calls = [
    // 2026-12-27 20:10 local -> Sunday week of 2026-12-21.
    { time: Date.UTC(2026, 11, 27, 12, 10), provider: 'p1', model: 'm1', ...usage(100, 20, 30, 5) },
    // 2026-12-27 23:59 local -> same Sunday week.
    { time: Date.UTC(2026, 11, 27, 15, 59), provider: 'p1', model: 'm1', ...usage(10, 5) },
    // 2026-12-28 00:00 local -> Monday week of 2026-12-28.
    { time: Date.UTC(2026, 11, 27, 16, 0), provider: 'p2', model: 'm2', ...usage(7, 3, 1, 1) },
    // 2026-12-01 00:00 local -> Tuesday week of 2026-11-30.
    { time: Date.UTC(2026, 10, 30, 16, 0), provider: 'p2', model: 'm2', ...usage(4, 6) },
    // 2026-01-01 08:00 local -> earliest month in the 12-month window.
    { time: Date.UTC(2026, 0, 1, 0, 0), provider: 'p3', model: 'm3', ...usage(1, 2) },
  ]
  const report = buildReport(calls, { timeZone: 'Asia/Shanghai', now, scan: { sessions: 3, calls: 5 } })

  assert.equal(report.timeZone, 'Asia/Shanghai')
  assert.equal(report.generatedAt, now)
  assert.deepEqual(report.windowSizes, WINDOW_SIZES)
  assert.equal(report.series.hour.buckets.length, 24)
  assert.equal(report.series.day.buckets.length, 30)
  assert.equal(report.series.week.buckets.length, 12)
  assert.equal(report.series.month.buckets.length, 12)

  const hourKeys = report.series.hour.buckets.map(bucket => bucket.key)
  assert.equal(hourKeys[0], '2026-12-27 01:00')
  assert.equal(hourKeys[hourKeys.length - 1], '2026-12-28 00:00')
  const hour = report.series.hour.buckets.find(bucket => bucket.key === '2026-12-27 20:00')
  assert.deepEqual(hour.routes, [{
    provider: 'p1',
    model: 'm1',
    requests: 1,
    inputTokens: 100,
    outputTokens: 20,
    cacheReadTokens: 30,
    cacheWriteTokens: 5,
    totalTokens: 155,
  }])

  const day = report.series.day.buckets.find(bucket => bucket.key === '2026-12-27')
  assert.equal(day.routes[0].requests, 2)
  assert.equal(day.routes[0].totalTokens, 170)
  const lastDay = report.series.day.buckets[report.series.day.buckets.length - 1]
  assert.equal(lastDay.key, '2026-12-28')
  assert.equal(lastDay.routes[0].totalTokens, 12)
  const firstDay = report.series.day.buckets[0]
  assert.equal(firstDay.key, '2026-11-29')

  const weekKeys = report.series.week.buckets.map(bucket => bucket.key)
  assert.equal(weekKeys[weekKeys.length - 1], '2026-12-28')
  assert.ok(weekKeys.includes('2026-12-21'))
  assert.ok(weekKeys.includes('2026-11-30'))
  const week = report.series.week.buckets.find(bucket => bucket.key === '2026-11-30')
  assert.equal(week.routes[0].totalTokens, 10)

  const monthKeys = report.series.month.buckets.map(bucket => bucket.key)
  assert.equal(monthKeys[0], '2026-01')
  assert.equal(monthKeys[monthKeys.length - 1], '2026-12')
  const january = report.series.month.buckets[0]
  assert.equal(january.routes[0].totalTokens, 3)

  assert.equal(report.scan.calls, 5)
  assert.equal(report.scan.failedSessions, 0)
  assert.equal(report.scan.sessionsWithUsage, 0)
})

test('buildReport handles an empty corpus', () => {
  const report = buildReport([], { timeZone: 'UTC', now: Date.UTC(2026, 0, 1, 0, 0) })
  for (const granularity of ['hour', 'day', 'week', 'month']) {
    assert.equal(report.series[granularity].buckets.length, WINDOW_SIZES[granularity])
    assert.ok(report.series[granularity].buckets.every(bucket => bucket.routes.length === 0))
  }
  assert.equal(report.scan, undefined)
})
