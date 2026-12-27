import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  buildPriceTable,
  createEmptyStore,
  estimateCostUsd,
  findCatalogMatch,
  loadPricingStore,
  parseLiteLLM,
  parseOpenRouter,
  refreshCatalogs,
  routePriceKey,
  savePricingStore,
  sanitizeOverridePrice,
} from '../lib/pricing.js'

function litellmFixture(extra = {}) {
  const rows = {}
  for (let index = 0; index < 60; index += 1) {
    rows[`vendor/model-${index}`] = {
      litellm_provider: 'vendor',
      mode: 'chat',
      input_cost_per_token: 0.000001,
      output_cost_per_token: 0.000003,
    }
  }
  rows['deepseek/deepseek-chat'] = {
    litellm_provider: 'deepseek',
    mode: 'chat',
    input_cost_per_token: 0.00000028,
    output_cost_per_token: 0.00000042,
    cache_read_input_token_cost: 0.000000028,
  }
  rows['fireworks_ai/accounts/fireworks/models/deepseek-v4p1-flash-1214'] = {
    litellm_provider: 'fireworks_ai',
    mode: 'chat',
    input_cost_per_token: 0.00000015,
    output_cost_per_token: 0.0000006,
    cache_read_input_token_cost: 0.000000003,
  }
  rows['openai/gpt-4o'] = {
    litellm_provider: 'openai',
    mode: 'chat',
    input_cost_per_token: 0.0000025,
    output_cost_per_token: 0.00001,
    input_cost_per_token_cache_hit: 0.00000125,
  }
  rows['flux-image'] = {
    litellm_provider: 'custom',
    mode: 'image_generation',
    input_cost_per_token: 0.01,
    output_cost_per_token: 0.02,
  }
  rows['free-fallback'] = {
    litellm_provider: 'custom',
    mode: 'chat',
    input_cost_per_token: 0.000001,
    output_cost_per_token: 0.000002,
  }
  return { ...rows, ...extra }
}

test('parseLiteLLM keeps chat models, converts to USD per 1M, and falls back cache rates', () => {
  const parsed = parseLiteLLM(litellmFixture())
  assert.equal(parsed['flux-image'], undefined)
  const deepseek = parsed['deepseek/deepseek-chat']
  assert.equal(deepseek.input.toFixed(2), '0.28')
  assert.equal(deepseek.output.toFixed(2), '0.42')
  assert.equal(deepseek.cacheRead.toFixed(3), '0.028')
  assert.equal(deepseek.cacheWrite.toFixed(2), '0.28')

  const gpt = parsed['openai/gpt-4o']
  assert.equal(gpt.cacheRead, 1.25)

  const fallback = parsed['free-fallback']
  assert.equal(fallback.cacheRead, 1)
  assert.equal(fallback.cacheWrite, 1)

  assert.throws(() => parseLiteLLM({ only: {} }), /too few/)
  assert.throws(() => parseOpenRouter({}), /data array/)
})

test('parseOpenRouter skips dynamic (-1) prices and uses string per-token rates', () => {
  const data = []
  for (let index = 0; index < 25; index += 1) {
    data.push({
      id: `org/model-${index}`,
      pricing: { prompt: '0.000001', completion: '0.000002' },
    })
  }
  data.push({
    id: 'router/auto',
    pricing: { prompt: '-1', completion: '-1' },
  })
  data.push({
    id: 'anthropic/claude-test',
    pricing: {
      prompt: '0.000003',
      completion: '0.000015',
      input_cache_read: '0.0000003',
      input_cache_write: '0.00000375',
    },
  })
  const parsed = parseOpenRouter({ data })
  assert.equal(Object.keys(parsed).length, 26)
  assert.equal(parsed['router/auto'], undefined)
  assert.deepEqual(parsed['anthropic/claude-test'], {
    ...parsed['anthropic/claude-test'],
    input: 3,
    output: 15,
    cacheRead: 0.3,
    cacheWrite: 3.75,
    vendor: 'anthropic',
    modelKey: 'claude-test',
    source: 'openrouter',
  })
  assert.equal(parsed['org/model-0'].cacheRead, 1)
})

test('findCatalogMatch prefers exact, provider alias, and official vendor matches deterministically', () => {
  const litellm = parseLiteLLM(litellmFixture())
  const filler = Array.from({ length: 25 }, (_, index) => ({
    id: `filler/model-${index}`,
    pricing: { prompt: '0.000001', completion: '0.000002' },
  }))
  const openrouter = parseOpenRouter({
    data: [
      ...filler,
      { id: 'deepseek/deepseek-chat', pricing: { prompt: '0.000001', completion: '0.000002' } },
      { id: 'someone/deepseek-v4p1-flash-1214', pricing: { prompt: '0.000009', completion: '0.000009' } },
    ],
  })
  const all = [...Object.values(litellm), ...Object.values(openrouter)]

  const aliasMatch = findCatalogMatch('fireworks', 'deepseek-v4p1-flash-1214', all)
  assert.equal(aliasMatch.id, 'fireworks_ai/accounts/fireworks/models/deepseek-v4p1-flash-1214')
  assert.equal(aliasMatch.source, 'litellm')

  // Custom proxy provider has no vendor affinity -> first-party vendor beats resellers on equal base score.
  const fireFromProxy = findCatalogMatch('my-gateway', 'deepseek-v4p1-flash-1214', all)
  assert.equal(fireFromProxy.id, 'fireworks_ai/accounts/fireworks/models/deepseek-v4p1-flash-1214')

  // Provider-exact OpenRouter model wins over LiteLLM match when route model is already vendor/model.
  const exactOr = findCatalogMatch('openrouter', 'deepseek/deepseek-chat', all)
  assert.equal(exactOr.idLower, 'deepseek/deepseek-chat')

  assert.equal(findCatalogMatch('openai', 'nonexistent-model-xyz', all), null)

  // Kimi Coding omits the `kimi-` family prefix in model ids; Moonshot official vendor still wins.
  const kimiEntries = [
    { ...litellm['deepseek/deepseek-chat'], id: 'dashscope/kimi-k3.1-pro', idLower: 'dashscope/kimi-k3.1-pro', vendor: 'dashscope', modelKey: 'kimi-k3-1-pro' },
    { ...litellm['deepseek/deepseek-chat'], id: 'moonshot/kimi-k3.1-pro', idLower: 'moonshot/kimi-k3.1-pro', vendor: 'moonshot', modelKey: 'kimi-k3-1-pro' },
  ]
  const kimiMatch = findCatalogMatch('kimi-coding', 'k3.1-pro', kimiEntries)
  assert.equal(kimiMatch.id, 'moonshot/kimi-k3.1-pro')
})

test('buildPriceTable prioritizes custom overrides and computes USD cost per token bucket', () => {
  const store = createEmptyStore()
  store.catalogs.litellm = parseLiteLLM(litellmFixture())
  const key = routePriceKey('fireworks', 'deepseek-v4p1-flash-1214')
  store.overrides[key] = sanitizeOverridePrice({ input: 2, output: 8, cacheRead: 0.2 })
  store.overrides[routePriceKey('', 'free-fallback')] = sanitizeOverridePrice({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })

  const table = buildPriceTable([
    { provider: 'fireworks', model: 'deepseek-v4p1-flash-1214' },
    { provider: 'any-provider', model: 'free-fallback' },
    { provider: 'openai', model: 'gpt-4o' },
    { provider: 'unknown', model: 'unmatched-model' },
  ], store)

  assert.equal(table.routes[key].source, 'custom')
  assert.equal(table.routes[key].cacheWrite, 2)
  assert.equal(table.routes[routePriceKey('any-provider', 'free-fallback')].input, 0)
  assert.equal(table.routes[routePriceKey('openai', 'gpt-4o')].catalogSource, 'litellm')
  assert.equal(table.routes[routePriceKey('unknown', 'unmatched-model')], undefined)

  const price = table.routes[key]
  const cost = estimateCostUsd({ inputTokens: 1_000_000, outputTokens: 500_000, cacheReadTokens: 2_000_000, cacheWriteTokens: 100_000 }, price)
  assert.ok(Math.abs(cost - (2 + 4 + 0.4 + 0.2)) < 1e-12)
})

test('refreshCatalogs updates healthy sources, keeps cache on partial failure, and throws when all fail', async () => {
  const store = createEmptyStore()
  store.catalogs.litellm = { stale: { id: 'stale' } }
  const goodBody = JSON.stringify(litellmFixture())
  const fetchImpl = async (url) => {
    if (String(url).includes('litellm')) return { ok: true, json: async () => JSON.parse(goodBody) }
    return { ok: false, status: 503, json: async () => ({}) }
  }
  const result = await refreshCatalogs(store, ['litellm', 'openrouter'], { fetchImpl, now: () => 12345 })
  assert.deepEqual(result.updated, ['litellm'])
  assert.deepEqual(Object.keys(result.errors), ['openrouter'])
  assert.equal(store.catalogs.litellm.stale, undefined)
  assert.equal(store.fetchedAt.litellm, 12345)
  assert.ok(store.counts.litellm > 60)

  await assert.rejects(
    refreshCatalogs(store, ['openrouter'], { fetchImpl }),
    (error) => error.code === 'pricing-fetch-failed',
  )
})

test('pricing store persists and reloads catalogs, overrides, and tolerates corrupt JSON', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-usage-pricing-'))
  const file = path.join(dir, 'nested', 'pricing.json')
  const store = createEmptyStore()
  store.catalogs.litellm = parseLiteLLM(litellmFixture())
  store.fetchedAt.litellm = 1799000000000
  store.counts.litellm = Object.keys(store.catalogs.litellm).length
  store.overrides[routePriceKey('p', 'm')] = { input: 1, output: 2, cacheRead: 0.5, cacheWrite: 1 }
  await savePricingStore(file, store)

  const loaded = await loadPricingStore(file)
  assert.equal(loaded.fetchedAt.litellm, 1799000000000)
  assert.equal(loaded.counts.litellm, store.counts.litellm)
  assert.deepEqual(loaded.overrides[routePriceKey('p', 'm')], store.overrides[routePriceKey('p', 'm')])
  const onDisk = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(onDisk.version, 1)

  await writeFile(file, '{broken json', 'utf8')
  const recovered = await loadPricingStore(file)
  assert.deepEqual(recovered.overrides, {})
  assert.equal(Object.keys(recovered.catalogs.litellm).length, 0)
})
