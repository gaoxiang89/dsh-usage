import assert from 'node:assert/strict'
import test from 'node:test'
import { scanSessionLogs } from '../lib/scan.js'

const usage = (inputTokens, outputTokens) => ({ inputTokens, outputTokens })

function snapshot(events, inheritedEventCount = 0) {
  return { session: {}, inheritedEventCount, events }
}

test('scanSessionLogs reads all sessions, isolates failures, and sorts calls', async () => {
  const snapshots = {
    s1: snapshot([
      {
        type: 'assistant/message', seq: 1, time: 300,
        data: { message: { source: { kind: 'model', provider: 'p1', model: 'm1' } }, usage: usage(10, 5) },
      },
    ]),
    s3: snapshot([
      {
        type: 'assistant/message', seq: 0, time: 100,
        data: { message: { source: { kind: 'model', provider: 'p2', model: 'm2' } }, usage: usage(2, 3) },
      },
      { type: 'assistant/message', seq: 1, time: 200, data: { message: { source: { kind: 'model' } } } },
    ]),
  }
  let reads = 0
  const sessionQuery = {
    listSessions: async () => [
      { header: { id: 's1' } },
      { header: { id: 's2' } },
      { header: { id: 's3' } },
    ],
    readSession: async (id) => {
      reads += 1
      if (id === 's2') throw new Error('corrupt log')
      return snapshots[id]
    },
  }

  const result = await scanSessionLogs(sessionQuery, { concurrency: 2 })
  assert.equal(reads, 3)
  assert.equal(result.calls.length, 2)
  assert.deepEqual(result.calls.map(call => call.time), [100, 300])
  assert.equal(result.scan.sessions, 3)
  assert.equal(result.scan.sessionsWithUsage, 2)
  assert.equal(result.scan.calls, 2)
  assert.equal(result.scan.eventsScanned, 3)
  assert.equal(result.scan.unmetered, 1)
  assert.equal(result.scan.failedSessions, 1)
  assert.equal(result.failures.length, 1)
  assert.equal(result.failures[0].sessionId, 's2')
})

test('scanSessionLogs passes inheritedEventCount to extraction', async () => {
  const sessionQuery = {
    listSessions: async () => [{ header: { id: 's1' } }],
    readSession: async () => snapshot([
      {
        type: 'assistant/message', seq: 0, time: 10,
        data: { message: { source: { kind: 'model', provider: 'parent', model: 'old' } }, usage: usage(100, 20) },
      },
      {
        type: 'assistant/message', seq: 1, time: 20,
        data: { message: { source: { kind: 'model', provider: 'child', model: 'new' } }, usage: usage(1, 2) },
      },
    ], 1),
  }
  const result = await scanSessionLogs(sessionQuery)
  assert.equal(result.calls.length, 1)
  assert.equal(result.calls[0].provider, 'child')
  assert.equal(result.scan.eventsScanned, 1)
})

test('scanSessionLogs rejects an unavailable query service', async () => {
  await assert.rejects(() => scanSessionLogs(null), TypeError)
  await assert.rejects(() => scanSessionLogs({}), TypeError)
})
