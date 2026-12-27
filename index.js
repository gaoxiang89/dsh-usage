/**
 * Host half of the usage dashboard bundle.
 *
 * It registers owner-only routes that aggregate local DSH session usage and
 * resolve model prices (fetched on demand from LiteLLM / OpenRouter or set
 * manually by the user). The browser half renders the sidebar entry and page;
 * it never reads session logs or price-cache files directly.
 */

import { buildReport, resolveTimeZone } from './lib/aggregate.js'
import { scanSessionLogs } from './lib/scan.js'
import {
  buildPriceTable,
  createEmptyStore,
  defaultStoreFilePath,
  isValidOverrideKey,
  listOverrides,
  loadPricingStore,
  PRICE_SOURCES,
  refreshCatalogs,
  routePriceKey,
  sanitizeOverridePrice,
  savePricingStore,
} from './lib/pricing.js'

/** Cordis plugin name. */
export const name = 'usage-stats'
/** The route carrier is required; the session query service is read optionally. */
export const inject = ['webServer']

/** Exact route path claimed by this bundle. */
export const OVERVIEW_PATH = '/usage-stats/api/overview'
/** Pricing metadata / manual override mutation route. */
export const PRICING_PATH = '/usage-stats/api/pricing'
/** Manual online price-fetch route. */
export const PRICING_FETCH_PATH = '/usage-stats/api/pricing/fetch'
/** How long one complete session scan is reused between requests. */
export const CACHE_TTL_MS = 15_000
const MAX_BODY_BYTES = 256 * 1024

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

/** Read and parse a small JSON request body from a Node request stream. */
async function readJsonBody(req) {
  let total = 0
  const chunks = []
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > MAX_BODY_BYTES) {
      const error = new Error('Request body is too large.')
      error.code = 'body-too-large'
      throw error
    }
    chunks.push(buf)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (text === '') return {}
  try {
    return JSON.parse(text)
  } catch {
    const error = new Error('Request body is not valid JSON.')
    error.code = 'invalid-json'
    throw error
  }
}

/**
 * Mount the usage overview and pricing routes.
 * @param ctx - Host Cordis context carrying `webServer`.
 * @param options - optional overrides for tests (storeFile, fetchImpl, timeoutMs).
 */
export function apply(ctx, options = {}) {
  let cache
  let inflight
  let store = createEmptyStore()
  let storeLoaded = false
  let storeLoadPromise
  let writeChain = Promise.resolve()
  let fetchInflight

  const storeFile = (typeof options.storeFile === 'string' && options.storeFile) || defaultStoreFilePath()

  const ensureStore = async () => {
    if (storeLoaded) return store
    if (!storeLoadPromise) {
      storeLoadPromise = loadPricingStore(storeFile).then((loaded) => {
        store = loaded
        storeLoaded = true
        return store
      }).finally(() => {
        storeLoadPromise = undefined
      })
    }
    return storeLoadPromise
  }

  const persistStore = () => {
    const snapshot = JSON.parse(JSON.stringify(store))
    writeChain = writeChain
      .catch(() => {})
      .then(() => savePricingStore(storeFile, snapshot))
    return writeChain
  }

  const pricingSummary = () => ({
    meta: {
      fetchedAt: { ...store.fetchedAt },
      counts: { ...store.counts },
      sources: [...PRICE_SOURCES],
      overrideCount: Object.keys(store.overrides).length,
    },
    overrides: listOverrides(store),
  })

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
        const [{ calls, scan }] = await Promise.all([getScan(refresh), ensureStore()])
        const report = buildReport(calls, { timeZone, now: Date.now(), scan })
        const seenRoutes = new Map()
        for (const call of calls) {
          seenRoutes.set(`${call.provider}\u0000${call.model}`, { provider: call.provider, model: call.model })
        }
        report.pricing = { ...buildPriceTable([...seenRoutes.values()], store), ...pricingSummary() }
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

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: PRICING_PATH,
    auth: 'required',
    handler: async (req, res, peer) => {
      if (peer?.principal?.kind !== 'owner') {
        sendJson(res, 403, { error: { code: 'forbidden', message: 'Owner access is required.' } })
        return
      }
      if (req.method !== 'GET' && req.method !== 'POST') {
        sendJson(res, 405, { error: { code: 'method-not-allowed', message: 'Use GET or POST.' } }, false, { allow: 'GET, POST' })
        return
      }
      await ensureStore()
      if (req.method === 'GET') {
        sendJson(res, 200, pricingSummary())
        return
      }
      try {
        const body = await readJsonBody(req)
        const changes = Array.isArray(body?.changes) ? body.changes : null
        if (changes === null || changes.length > 500) {
          sendJson(res, 400, { error: { code: 'invalid-changes', message: 'Expected a changes array of at most 500 items.' } })
          return
        }
        const nextOverrides = { ...store.overrides }
        for (const item of changes) {
          const provider = typeof item?.provider === 'string' ? item.provider.trim() : ''
          const model = typeof item?.model === 'string' ? item.model.trim() : ''
          const key = routePriceKey(provider, model)
          if (!model || model.length > 200 || provider.length > 200 || !isValidOverrideKey(key)) {
            sendJson(res, 400, { error: { code: 'invalid-override-key', message: 'Each override needs a valid model (and optional provider).' } })
            return
          }
          if (item.reset === true) {
            delete nextOverrides[key]
            continue
          }
          const price = sanitizeOverridePrice(item)
          if (price === null) {
            sendJson(res, 400, { error: { code: 'invalid-override-price', message: 'Input and output prices must be non-negative numbers (USD per 1M tokens).' } })
            return
          }
          nextOverrides[key] = price
        }
        store.overrides = nextOverrides
        await persistStore()
        sendJson(res, 200, pricingSummary())
      } catch (error) {
        const status = error?.code === 'body-too-large' ? 413 : error?.code === 'invalid-json' ? 400 : 500
        sendJson(res, status, { error: { code: error?.code || 'pricing-save-failed', message: error instanceof Error ? error.message : 'Could not save prices.' } })
      }
    },
  }), `usage-stats: ${PRICING_PATH}`)

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: PRICING_FETCH_PATH,
    auth: 'required',
    handler: async (req, res, peer) => {
      if (peer?.principal?.kind !== 'owner') {
        sendJson(res, 403, { error: { code: 'forbidden', message: 'Owner access is required.' } })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: { code: 'method-not-allowed', message: 'Use POST.' } }, false, { allow: 'POST' })
        return
      }
      await ensureStore()
      try {
        const body = await readJsonBody(req)
        const sources = Array.isArray(body?.sources) ? body.sources : [...PRICE_SOURCES]
        const run = async () => {
          const result = await refreshCatalogs(store, sources, {
            fetchImpl: options.fetchImpl,
            timeoutMs: options.timeoutMs,
          })
          await persistStore()
          return result
        }
        if (fetchInflight === undefined) {
          fetchInflight = run().finally(() => {
            fetchInflight = undefined
          })
        }
        const result = await fetchInflight
        sendJson(res, 200, {
          ...pricingSummary(),
          updated: result.updated,
          warnings: result.errors,
        })
      } catch (error) {
        if (error?.code === 'body-too-large' || error?.code === 'invalid-json') {
          sendJson(res, error.code === 'body-too-large' ? 413 : 400, { error: { code: error.code, message: error.message } })
          return
        }
        ctx.logger.warn('usage-stats: price fetch failed', error)
        sendJson(res, 502, {
          error: {
            code: 'pricing-fetch-failed',
            message: error instanceof Error ? error.message : 'Could not fetch model prices from remote sources.',
          },
        })
      }
    },
  }), `usage-stats: POST ${PRICING_FETCH_PATH}`)
}
