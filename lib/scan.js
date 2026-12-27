/**
 * Live-preferred session log scan for usage calls.
 *
 * `ctx.sessionQuery` reads both live sessions and persisted logs through one
 * validated observation path. Reads are bounded-concurrency and failures are
 * isolated per session so one unreadable log cannot hide the rest.
 */

import { extractCallsFromEvents } from './aggregate.js'

/** Default number of session logs read at once. */
export const DEFAULT_CONCURRENCY = 4

/**
 * Scan every logical session and collect usage calls.
 * @param sessionQuery - Host `ctx.sessionQuery` service.
 * @param options - concurrency override and optional failure detail retention.
 * @returns sorted calls plus scan counters and isolated failures.
 */
export async function scanSessionLogs(sessionQuery, options = {}) {
  if (sessionQuery === null || typeof sessionQuery !== 'object') {
    throw new TypeError('Session query service is unavailable.')
  }
  if (typeof sessionQuery.listSessions !== 'function' || typeof sessionQuery.readSession !== 'function') {
    throw new TypeError('Session query service does not expose listSessions/readSession.')
  }
  const requested = Number.isInteger(options.concurrency) && options.concurrency > 0
    ? options.concurrency
    : DEFAULT_CONCURRENCY
  const concurrency = Math.max(1, Math.min(requested, 16))

  const records = await sessionQuery.listSessions()
  const sessions = Array.isArray(records) ? records : []
  const calls = []
  const failures = []
  let eventsScanned = 0
  let unmetered = 0
  let sessionsWithUsage = 0
  let nextIndex = 0

  const worker = async () => {
    for (;;) {
      const index = nextIndex
      nextIndex += 1
      if (index >= sessions.length) return
      const record = sessions[index]
      const sessionId = record?.header?.id
      if (typeof sessionId !== 'string' || sessionId === '') {
        failures.push({ sessionId: String(sessionId ?? ''), message: 'Session record has no header id.' })
        continue
      }
      try {
        const snapshot = await sessionQuery.readSession(sessionId)
        const extracted = extractCallsFromEvents(snapshot.events, snapshot.inheritedEventCount, sessionId)
        if (extracted.calls.length > 0) sessionsWithUsage += 1
        calls.push(...extracted.calls)
        eventsScanned += extracted.eventsScanned
        unmetered += extracted.unmetered
      } catch (error) {
        failures.push({
          sessionId,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }

  const workerCount = Math.min(concurrency, Math.max(1, sessions.length))
  await Promise.all(Array.from({ length: workerCount }, () => worker()))
  calls.sort((left, right) => left.time - right.time)

  return {
    calls,
    scan: {
      sessions: sessions.length,
      sessionsWithUsage,
      eventsScanned,
      calls: calls.length,
      unmetered,
      failedSessions: failures.length,
    },
    failures,
  }
}
