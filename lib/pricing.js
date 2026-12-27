/**
 * Model pricing catalogs, route matching, and cost math for the usage dashboard.
 *
 * Prices are fetched on demand from public catalogs (LiteLLM's model cost map and
 * OpenRouter's public models API) — no model prices are hardcoded here. All unit
 * prices in this module are USD per 1,000,000 tokens, matching DSH/pi-ai's four
 * disjoint token buckets (uncached input, output, cache read, cache write).
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'

export const PRICE_SOURCES = Object.freeze(['litellm', 'openrouter'])
export const LITELLM_URL = 'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json'
export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/models'
export const FETCH_TIMEOUT_MS = 45_000
export const MAX_OVERRIDES = 2000

/** LiteLLM modes that represent text chat/completion models. */
const CHAT_MODES = new Set(['chat', 'completion', 'responses'])

/** Provider-name alias groups (vendor routing names only, never model prices). */
const PROVIDER_ALIAS_GROUPS = [
  ['deepseek'],
  ['openai', 'azure', 'openai-codex'],
  ['anthropic', 'claude'],
  ['google', 'gemini', 'google-vertex', 'vertex', 'gemini-cli'],
  ['moonshotai', 'moonshot', 'moonshotai-cn', 'moonshot-cn', 'kimi', 'kimi-coding'],
  ['fireworks', 'fireworks_ai'],
  ['openrouter'],
  ['together', 'together_ai'],
  ['zai', 'zai-coding-cn', 'zhipu', 'bigmodel'],
  ['qwen', 'dashscope', 'alibaba', 'aliyun', 'qwen-token-plan', 'qwen-token-plan-cn'],
  ['minimax', 'minimax-cn'],
  ['xai', 'grok'],
  ['mistral', 'mistralai'],
  ['groq'],
  ['siliconflow', 'silicon'],
  ['volcengine', 'ark', 'doubao'],
]

/** First-party vendors mildly preferred when a custom route provider is unknown. */
const FIRST_PARTY_VENDORS = new Set([
  'deepseek', 'openai', 'anthropic', 'google', 'gemini', 'moonshotai', 'moonshot',
  'zai', 'mistral', 'xai', 'minimax', 'qwen', 'meta-llama',
])

/** Recognized hosting clouds preferred over arbitrary unverified catalog prefixes. */
const KNOWN_CLOUD_VENDORS = new Set([
  'fireworks_ai', 'fireworks', 'together', 'together_ai', 'deepinfra', 'baseten',
  'groq', 'novita', 'hyperbolic', 'nebius', 'siliconflow', 'openrouter', 'bedrock',
  'amazon-bedrock', 'azure', 'vertex_ai',
])

const ALIAS_LOOKUP = (() => {
  const map = new Map()
  for (const group of PROVIDER_ALIAS_GROUPS) {
    for (const name of group) map.set(name, group)
  }
  return map
})()

/** Per-1M cost tuple helper: finite non-negative numbers only. */
function finiteNonNegative(value) {
  if (value === null || value === undefined || value === '') return null
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) && num >= 0 && num <= 1_000_000 ? num : null
}

/** Build a normalized per-1M price object from per-token USD rates. */
function perTokenToPerMillion(input, output, cacheRead, cacheWrite) {
  const inPerToken = finiteNonNegative(input)
  const outPerToken = finiteNonNegative(output)
  if (inPerToken === null || outPerToken === null) return null
  const cr = cacheRead === undefined || cacheRead === null || cacheRead === ''
    ? null
    : finiteNonNegative(cacheRead)
  const cw = cacheWrite === undefined || cacheWrite === null || cacheWrite === ''
    ? null
    : finiteNonNegative(cacheWrite)
  const toPerMillion = rate => Number((rate * 1e6).toPrecision(12))
  return {
    input: toPerMillion(inPerToken),
    output: toPerMillion(outPerToken),
    // When a catalog omits a cache rate, LiteLLM/OpenRouter endpoints commonly bill
    // cached tokens at the regular prompt rate rather than for free.
    cacheRead: toPerMillion(cr === null ? inPerToken : cr),
    cacheWrite: toPerMillion(cw === null ? inPerToken : cw),
  }
}

/** Validate a user-supplied per-1M override price object. */
export function sanitizeOverridePrice(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const input = finiteNonNegative(raw.input)
  const output = finiteNonNegative(raw.output)
  const cacheRead = finiteNonNegative(raw.cacheRead)
  const cacheWrite = finiteNonNegative(raw.cacheWrite)
  if (input === null || output === null) return null
  return {
    input,
    output,
    cacheRead: cacheRead === null ? input : cacheRead,
    cacheWrite: cacheWrite === null ? input : cacheWrite,
  }
}

/** Normalize a model's base name: lowercase, strip `:variant`, unify `.` to `-`. */
function normalizeModelKey(name) {
  return String(name || '').toLowerCase().split(':')[0].replace(/\./g, '-')
}

/** Build a catalog entry shared shape. */
function makeEntry(id, vendor, modelKey, prices, source) {
  return {
    id,
    idLower: id.toLowerCase(),
    vendor: (vendor || '').toLowerCase(),
    modelKey: normalizeModelKey(modelKey),
    source,
    ...prices,
  }
}

/**
 * Parse LiteLLM's `model_prices_and_context_window.json` into chat price entries.
 * @param raw - parsed JSON object.
 * @returns object mapping entry id to normalized price entry.
 */
export function parseLiteLLM(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('LiteLLM price catalog is not a JSON object.')
  }
  const entries = {}
  for (const [key, value] of Object.entries(raw)) {
    if (!key || key === 'sample_spec' || value === null || typeof value !== 'object') continue
    if (value.mode !== undefined && !CHAT_MODES.has(value.mode)) continue
    const prices = perTokenToPerMillion(
      value.input_cost_per_token,
      value.output_cost_per_token,
      value.cache_read_input_token_cost ?? value.input_cost_per_token_cache_hit,
      value.cache_creation_input_token_cost,
    )
    if (prices === null) continue
    const vendor = String(value.litellm_provider || key.split('/')[0] || '')
    const basename = key.split('/').pop().split(':')[0]
    entries[key] = makeEntry(key, vendor, basename, prices, 'litellm')
  }
  if (Object.keys(entries).length < 50) {
    throw new Error('LiteLLM price catalog contained too few priced chat models.')
  }
  return entries
}

/**
 * Parse OpenRouter's `/api/v1/models` payload into price entries.
 * @param raw - parsed JSON object with `data` array.
 * @returns object mapping entry id to normalized price entry.
 */
export function parseOpenRouter(raw) {
  const list = raw && Array.isArray(raw.data) ? raw.data : null
  if (list === null) throw new Error('OpenRouter models response did not contain a data array.')
  const entries = {}
  for (const item of list) {
    if (item === null || typeof item !== 'object' || typeof item.id !== 'string' || item.id === '') continue
    const pricing = item.pricing
    if (pricing === null || typeof pricing !== 'object') continue
    // OpenRouter uses "-1" for routers/dynamic pricing with no fixed per-token rate.
    if (Number(pricing.prompt) < 0 || Number(pricing.completion) < 0) continue
    const prices = perTokenToPerMillion(
      pricing.prompt,
      pricing.completion,
      pricing.input_cache_read,
      pricing.input_cache_write,
    )
    if (prices === null) continue
    const parts = item.id.split('/')
    const vendor = parts.length > 1 ? parts[0] : ''
    const basename = parts[parts.length - 1].split(':')[0]
    entries[item.id] = makeEntry(item.id, vendor, basename, prices, 'openrouter')
  }
  if (Object.keys(entries).length < 20) {
    throw new Error('OpenRouter models response contained too few priced models.')
  }
  return entries
}

/** Default on-disk location for cached price catalogs and custom overrides. */
export function defaultStoreFilePath(env = process.env) {
  if (typeof env.DSH_USAGE_PRICING_FILE === 'string' && env.DSH_USAGE_PRICING_FILE.trim() !== '') {
    return env.DSH_USAGE_PRICING_FILE
  }
  const dshHome = typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim() !== ''
    ? env.DSH_HOME
    : path.join(homedir(), '.dsh')
  return path.join(dshHome, 'storages', 'usage-stats-pricing.json')
}

/** Create an empty pricing store. */
export function createEmptyStore() {
  return {
    version: 1,
    fetchedAt: {},
    counts: {},
    catalogs: { litellm: {}, openrouter: {} },
    overrides: {},
  }
}

/** Load a pricing store from disk, tolerating a missing or corrupt file. */
export async function loadPricingStore(filePath) {
  const store = createEmptyStore()
  try {
    const text = await readFile(filePath, 'utf8')
    const parsed = JSON.parse(text)
    if (parsed && typeof parsed === 'object') {
      for (const source of PRICE_SOURCES) {
        const catalog = parsed.catalogs?.[source]
        if (catalog && typeof catalog === 'object' && !Array.isArray(catalog)) {
          for (const entry of Object.values(catalog)) {
            if (entry && typeof entry === 'object' && typeof entry.id === 'string'
              && typeof entry.modelKey === 'string' && finiteNonNegative(entry.input) !== null
              && finiteNonNegative(entry.output) !== null) {
              store.catalogs[source][entry.id] = entry
            }
          }
          store.counts[source] = Object.keys(store.catalogs[source]).length
        }
        const fetchedAt = Number(parsed.fetchedAt?.[source])
        if (Number.isFinite(fetchedAt) && fetchedAt > 0) store.fetchedAt[source] = fetchedAt
      }
      if (parsed.overrides && typeof parsed.overrides === 'object' && !Array.isArray(parsed.overrides)) {
        for (const [key, value] of Object.entries(parsed.overrides)) {
          const clean = sanitizeOverridePrice(value)
          if (clean !== null) store.overrides[key] = clean
        }
      }
    }
  } catch {
    // Missing or unreadable cache starts empty; prices can be fetched manually.
  }
  return store
}

/** Atomically persist a pricing store to disk. */
export async function savePricingStore(filePath, store) {
  await mkdir(path.dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
  await writeFile(tmpPath, JSON.stringify(store), 'utf8')
  await rename(tmpPath, filePath)
}

/** Fetch and parse one price source. */
export async function fetchCatalogSource(source, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch
  if (typeof fetchImpl !== 'function') throw new Error('fetch is not available in this runtime.')
  const timeoutMs = options.timeoutMs || FETCH_TIMEOUT_MS
  const signals = [AbortSignal.timeout(timeoutMs)]
  if (options.signal) signals.push(options.signal)
  const signal = AbortSignal.any ? AbortSignal.any(signals) : signals[0]
  const url = source === 'litellm' ? LITELLM_URL : OPENROUTER_URL
  const response = await fetchImpl(url, {
    signal,
    headers: { accept: 'application/json', 'user-agent': 'dsh-usage-dashboard/1.1' },
  })
  if (!response || !response.ok) {
    throw new Error(`${source === 'litellm' ? 'LiteLLM' : 'OpenRouter'} request failed (HTTP ${response?.status ?? 0}).`)
  }
  const raw = await response.json()
  return source === 'litellm' ? parseLiteLLM(raw) : parseOpenRouter(raw)
}

/**
 * Fetch the requested price sources. Each source is updated independently: a
 * failed source keeps its previously cached catalog while successful sources are
 * replaced. Only when every requested source fails is an error thrown.
 */
export async function refreshCatalogs(store, sources, options = {}) {
  const requested = [...new Set((Array.isArray(sources) ? sources : []).filter(s => PRICE_SOURCES.includes(s)))]
  const list = requested.length > 0 ? requested : [...PRICE_SOURCES]
  const results = await Promise.allSettled(list.map(async (source) => {
    const entries = await fetchCatalogSource(source, options)
    return { source, entries }
  }))
  const updated = []
  const errors = {}
  for (let index = 0; index < list.length; index += 1) {
    const source = list[index]
    const result = results[index]
    if (result.status === 'fulfilled') {
      store.catalogs[source] = result.value.entries
      store.fetchedAt[source] = (options.now ? options.now() : Date.now())
      store.counts[source] = Object.keys(result.value.entries).length
      updated.push(source)
    } else {
      const reason = result.reason
      errors[source] = reason instanceof Error ? reason.message : String(reason)
    }
  }
  if (updated.length === 0) {
    const error = new Error(Object.values(errors).join(' ') || 'Could not fetch any model price catalog.')
    error.code = 'pricing-fetch-failed'
    error.sources = errors
    throw error
  }
  return { updated, errors, store }
}

/** Provider affinity between a session route's provider and a catalog entry. */
function providerAffinity(providerLower, entry) {
  if (!providerLower || providerLower === 'unknown') return 0
  if (entry.vendor === providerLower || entry.idLower.startsWith(`${providerLower}/`)) return 100
  const group = ALIAS_LOOKUP.get(providerLower)
  if (group && group.includes(entry.vendor)) return 75
  // LiteLLM provider names sometimes carry an `_ai` suffix or similar (fireworks -> fireworks_ai).
  if (providerLower.length >= 3 && entry.vendor.startsWith(`${providerLower}_`)) return 65
  return 0
}

/** Strip a route model id to its normalized base model name for matching. */
function baseModelName(modelLower) {
  return normalizeModelKey(modelLower.split('/').pop())
}

/** Model family prefix omitted by coding-plan model ids (e.g. `k3.1-pro` vs `kimi-k3.1-pro`). */
function familyPrefixForProvider(providerLower) {
  const group = ALIAS_LOOKUP.get(providerLower)
  if (group && group.includes('kimi') && group.includes('moonshotai')) return 'kimi'
  return ''
}

/** Deterministic tie-breaker among equally scored candidates. */
function preferOver(entry, current) {
  const depthDelta = entry.id.split('/').length - current.id.split('/').length
  if (depthDelta !== 0) return depthDelta < 0
  if (entry.vendor !== current.vendor) return entry.vendor < current.vendor
  return entry.id < current.id
}

/**
 * Find the best catalog entry for one `(provider, model)` route.
 * Matching is deterministic: exact ids and provider-owned ids win first, then
 * model basename matches scored by vendor/provider affinity.
 */
export function findCatalogMatch(provider, model, entries) {
  const p = String(provider || '').toLowerCase().trim()
  const m = String(model || '').toLowerCase().trim()
  if (!m) return null
  const mBase = baseModelName(m)
  const familyPrefix = familyPrefixForProvider(p)
  const familyModelKey = familyPrefix ? `${familyPrefix}-${mBase}` : ''
  const modelPrefix = m.includes('/') ? m.slice(0, m.lastIndexOf('/')) : ''
  const modelPrefixVendor = modelPrefix.includes('/') ? modelPrefix.slice(modelPrefix.lastIndexOf('/') + 1) : modelPrefix

  let best = null
  let bestScore = -Infinity
  const all = Array.isArray(entries) ? entries : Object.values(entries || {})
  for (const entry of all) {
    if (!entry) continue
    const directBase = entry.modelKey === mBase
    const familyBase = !directBase && familyModelKey !== '' && entry.modelKey === familyModelKey
    if (!directBase && !familyBase) {
      // Allow exact full-id matches even when basename normalization differs (e.g. `:free`).
      const exactId = entry.idLower === m || entry.idLower === `${p}/${m}`
      if (!exactId) continue
    }
    let score = 0
    if (entry.idLower === m || entry.idLower === `${p}/${m}`) score = 1000
    else if (entry.idLower.endsWith(`/${m}`)) score = 800
    else score = directBase ? 400 : 380

    const affinity = providerAffinity(p, entry)
    score += affinity
    if (modelPrefixVendor) {
      if (entry.vendor === modelPrefixVendor || modelPrefixVendor === p) score += 50
      const group = ALIAS_LOOKUP.get(modelPrefixVendor)
      if (group && group.includes(entry.vendor)) score += 40
    }
    if (affinity === 0) {
      if (FIRST_PARTY_VENDORS.has(entry.vendor)) score += 40
      else if (KNOWN_CLOUD_VENDORS.has(entry.vendor)) score += 20
    }

    if (score > bestScore || (score === bestScore && best && preferOver(entry, best))) {
      best = entry
      bestScore = score
    }
  }
  return best
}

/** Public route key used in the JSON payload and override map. */
export function routePriceKey(provider, model) {
  return `${provider}\u0000${model}`
}

/** Validate an override map key (`provider\0model`, or `\0model` for any provider). */
export function isValidOverrideKey(key) {
  if (typeof key !== 'string' || key.length > 512) return false
  const parts = key.split('\u0000')
  if (parts.length !== 2 || parts[1].trim() === '') return false
  return true
}

/**
 * Build price table entries for a list of routes (or `{ provider, model }` objects).
 * Returns `{ routes: { key: priceInfo }, meta }` with per-1M USD prices.
 */
export function buildPriceTable(routePairs, store) {
  const catalogs = store?.catalogs || {}
  const overrides = store?.overrides || {}
  const entries = [...PRICE_SOURCES]
    .filter(source => catalogs[source] && typeof catalogs[source] === 'object')
    .flatMap(source => Object.values(catalogs[source]))
  const seen = new Set()
  const routes = {}
  for (const pair of Array.isArray(routePairs) ? routePairs : []) {
    if (!pair || typeof pair.provider !== 'string' || typeof pair.model !== 'string') continue
    const key = routePriceKey(pair.provider, pair.model)
    if (seen.has(key)) continue
    seen.add(key)
    const custom = sanitizeOverridePrice(
      overrides[key] || overrides[routePriceKey('', pair.model)],
    )
    if (custom !== null) {
      routes[key] = { ...custom, source: 'custom', matchedId: null, catalogSource: null }
      continue
    }
    const match = findCatalogMatch(pair.provider, pair.model, entries)
    if (match !== null) {
      routes[key] = {
        input: match.input,
        output: match.output,
        cacheRead: match.cacheRead,
        cacheWrite: match.cacheWrite,
        source: 'catalog',
        catalogSource: match.source,
        matchedId: match.id,
      }
    }
  }
  return {
    routes,
    meta: {
      fetchedAt: { ...(store?.fetchedAt || {}) },
      counts: { ...(store?.counts || {}) },
      overrideCount: Object.keys(overrides).length,
    },
  }
}

/**
 * Estimated cost in USD for one set of token buckets given a per-1M USD price entry.
 * Only routes with a known price contribute; unknown routes cost 0 and are excluded.
 */
export function estimateCostUsd(tokens, price) {
  if (!price || typeof price !== 'object') return 0
  const value = (
    (Number(tokens.inputTokens) || 0) * (price.input || 0)
    + (Number(tokens.outputTokens) || 0) * (price.output || 0)
    + (Number(tokens.cacheReadTokens) || 0) * (price.cacheRead || 0)
    + (Number(tokens.cacheWriteTokens) || 0) * (price.cacheWrite || 0)
  ) / 1e6
  return Number.isFinite(value) && value > 0 ? value : 0
}

/** Summarize overrides as an array safe for JSON responses. */
export function listOverrides(store) {
  const list = []
  for (const [key, value] of Object.entries(store?.overrides || {})) {
    const clean = sanitizeOverridePrice(value)
    const sep = key.indexOf('\u0000')
    if (clean !== null && sep !== -1) {
      list.push({ provider: key.slice(0, sep), model: key.slice(sep + 1), ...clean })
    }
  }
  return list
}
