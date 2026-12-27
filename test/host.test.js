import assert from 'node:assert/strict'
import test from 'node:test'
import { apply, CACHE_TTL_MS, OVERVIEW_PATH } from '../index.js'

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

function request(method, url) {
  return { method, url }
}

function setup({ withQuery = true, calls = [] } = {}) {
  const routes = []
  const logs = []
  let listCount = 0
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
  apply(ctx)
  assert.equal(routes.length, 1)
  return { route: routes[0], logs, listCount: () => listCount }
}

test('host registers the owner-only overview route and returns a report', async () => {
  const calls = [
    {
      type: 'assistant/message', seq: 1, time: Date.UTC(2026, 11, 27, 12, 0),
      data: { message: { source: { kind: 'model', provider: 'p1', model: 'm1' } }, usage: usage(10, 5) },
    },
  ]
  const { route, listCount } = setup({ calls })
  assert.equal(route.kind, 'exact')
  assert.equal(route.path, OVERVIEW_PATH)
  assert.equal(route.auth, 'required')

  const res = response()
  await route.handler(
    request('GET', `${OVERVIEW_PATH}?tz=Asia%2FShanghai`),
    res,
    { principal: { kind: 'owner' } },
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
  assert.equal(listCount(), 1)
})

test('host caches scans and bypasses the cache with refresh=1', async () => {
  const { route, listCount } = setup()
  const peer = { principal: { kind: 'owner' } }
  await route.handler(request('GET', `${OVERVIEW_PATH}?tz=UTC`), response(), peer)
  await route.handler(request('GET', `${OVERVIEW_PATH}?tz=Asia%2FShanghai`), response(), peer)
  assert.equal(listCount(), 1)
  await route.handler(request('GET', `${OVERVIEW_PATH}?tz=UTC&refresh=1`), response(), peer)
  assert.equal(listCount(), 2)
  assert.ok(CACHE_TTL_MS > 0)
})

test('host rejects non-owner, unsupported methods, and invalid time zones', async () => {
  const { route } = setup()

  const forbidden = response()
  await route.handler(
    request('GET', `${OVERVIEW_PATH}?tz=UTC`),
    forbidden,
    { principal: { kind: 'guest' } },
  )
  assert.equal(forbidden.statusCode, 403)

  const method = response()
  await route.handler(
    request('POST', `${OVERVIEW_PATH}?tz=UTC`),
    method,
    { principal: { kind: 'owner' } },
  )
  assert.equal(method.statusCode, 405)
  assert.equal(method.headers.allow, 'GET, HEAD')

  const zone = response()
  await route.handler(
    request('GET', `${OVERVIEW_PATH}?tz=Mars%2FOlympus`),
    zone,
    { principal: { kind: 'owner' } },
  )
  assert.equal(zone.statusCode, 400)
  assert.equal(JSON.parse(zone.body).error.code, 'invalid-time-zone')
})

test('host supports HEAD and reports a missing session query service', async () => {
  const { route } = setup()
  const head = response()
  await route.handler(
    request('HEAD', `${OVERVIEW_PATH}?tz=UTC`),
    head,
    { principal: { kind: 'owner' } },
  )
  assert.equal(head.statusCode, 200)
  assert.equal(head.body, '')
  assert.ok(Number(head.headers['content-length']) > 0)

  const missing = setup({ withQuery: false })
  const res = response()
  await missing.route.handler(
    request('GET', `${OVERVIEW_PATH}?tz=UTC`),
    res,
    { principal: { kind: 'owner' } },
  )
  assert.equal(res.statusCode, 503)
  assert.equal(JSON.parse(res.body).error.code, 'session-query-unavailable')
})
