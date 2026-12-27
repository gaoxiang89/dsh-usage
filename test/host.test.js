import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  apply,
  CACHE_TTL_MS,
  OVERVIEW_PATH,
  PRICING_FETCH_PATH,
  PRICING_PATH,
} from '../index.js'

const usage = (inputTokens, outputTokens) => ({ inputTokens, outputTokens })

function response() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    headersSent: false,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value },
    end(body) {
      this.body = body === undefined ? '' : Buffer.from(body).toString('utf8')
      this.headersSent = true
    },
  }
}

function request(method, url, body) {
  return {
    method,
    url,
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) {
        yield Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
      }
    },
  }
}

const peer = { principal: { kind: 'owner' } }

function litellmPayload() {
  const rows = {}
  for (let index = 0; index < 60; index += 1) {
    rows[`vendor/model-${index}`] = {
      litellm_provider: 'vendor',
      mode: 'chat',
      input_cost_per_token: 0.000001,
      output_cost_per_token: 0.000002,
    }
  }
  rows['deepseek/deepseek-chat'] = {
    litellm_provider: 'deepseek',
    mode: 'chat',
    input_cost_per_token: 0.000001,
    output_cost_per_token: 0.000004,
    cache_read_input_token_cost: 0.0000001,
  }
  return rows
}

async function setup({ withQuery = true, calls = [], fetchImpl, storeFile } = {}) {
  const routes = []
  const logs = []
  let listCount = 0
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-usage-host-'))
  const sessionQuery = {
    listSessions: async () => {
      listCount += 1
      return [{ header: { id: 's1' } }]
    },
    readSession: async () => ({
      session: {},
      inheritedEventCount: 0,
      events: calls,
    }),
  }
  const ctx = {
    effect(fn) { fn() },
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
    },
    get(name) {
      if (name === 'sessionQuery' && withQuery) return sessionQuery
      return undefined
    },
    logger: { warn: (...args) => logs.push(args) },
  }
  apply(ctx, {
    storeFile: storeFile || path.join(dir, 'pricing.json'),
    ...(fetchImpl ? { fetchImpl } : {}),
  })
  assert.equal(routes.length, 3)
  return {
    routes,
    route: routes.find(item => item.path === OVERVIEW_PATH),
    pricingRoute: routes.find(item => item.path === PRICING_PATH),
    fetchRoute: routes.find(item => item.path === PRICING_FETCH_PATH),
    logs,
    listCount: () => listCount,
  }
}

test('host registers the owner-only overview route and returns a report', async () => {
  const calls = [
    {
      type: 'assistant/message', seq: 1, time: Date.UTC(2026, 11, 27, 12, 0),
      data: { message: { source: { kind: 'model', provider: 'deepseek', model: 'deepseek-chat' } }, usage: { inputTokens: 1_000_000, outputTokens: 500_000 } },
    },
  ]
  const { route } = await setup({ calls })
  assert.equal(route.kind, 'exact')
  assert.equal(route.path, OVERVIEW_PATH)
  assert.equal(route.auth, 'required')

  const res = response()
  await route.handler(
    request('GET', `${OVERVIEW_PATH}?tz=Asia%2FShanghai`),
    res,
    peer,
  )
  assert.equal(res.statusCode, 200)
  assert.equal(res.headers['content-type'], 'application/json; charset=utf-8')
  assert.equal(res.headers['cache-control'], 'no-store')
  const body = JSON.parse(res.body)
  assert.equal(body.timeZone, 'Asia/Shanghai')
  assert.equal(body.series.hour.buckets.length, 24)
  assert.equal(body.series.day.buckets.length, 30)
  assert.equal(body.series.week.buckets.length, 12)
  assert.equal(body.series.month.buckets.length, 12)
  assert.equal(body.scan.sessions, 1)
  assert.equal(body.scan.calls, 1)
  assert.ok(body.pricing && body.pricing.routes)
  assert.deepEqual(body.pricing.meta.counts, {})
})

test('host caches scans and bypasses the cache with refresh=1', async () => {
  const { route, listCount } = await setup()
  await route.handler(request('GET', `${OVERVIEW_PATH}?tz=UTC`), response(), peer)
  await route.handler(request('GET', `${OVERVIEW_PATH}?tz=Asia%2FShanghai`), response(), peer)
  assert.equal(listCount(), 1)
  await route.handler(request('GET', `${OVERVIEW_PATH}?tz=UTC&refresh=1`), response(), peer)
  assert.equal(listCount(), 2)
  assert.ok(CACHE_TTL_MS > 0)
})

test('host rejects non-owner, unsupported methods, and invalid time zones', async () => {
  const { route, fetchRoute, pricingRoute } = await setup()

  const forbidden = response()
  await route.handler(
    request('GET', `${OVERVIEW_PATH}?tz=UTC`),
    forbidden,
    { principal: { kind: 'guest' } },
  )
  assert.equal(forbidden.statusCode, 403)

  for (const r of [fetchRoute, pricingRoute]) {
    const denied = response()
    await r.handler(request('GET', r.path), denied, { principal: { kind: 'guest' } })
    assert.equal(denied.statusCode, 403)
  }
  const methodFetch = response()
  await fetchRoute.handler(request('GET', PRICING_FETCH_PATH), methodFetch, peer)
  assert.equal(methodFetch.statusCode, 405)
  assert.equal(methodFetch.headers.allow, 'POST')

  const method = response()
  await route.handler(
    request('POST', `${OVERVIEW_PATH}?tz=UTC`),
    method,
    peer,
  )
  assert.equal(method.statusCode, 405)
  assert.equal(method.headers.allow, 'GET, HEAD')

  const zone = response()
  await route.handler(
    request('GET', `${OVERVIEW_PATH}?tz=Mars%2FOlympus`),
    zone,
    peer,
  )
  assert.equal(zone.statusCode, 400)
  assert.equal(JSON.parse(zone.body).error.code, 'invalid-time-zone')
})

test('host supports HEAD and reports a missing session query service', async () => {
  const { route } = await setup()
  const head = response()
  await route.handler(
    request('HEAD', `${OVERVIEW_PATH}?tz=UTC`),
    head,
    peer,
  )
  assert.equal(head.statusCode, 200)
  assert.equal(head.body, '')
  assert.ok(Number(head.headers['content-length']) > 0)

  const missing = await setup({ withQuery: false })
  const res = response()
  await missing.route.handler(
    request('GET', `${OVERVIEW_PATH}?tz=UTC`),
    res,
    peer,
  )
  assert.equal(res.statusCode, 503)
  assert.equal(JSON.parse(res.body).error.code, 'session-query-unavailable')
})

test('host fetches prices on demand and reflects custom overrides immediately in overview', async () => {
  const calls = [
    {
      type: 'assistant/message', seq: 1, time: Date.UTC(2026, 11, 27, 12, 0),
      data: { message: { source: { kind: 'model', provider: 'deepseek', model: 'deepseek-chat' } }, usage: usage(1000, 100) },
    },
  ]
  const fetchImpl = async url => ({
    ok: true,
    status: 200,
    json: async () => litellmPayload(),
    url,
  })
  const { route, fetchRoute, pricingRoute } = await setup({ calls, fetchImpl })

  const fetchRes = response()
  await fetchRoute.handler(request('POST', PRICING_FETCH_PATH, { sources: ['litellm'] }), fetchRes, peer)
  assert.equal(fetchRes.statusCode, 200)
  const fetched = JSON.parse(fetchRes.body)
  assert.deepEqual(fetched.updated, ['litellm'])
  assert.equal(fetched.meta.counts.litellm, 61)

  const beforeOverride = response()
  await route.handler(request('GET', `${OVERVIEW_PATH}?tz=UTC`), beforeOverride, peer)
  const bodyBefore = JSON.parse(beforeOverride.body)
  const catalogPrice = bodyBefore.pricing.routes[`deepseek\u0000deepseek-chat`]
  assert.equal(catalogPrice.catalogSource, 'litellm')
  assert.equal(catalogPrice.input, 1)
  assert.equal(catalogPrice.cacheRead, 0.1)

  const saveRes = response()
  await pricingRoute.handler(
    request('POST', PRICING_PATH, { changes: [{ provider: 'deepseek', model: 'deepseek-chat', input: 5, output: 20, cacheRead: 1, cacheWrite: 5 }] }),
    saveRes,
    peer,
  )
  assert.equal(saveRes.statusCode, 200)
  assert.equal(JSON.parse(saveRes.body).overrides.length, 1)

  const afterOverride = response()
  await route.handler(request('GET', `${OVERVIEW_PATH}?tz=UTC`), afterOverride, peer)
  const customPrice = JSON.parse(afterOverride.body).pricing.routes[`deepseek\u0000deepseek-chat`]
  assert.equal(customPrice.source, 'custom')
  assert.equal(customPrice.input, 5)
  assert.equal(customPrice.output, 20)

  const badSave = response()
  await pricingRoute.handler(
    request('POST', PRICING_PATH, { changes: [{ provider: 'deepseek', model: 'deepseek-chat', input: -1, output: 2 }] }),
    badSave,
    peer,
  )
  assert.equal(badSave.statusCode, 400)

  const resetRes = response()
  await pricingRoute.handler(
    request('POST', PRICING_PATH, { changes: [{ provider: 'deepseek', model: 'deepseek-chat', reset: true }] }),
    resetRes,
    peer,
  )
  assert.equal(JSON.parse(resetRes.body).overrides.length, 0)

  const failedFetch = await setup({ fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }) })
  const failRes = response()
  await failedFetch.fetchRoute.handler(request('POST', PRICING_FETCH_PATH, { sources: ['litellm'] }), failRes, peer)
  assert.equal(failRes.statusCode, 502)
  assert.equal(JSON.parse(failRes.body).error.code, 'pricing-fetch-failed')
})
