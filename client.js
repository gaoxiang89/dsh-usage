window.__ModuleLoader__.load({
  id: '@local/dsh-usage-dashboard',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useMemo, useRef, useState } = React
    const h = React.createElement

    const NS = 'usageStats'
    const PANEL_ID = 'usage-stats'
    const API_PATH = '/usage-stats/api/overview'
    const AUTO_REFRESH_MS = 30_000
    const GRANULARITIES = ['hour', 'day', 'week', 'month']
    const MAX_CHART_GROUPS = 6
    const OTHER_KEY = '__other__'
    const PALETTE = [
      'var(--dsh-usage-series-1)',
      'var(--dsh-usage-series-2)',
      'var(--dsh-usage-series-3)',
      'var(--dsh-usage-series-4)',
      'var(--dsh-usage-series-5)',
      'var(--dsh-usage-series-6)',
    ]
    const OTHER_COLOR = 'var(--dsh-usage-other)'

    const en = {
      panel: 'Usage',
      title: 'Usage dashboard',
      subtitle: 'Token usage from local DSH sessions',
      'granularity.label': 'Time granularity',
      'granularity.hour': 'Hourly',
      'granularity.day': 'Daily',
      'granularity.week': 'Weekly',
      'granularity.month': 'Monthly',
      'range.hour': 'Last 24 hours',
      'range.day': 'Last 30 days',
      'range.week': 'Last 12 weeks',
      'range.month': 'Last 12 months',
      'filters.label': 'Usage filters',
      'filters.provider': 'Provider',
      'filters.model': 'Model',
      'filters.allProviders': 'All providers',
      'filters.allModels': 'All models',
      'filters.clear': 'Clear filters',
      'filters.active': 'Filtered by {name}',
      refresh: 'Refresh',
      refreshing: 'Refreshing usage',
      updated: 'Updated {time}',
      autoRefresh: 'Refreshes every 30 seconds',
      loading: 'Loading usage…',
      'error.title': 'Could not load usage',
      'error.description': 'The usage endpoint did not respond. Check that the DSH host is running and try again.',
      'error.retry': 'Try again',
      'empty.title': 'No usage recorded yet',
      'empty.description': 'Start a conversation and token usage will appear here automatically.',
      'empty.filteredTitle': 'No usage matches these filters',
      'empty.filteredDescription': 'Try clearing the model or provider filter.',
      'empty.windowTitle': 'No usage in this period',
      'empty.windowDescription': 'Try another time granularity or refresh.',
      'empty.clearFilters': 'Clear filters',
      'empty.unmeteredTitle': 'No metered usage found',
      'empty.unmeteredDescription': 'Calls were found, but none included a usage report.',
      'empty.failedTitle': 'Could not read session usage',
      'empty.failedDescription': 'The usage endpoint could not read local session logs. Check the DSH host logs and try again.',
      'notice.partialTitle': 'Some sessions could not be read',
      'notice.partialDescription': '{count} sessions were skipped, so these totals may be incomplete.',
      'notice.retry': 'Try again',
      'cards.total': 'Total tokens',
      'cards.requests': 'Model calls',
      'cards.input': 'Input',
      'cards.output': 'Output',
      'cards.cacheRead': 'Cache read',
      'cards.cacheWrite': 'Cache write',
      'cards.requestsHint': 'Only calls that reported usage',
      'cards.inputHint': 'Uncached input',
      'cards.outputHint': 'Generated output',
      'cards.cacheReadHint': 'Served from cache',
      'cards.cacheWriteHint': 'Written to cache',
      'cards.avg': '{value} avg / call',
      'cards.share': '{value} of total',
      'chart.title': 'Token trend',
      'chart.subtitle': 'Stacked by {dimension}',
      'chart.byProvider': 'provider',
      'chart.byModel': 'model',
      'chart.empty': 'No token usage in this window',
      'chart.aria': 'Token usage by {range}',
      'chart.hoverHint': 'Hover, focus, or tap a bar to inspect it',
      'chart.selected': 'Selected period',
      'chart.other': 'Other',
      'chart.requests': '{count} calls',
      'chart.total': '{value} tokens',
      'breakdown.title': 'Breakdown',
      'breakdown.model': 'By model',
      'breakdown.provider': 'By provider',
      'breakdown.requests': 'Calls',
      'breakdown.tokens': 'Tokens',
      'breakdown.share': 'Share',
      'breakdown.empty': 'No usage in this window',
      'breakdown.select': 'Filter by {name}',
      'breakdown.models': '{count} models',
      'breakdown.clickHint': 'Select a row to filter the dashboard',
      'breakdown.rowMeta': '{calls} calls · {share} share',
      'table.title': 'Period breakdown',
      'table.period': 'Period',
      'table.requests': 'Calls',
      'table.input': 'Input',
      'table.output': 'Output',
      'table.cacheRead': 'Cache read',
      'table.cacheWrite': 'Cache write',
      'table.total': 'Total tokens',
      'table.empty': 'No periods to show',
      'footer.source': 'Source: local DSH session logs (assistant messages and compaction summaries). Fork-inherited history is excluded.',
      'footer.tokens': 'Total tokens = uncached input + output + cache read + cache write.',
      'footer.timeZone': 'Time zone: {zone}',
      'footer.unmetered': '{count} calls without a usage report are not counted.',
      'footer.failed': '{count} sessions could not be read.',
      unknown: 'Unknown',
    }

    const zh = {
      panel: '用量统计',
      title: '用量统计',
      subtitle: '来自本地 DSH 会话的 Token 用量',
      'granularity.label': '时间粒度',
      'granularity.hour': '按小时',
      'granularity.day': '按天',
      'granularity.week': '按周',
      'granularity.month': '按月',
      'range.hour': '最近 24 小时',
      'range.day': '最近 30 天',
      'range.week': '最近 12 周',
      'range.month': '最近 12 个月',
      'filters.label': '用量筛选',
      'filters.provider': '供应商',
      'filters.model': '模型',
      'filters.allProviders': '全部供应商',
      'filters.allModels': '全部模型',
      'filters.clear': '清除筛选',
      'filters.active': '当前筛选：{name}',
      refresh: '刷新',
      refreshing: '正在刷新用量',
      updated: '更新于 {time}',
      autoRefresh: '每 30 秒自动刷新',
      loading: '正在加载用量…',
      'error.title': '无法加载用量',
      'error.description': '用量接口没有响应。请确认 DSH 宿主正在运行后重试。',
      'error.retry': '重试',
      'empty.title': '暂无用量记录',
      'empty.description': '开始对话后，Token 用量会自动出现在这里。',
      'empty.filteredTitle': '没有符合筛选条件的用量',
      'empty.filteredDescription': '请尝试清除模型或供应商筛选。',
      'empty.windowTitle': '此时间范围内暂无用量',
      'empty.windowDescription': '请切换时间粒度或刷新后再试。',
      'empty.clearFilters': '清除筛选',
      'empty.unmeteredTitle': '暂无可计量的用量',
      'empty.unmeteredDescription': '找到了调用记录，但都没有上报用量。',
      'empty.failedTitle': '无法读取会话用量',
      'empty.failedDescription': '用量接口无法读取本地会话日志。请检查 DSH 宿主日志后重试。',
      'notice.partialTitle': '部分会话无法读取',
      'notice.partialDescription': '已跳过 {count} 个会话，当前统计可能不完整。',
      'notice.retry': '重试',
      'cards.total': '总 Token',
      'cards.requests': '模型调用',
      'cards.input': '输入',
      'cards.output': '输出',
      'cards.cacheRead': '缓存读取',
      'cards.cacheWrite': '缓存写入',
      'cards.requestsHint': '仅统计上报用量的调用',
      'cards.inputHint': '未命中缓存的输入',
      'cards.outputHint': '生成的输出',
      'cards.cacheReadHint': '从缓存读取',
      'cards.cacheWriteHint': '写入缓存',
      'cards.avg': '每次调用平均 {value}',
      'cards.share': '占总量的 {value}',
      'chart.title': 'Token 趋势',
      'chart.subtitle': '按{dimension}堆叠',
      'chart.byProvider': '供应商',
      'chart.byModel': '模型',
      'chart.empty': '此时间范围内暂无 Token 用量',
      'chart.aria': '按{range}统计的 Token 用量',
      'chart.hoverHint': '悬停、聚焦或点击柱状条查看详情',
      'chart.selected': '所选周期',
      'chart.other': '其他',
      'chart.requests': '{count} 次调用',
      'chart.total': '{value} Token',
      'breakdown.title': '细分统计',
      'breakdown.model': '按模型',
      'breakdown.provider': '按供应商',
      'breakdown.requests': '调用',
      'breakdown.tokens': 'Token',
      'breakdown.share': '占比',
      'breakdown.empty': '此时间范围内暂无用量',
      'breakdown.select': '按 {name} 筛选',
      'breakdown.models': '{count} 个模型',
      'breakdown.clickHint': '点击一行可筛选看板',
      'breakdown.rowMeta': '{calls} 次调用 · 占比 {share}',
      'table.title': '周期明细',
      'table.period': '周期',
      'table.requests': '调用',
      'table.input': '输入',
      'table.output': '输出',
      'table.cacheRead': '缓存读取',
      'table.cacheWrite': '缓存写入',
      'table.total': '总 Token',
      'table.empty': '暂无可显示的周期',
      'footer.source': '数据来源：本地 DSH 会话日志（assistant 消息与压缩摘要）。fork 继承的历史已排除。',
      'footer.tokens': '总 Token = 未命中缓存的输入 + 输出 + 缓存读取 + 缓存写入。',
      'footer.timeZone': '时区：{zone}',
      'footer.unmetered': '另有 {count} 次调用没有用量报告，未计入统计。',
      'footer.failed': '有 {count} 个会话无法读取。',
      unknown: '未知',
    }

    function UsageIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': true,
        style: { display: 'block', flex: '0 0 auto' },
      },
      h('rect', { x: 2.5, y: 8, width: 2.5, height: 5.5, rx: 1.2, fill: 'currentColor', opacity: 0.55 }),
      h('rect', { x: 6.75, y: 5, width: 2.5, height: 8.5, rx: 1.2, fill: 'currentColor', opacity: 0.8 }),
      h('rect', { x: 11, y: 2.5, width: 2.5, height: 11, rx: 1.2, fill: 'currentColor' }))
    }

    function RefreshIcon({ spinning = false }) {
      return h('svg', {
        width: 15,
        height: 15,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': true,
        className: spinning ? 'dsh-usage-spin' : undefined,
        style: { display: 'block', flex: '0 0 auto' },
      },
      h('path', {
        d: 'M13.2 8a5.2 5.2 0 1 1-1.5-3.65',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
      }),
      h('path', {
        d: 'M13.2 2.6v3.1h-3.1',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    }

    function ChevronIcon() {
      return h('span', { className: 'dsh-usage-chevron', 'aria-hidden': true },
        h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none' },
          h('path', {
            d: 'M4 6l4 4 4-4',
            stroke: 'currentColor',
            strokeWidth: 1.5,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
          })))
    }

    function WarningIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': true,
        style: { display: 'block', flex: '0 0 auto' },
      },
      h('path', {
        d: 'M8 2.2l5.8 10.1H2.2L8 2.2z',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M8 6v3.2',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
      }),
      h('circle', { cx: 8, cy: 11.3, r: 0.8, fill: 'currentColor' }))
    }

    function displayName(value, t) {
      return value === 'unknown' ? t('unknown') : value
    }

    function createTotals() {
      return {
        requests: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        totalTokens: 0,
      }
    }

    function addRouteTotals(target, route) {
      target.requests += Number(route.requests) || 0
      target.inputTokens += Number(route.inputTokens) || 0
      target.outputTokens += Number(route.outputTokens) || 0
      target.cacheReadTokens += Number(route.cacheReadTokens) || 0
      target.cacheWriteTokens += Number(route.cacheWriteTokens) || 0
      target.totalTokens += Number(route.totalTokens) || 0
    }

    function addTotals(target, source) {
      target.requests += source.requests
      target.inputTokens += source.inputTokens
      target.outputTokens += source.outputTokens
      target.cacheReadTokens += source.cacheReadTokens
      target.cacheWriteTokens += source.cacheWriteTokens
      target.totalTokens += source.totalTokens
    }

    function routeMatches(route, providerFilter, modelFilter) {
      return (!providerFilter || route.provider === providerFilter)
        && (!modelFilter || route.model === modelFilter)
    }

    function compareGroups(left, right) {
      return (right.totalTokens - left.totalTokens)
        || (right.requests - left.requests)
        || String(left.provider || left.key).localeCompare(String(right.provider || right.key))
        || String(left.model || '').localeCompare(String(right.model || ''))
    }

    function formatNumber(value, localeTag, compact = false) {
      const safe = Number.isFinite(value) ? value : 0
      try {
        return new Intl.NumberFormat(localeTag || undefined, compact
          ? { notation: 'compact', maximumFractionDigits: 1 }
          : { maximumFractionDigits: 0 }).format(safe)
      } catch {
        return String(safe)
      }
    }

    function formatShare(value, total, localeTag) {
      if (!Number.isFinite(total) || total <= 0) return '0%'
      const ratio = Math.max(0, Math.min(1, (Number.isFinite(value) ? value : 0) / total))
      try {
        return new Intl.NumberFormat(localeTag || undefined, {
          style: 'percent',
          maximumFractionDigits: 1,
        }).format(ratio)
      } catch {
        return `${(ratio * 100).toFixed(1)}%`
      }
    }

    function formatTime(epoch, localeTag) {
      try {
        return new Intl.DateTimeFormat(localeTag || undefined, {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hourCycle: 'h23',
        }).format(new Date(epoch))
      } catch {
        return new Date(epoch).toISOString()
      }
    }

    function parseHourKey(key) {
      const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):00$/.exec(key)
      if (match === null) return null
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), 0, 0)
    }

    function parseDateKey(key) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
      if (match === null) return null
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0)
    }

    function parseMonthKey(key) {
      const match = /^(\d{4})-(\d{2})$/.exec(key)
      if (match === null) return null
      return new Date(Number(match[1]), Number(match[2]) - 1, 1, 0, 0, 0)
    }

    function addDays(date, days) {
      return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 0, 0, 0)
    }

    function formatWith(localeTag, date, options, fallback) {
      if (date === null || Number.isNaN(date.getTime())) return fallback
      try {
        return new Intl.DateTimeFormat(localeTag || undefined, options).format(date)
      } catch {
        return fallback
      }
    }

    function formatAxisLabel(granularity, key, localeTag) {
      if (granularity === 'hour') {
        const index = key.indexOf(' ')
        return index === -1 ? key : key.slice(index + 1)
      }
      if (granularity === 'day') {
        return formatWith(localeTag, parseDateKey(key), { month: 'short', day: 'numeric' }, key)
      }
      if (granularity === 'week') {
        return formatWith(localeTag, parseDateKey(key), { month: 'short', day: 'numeric' }, key)
      }
      return formatWith(localeTag, parseMonthKey(key), { month: 'short' }, key)
    }

    function formatBucketRange(granularity, bucket, localeTag) {
      if (granularity === 'hour') {
        return formatWith(localeTag, parseHourKey(bucket.key), {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }, bucket.key)
      }
      if (granularity === 'day') {
        return formatWith(localeTag, parseDateKey(bucket.key), {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        }, bucket.key)
      }
      if (granularity === 'week') {
        const start = parseDateKey(bucket.key)
        if (start === null) return bucket.key
        const end = addDays(start, 6)
        const startText = formatWith(localeTag, start, { month: 'short', day: 'numeric' }, bucket.key)
        const endText = formatWith(localeTag, end, { month: 'short', day: 'numeric' }, '')
        return start.getFullYear() === end.getFullYear()
          ? `${startText} – ${endText}`
          : `${startText} – ${endText}, ${end.getFullYear()}`
      }
      return formatWith(localeTag, parseMonthKey(bucket.key), { year: 'numeric', month: 'long' }, bucket.key)
    }

    function labelStep(granularity) {
      if (granularity === 'hour') return 5
      if (granularity === 'day') return 6
      return 3
    }

    function groupLabel(group, t) {
      return group.isOther || group.key === OTHER_KEY ? t('chart.other') : displayName(group.label, t)
    }

    function StatCards({ cards }) {
      return h('div', { className: 'dsh-usage-cards' },
        cards.map(card => h('div', { key: card.key, className: 'dsh-usage-card' },
          h('div', { className: 'dsh-usage-cardLabel' }, card.label),
          h('div', { className: 'dsh-usage-cardValue', title: card.exact }, card.value),
          h('div', { className: 'dsh-usage-cardHint' }, card.hint))))
    }

    function TrendPanel({
      t, granularity, chart, activeKey, activeEntry, activeRequests, onSelect, localeTag, resetKey, defaultKey,
    }) {
      const step = labelStep(granularity)
      const scrollRef = useRef(null)
      const activeBarRef = useRef(null)
      const xLabels = chart.entries
        .map((entry, index) => ({
          key: entry.bucket.key,
          index,
          show: index === 0 || index === chart.entries.length - 1 || index % step === 0,
          text: formatAxisLabel(granularity, entry.bucket.key, localeTag),
        }))
        .filter(item => item.show)
      useEffect(() => {
        if (activeKey !== defaultKey) return
        const scroller = scrollRef.current
        const bar = activeBarRef.current
        if (!scroller || !bar) return
        const scrollerRect = scroller.getBoundingClientRect()
        const barRect = bar.getBoundingClientRect()
        if (scroller.clientWidth === 0 || barRect.width === 0) return
        const target = scroller.scrollLeft
          + (barRect.left - scrollerRect.left)
          - (scroller.clientWidth - barRect.width) / 2
        const max = Math.max(0, scroller.scrollWidth - scroller.clientWidth)
        scroller.scrollLeft = Math.max(0, Math.min(max, target))
      }, [resetKey])
      return h('section', { className: 'dsh-usage-panel' },
        h('div', { className: 'dsh-usage-panelHead' },
          h('div', null,
            h('h2', { className: 'dsh-usage-panelTitle' }, t('chart.title')),
            h('p', { className: 'dsh-usage-panelSub' }, t('chart.subtitle', {
              dimension: t(chart.dimension === 'provider' ? 'chart.byProvider' : 'chart.byModel'),
            }))),
          h('span', { className: 'dsh-usage-panelMeta' }, t(`range.${granularity}`))),
        chart.groups.length === 0
          ? h('div', { className: 'dsh-usage-inlineEmpty' }, t('chart.empty'))
          : h(React.Fragment, null,
            h('div', {
              className: 'dsh-usage-chartBody',
              role: 'group',
              'aria-label': t('chart.aria', { range: t(`range.${granularity}`) }),
            },
            h('div', { className: 'dsh-usage-yAxis', 'aria-hidden': true },
              h('span', null, formatNumber(chart.maxTotal, localeTag, true)),
              h('span', null, formatNumber(Math.round(chart.maxTotal / 2), localeTag, true)),
              h('span', null, '0')),
            h('div', { className: 'dsh-usage-chartScroll', ref: scrollRef },
              h('div', {
                className: 'dsh-usage-chartInner',
                style: {
                  '--dsh-usage-chart-min': `${chart.entries.length * 24 + Math.max(0, chart.entries.length - 1) * 2}px`,
                },
              },
              h('div', { className: 'dsh-usage-plot' },
                h('div', { className: 'dsh-usage-grid', 'aria-hidden': true },
                  [0, 25, 50, 75, 100].map(percent => h('span', {
                    key: percent,
                    className: 'dsh-usage-gridLine',
                    style: { bottom: `${percent}%` },
                  }))),
                h('div', { className: 'dsh-usage-bars' },
                  chart.entries.map(entry => {
                    const active = entry.bucket.key === activeKey
                    const range = formatBucketRange(granularity, entry.bucket, localeTag)
                    return h('button', {
                      key: entry.bucket.key,
                      type: 'button',
                      ref: active ? activeBarRef : undefined,
                      className: `dsh-usage-bar${active ? ' dsh-usage-barActive' : ''}`,
                      'aria-label': `${range}: ${t('chart.total', { value: formatNumber(entry.total, localeTag) })}, ${t('chart.requests', { count: entry.requests })}`,
                      'aria-pressed': active,
                      'aria-describedby': 'dsh-usage-chart-detail',
                      title: range,
                      onMouseEnter: () => onSelect(entry.bucket.key),
                      onFocus: () => onSelect(entry.bucket.key),
                      onClick: () => onSelect(entry.bucket.key),
                    }, entry.total > 0
                      ? entry.segments.map((segment, index) => h('span', {
                        key: segment.key,
                        className: 'dsh-usage-segment',
                        style: {
                          height: `${(segment.value / chart.maxTotal) * 100}%`,
                          background: segment.color,
                          borderRadius: index === entry.segments.length - 1 ? '3px 3px 0 0' : '0',
                        },
                      }))
                      : h('span', { className: 'dsh-usage-zeroBar' }))
                  }))),
              h('div', { className: 'dsh-usage-xAxisRow', 'aria-hidden': true },
                h('div', {
                  className: 'dsh-usage-xAxis',
                  style: { gridTemplateColumns: `repeat(${chart.entries.length}, minmax(0, 1fr))` },
                },
                xLabels.map(item => h('span', {
                  key: item.key,
                  className: 'dsh-usage-xLabel',
                  style: {
                    gridColumn: item.index + 1,
                    justifySelf: item.index === 0
                      ? 'start'
                      : item.index === chart.entries.length - 1 ? 'end' : 'center',
                  },
                }, item.text))))))),
            h('div', { className: 'dsh-usage-legend' },
              chart.groups.map(group => h('span', { key: group.key, className: 'dsh-usage-legendItem' },
                h('span', { className: 'dsh-usage-dot', style: { background: group.color }, 'aria-hidden': true }),
                h('span', null, groupLabel(group, t)),
                h('span', { className: 'dsh-usage-legendValue' }, formatNumber(group.total, localeTag, true))))),
            h('div', {
              className: 'dsh-usage-detail',
              id: 'dsh-usage-chart-detail',
              'aria-live': 'polite',
              'aria-atomic': 'true',
            },
              h('div', { className: 'dsh-usage-detailHead' },
                h('span', { className: 'dsh-usage-detailLabel' }, t('chart.selected')),
                activeEntry
                  ? h(React.Fragment, null,
                    h('strong', { className: 'dsh-usage-detailPeriod' }, formatBucketRange(granularity, activeEntry.bucket, localeTag)),
                    h('span', { className: 'dsh-usage-detailTotal' }, t('chart.total', { value: formatNumber(activeEntry.total, localeTag) })),
                    h('span', { className: 'dsh-usage-detailCalls' }, t('chart.requests', { count: activeRequests })))
                  : h('span', { className: 'dsh-usage-detailCalls' }, t('chart.hoverHint'))),
              activeEntry && activeEntry.segments.length > 0
                ? h('div', { className: 'dsh-usage-detailGroups' },
                  activeEntry.segments.map(segment => h('span', { key: segment.key, className: 'dsh-usage-detailGroup' },
                    h('span', { className: 'dsh-usage-dot', style: { background: segment.color }, 'aria-hidden': true }),
                    h('span', null, segment.key === OTHER_KEY ? t('chart.other') : displayName(segment.label, t)),
                    h('span', { className: 'dsh-usage-detailValue' }, formatNumber(segment.value, localeTag, true)))))
                : null)))
    }

    function BreakdownPanel({
      t, kind, title, items, selectedProvider, selectedModel, onSelect, totalTokens, localeTag,
    }) {
      return h('section', { className: 'dsh-usage-panel' },
        h('div', { className: 'dsh-usage-panelHead' },
          h('h2', { className: 'dsh-usage-panelTitle' }, title),
          h('span', { className: 'dsh-usage-panelMeta' }, t('breakdown.clickHint'))),
        items.length === 0
          ? h('div', { className: 'dsh-usage-inlineEmpty' }, t('breakdown.empty'))
          : h('div', { className: 'dsh-usage-rows' },
            items.map(item => {
              const isModel = kind === 'model'
              const primary = displayName(isModel ? item.model : item.provider, t)
              const secondary = isModel ? displayName(item.provider, t) : t('breakdown.models', { count: item.models })
              const selected = isModel
                ? selectedProvider === item.provider && selectedModel === item.model
                : selectedProvider === item.provider && !selectedModel
              const name = isModel
                ? `${displayName(item.model, t)} (${displayName(item.provider, t)})`
                : displayName(item.provider, t)
              return h('button', {
                key: item.key,
                type: 'button',
                className: `dsh-usage-row${selected ? ' dsh-usage-rowSelected' : ''}`,
                'aria-pressed': selected,
                onClick: () => onSelect(item),
              },
              h('span', { className: 'dsh-usage-rowMain' },
                h('span', { className: 'dsh-usage-rowName' }, primary),
                h('span', { className: 'dsh-usage-rowSub' }, secondary)),
              h('span', { className: 'dsh-usage-rowValue' }, formatNumber(item.totalTokens, localeTag, true)),
              h('span', { className: 'dsh-usage-rowBar', 'aria-hidden': true },
                h('span', {
                  className: 'dsh-usage-rowBarFill',
                  style: {
                    width: `${totalTokens > 0 ? Math.min(100, (item.totalTokens / totalTokens) * 100) : 0}%`,
                    background: item.color,
                    minWidth: item.totalTokens > 0 ? '2px' : '0',
                  },
                })),
              h('span', { className: 'dsh-usage-rowMeta' }, t('breakdown.rowMeta', {
                calls: formatNumber(item.requests, localeTag),
                share: formatShare(item.totalTokens, totalTokens, localeTag),
              })),
              h('span', { className: 'dsh-usage-srOnly' }, t('breakdown.select', { name })))
            })))
    }

    function PeriodTable({ t, granularity, buckets, bucketTotals, activeKey, localeTag }) {
      return h('section', { className: 'dsh-usage-panel' },
        h('div', { className: 'dsh-usage-panelHead' },
          h('h2', { className: 'dsh-usage-panelTitle' }, t('table.title')),
          h('span', { className: 'dsh-usage-panelMeta' }, t(`range.${granularity}`))),
        buckets.length === 0
          ? h('div', { className: 'dsh-usage-inlineEmpty' }, t('table.empty'))
          : h('div', { className: 'dsh-usage-tableWrap' },
            h('table', { className: 'dsh-usage-table' },
              h('caption', { className: 'dsh-usage-srOnly' }, t('table.title')),
              h('thead', null,
                h('tr', null,
                  h('th', { scope: 'col' }, t('table.period')),
                  h('th', { scope: 'col' }, t('table.requests')),
                  h('th', { scope: 'col' }, t('table.input')),
                  h('th', { scope: 'col' }, t('table.output')),
                  h('th', { scope: 'col' }, t('table.cacheRead')),
                  h('th', { scope: 'col' }, t('table.cacheWrite')),
                  h('th', { scope: 'col' }, t('table.total')))),
              h('tbody', null,
                buckets.map((bucket, index) => {
                  const totals = bucketTotals[index] || createTotals()
                  return h('tr', {
                    key: bucket.key,
                    className: activeKey === bucket.key ? 'dsh-usage-activeRow' : undefined,
                    'aria-current': activeKey === bucket.key ? 'true' : undefined,
                  },
                  h('td', { className: 'dsh-usage-periodCell' }, formatBucketRange(granularity, bucket, localeTag)),
                  h('td', null, formatNumber(totals.requests, localeTag)),
                  h('td', null, formatNumber(totals.inputTokens, localeTag)),
                  h('td', null, formatNumber(totals.outputTokens, localeTag)),
                  h('td', null, formatNumber(totals.cacheReadTokens, localeTag)),
                  h('td', null, formatNumber(totals.cacheWriteTokens, localeTag)),
                  h('td', { className: 'dsh-usage-totalCell' }, formatNumber(totals.totalTokens, localeTag)))
                })))))
    }

    function EmptyPanel({ t, title, description, actionLabel, onAction }) {
      return h('section', { className: 'dsh-usage-panel dsh-usage-emptyPanel', role: 'status' },
        h('div', { className: 'dsh-usage-emptyIcon' }, h(UsageIcon, { size: 36 })),
        h('h2', { className: 'dsh-usage-emptyTitle' }, title),
        h('p', { className: 'dsh-usage-emptyDesc' }, description),
        actionLabel && onAction
          ? h('button', { type: 'button', className: 'dsh-usage-btn dsh-usage-emptyAction', onClick: onAction }, actionLabel)
          : null)
    }

    function ErrorPanel({ t, message, onRetry }) {
      return h('section', { className: 'dsh-usage-panel dsh-usage-emptyPanel', role: 'alert' },
        h('div', { className: 'dsh-usage-emptyIcon dsh-usage-errorIcon' }, h(UsageIcon, { size: 36 })),
        h('h2', { className: 'dsh-usage-emptyTitle' }, t('error.title')),
        h('p', { className: 'dsh-usage-emptyDesc' }, t('error.description')),
        message ? h('p', { className: 'dsh-usage-errorDetail' }, message) : null,
        h('button', { type: 'button', className: 'dsh-usage-btn dsh-usage-emptyAction', onClick: onRetry }, t('error.retry')))
    }

    function Footer({ t, report, localeTag }) {
      const scan = report.scan || {}
      return h('footer', { className: 'dsh-usage-footer' },
        h('div', { className: 'dsh-usage-footerRow' },
          h('span', null, t('updated', { time: formatTime(report.generatedAt, localeTag) })),
          h('span', null, t('autoRefresh')),
          h('span', null, t('footer.timeZone', { zone: report.timeZone }))),
        h('p', { className: 'dsh-usage-footerText' }, t('footer.source')),
        h('p', { className: 'dsh-usage-footerText' }, t('footer.tokens')),
        scan.unmetered > 0
          ? h('p', { className: 'dsh-usage-footerWarn' },
            h(WarningIcon, { size: 14 }),
            h('span', null, t('footer.unmetered', { count: formatNumber(scan.unmetered, localeTag) })))
          : null,
        scan.failedSessions > 0
          ? h('p', { className: 'dsh-usage-footerWarn' },
            h(WarningIcon, { size: 14 }),
            h('span', null, t('footer.failed', { count: formatNumber(scan.failedSessions, localeTag) })))
          : null)
    }

    function UsagePage(props) {
      const t = typeof props.t === 'function' ? props.t : key => key
      const localeTag = typeof props.getLocaleTag === 'function' ? props.getLocaleTag() : undefined
      const timeZone = useMemo(() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
        } catch {
          return 'UTC'
        }
      }, [])
      const [granularity, setGranularity] = useState('day')
      const [providerFilter, setProviderFilter] = useState('')
      const [modelFilter, setModelFilter] = useState('')
      const [report, setReport] = useState(null)
      const [status, setStatus] = useState('loading')
      const [error, setError] = useState('')
      const [refreshing, setRefreshing] = useState(false)
      const [refreshNonce, setRefreshNonce] = useState(0)
      const [activeBucketKey, setActiveBucketKey] = useState(null)
      const forceRefreshRef = useRef(false)
      const hasReportRef = useRef(false)

      useEffect(() => {
        const controller = new AbortController()
        const force = forceRefreshRef.current
        forceRefreshRef.current = false
        if (hasReportRef.current) setRefreshing(true)
        else setStatus('loading')
        setError('')
        const params = new URLSearchParams({ tz: timeZone })
        if (force) params.set('refresh', '1')
        fetch(`${API_PATH}?${params.toString()}`, {
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
          signal: controller.signal,
        })
          .then(async (response) => {
            let payload = null
            try {
              payload = await response.json()
            } catch {
              payload = null
            }
            if (!response.ok) {
              const message = payload && payload.error && payload.error.message
                ? payload.error.message
                : `HTTP ${response.status}`
              throw new Error(message)
            }
            if (!payload || !payload.series) throw new Error('Unexpected usage response.')
            return payload
          })
          .then((payload) => {
            hasReportRef.current = true
            setReport(payload)
            setStatus('ready')
            setRefreshing(false)
          })
          .catch((reason) => {
            if (reason && reason.name === 'AbortError') return
            setError(reason instanceof Error ? reason.message : String(reason))
            setRefreshing(false)
            setStatus(hasReportRef.current ? 'ready' : 'error')
          })
        return () => controller.abort()
      }, [refreshNonce, timeZone])

      useEffect(() => {
        const id = window.setInterval(() => {
          if (!document.hidden) setRefreshNonce(value => value + 1)
        }, AUTO_REFRESH_MS)
        return () => window.clearInterval(id)
      }, [])

      useEffect(() => {
        setActiveBucketKey(null)
      }, [granularity, providerFilter, modelFilter])

      const refresh = useCallback(() => {
        forceRefreshRef.current = true
        setRefreshNonce(value => value + 1)
      }, [])

      const series = report && report.series ? report.series[granularity] : null
      const buckets = series && Array.isArray(series.buckets) ? series.buckets : []
      const monthBuckets = report && report.series && report.series.month
        && Array.isArray(report.series.month.buckets)
        ? report.series.month.buckets
        : []

      const allRoutes = useMemo(() => {
        const providers = new Map()
        const models = new Map()
        for (const bucket of monthBuckets) {
          for (const route of bucket.routes || []) {
            if (!providers.has(route.provider)) {
              providers.set(route.provider, { provider: route.provider, totalTokens: 0 })
            }
            providers.get(route.provider).totalTokens += Number(route.totalTokens) || 0
            const key = `${route.provider}\u0000${route.model}`
            if (!models.has(key)) {
              models.set(key, {
                key,
                provider: route.provider,
                model: route.model,
                totalTokens: 0,
              })
            }
            models.get(key).totalTokens += Number(route.totalTokens) || 0
          }
        }
        return {
          providers: [...providers.values()]
            .sort((left, right) => right.totalTokens - left.totalTokens || left.provider.localeCompare(right.provider))
            .map(item => item.provider),
          models: [...models.values()]
            .sort((left, right) => right.totalTokens - left.totalTokens
              || left.provider.localeCompare(right.provider)
              || left.model.localeCompare(right.model)),
        }
      }, [monthBuckets])

      const effectiveProvider = providerFilter && allRoutes.providers.includes(providerFilter)
        ? providerFilter
        : ''
      const modelAllowed = allRoutes.models.some(item =>
        item.provider === effectiveProvider && item.model === modelFilter)
      const effectiveModel = modelFilter && effectiveProvider && modelAllowed ? modelFilter : ''
      const modelOptions = effectiveProvider
        ? allRoutes.models.filter(item => item.provider === effectiveProvider)
        : allRoutes.models
      const modelSelectValue = effectiveModel && effectiveProvider
        ? `${effectiveProvider}\u0000${effectiveModel}`
        : ''
      const filtersActive = Boolean(effectiveProvider || effectiveModel)
      const filterLabel = [
        effectiveProvider ? displayName(effectiveProvider, t) : '',
        effectiveModel ? displayName(effectiveModel, t) : '',
      ].filter(Boolean).join(' / ')

      const windowData = useMemo(() => {
        const bucketTotals = buckets.map(bucket => {
          const totals = createTotals()
          for (const route of bucket.routes || []) {
            if (routeMatches(route, effectiveProvider, effectiveModel)) addRouteTotals(totals, route)
          }
          return totals
        })
        const totals = createTotals()
        for (const bucketTotal of bucketTotals) addTotals(totals, bucketTotal)

        const providerMap = new Map()
        const modelMap = new Map()
        for (const bucket of buckets) {
          for (const route of bucket.routes || []) {
            if (!routeMatches(route, effectiveProvider, effectiveModel)) continue
            let provider = providerMap.get(route.provider)
            if (provider === undefined) {
              provider = {
                key: route.provider,
                provider: route.provider,
                requests: 0,
                totalTokens: 0,
                models: new Set(),
              }
              providerMap.set(route.provider, provider)
            }
            provider.requests += Number(route.requests) || 0
            provider.totalTokens += Number(route.totalTokens) || 0
            provider.models.add(route.model)
            const modelKey = `${route.provider}\u0000${route.model}`
            let model = modelMap.get(modelKey)
            if (model === undefined) {
              model = {
                key: modelKey,
                provider: route.provider,
                model: route.model,
                requests: 0,
                totalTokens: 0,
              }
              modelMap.set(modelKey, model)
            }
            model.requests += Number(route.requests) || 0
            model.totalTokens += Number(route.totalTokens) || 0
          }
        }
        const providers = [...providerMap.values()]
          .sort(compareGroups)
          .map((item, index) => ({
            ...item,
            models: item.models.size,
            color: PALETTE[index % PALETTE.length],
          }))
        const models = [...modelMap.values()]
          .sort(compareGroups)
          .map((item, index) => ({
            ...item,
            color: PALETTE[index % PALETTE.length],
          }))

        const dimension = effectiveProvider ? 'model' : 'provider'
        const groupTotals = new Map()
        const bucketGroupValues = []
        const bucketRequests = []
        for (const bucket of buckets) {
          const values = new Map()
          let requests = 0
          for (const route of bucket.routes || []) {
            if (!routeMatches(route, effectiveProvider, effectiveModel)) continue
            const key = dimension === 'provider' ? route.provider : route.model
            const tokens = Number(route.totalTokens) || 0
            values.set(key, (values.get(key) || 0) + tokens)
            groupTotals.set(key, (groupTotals.get(key) || 0) + tokens)
            requests += Number(route.requests) || 0
          }
          bucketGroupValues.push(values)
          bucketRequests.push(requests)
        }
        const sortedGroups = [...groupTotals.entries()]
          .filter(([, total]) => total > 0)
          .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
        const topGroups = sortedGroups.slice(0, MAX_CHART_GROUPS)
        const topKeys = new Set(topGroups.map(([key]) => key))
        const groups = topGroups.map(([key, total], index) => ({
          key,
          label: key,
          color: PALETTE[index % PALETTE.length],
          total,
        }))
        if (sortedGroups.length > MAX_CHART_GROUPS) {
          const otherTotal = sortedGroups
            .slice(MAX_CHART_GROUPS)
            .reduce((sum, [, total]) => sum + total, 0)
          groups.push({
            key: OTHER_KEY,
            label: OTHER_KEY,
            color: OTHER_COLOR,
            total: otherTotal,
            isOther: true,
          })
        }
        const entries = buckets.map((bucket, index) => {
          const values = bucketGroupValues[index]
          let total = 0
          const segments = []
          for (const group of groups) {
            let value = 0
            if (group.isOther) {
              for (const [key, tokens] of values.entries()) {
                if (!topKeys.has(key)) value += tokens
              }
            } else {
              value = values.get(group.key) || 0
            }
            total += value
            if (value > 0) {
              segments.push({
                key: group.key,
                label: group.label,
                color: group.color,
                value,
              })
            }
          }
          return { bucket, total, requests: bucketRequests[index], segments }
        })
        const maxTotal = Math.max(1, ...entries.map(entry => entry.total))
        return {
          bucketTotals,
          totals,
          providers,
          models,
          chart: { dimension, groups, entries, maxTotal },
        }
      }, [buckets, effectiveProvider, effectiveModel])

      const chart = windowData.chart
      const defaultActiveKey = (() => {
        for (let index = chart.entries.length - 1; index >= 0; index -= 1) {
          if (chart.entries[index].total > 0) return chart.entries[index].bucket.key
        }
        return chart.entries.length > 0 ? chart.entries[chart.entries.length - 1].bucket.key : null
      })()
      const activeKey = activeBucketKey && chart.entries.some(entry => entry.bucket.key === activeBucketKey)
        ? activeBucketKey
        : defaultActiveKey
      const activeIndex = chart.entries.findIndex(entry => entry.bucket.key === activeKey)
      const activeEntry = activeIndex === -1 ? null : chart.entries[activeIndex]
      const activeRequests = activeIndex === -1 ? 0 : (windowData.bucketTotals[activeIndex]?.requests || 0)

      const handleProviderChange = (event) => {
        const next = event.target.value
        setActiveBucketKey(null)
        setProviderFilter(next)
        if (!next) {
          setModelFilter('')
          return
        }
        const keepModel = allRoutes.models.some(item => item.provider === next && item.model === effectiveModel)
        if (!keepModel) setModelFilter('')
      }
      const handleModelChange = (event) => {
        const next = event.target.value
        setActiveBucketKey(null)
        if (!next) {
          setModelFilter('')
          return
        }
        const separator = next.indexOf('\u0000')
        if (separator === -1) return
        setProviderFilter(next.slice(0, separator))
        setModelFilter(next.slice(separator + 1))
      }
      const clearFilters = () => {
        setActiveBucketKey(null)
        setProviderFilter('')
        setModelFilter('')
      }
      const selectProvider = (item) => {
        setActiveBucketKey(null)
        if (effectiveProvider === item.provider && !effectiveModel) {
          clearFilters()
          return
        }
        setProviderFilter(item.provider)
        setModelFilter('')
      }
      const selectModel = (item) => {
        setActiveBucketKey(null)
        if (effectiveProvider === item.provider && effectiveModel === item.model) {
          setModelFilter('')
          return
        }
        setProviderFilter(item.provider)
        setModelFilter(item.model)
      }

      const totals = windowData.totals
      const cards = [
        {
          key: 'total',
          label: t('cards.total'),
          value: formatNumber(totals.totalTokens, localeTag, true),
          exact: formatNumber(totals.totalTokens, localeTag),
          hint: t('cards.avg', {
            value: formatNumber(totals.requests > 0 ? totals.totalTokens / totals.requests : 0, localeTag, true),
          }),
        },
        {
          key: 'requests',
          label: t('cards.requests'),
          value: formatNumber(totals.requests, localeTag),
          exact: formatNumber(totals.requests, localeTag),
          hint: t('cards.requestsHint'),
        },
        {
          key: 'input',
          label: t('cards.input'),
          value: formatNumber(totals.inputTokens, localeTag, true),
          exact: formatNumber(totals.inputTokens, localeTag),
          hint: t('cards.share', { value: formatShare(totals.inputTokens, totals.totalTokens, localeTag) }),
        },
        {
          key: 'output',
          label: t('cards.output'),
          value: formatNumber(totals.outputTokens, localeTag, true),
          exact: formatNumber(totals.outputTokens, localeTag),
          hint: t('cards.share', { value: formatShare(totals.outputTokens, totals.totalTokens, localeTag) }),
        },
        {
          key: 'cacheRead',
          label: t('cards.cacheRead'),
          value: formatNumber(totals.cacheReadTokens, localeTag, true),
          exact: formatNumber(totals.cacheReadTokens, localeTag),
          hint: t('cards.share', { value: formatShare(totals.cacheReadTokens, totals.totalTokens, localeTag) }),
        },
        {
          key: 'cacheWrite',
          label: t('cards.cacheWrite'),
          value: formatNumber(totals.cacheWriteTokens, localeTag, true),
          exact: formatNumber(totals.cacheWriteTokens, localeTag),
          hint: t('cards.share', { value: formatShare(totals.cacheWriteTokens, totals.totalTokens, localeTag) }),
        },
      ]

      const hasData = totals.requests > 0
      const scan = report && report.scan ? report.scan : {}
      const partialFailure = Boolean(report) && (scan.failedSessions || 0) > 0 && (scan.calls || 0) > 0
      let empty = null
      if (report && !hasData) {
        if ((scan.failedSessions || 0) > 0 && (scan.calls || 0) === 0) {
          empty = {
            title: t('empty.failedTitle'),
            description: t('empty.failedDescription'),
            actionLabel: t('error.retry'),
            onAction: refresh,
          }
        } else if (filtersActive) {
          empty = {
            title: t('empty.filteredTitle'),
            description: t('empty.filteredDescription'),
            actionLabel: t('empty.clearFilters'),
            onAction: clearFilters,
          }
        } else if ((scan.calls || 0) === 0 && (scan.unmetered || 0) > 0) {
          empty = {
            title: t('empty.unmeteredTitle'),
            description: t('empty.unmeteredDescription'),
          }
        } else if ((scan.calls || 0) === 0) {
          empty = {
            title: t('empty.title'),
            description: t('empty.description'),
          }
        } else {
          empty = {
            title: t('empty.windowTitle'),
            description: t('empty.windowDescription'),
          }
        }
      }

      return h(React.Fragment, null,
        h('style', { key: 'dsh-usage-style' }, CSS_TEXT),
        h('div', { className: 'dsh-usage-root' },
          h('div', { className: 'dsh-usage-content' },
            h('header', { className: 'dsh-usage-header' },
              h('div', { className: 'dsh-usage-heading' },
                h('h1', null, t('title')),
                h('p', { className: 'dsh-usage-subtitle' }, t('subtitle'))),
              h('div', { className: 'dsh-usage-headerActions' },
                filtersActive
                  ? h('span', { className: 'dsh-usage-chip' }, t('filters.active', { name: filterLabel }))
                  : null,
                h('button', {
                  type: 'button',
                  className: 'dsh-usage-btn',
                  onClick: refresh,
                  disabled: refreshing || (status === 'loading' && !report),
                  'aria-label': refreshing ? t('refreshing') : t('refresh'),
                  'aria-busy': refreshing,
                },
                h(RefreshIcon, { spinning: refreshing }),
                h('span', null, t('refresh'))))),
            h('div', { className: 'dsh-usage-toolbar' },
              h('div', { className: 'dsh-usage-tabs', role: 'group', 'aria-label': t('granularity.label') },
                GRANULARITIES.map(value => h('button', {
                  key: value,
                  type: 'button',
                  className: `dsh-usage-tab${granularity === value ? ' dsh-usage-tabActive' : ''}`,
                  'aria-pressed': granularity === value,
                  onClick: () => {
                    setActiveBucketKey(null)
                    setGranularity(value)
                  },
                }, t(`granularity.${value}`)))),
              h('div', { className: 'dsh-usage-filters', role: 'group', 'aria-label': t('filters.label') },
                h('label', { className: 'dsh-usage-filter' },
                  h('span', { className: 'dsh-usage-filterLabel' }, t('filters.provider')),
                  h('span', { className: 'dsh-usage-selectWrap' },
                    h('select', {
                      className: 'dsh-usage-select',
                      value: effectiveProvider,
                      'aria-label': t('filters.provider'),
                      onChange: handleProviderChange,
                    },
                    h('option', { value: '' }, t('filters.allProviders')),
                    allRoutes.providers.map(provider => h('option', { key: provider, value: provider }, displayName(provider, t)))),
                    h(ChevronIcon))),
                h('label', { className: 'dsh-usage-filter' },
                  h('span', { className: 'dsh-usage-filterLabel' }, t('filters.model')),
                  h('span', { className: 'dsh-usage-selectWrap' },
                    h('select', {
                      className: 'dsh-usage-select',
                      value: modelSelectValue,
                      'aria-label': t('filters.model'),
                      onChange: handleModelChange,
                    },
                    h('option', { value: '' }, t('filters.allModels')),
                    modelOptions.map(item => h('option', {
                      key: item.key,
                      value: `${item.provider}\u0000${item.model}`,
                    }, effectiveProvider
                      ? displayName(item.model, t)
                      : `${displayName(item.model, t)} · ${displayName(item.provider, t)}`))),
                    h(ChevronIcon))),
                filtersActive
                  ? h('button', { type: 'button', className: 'dsh-usage-btn dsh-usage-clear', onClick: clearFilters }, t('filters.clear'))
                  : null)),
            status === 'ready' && error
              ? h('div', { className: 'dsh-usage-errorBanner', role: 'alert' },
                h('span', null, `${t('error.title')}: ${error}`),
                h('button', { type: 'button', className: 'dsh-usage-btn', onClick: refresh }, t('error.retry')))
              : null,
            partialFailure
              ? h('div', { className: 'dsh-usage-warnBanner', role: 'status' },
                h('div', { className: 'dsh-usage-warnMain' },
                  h('span', { className: 'dsh-usage-warnIcon' }, h(WarningIcon, { size: 16 })),
                  h('div', null,
                    h('div', { className: 'dsh-usage-warnTitle' }, t('notice.partialTitle')),
                    h('div', { className: 'dsh-usage-warnDesc' }, t('notice.partialDescription', {
                      count: formatNumber(scan.failedSessions, localeTag),
                    })))),
                h('button', { type: 'button', className: 'dsh-usage-btn', onClick: refresh }, t('notice.retry')))
              : null,
            !report && status === 'loading'
              ? h('section', { className: 'dsh-usage-panel dsh-usage-emptyPanel', role: 'status' },
                h('div', { className: 'dsh-usage-emptyIcon' }, h(RefreshIcon, { spinning: true })),
                h('h2', { className: 'dsh-usage-emptyTitle' }, t('loading')))
              : null,
            !report && status === 'error'
              ? h(ErrorPanel, { t, message: error, onRetry: refresh })
              : null,
            report
              ? h(React.Fragment, null,
                hasData
                  ? h(React.Fragment, null,
                    h(StatCards, { cards }),
                    h(TrendPanel, {
                      t,
                      granularity,
                      chart,
                      activeKey,
                      activeEntry,
                      activeRequests,
                      onSelect: setActiveBucketKey,
                      localeTag,
                      resetKey: `${granularity}:${effectiveProvider}:${effectiveModel}:${defaultActiveKey ?? ''}`,
                      defaultKey: defaultActiveKey,
                    }),
                    h('div', { className: 'dsh-usage-breakdownGrid' },
                      h(BreakdownPanel, {
                        t,
                        kind: 'model',
                        title: t('breakdown.model'),
                        items: windowData.models,
                        selectedProvider: effectiveProvider,
                        selectedModel: effectiveModel,
                        onSelect: selectModel,
                        totalTokens: totals.totalTokens,
                        localeTag,
                      }),
                      h(BreakdownPanel, {
                        t,
                        kind: 'provider',
                        title: t('breakdown.provider'),
                        items: windowData.providers,
                        selectedProvider: effectiveProvider,
                        selectedModel: effectiveModel,
                        onSelect: selectProvider,
                        totalTokens: totals.totalTokens,
                        localeTag,
                      })),
                    h(PeriodTable, {
                      t,
                      granularity,
                      buckets,
                      bucketTotals: windowData.bucketTotals,
                      activeKey,
                      localeTag,
                    }))
                  : empty ? h(EmptyPanel, { t, ...empty }) : null,
                h(Footer, { t, report, localeTag }))
              : null)))
    }

    const CSS_TEXT = `
.dsh-usage-root, .dsh-usage-root * { box-sizing: border-box; }
.dsh-usage-root {
  --dsh-usage-series-1: var(--dsw-static-blue-600);
  --dsh-usage-series-2: var(--dsw-static-violet-600);
  --dsh-usage-series-3: color-mix(in srgb, var(--dsw-static-green-500) 65%, var(--dsw-static-neutral-900));
  --dsh-usage-series-4: color-mix(in srgb, var(--dsw-static-amber-600) 65%, var(--dsw-static-neutral-900));
  --dsh-usage-series-5: var(--dsw-static-red-600);
  --dsh-usage-series-6: var(--dsw-static-neutral-bluish-700);
  --dsh-usage-other: var(--dsw-static-neutral-bluish-600);
  width: 100%; height: 100%; overflow: auto; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 1.6;
}
body[data-ds-dark-theme] .dsh-usage-root {
  --dsh-usage-series-1: var(--dsw-static-blue-400);
  --dsh-usage-series-2: var(--dsw-static-violet-400);
  --dsh-usage-series-3: var(--dsw-static-green-400);
  --dsh-usage-series-4: var(--dsw-static-amber-400);
  --dsh-usage-series-5: var(--dsw-static-red-400);
  --dsh-usage-series-6: var(--dsw-static-neutral-bluish-300);
  --dsh-usage-other: var(--dsw-static-neutral-bluish-400);
}
.dsh-usage-content { max-width: 1120px; margin: 0 auto; padding: calc(28px + var(--dsh-frame-top-clearance, 0px)) clamp(20px, 4vw, 48px) 48px; display: flex; flex-direction: column; gap: 20px; min-height: 100%; }
.dsh-usage-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.dsh-usage-heading { min-width: 0; }
.dsh-usage-heading h1 { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dsh-usage-subtitle { margin: 4px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.dsh-usage-headerActions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dsh-usage-chip { display: inline-flex; align-items: center; min-height: 28px; padding: 0 10px; border-radius: 999px; background: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-secondary); font-size: 12px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-usage-btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: var(--dsw-radius-md); border: 1px solid var(--dsw-alias-border-l3); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; white-space: nowrap; transition: background-color 0.15s ease, border-color 0.15s ease; }
.dsh-usage-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-module-platform); }
.dsh-usage-btn:disabled { opacity: 0.6; cursor: default; }
.dsh-usage-spin { animation: dsh-usage-spin 1s linear infinite; }
@keyframes dsh-usage-spin { to { transform: rotate(360deg); } }
.dsh-usage-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px 16px; flex-wrap: wrap; }
.dsh-usage-tabs { display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-module-platform); border: 1px solid var(--dsw-alias-border-l1); }
.dsh-usage-tab { appearance: none; height: 28px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; white-space: nowrap; transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease; }
.dsh-usage-tab:hover { color: var(--dsw-alias-label-primary); }
.dsh-usage-tabActive { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l2); font-weight: 500; }
.dsh-usage-filters { display: flex; align-items: center; gap: 10px 14px; flex-wrap: wrap; }
.dsh-usage-filter { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsh-usage-filterLabel { white-space: nowrap; }
.dsh-usage-selectWrap { position: relative; display: inline-flex; align-items: center; }
.dsh-usage-select { appearance: none; height: 32px; min-width: 120px; max-width: 220px; padding: 0 28px 0 10px; border-radius: var(--dsw-radius-md); border: 1px solid var(--dsw-alias-border-l3); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; }
.dsh-usage-select:hover { background: var(--dsw-alias-bg-module-platform); }
.dsh-usage-select option { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsh-usage-chevron { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); pointer-events: none; color: var(--dsw-alias-label-secondary); display: inline-flex; }
.dsh-usage-cards { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; }
.dsh-usage-card { min-width: 0; padding: 14px 16px; border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-settings-card-fill); border: 1px solid var(--dsw-alias-settings-card-stroke); }
.dsh-usage-cardLabel { font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dsh-usage-cardValue { margin-top: 4px; font-size: 24px; line-height: 32px; font-weight: 500; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dsh-usage-cardHint { margin-top: 4px; font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.dsh-usage-panel { min-width: 0; padding: 18px; border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-settings-card-fill); border: 1px solid var(--dsw-alias-settings-card-stroke); }
.dsh-usage-panelHead { display: flex; align-items: baseline; justify-content: space-between; gap: 8px 16px; flex-wrap: wrap; }
.dsh-usage-panelTitle { margin: 0; font-size: 15px; line-height: 22px; font-weight: 500; }
.dsh-usage-panelSub { margin: 2px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsh-usage-panelMeta { font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.dsh-usage-chartBody { display: grid; grid-template-columns: 52px minmax(0, 1fr); gap: 10px; margin-top: 18px; align-items: start; }
.dsh-usage-yAxis { height: 220px; display: flex; flex-direction: column; justify-content: space-between; align-items: flex-end; font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; padding-right: 2px; }
.dsh-usage-chartScroll { min-width: 0; overflow-x: auto; overflow-y: hidden; padding-bottom: 2px; }
.dsh-usage-chartInner { min-width: max(100%, var(--dsh-usage-chart-min, 0px)); }
.dsh-usage-plot { position: relative; height: 220px; min-width: 0; border-bottom: 1px solid var(--dsw-alias-border-l2); }
.dsh-usage-grid { position: absolute; inset: 0; pointer-events: none; }
.dsh-usage-gridLine { position: absolute; left: 0; right: 0; border-top: 1px dashed var(--dsw-alias-border-l1); }
.dsh-usage-bars { position: relative; z-index: 1; height: 100%; display: flex; align-items: stretch; gap: 2px; }
.dsh-usage-bar { appearance: none; flex: 1 1 0; min-width: 0; height: 100%; padding: 0; margin: 0; border: none; border-radius: 4px 4px 0 0; background: transparent; display: flex; flex-direction: column-reverse; justify-content: flex-start; align-items: stretch; cursor: pointer; transition: background-color 0.15s ease; }
.dsh-usage-bar:hover, .dsh-usage-barActive { background: var(--dsw-alias-bg-skeleton); }
.dsh-usage-segment { display: block; width: 100%; flex: 0 0 auto; min-height: 1px; }
.dsh-usage-zeroBar { display: block; height: 2px; width: 100%; background: var(--dsw-alias-border-l2); }
.dsh-usage-xAxisRow { margin-top: 6px; }
.dsh-usage-xAxis { display: grid; align-items: start; min-width: 0; }
.dsh-usage-xLabel { text-align: center; font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: visible; }
.dsh-usage-legend { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 12px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsh-usage-legendItem { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.dsh-usage-dot { width: 8px; height: 8px; border-radius: 50%; flex: 0 0 auto; display: inline-block; }
.dsh-usage-legendValue { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.dsh-usage-detail { margin-top: 14px; padding: 10px 12px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-module-platform); display: flex; flex-direction: column; gap: 8px; }
.dsh-usage-detailHead { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsh-usage-detailLabel { color: var(--dsw-alias-label-secondary); }
.dsh-usage-detailPeriod { color: var(--dsw-alias-label-primary); font-weight: 500; }
.dsh-usage-detailTotal { color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
.dsh-usage-detailCalls { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.dsh-usage-detailGroups { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsh-usage-detailGroup { display: inline-flex; align-items: center; gap: 5px; }
.dsh-usage-detailValue { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.dsh-usage-breakdownGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.dsh-usage-rows { display: flex; flex-direction: column; gap: 2px; margin-top: 10px; }
.dsh-usage-row { appearance: none; width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; align-items: center; padding: 9px 8px; border: 1px solid transparent; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; text-align: left; cursor: pointer; transition: background-color 0.15s ease, border-color 0.15s ease; }
.dsh-usage-row:hover { background: var(--dsw-alias-bg-module-platform); }
.dsh-usage-rowSelected { background: var(--dsw-alias-bg-module-platform); border-color: var(--dsw-alias-border-selected); }
.dsh-usage-rowMain { min-width: 0; display: flex; flex-direction: column; }
.dsh-usage-rowName { font-size: 13px; line-height: 18px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dsh-usage-rowSub { font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dsh-usage-rowValue { font-size: 13px; line-height: 18px; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; }
.dsh-usage-rowBar { grid-column: 1 / -1; height: 4px; border-radius: 999px; background: var(--dsw-alias-bg-skeleton); overflow: hidden; margin-top: 5px; }
.dsh-usage-rowBarFill { display: block; height: 100%; border-radius: 999px; }
.dsh-usage-rowMeta { grid-column: 1 / -1; font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.dsh-usage-inlineEmpty { padding: 24px 8px; text-align: center; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.dsh-usage-tableWrap { margin-top: 10px; max-height: 380px; overflow: auto; border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); }
.dsh-usage-table { width: 100%; border-collapse: collapse; font-size: 13px; line-height: 20px; }
.dsh-usage-table th, .dsh-usage-table td { padding: 8px 12px; text-align: right; white-space: nowrap; border-bottom: 1px solid var(--dsw-alias-border-l1); font-variant-numeric: tabular-nums; }
.dsh-usage-table th { position: sticky; top: 0; z-index: 1; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 500; border-bottom: 1px solid var(--dsw-alias-border-l2); }
.dsh-usage-table th:first-child, .dsh-usage-table td:first-child { text-align: left; }
.dsh-usage-table tbody tr:last-child td { border-bottom: none; }
.dsh-usage-table tbody tr:hover td { background: var(--dsw-alias-bg-module-platform); }
.dsh-usage-activeRow td { background: var(--dsw-alias-bg-module-platform); }
.dsh-usage-totalCell { font-weight: 500; }
.dsh-usage-periodCell { color: var(--dsw-alias-label-secondary); }
.dsh-usage-emptyPanel { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 40px 24px; gap: 4px; }
.dsh-usage-emptyIcon { color: var(--dsw-alias-label-secondary); margin-bottom: 6px; display: flex; }
.dsh-usage-errorIcon { color: var(--dsw-alias-state-error-primary); }
.dsh-usage-emptyTitle { margin: 0; font-size: 15px; line-height: 22px; font-weight: 500; }
.dsh-usage-emptyDesc { margin: 0; max-width: 460px; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.dsh-usage-emptyAction { margin-top: 12px; }
.dsh-usage-errorDetail { margin: 6px 0 0; max-width: 640px; font-size: 12px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.dsh-usage-errorBanner { display: flex; align-items: center; justify-content: space-between; gap: 10px 16px; flex-wrap: wrap; padding: 10px 14px; border-radius: var(--dsw-radius-md); border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-secondary) 40%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-secondary) 14%, transparent); color: var(--dsw-alias-label-primary); font-size: 13px; }
.dsh-usage-warnBanner { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px 16px; flex-wrap: wrap; padding: 10px 14px; border-radius: var(--dsw-radius-md); border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent); color: var(--dsw-alias-label-primary); font-size: 13px; }
.dsh-usage-warnMain { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
.dsh-usage-warnIcon { display: inline-flex; flex: 0 0 auto; margin-top: 2px; color: var(--dsw-alias-label-primary); }
.dsh-usage-warnTitle { font-weight: 500; }
.dsh-usage-warnDesc { color: var(--dsw-alias-label-secondary); }
.dsh-usage-footer { display: flex; flex-direction: column; gap: 4px; padding-top: 4px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dsh-usage-footerRow { display: flex; flex-wrap: wrap; gap: 4px 14px; color: var(--dsw-alias-label-secondary); }
.dsh-usage-footerText { margin: 0; }
.dsh-usage-footerWarn { margin: 0; display: flex; align-items: flex-start; gap: 6px; color: var(--dsw-alias-label-secondary); }
.dsh-usage-footerWarn svg { flex: 0 0 auto; margin-top: 2px; }
.dsh-usage-srOnly { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@media (max-width: 1080px) {
  .dsh-usage-cards { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .dsh-usage-breakdownGrid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 720px) {
  .dsh-usage-content { padding: calc(20px + var(--dsh-frame-top-clearance, 0px)) 16px 32px; gap: 16px; }
  .dsh-usage-panel { padding: 14px; }
  .dsh-usage-yAxis { height: 180px; }
  .dsh-usage-plot { height: 180px; }
  .dsh-usage-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .dsh-usage-card { padding: 12px; }
  .dsh-usage-cardValue { font-size: 20px; line-height: 28px; }
  .dsh-usage-toolbar { align-items: flex-start; }
  .dsh-usage-filters { width: 100%; }
  .dsh-usage-select { min-width: 0; width: 100%; max-width: none; }
  .dsh-usage-filter { flex: 1 1 140px; min-width: 0; }
  .dsh-usage-selectWrap { flex: 1 1 auto; min-width: 0; }
  .dsh-usage-clear { flex: 0 0 auto; }
  .dsh-usage-xLabel { font-size: 11px; }
}
@media (max-width: 480px) {
  .dsh-usage-tabs { width: 100%; }
  .dsh-usage-tab { flex: 1 1 0; padding: 0 6px; }
  .dsh-usage-headerActions { width: 100%; justify-content: flex-start; }
  .dsh-usage-filterLabel { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-usage-spin { animation: none; }
  .dsh-usage-btn, .dsh-usage-tab, .dsh-usage-bar, .dsh-usage-row { transition: none; }
}
`

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'usage-stats: dictionaries')
        const t = ctx.locale.bind(NS)
        const getLocaleTag = () => ctx.locale.getSnapshot().active
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ getLocaleTag }),
        }, UsagePage))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 15,
          locale: NS,
          label: () => t('panel'),
        }, UsageIcon))
      },
    }
  },
})
