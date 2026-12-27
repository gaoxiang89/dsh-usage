# dsh-usage — DSH 用量统计插件

一个带左侧栏入口的 DeepSeek Harness（DSH）插件，用来看本地 DSH 会话的 Token 用量。按小时、天、周、月统计，并可细分到模型和供应商。

公开仓库：<https://github.com/gaoxiang89/dsh-usage>

**English summary:** A DSH Web plugin that adds a **Usage** entry to the left sidebar and opens a dashboard in the main panel. It aggregates token usage from local DSH session logs (assistant messages and compaction summaries) into hourly, daily, weekly, and monthly buckets, with model/provider filters, a stacked trend chart, breakdown rankings, and a per-period table. It uses the browser time zone, refreshes every 30 seconds, and has no external network dependency. See the Chinese sections below for the full metric definitions and limitations.

## 界面预览

左侧栏入口：

<img src="docs/screenshot-sidebar.png" alt="左侧栏入口" width="280">

看板概览：按小时 / 天 / 周 / 月切换，按模型 / 供应商筛选，查看汇总卡片、堆叠趋势和细分排行。

![用量统计看板概览](docs/screenshot-overview.png)

细分排行与周期明细：

![细分排行与周期明细](docs/screenshot-detail.png)

> 截图来自本机 DSH `0.4.0-rc.1` 的实际运行页面，已裁去浏览器栏、无关会话列表和账号信息。

## 功能

- **左侧栏入口**：在 DSH Web 左侧导航新增「用量统计」，点击后在主区域打开看板。
- **四种时间粒度**：
  - 按小时：最近 24 小时
  - 按天：最近 30 天
  - 按周：最近 12 周（周一为一周开始）
  - 按月：最近 12 个月
- **汇总卡片**：总 Token、模型调用次数、未命中缓存的输入、输出、缓存读取、缓存写入。
- **趋势图**：按时间粒度堆叠柱状图；未筛选供应商时按供应商堆叠，选中供应商后按模型堆叠。悬停、聚焦或点击柱子可查看该周期的明细。
- **细分表**：按模型、按供应商两种排行，带占比条；点击任意一行即可筛选看板，再次点击取消。
- **周期明细表**：每个时间桶的调用数、输入、输出、缓存读取、缓存写入和总 Token。
- **时区**：使用浏览器当前 IANA 时区进行本地时间分桶，服务端按该时区计算。
- **自动刷新**：页面每 30 秒刷新一次；右上角「刷新」会绕过服务端 15 秒缓存立即重扫。
- **中英文界面**：跟随 DSH 语言设置，提供 `en` 与 `zh` 文案。
- **状态提示**：区分「尚无用量」「当前时间范围无用量」「筛选后无结果」「没有可计量用量」「会话读取失败」等情况；部分会话读取失败时在看板上方提示统计可能不完整。
- **可访问性与主题**：图表颜色随 DSH 浅色/深色主题切换；图表柱、细分行和周期表提供键盘焦点、可读标签和选中状态；窄屏下图表可横向滚动。

## 统计口径

数据只来自本地 DSH 会话日志，不依赖额外埋点或第三方服务。

- 统计 `assistant/message` 和 `compaction/summary` 事件中上报的 `usage`。
- Token 分项是互不重叠的：`inputTokens` 为未命中缓存的输入，另有 `outputTokens`、`cacheReadTokens`、`cacheWriteTokens`。
- **总 Token** = 未命中缓存的输入 + 输出 + 缓存读取 + 缓存写入。
- 模型调用次数 = 带可用 `usage` 报告的调用次数；没有 `usage` 报告的调用不计入 Token 和调用次数，页面底部会提示数量。
- 供应商和模型优先取调用事件自身的 `provider` / `model`；缺失时回退到该会话中最近的 `model/selection`、`request/context` 或 `request/header`，仍缺失则记为 `unknown`。
- fork 继承的历史事件（`seq < inheritedEventCount`）会被排除，避免父会话与子会话重复计数。
- 无法读取的单个会话会被隔离，不影响其他会话；页面底部会提示读取失败的会话数，Host 日志记录具体原因。

## 安装

前提：目标电脑已安装 DSH，且版本满足 `engines.dsh: ^0.4.0-rc.1`（当前 DSH 为 `0.4.0-rc.1`）。本插件未发布到 npm；DSH 的 **Plugins → Add plugin** 支持包名、Git 地址、压缩包或本地绝对路径，下面两种方式任选其一。

### 方式一：直接从 Git 地址安装（推荐）

在 DSH 的 **Plugins** 页面点击 **Add plugin**，输入仓库地址：

```text
https://github.com/gaoxiang89/dsh-usage
```

安装完成后点击 **立即启用**（若未自动启用，在插件列表中打开开关），刷新页面或新建会话后左侧栏会出现「用量统计」。

### 方式二：从本地克隆目录安装

先克隆仓库：

```powershell
git clone https://github.com/gaoxiang89/dsh-usage.git
```

然后在 DSH 的 **Plugins** 页面点击 **Add plugin**，填写克隆后的绝对路径，例如：

```text
C:\Users\gaoxi\git\dsh-usage
```

### 说明

- 安装后会作为 bundle（`@local/dsh-usage-dashboard`）加入当前 DSH profile，并在新会话/刷新页面后出现在左侧栏。
- 数据只来自本机 DSH 会话日志：**每台电脑只统计本机用量**，不会同步其他电脑的数据。想在另一台电脑上看这台电脑的看板，需要访问这台电脑的 DSH Web（如端口转发/远程访问），而不是安装插件。
- 更新：在插件页卸载后重新添加即可；本地目录方式也可以先 `git pull`，再重启 DSH 或刷新页面。

## 实现概览

| 文件 | 作用 |
| --- | --- |
| `index.js` | Host 插件：注册仅 owner 可访问的 `GET /usage-stats/api/overview`，按浏览器时区返回统计报告 |
| `lib/scan.js` | 通过 `ctx.sessionQuery` 读取 live 与持久化会话日志，限制并发并隔离单会话失败 |
| `lib/aggregate.js` | 纯函数：提取 usage、排除 fork 继承、按本地时间生成小时/天/周/月桶 |
| `client.js` | 浏览器插件：注册 `sidebar.panellist` 入口和 `main` 页面，绘制看板 |
| `locale/en.json`、`locale/zh.json` | Plugins 页面显示的标题与说明 |
| `icon.svg` | 插件图标 |
| `test/` | 聚合、扫描、Host 路由与 Client 注册/词典测试 |

## 开发与验证

```powershell
cd C:\Users\gaoxi\git\dsh-usage
npm test
npm run check
```

## 已知限制

- 只面向 DSH **Web** 客户端；Desktop 客户端没有验证。
- 读取完整会话日志来汇总历史用量；会话很多或日志很大时，首次打开或强制刷新会稍慢。服务端对完整扫描结果缓存 15 秒。
- 只统计 DSH 会话日志里记录的模型调用；账号下其他应用/脚本直接调用 API 的用量不在其中。
- 没有 `usage` 报告的中断/失败调用无法计入 Token；这类调用数量会单独提示。
- 按小时分桶使用本地墙钟时间；在有夏令时的时区，回拨时重复的本地小时会合并到同一个小时桶。按天/周/月分桶不受影响。
- 未提供费用估算，只展示 Token 与调用次数。

## License

MIT
