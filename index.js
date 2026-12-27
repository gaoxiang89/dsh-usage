/**
 * Host half of the usage dashboard bundle.
 *
 * It registers one owner-only GET route that aggregates local DSH session usage
 * for the browser's time zone. The browser half renders the sidebar entry and
 * page; it never reads session logs directly.
 */

import { buildReport, resolveTimeZone } from './lib/aggregate.js'
import { scanSessionLogs } from './lib/scan.js'

/** Cordis plugin name. */
export const name = 'usage-stats'
/** The route carrier is required; the session query service is read optionally. */
export const inject = ['webServer']

/** Exact route path claimed by this bundle. */
export const OVERVIEW_PATH = '/usage-stats/api/overview'
/** How long one complete session scan is reused between requests. */
export const CACHE_TTL_MS = 15_000

/** Send a JSON response, honoring HEAD and no-store. */
function sendJson(res, status, body, head = false, extraHeaders = {}) {
  const payload = Buffer.from(JSON.stringify(body))
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('content-length', String(payload.length))
  for (const [name, value] of Object.entries(extraHeaders)) res.setHeader(name, value)
  res.end(head ? undefined : payload)
}

/**
 * Mount the usage overview route.
 * @param ctx - Host Cordis context carrying `webServer`.
 */
export function apply(ctx) {
  let cache
  let inflight

  const getScan = async (refresh) => {
    const now = Date.now()
    if (!refresh && cache !== undefined && now - cache.at < CACHE_TTL_MS) return cache.value
    if (inflight !== undefined) return inflight
    const sessionQuery = ctx.get('sessionQuery')
    if (sessionQuery === undefined) {
      const error = new Error('The session query service is not mounted in this DSH profile.')
      error.code = 'session-query-unavailable'
      throw error
    }
    inflight = (async () => {
      const value = await scanSessionLogs(sessionQuery, { concurrency: 4 })
      for (const failure of value.failures) {
        ctx.logger.warn(`usage-stats: could not read session ${failure.sessionId}: ${failure.message}`)
      }
      cache = { at: Date.now(), value }
      return value
    })()
    try {
      return await inflight
    } finally {
      inflight = undefined
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: OVERVIEW_PATH,
    auth: 'required',
    handler: async (req, res, peer) => {
      const head = req.method === 'HEAD'
      if (peer?.principal?.kind !== 'owner') {
        sendJson(res, 403, { error: { code: 'forbidden', message: 'Owner access is required.' } }, head)
        return
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: { code: 'method-not-allowed', message: 'Use GET or HEAD.' } }, head, { allow: 'GET, HEAD' })
        return
      }

      let url
      try {
        url = new URL(String(req.url ?? '/'), 'http://usage-stats.invalid')
      } catch {
        sendJson(res, 400, { error: { code: 'bad-request', message: 'Malformed request URL.' } }, head)
        return
      }
      let timeZone
      try {
        timeZone = resolveTimeZone(url.searchParams.get('tz') ?? undefined)
      } catch (error) {
        sendJson(res, 400, {
          error: {
            code: 'invalid-time-zone',
            message: error instanceof Error ? error.message : 'Unsupported time zone.',
          },
        }, head)
        return
      }
      const refresh = url.searchParams.get('refresh') === '1'

      try {
        const { calls, scan } = await getScan(refresh)
        const report = buildReport(calls, { timeZone, now: Date.now(), scan })
        sendJson(res, 200, report, head)
      } catch (error) {
        if (error?.code === 'session-query-unavailable') {
          sendJson(res, 503, {
            error: { code: 'session-query-unavailable', message: error.message },
          }, head)
          return
        }
        ctx.logger.warn('usage-stats: overview request failed', error)
        if (!res.headersSent) {
          sendJson(res, 500, {
            error: { code: 'usage-stats-failed', message: 'Could not compute usage statistics.' },
          }, head)
        } else {
          res.end()
        }
      }
    },
  }), `usage-stats: GET ${OVERVIEW_PATH}`)
}
