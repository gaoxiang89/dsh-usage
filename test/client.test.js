import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const root = new URL('../', import.meta.url)
const clientSource = readFileSync(new URL('client.js', root), 'utf8')
const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))

function loadClient() {
  let definition
  const fakeWindow = {
    __ModuleLoader__: {
      load(value) { definition = value },
    },
  }
  new Function('window', clientSource)(fakeWindow)
  assert.ok(definition, 'client module registered itself')
  assert.equal(definition.id, manifest.name)

  const fakeReact = {
    createElement() { return null },
    Fragment: Symbol('Fragment'),
    useState() { throw new Error('hooks are not expected during registration') },
    useEffect() { throw new Error('hooks are not expected during registration') },
    useMemo() { throw new Error('hooks are not expected during registration') },
    useRef() { throw new Error('hooks are not expected during registration') },
    useCallback() { throw new Error('hooks are not expected during registration') },
  }
  return definition.factory(name => {
    if (name === 'react') return fakeReact
    throw new Error(`unexpected module request: ${name}`)
  })
}

function mountClient() {
  const plugin = loadClient()
  const dictionaries = {}
  let active = 'en'
  const registrations = []
  const injectedSlots = []
  const ctx = {
    effect(fn) { return fn() },
    locale: {
      register(namespace, dicts) {
        dictionaries[namespace] = dicts
        return () => {}
      },
      bind(namespace) {
        return (key, params) => {
          const dict = dictionaries[namespace]?.[active] ?? dictionaries[namespace]?.en ?? {}
          const template = dict[key] ?? key
          return params
            ? template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
            : template
        }
      },
      getSnapshot() { return { active } },
    },
    slots: {
      inject(slot, callback) {
        injectedSlots.push(slot)
        return callback()
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }
  plugin.apply(ctx)
  return {
    plugin,
    dictionaries,
    registrations,
    injectedSlots,
    setActive(locale) { active = locale },
  }
}

test('client registers the main page and left-sidebar entry with locale labels', () => {
  const mounted = mountClient()
  assert.deepEqual(mounted.plugin.inject, ['slots', 'locale'])
  assert.deepEqual(mounted.injectedSlots, ['main', 'sidebar.panellist'])
  assert.equal(mounted.registrations.length, 2)

  const main = mounted.registrations.find(item => item.options.name === 'main')
  const sidebar = mounted.registrations.find(item => item.options.name === 'sidebar.panellist')
  assert.equal(main.options.key, 'usage-stats')
  assert.equal(main.options.locale, 'usageStats')
  assert.equal(typeof main.component, 'function')
  const injected = main.options.inject()
  assert.equal(typeof injected.getLocaleTag, 'function')
  assert.equal(injected.getLocaleTag(), 'en')

  assert.equal(sidebar.options.id, 'usage-stats')
  assert.equal(sidebar.options.order, 15)
  assert.equal(sidebar.options.locale, 'usageStats')
  assert.equal(typeof sidebar.options.label, 'function')
  assert.equal(sidebar.options.label(), 'Usage')
  mounted.setActive('zh')
  assert.equal(sidebar.options.label(), '用量统计')
  assert.equal(main.options.inject().getLocaleTag(), 'zh')
})

test('client dictionaries cover every literal translation key in both languages', () => {
  const { dictionaries } = mountClient()
  const dicts = dictionaries.usageStats
  assert.ok(dicts.en)
  assert.ok(dicts.zh)
  assert.deepEqual(Object.keys(dicts.en).sort(), Object.keys(dicts.zh).sort())

  const literalKeys = [...clientSource.matchAll(/\bt\('([^']+)'/g)].map(match => match[1])
  const missing = literalKeys.filter(key => !(key in dicts.en) || !(key in dicts.zh))
  assert.deepEqual([...new Set(missing)], [])

  const dynamicKeys = [
    'granularity.hour',
    'granularity.day',
    'granularity.week',
    'granularity.month',
    'range.hour',
    'range.day',
    'range.week',
    'range.month',
    'chart.byProvider',
    'chart.byModel',
  ]
  for (const key of dynamicKeys) {
    assert.ok(key in dicts.en, `missing English key ${key}`)
    assert.ok(key in dicts.zh, `missing Chinese key ${key}`)
  }
})

test('client stays self-contained and uses theme tokens for colors', () => {
  assert.doesNotMatch(clientSource, /@deepseek-ai\//)
  assert.doesNotMatch(clientSource, /#[0-9a-fA-F]{3,8}\b/)
  assert.doesNotMatch(clientSource, /\brgba?\(/)
  assert.doesNotMatch(clientSource, /\bhsla?\(/)
  assert.match(clientSource, /var\(--dsw-alias-bg-base\)/)
  assert.match(clientSource, /var\(--dsw-alias-label-primary\)/)
  assert.match(clientSource, /body\[data-ds-dark-theme\] \.dsh-usage-root/)
  assert.match(clientSource, /--dsh-usage-series-1:/)
  assert.doesNotMatch(clientSource, /--dsw-alias-label-tertiary/)
  assert.doesNotMatch(clientSource, /'aria-label': t\('breakdown\.select'/)
  assert.match(clientSource, /function displayName\(value, t\)/)
  assert.match(clientSource, /\.map\(\(bucket, index\) => \(\{ bucket, totals: bucketTotals\[index\] \|\| createTotals\(\) \}\)\)\s*\.reverse\(\)/)
  assert.match(clientSource, /gridTemplateColumns: `repeat\(\$\{chart\.entries\.length\}/)
  assert.match(clientSource, /chart\.entries\.length \* 24 \+ Math\.max\(0, chart\.entries\.length - 1\) \* 2/)
  assert.match(clientSource, /scroller\.scrollLeft/)
  assert.match(clientSource, /if \(activeKey !== defaultKey\) return/)
  assert.match(clientSource, /defaultKey: defaultActiveKey/)
})

test('manifest declares the bundle patch, client entry, icon, and supported DSH version', () => {
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.exports['.'], './index.js')
  assert.equal(manifest.exports['./client'], './client.js')
  assert.equal(manifest.exports['./icon'], './icon.svg')
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.dsh.client.immediately, true)
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar'))
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-layout'))
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-locale'))
  assert.equal(manifest.engines.dsh, '^0.4.0-rc.1')
  for (const entry of ['index.js', 'client.js', 'lib', 'cordis.patch.yml', 'icon.svg', 'locale/*.json', 'README.md']) {
    assert.ok(manifest.files.includes(entry), `files includes ${entry}`)
  }
})
