# dsh-usage — DSH 用量与费用统计插件

一个带左侧栏入口的 DeepSeek Harness（DSH）插件，用来看本地 DSH 会话的 Token 用量和估算费用。按小时、天、周、月统计，可细分到模型和供应商；模型单价按需从公开平台手动拉取，无需硬编码模型列表。

公开仓库：<https://github.com/gaoxiang89/dsh-usage>

**English summary:** A DSH Web plugin that adds a **Usage** entry to the left sidebar and opens a dashboard in the main panel. It aggregates token usage and estimated cost from local DSH session logs (assistant messages and compaction summaries) into hourly, daily, weekly, and monthly buckets, with model/provider filters, a Token/Cost trend toggle, breakdown rankings, and a per-period table. Model prices are fetched on demand from LiteLLM and OpenRouter (never hardcoded), cached locally on the host, and can be overridden manually per model (USD per 1M tokens). Costs can be displayed in USD or CNY (configurable exchange rate). It uses the browser time zone and refreshes every 30 seconds. See the Chinese sections below for full metric definitions and limitations.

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
- **汇总卡片**：估算费用（含已定价 Token 覆盖率）、总 Token、模型调用次数、未命中缓存的输入、输出、缓存读取、缓存写入。
- **趋势图**：支持 **Token / 费用** 两种指标切换；按时间粒度堆叠柱状图；未筛选供应商时按供应商堆叠，选中供应商后按模型堆叠。悬停、聚焦或点击柱子可查看该周期的明细。
- **细分表**：按模型、按供应商两种排行，带占比条和估算费用；点击任意一行即可筛选看板，再次点击取消。
- **周期明细表**：每个时间桶的调用数、输入、输出、缓存读取、缓存写入、总 Token 和估算费用，按时间倒序排列（最近周期在最上方）。
- **手动获取模型价格（不硬编码）**：
  - 看板右上角点击 **「模型价格」** 展开价格面板，勾选来源后点击 **「获取最新价格」** 即可拉取最新模型单价；新模型推出后重新获取一次即可支持。
  - 支持两个公开价格平台（均无需 API Key）：
    - **LiteLLM Model Cost Map**（约 7900+ 条目，仅保留对话类模型）：`https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json`
    - **OpenRouter Models API**（公开 `/api/v1/models`）：`https://openrouter.ai/api/v1/models`
  - 两个来源可以单独或一起拉取；**某个来源拉取失败时保留它上次缓存的价格**，只有所选来源全部失败才报错且不覆盖旧缓存。
  - 价格目录和自定义价格持久化在本地文件：`$DSH_HOME/storages/usage-stats-pricing.json`（未设置 `DSH_HOME` 时为 `~/.dsh/storages/usage-stats-pricing.json`），重启 DSH 后仍然保留；插件本身不会自动联网拉取价格，完全由手动触发。
- **自动匹配 + 手动改价**：
  - 每条用量路由 `(provider, model)` 的单价按以下优先级解析：**手动自定义价格 > 目录精确匹配（完整 id / 供应商前缀）> 供应商别名或官方/知名渠道偏好的模型名匹配**。未收录的缓存单价按输入单价估算（与 LiteLLM 缺省行为一致）；OpenRouter 中价格为 `-1` 的动态路由模型会被跳过。
  - 价格面板列出用量中出现过的所有模型及匹配到的来源和目录条目；对未匹配的新模型、私有代理模型或订阅制模型（如包月套餐），可直接在表格里填入 **美元 / 100 万 Token** 的输入、输出、缓存读取、缓存写入单价并点「保存」，也可「恢复自动」清除自定义。手动单价支持设为 `0`。
- **币种切换**：费用支持 **USD ($)** 和 **CNY (¥)** 显示切换；人民币换算汇率默认 `7.2`，可在价格面板中修改（仅影响显示换算，单价统一按美元存储）。
- **时区**：使用浏览器当前 IANA 时区进行本地时间分桶，服务端按该时区计算。
- **自动刷新**：页面每 30 秒刷新一次；右上角「刷新」会绕过服务端 15 秒缓存立即重扫会话；保存或拉取价格后看板会自动重算费用，无需重扫会话日志。
- **中英文界面**：跟随 DSH 语言设置，提供 `en` 与 `zh` 文案。
- **状态提示**：区分「尚无用量」「当前时间范围无用量」「筛选后无结果」「没有可计量用量」「会话读取失败」等情况；部分会话读取失败时在看板上方提示统计可能不完整。
- **可访问性与主题**：图表颜色随 DSH 浅色/深色主题切换；图表柱、细分行、价格输入和周期表提供键盘焦点与可读标签；窄屏下图表可横向滚动、价格表可横向/纵向滚动。

## 统计口径

数据只来自本地 DSH 会话日志，不依赖额外埋点或第三方账单接口。

- 统计 `assistant/message` 和 `compaction/summary` 事件中上报的 `usage`。
- Token 分项是互不重叠的：`inputTokens` 为未命中缓存的输入，另有 `outputTokens`、`cacheReadTokens`、`cacheWriteTokens`（推理 token 已包含在输出 token 中，不重复计费）。
- **总 Token** = 未命中缓存的输入 + 输出 + 缓存读取 + 缓存写入。
- **单次调用估算费用（美元）** = `(未缓存输入 × 输入单价 + 输出 × 输出单价 + 缓存读取 × 缓存读单价 + 缓存写入 × 缓存写单价) / 1,000,000`。
  - 只有匹配到单价的路由才计入估算费用；未匹配模型产生的 Token 不计入费用，但汇总卡片的副标题会显示 **已定价 Token 占比**，方便判断估算是否完整。
  - 估算费用是参考值而非实际账单：不包含阶梯定价（如超长上下文加价）、按次/按图片附加费、汇率手续费、包月套餐折扣等。
- 模型调用次数 = 带可用 `usage` 报告的调用次数；没有 `usage` 报告的调用不计入 Token 和调用次数，页面底部会提示数量。
- 供应商和模型优先取调用事件自身的 `provider` / `model`；缺失时回退到该会话中最近的 `model/selection`、`request/context` 或 `request/header`，仍缺失则记为 `unknown`。
- fork 继承的历史事件（`seq < inheritedEventCount`）会被排除，避免父会话与子会话重复计数。
- 无法读取的单个会话会被隔离，不影响其他会话；页面底部会提示读取失败的会话数，Host 日志记录具体原因。

## 安装

前提：目标电脑已安装 DSH，且版本满足 `engines.dsh: ^0.4.0-rc.1`。本插件未发布到 npm；DSH 的 **Plugins → Add plugin** 支持包名、Git 地址、压缩包或本地绝对路径，下面两种方式任选其一。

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
- 手动获取价格时需要本机 Host 进程能够访问 GitHub Raw（LiteLLM）或 `openrouter.ai`；不拉取价格时看板的 Token 统计完全离线可用。
- 更新：在插件页卸载后重新添加即可；本地目录方式也可以先 `git pull`，再重启 DSH 或刷新页面。

## 实现概览

| 文件 | 作用 |
| --- | --- |
| `index.js` | Host 插件：注册仅 owner 可访问的 `GET /usage-stats/api/overview`、`GET/POST /usage-stats/api/pricing`、`POST /usage-stats/api/pricing/fetch` |
| `lib/pricing.js` | 拉取/解析 LiteLLM 与 OpenRouter 价格目录、路由模型匹配、自定义覆盖、费用计算与本地原子持久化 |
| `lib/scan.js` | 通过 `ctx.sessionQuery` 读取 live 与持久化会话日志，限制并发并隔离单会话失败 |
| `lib/aggregate.js` | 纯函数：提取 usage、排除 fork 继承、按本地时间生成小时/天/周/月桶 |
| `client.js` | 浏览器插件：注册 `sidebar.panellist` 入口和 `main` 页面，绘制 Token/费用看板与模型价格设置面板 |
| `locale/en.json`、`locale/zh.json` | Plugins 页面显示的标题与说明 |
| `icon.svg` | 插件图标 |
| `test/` | 聚合、扫描、价格解析与匹配、Host 路由与 Client 注册/词典测试 |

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
- 费用是基于公开目录单价或手动单价的估算值，不等于供应商实际出账金额；阶梯定价、长上下文溢价、非 Token 计费项（图片/搜索/工具调用费等）不在估算范围内。

## License

MIT
