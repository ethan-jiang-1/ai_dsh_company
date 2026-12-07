---
topic: dsh-022-testing-and-observability-harvest
intent: 盘点 ai_dsh_company 现有测试/探针/检测/日志/E2E 手段，系统核查升级后 vendor/dsh（dsh-v0.2.2-rc.5 @ 9c2670d3bc）新增与尚未吃透的同类工具，输出按 ROI 与契合度分级的借鉴清单及明确不搬边界。
---

# 新版 DSH（`0.2.2-rc.5`）测试、探针、检测、日志与 E2E 手段借鉴研究

> **审计基线**：本仓 `feat/dsh-0.2.2-upgrade`（`dsh-company-pack` `0.12.0`），钉住上游 `vendor/dsh` 当前版本（精确 tag 与 SHA 见仓根 `AGENTS.md`「vendor 簿记」），对比历史升级前的 `0.2.1` 基线。
> **范围与边界**：本报告为**纯只读源码与文档调研**，未改动本仓任何代码、配置、测试、脚本或文档主干，严格遵守 `vendor/dsh` 零改动铁律。下文全部条目均经本仓与 `vendor/dsh` 真实源码逐项核验，明确区分「`0.2.2` 全新能力」与「上游既有但本仓尚未吃透的能力」。

---

## 0. 核心结论（Owner 视角 30 秒速览）

`ai_dsh_company` 并不是一张白纸：经过防线重构 Wave 1–3、UI/UX 防回归四层建设与 Agent Eval Wave 1–4，本仓在**单包插件治理**上已经非常成熟（72 条结构门禁、AST 适应度 R1–R5、DSH 原生 `SlotTestRuntime` + `createClientTest` + `agent-loop-testkit` + 5 场景 keyless replay + 隔离 Chromium `ui-scene` + `dev-tab-diag` 黑匣子 + DSH-SDK 行为评估栈）。

但对照刚刚升上来的 `vendor/dsh` `0.2.2-rc.5`，我们仍有 **4 个高杠杆缺口** 和 **一批低成本高收益的现成武器** 可以直接借力，且无需引入外部重依赖：

1. **开发态实时诊断与日志侦测仍有明显断层**：
   - `0.2.2` 全新上线的 `@deepseek-ai/dsh-experimental-client-ui-stats`（14.5k 行，提供每轮/每步上下文增量、TTFT、模型/工具耗时条、token 加权缓存命中率、压缩与非步骤事件行）**尚未放进本仓 `debug.overlay.yml`**；
   - `dsh-experimental-inspector` 的**非 CDP 语义 API**（`ctx.inspector.cordis.getTree()` + `ctx.inspector.publish()`）与 `dsh-host-plugin-inventory`（`pluginInventory/list` 实时读取宿主 Loader Fiber 阶段与 7 个 preset 压平健康度）**尚未接入 `diagnose --live` / `window.mjs`**；
   - DSH CLI 启动崩溃自动落盘的 `<DSH_HOME>/logs/startup-*.log`（`apps/cli/src/startup-diagnostics.ts`）**不在本仓 `diagnose --live` 扫描范围内**，boot 期提前崩溃时容易漏掉第一现场。
2. **「源码单测 ↔ 重型真浏览器」之间缺一层秒级构建产物装配验证**：
   - 本仓 `tests/client/` 走源码 `/src` 装配，测不到 `tsdown` 打包出的 `lib/client.js` classic-script 产物；而 `client-load.entry` / `ui-scene.entry` 需拉起完整 Host + Chromium（~25–40s）。
   - `vendor/dsh/apps/web/tests/assembled-boot.ts` 展示了**纯 jsdom 加载真实构建产物 `lib/client.js` + `AppWebEntry` `ModuleLoader` + `RemoteMock`** 的中间黄金层（~1–2s、无浏览器、抓真实打包与 externals 事故）。
3. **测试工具包与静态侦测有多个「即插即用」的 0.2.2 升级件**：
   - **`0.2.2` 新增**：`@deepseek-ai/dsh-tool-testkit`（原生工具管道夹具）、`client-runtime/src/access.ts`（`StaticRemoteAccess` 测只读/拒绝权限分支）与 `context-menu.ts`、`agent-loop-testkit` `unsupportedModel()`、`verify-plugin-entry-exports.ts`（Compiler Program 级入口导出守卫）；
   - **高 ROI 静态/覆盖率工具**：`oxlint` 开启 `typeAware: true`（`oxlint-tsgolint`，重点抓 `no-floating-promises`、`no-deprecated` 与禁 `crypto.randomUUID()`）、`coverage-uncovered-locations.cjs`（121 行可点击未覆盖行/分支定位器）、`coverage-fork-diagnostics.ts`（worker 崩溃归因器）、`test-proxy-environment.ts`（防本机代理劫持 `127.0.0.1` 测试）、`publint` 发布包校验。
4. **Web 端到端与性能退化护栏可进一步「去脆弱、防静默」**：
   - 借鉴 `startup-rpc-budget.e2e.ts` 给冷启动 `/api/*` 设 RPC 调用次数预算（防 10+ 公司面板重渲染风暴）；
   - 借鉴 `scaffold.ts` 的 `captureStableAria`（替代纯 `innerText` 金样与裸 `sleep`）、`watchConsole`（把 `web boot: warning` 纳入红线）、`pinBrowserClock`（冻结浏览器时钟）；
   - 借鉴 `session-snapshot` `0.2.2` 的 `pinsChildToolSchemas` / `pinsChildSystemPrompts` 与「Web 借用录制会话」模式，补齐「多角色子会话漂移」与「有会话数据态的无 key 真浏览器渲染」空白。

---

## 1. 本仓现有手段盘点（摸清家底，避免重复建设）

| 能力面 | 本仓现有资产与载体 | 已覆盖什么 | 当前已知痛点 / 盲区 |
|---|---|---|---|
| **静态门禁与 AST 适应度** | `checks/gates/`（72 模块，`pnpm verify`）+ `checks/lib/company-static-audit.mjs`（R1–R5）+ `.oxlintrc.json`（correctness）+ `jscpd` | 链接/预算/载体登记/pin 一致性/包形态；R1 边界必消费、R2 Client CJK 禁写、R3 类型逃逸棘轮、R4 同步+Promise 吞错归零、R5 Cordis `scoped`/静态 `t`/直调 `fs`/冻结头 | ① `oxlint` 未开 `typeAware`（漏 `no-floating-promises` / `no-deprecated` / `switch-exhaustiveness`）；② R2 只拦中文不拦硬编码英文 UI 文案；③ 未对 `packages/company-pack` 跑 `publint`；④ 未禁 `top-level await` 与 Client 域间横向耦合；⑤ 覆盖率失败时需人肉翻表定位未覆盖分支 |
| **Vitest Keyless 单测与 DSH Testkits** | `vitest.config.ts` 已接 `dsh-client-test-runtime`（Slot + Whole-Client `createClientTest`）、`dsh-remote-mock`、`dsh-agent-loop-testkit`、`dsh-llm-mock-server`、`dsh-loader-smoke`、真 `SessionStore` + v4 zstd；23 槽 `company-panel-contract-generator` + J1–J8 旅程 + `scale-budget.spec` | 模块逻辑、纯函数视图模型、Slot 渲染/切语/HMR、Whole-Client 裁剪禁用态、Host 真实 Cordis 组合与 v4 zstd Producer-Consumer 三向对账 | ① 未接 `0.2.2` 新增的 `dsh-tool-testkit`、`client-runtime/src/access.ts`（只读/权限拒绝分支）、`context-menu.ts`、`unsupportedModel()`；② 无「构建产物 `lib/client.js` 的 jsdom 装配测试」；③ `llm-mock-server` 仅做连通自检，未系统压测 `subagent_retry` / `quality_loop` / 断流恢复；④ 未清除宿主机 `HTTP_PROXY` 环境变量；⑤ 缺少 `fast-check` 属性测试 |
| **真进程与真浏览器 E2E 车道** | `checks/lanes/`（20 assets + 2 runners）：`replay.e2e`（5 场景 / 4 角色）、`ui-scene.entry`（隔离 Chromium + 双主题 WCAG AA + 390 窄屏 + 21 步斜杠 + `en` 零中文）、`preset.entry`、`client-load.entry`、`delegation.entry`、`company-entry.entry`、`release.entry`、`workflow-contract.e2e`、`company-root-process.e2e` | 真实安装/挂载、4 角色 keyless 转录与 `prd-gate` 独立 workspace oracle、空壳公司页签文本金样、并发写锁 | ① `ui-scene` 金样基于 `innerText` 且只测空壳无会话态，缺 ARIA 语义树快照与「带录制会话数据的无 key 真页面渲染」；② 无冷启动 RPC 调用次数预算门禁；③ `ui-scene` 控制台拦截未覆盖 `web boot: warning`；④ `replay.e2e` 未启用子会话 `pinsChildToolSchemas` / `pinsChildSystemPrompts` 守卫；⑤ 无浏览器长会话渲染/GC 内存基线 |
| **运行态探针与交互调试** | `probes/analyze/`（`orient`、`diagnose` `--live`/`--tree`/`--session`、`explore-evidence` `--drive`、`ask-latency`、`notes-audit`）+ `probes/browser-visual/cdp-probe.mjs` + `tools/dev/overlays/debug.overlay.yml` | 盘上会话树成本/反模式体检、活进程与 `session.lock` 巡检、CDP 页签/布局巡检、真实问答审批探测 | ① `debug.overlay.yml` 停留在 `0.2.1`（缺 `0.2.2` 的 `client-ui-stats`），且未与 `pnpm window --debug` 集成；② `diagnose --live` 未直查宿主 `pluginInventory/list` 与 `ctx.inspector.cordis.getTree()`；③ `cdp-probe` 仍残留 `sleep` 且缺 ARIA 稳定轮询；④ 缺标准化 GUI 演示 GIF 录制证据链 |
| **宿主 / 前端 / 开发黑匣子日志** | 生产面：`src/host/logging/host-observability.ts`（`appendPluginRecord('plugin:company/*')` + 轮转 `logs/company-host.log`）+ `logs/company-client-errors.log`；开发面：`tools/dev/dev-tab-diag`（`dev-blackbox.jsonl` + `/api/dev-diag/snapshot`） | 业务决策留痕（5 类 `plugin:company/*`）、宿主 WARN/ERROR 环与客户端 alert/非 2xx fetch/JS 异常归集 | ① `diagnose --live` 未扫描 DSH CLI 启动崩溃生成的 `logs/startup-*.log`；② `dev-tab-diag` 不抓 Host 外发 `fetch`（需靠 `experimental-inspector` 的 `captureFetch`）；③ 长会话排查依赖离线解压整份 `.v4.jsonl.zst`，尚未借用 `session-turn-outline` 或开发态 `session-search` |
| **Agent 行为评估栈** | `behavior-eval.entry`（DSH-SDK + `captureWorkspaceSnapshot` + 18 题 + 6 条 Minefield 红线）+ `verifier-calibration-audit`（18 份金标 + Youden J）+ `feedback-trace-export` | 自主路由、`Mb=0`、过程合规拦截、Judge 元校准、脱敏反馈导出 | 已高度对标 DSH 原生能力，短期无需大改；主要可借力 `client-ui-stats` 复盘多轮耗时/缓存退化与 `llm-mock-server` 做无 key 故障注入演练 |

---

## 2. 新版 `vendor/dsh`（`0.2.2-rc.5`）可借鉴能力深挖

按「**A. 运行态探针与观测日志** / **B. 单测与集成 Testkit** / **C. Web E2E、构建装配与性能预算** / **D. 静态侦测、Lint 与可靠性护栏**」四大域逐项展开。

---

### 域 A：实时运行态探针、交互调试与日志侦测

#### A1. `@deepseek-ai/dsh-experimental-client-ui-stats`（「统计」页签）+ 对齐 `inspector-profile`〔**0.2.2 全新**〕
- **上游位置**：`vendor/dsh/packages/experimental/client-ui-stats/`（`0.2.2` 新增 ~14.5k LOC）与 `vendor/dsh/packages/experimental/inspector-profile/cordis.patch.yml`。
- **能力细节**：
  - 在「对话」「轨迹」旁增加「统计」页签（贡献至 `conversation.view` 槽），基于 6 个 Conversation Definition 增量折叠会话事件；
  - 逐轮/逐步骤可视化展示：**上下文大小、上下文增量（负增量如压缩后标红）、TTFT 首 token 延迟、模型用时、工具用时（并行工具画区间并集条）、token 加权缓存命中率、输出速度**；
  - 页脚可一键开启「**显示事件行（含压缩）**」，把 `compaction`、`request/header`（含 reason/model/工具数）、`system/message` 变更、工具集增删、模型重试、审批、裁剪全部内联到时间线上；
  - 宿主提供 `sessionStats` / `tokenUsage` projection 时直接给出**不受窗口分页截断的全会话总账**。
- **对本仓的价值**：本仓是多角色、长上下文、高频委派插件，CEO 开工仪式烧轮、VP-Eng 压缩导致 KV Cache 失效、子工具串行/并行耗时瓶颈是日常最高频调优题。目前 `tools/dev/overlays/debug.overlay.yml` 写于 `2026-11-30`（`0.2.1` 时代），只开了 `ui-trajectory`、`experimental-inspector`、`session-inspector`，**漏掉了 `0.2.2` 新增的 `client-ui-stats`**。
- **借鉴落点**：在 `tools/dev/overlays/debug.overlay.yml`（纯 dev-only，严禁进生产 `cordis.patch.yml`）追加 `@deepseek-ai/dsh-experimental-client-ui-stats`，并在 `tools/dev/window.mjs` 增加 `--debug` 快捷参数一键叠加 `debug.overlay.yml`（同时在 `docs/guides/run-ops.md` 同步说明）。

#### A2. `@deepseek-ai/dsh-experimental-inspector` 非 CDP 语义 API 与内嵌 DevTools 深度利用〔已有，**0.2.2 强化**〕
- **上游位置**：`vendor/dsh/packages/experimental/inspector/`（含内嵌 `chrome-devtools-frontend`、Worker 侧 CDP server、Host/Client Cordis Collector）。
- **能力细节**：
  - **零外部 Chrome 依赖的底部内嵌 DevTools**：按 `Ctrl/Cmd+Shift+.` 直接在 Web 页面底部展开 **NodeJS 诊断**（Console、Host Sources/断点、Host CPU Performance、Host Memory Heap Snapshot、Host `globalThis.fetch` 实时流式/SSE 抓包）；
  - **独立于 CDP 的语义观测 API**：Host 与 Client 双端均提供 `ctx.inspector.cordis.getTree()`（返回 detached `{ host, clients }` Cordis Context/Fiber 树快照，无 CDP 会话开销）与 `ctx.inspector.publish(topic, jsonPayload)`（有界非阻塞队列，溢出只记 sequence gap，绝不拖慢业务）；
  - **断联 Client 树保留**：Elements 面板直接把 Host/Clients Cordis Fiber 树投影成 DOM，断联标签页带 `disconnected` 标记，极适合排查多标签页/HMR 后的 Fiber 残留与状态串线。
- **对本仓的价值**：本仓 `dev-tab-diag` 适合做「默认常驻、已脱敏、轻量安全」的黑匣子（因为 `inspector` 含未脱敏 fetch 和 loopback `Runtime.evaluate`，必须 opt-in）；但在深度排障（如 SSE 断流、LLM 请求体/头核验、Client/Host Fiber 泄漏、内存增长）时，目前维护者很少主动把 `debug.overlay.yml` 挂起来，也未通过 `ctx.inspector.cordis.getTree()` 做运行态 Fiber 巡检。
- **借鉴落点**：保持 `dev-tab-diag`（常驻轻量）与 `debug.overlay.yml`（opt-in 深度调试）双层分工；可在 `dev-tab-diag` 中做成可选增强——检测到 `ctx.inspector` 在场时，`/api/dev-diag/snapshot` 附带 `cordisTreeSummary`（节点数、failed/pending fiber 数、断联 client 数），无需人工开 DevTools 即可被 `pnpm diagnose --live` 消费。

#### A3. `@deepseek-ai/dsh-host-plugin-inventory`（`pluginInventory/list`）接入运行态自检〔已有，未消费〕
- **上游位置**：`vendor/dsh/packages/host/plugin-inventory/`。
- **能力细节**：
  - 宿主原生只读 Remote `pluginInventory/list`，直读 `ctx.loader.entries()` 与 `agentPresets.compositionInventory()`，无第二真源；
  - 一次 RPC 返回两张权威实时表：① 宿主全部非组 Loader entry 的 `id`、包名、有效启用态、真实根 Fiber 阶段（`pending`/`loading`/`active`/`failed`/`unloading`/`null`）与**失败启动诊断原文**；② 每个 `agentPreset` 的元数据、压平后的插件组合、`!!js` `disabled` 表达式求值结果与存活 Fiber 阶段（含未激活坏 preset 的报错原因）。
- **对本仓的价值**：本仓有 7 个角色 preset 与 20+ 条 `cordis.patch.yml` 裁剪/覆盖行；目前 `diagnose --live`、`orient-probe` 与 `ui-scene.entry` 均未调 `pluginInventory/list`，遇到「某个插件行挂在 `pending` 或 `failed`」「某个角色 preset 组合行被条件表达式静默关掉」时只能靠看文本日志反推。
- **借鉴落点**：
  1. 在 `diagnose-probe.mjs --live`（或 `tools/drivers/dev-process.mjs`）调用 `/api/pluginInventory/list`，直接标红 `phase === 'failed'` 或预期活跃但 `phase === 'pending' | null` 的条目，以及 7 个公司 preset 的实时健康状态；
  2. 在 `ui-scene.entry.mjs` / `client-load.entry.mjs` 启动后加一条 `pluginInventory/list` 断言，确保 `dsh-company-pack` 及 7 角色 preset 在真实 Web 启动下**零 `failed` / 零意外 `pending`**。

#### A4. CLI 启动崩溃日志 `logs/startup-*.log` 与 `--dump-config-schema` / `plugin-manager/operation`〔已有，未接通〕
- **上游位置**：`vendor/dsh/apps/cli/src/startup-diagnostics.ts`、`apps/cli/src/dump-config-schema.ts`、`apps/cli/src/args.ts`、`packages/boot/plugin-manager/src/diagnostic.ts`、`apps/desktop-host/src/operation-diagnostics.ts`。
- **能力细节**：
  - `startup-diagnostics.ts`：每当 `dsh` 启动抛出 `StartupError`，CLI 自动将带完整隐藏属性与插件原始堆栈的诊断写入 `<DSH_HOME>/logs/startup-<iso>-<uuid>.log`（mode `0600`）；
  - `--dump-config-schema` / `--dump-default-config`：无需挂载 profile 即可导出全部插件声明的 Config Schema 或纯默认组合层（不含用户层与 overlay）；
  - `plugin-manager/operation` 事件 + `parsePluginOperationRecord`：以有界并发队列（记录 `transportDropped`）捕获安装/更新全过程诊断。
- **对本仓的价值**：当 `company-pack` 或依赖在 boot 期就失败时，`company-host.log` 与 `dev-blackbox.jsonl` 甚至还没来得及初始化，此时唯一的完整现场就在 `<DSH_HOME>/logs/startup-*.log`；而当前 `diagnose --live` 不扫描该模式文件。
- **借鉴落点**：
  1. `tools/drivers/dev-process.mjs` 与 `probes/analyze/diagnose-probe.mjs --live` 增扫 `<DSH_HOME>/logs/startup-*.log`（按 mtime 取最近 N 份，脱敏输出摘要与路径）；
  2. `release.entry.mjs` 或 `preset.entry.mjs` 可用 `--dump-config-schema` 验证 `dsh-company-pack` 暴露给宿主的配置 schema 完整且无非法字段漂移。

#### A5. `session-turn-outline` 与开发态 `dsh-experimental-session-search`〔已有，未消费〕
- **上游位置**：`vendor/dsh/packages/session/session-turn-outline/`、`vendor/dsh/packages/experimental/session-search/`、`vendor/dsh/packages/experimental/tool-session-query/`。
- **能力细节**：
  - `session-turn-outline`：以纯折叠投影暴露全会话每轮的 `{ turn, seq, prompt, response }`（排除注入上下文与工具结果，每轮至多 3 次推送），支持长会话无需加载全日志即可按轮次跳转与快速摘要；
  - `dsh-experimental-session-search`：提供 5 个只读、工作区授权、无游标的会话检索工具（`session_search` / `session_event_search` / `session_trace` / `session_event_trace` / `session_event_read`），惰性内存 SQLite FTS 索引。
- **对本仓的价值**：`orient-probe` / `diagnose-probe` 在面对多轮大体积 `.v4.jsonl.zst` 会话树时，可考虑消费或对齐 `turnOutline` 投影结构加速概览；`session-search` 可作为**开发态排障按需 overlay**（绝不进默认公司角色工具集，避免污染 7 角色 tool-diet 预算）。

---

### 域 B：单元与集成测试底座升级（`packages/test-support`）

#### B1. `@deepseek-ai/dsh-tool-testkit`〔**0.2.2 全新包，本仓未接入**〕
- **上游位置**：`vendor/dsh/packages/test-support/tool-testkit/`（`src/index.ts`）。
- **能力细节**：
  - `defineContentToolFixture`：快速定义内容块型测试工具夹具（带显式 JSON 数组输出 schema，与产品领域 DTO 明确分层）；
  - `executeToolFixture(ctx, input)`：直接驱动真实 `ToolExecutionPipeline`（`prepare → dispatch → complete`），保留 parsed 参数与嵌套调用身份；
  - `executeModelToolFixture(ctx, input)`：将一次 JSON 编码调用送入真实 `ctx.tools.execute` 与所选 executor 批次调度，校验参数可序列化并断言 executor 返回结果，无需跑完整 AgentLoop 或写根 Session 日志。
- **对本仓的价值**：本仓 Host 侧有大量工具注册、审批守卫与前后置钩子（`prd-gate`、`compliance-guards`、`seat-guard`、`request_signoff`、`quality_loop`、`cultivation_propose`、`tool-diet`），目前各自手写 `defineTool` 夹具和调用胶水。接入 `dsh-tool-testkit` 后，既能减少重复测试代码，又能保证工具测试始终走 `0.2.2` 最新的 `ToolExecutionPipeline` 与 `tool-executor-native` 真实契约。
- **借鉴落点**：在 `vitest.config.ts` 与 `tsconfig.test-vendor-bridge.json` 新增 `@deepseek-ai/dsh-tool-testkit` 源码面 alias，后续新增/重构工具与 guard spec 统一采用之。

#### B2. `@deepseek-ai/dsh-client-test-runtime` 的 `0.2.2` 新增原语（权限拒绝 + 右键菜单 + 快照序列化）+ `RemoteMock` 断流故障注入
- **上游位置**：`vendor/dsh/packages/test-support/client-runtime/src/{access.ts,context-menu.ts,snapshot.ts}` 与 `vendor/dsh/packages/test-support/remote-mock/`。
- **能力细节**：
  - **`src/access.ts`（0.2.2 新增）**：导出 `StaticRemoteAccess`、`staticAccessPlugin(allows)`、`allowAllAccessPlugin`、`allowAllAccess`；`TestClientOptions.access` 支持按 action 固定允许/拒绝，精确验证 `useAccess` / `useRemoteAccess` / `whenAccess` 在**只读模式或无权限态**下是否正确隐藏/禁用写控件且零安装副作用；
  - **`src/context-menu.ts`（0.2.2 新增）**：`contextMenuHook(open)`，复用生产指针/键盘手势绑定，未打桩触发即抛错；
  - **`src/snapshot.ts`**：将 CSS-module 哈希类名折叠回语义名（`_frame_a1b2c3` → `frame`）并将 `<svg>` 内部折叠为 `data-content` 指纹；
  - **`RemoteMock` 流控制**：`mock.streams.opened(endpoint, n)`、`drained(endpoint)`、`push(endpoint, frame, filter)`、`fail(endpoint, err)`、`assertNoUnmatched()`，可在纯 jsdom 下确定性构造「流中途断连 → 重连恢复」「并发乱序帧」「未声明 RPC 漏配 fail-loud」。
- **对本仓的价值**：本仓 Client 侧现有测试大多在默认全权态 + 静态一次性响应下跑，**缺少对只读/拒绝访问路径与流中途失败恢复路径的系统化覆盖**（尤其 V6.5 Slice 3 新增的 `BoardDecisionCard` 双闸签核、`/cultivation enact` 写回与 `pending-sources` 失败恢复，在权限拒绝或流断连时最易出现假可用按钮或死状态）。
- **借鉴落点**：在 `tests/client/company-panel-contract-generator.spec.ts` 与 `company-slot-interactions.spec.ts` 引入 `staticAccessPlugin` 拒绝态用例与 `RemoteMock` 断流/恢复用例。

#### B3. `@deepseek-ai/dsh-agent-loop-testkit` 新增 `unsupportedModel()` 与显式桩纪律〔**0.2.2 新增**〕
- **上游位置**：`vendor/dsh/packages/test-support/agent-loop-testkit/src/model.ts`（配合既有 `src/inbox.ts` 的 `unsupportedInbox` / `createInboxStub` 与 `provideWorkingDirectoryFixture`）。
- **能力细节**：为结构化 Agent 桩提供 fail-fast `unsupportedModel()`，任何意外读取或切换模型的调用在首个接触点即刻抛错，避免松散 mock 对象返回 `undefined` 掩盖隐性依赖。
- **对本仓的价值**：清理并收紧本仓 Host 测试中手写的假 Agent 对象，与本仓 R5「禁手写假 Cordis 上下文」纪律一脉相承。

#### B4. `@deepseek-ai/dsh-llm-mock-server` 深度协议故障注入与种子随机压测〔已有，未充分用起来〕
- **上游位置**：`vendor/dsh/packages/test-support/llm-mock-server/`（支持 programmatic `startMockLlmServer` 及独立 CLI `pnpm -C vendor/dsh run mock:llm`）。
- **能力细节**：支持 20+ 种真实 Messages HTTP/SSE 协议故障——`connection_reset`、`stream_disconnect`、`partial_disconnect`、`stall`、`empty_body`/`partial_eof`、`malformed_json`/`malformed_event`、`rate_limit`(429)、`server_error`(500)、`service_unavailable`(503)、`context_overflow`、`wrong_content_type`、`connection_refused`（CLI 延迟绑定端口），以及可复现的 `--sequence random --seed <N> --random-weights ...` 混合压力流。
- **对本仓的价值**：本仓目前仅在 `host-loader-and-testkit.spec.ts` 验了它能通，尚未用来验证公司插件最怕坏的三条弹性路径：
  1. `subagent_retry` 面对 `partial_disconnect` / `rate_limit` / `stall` 时的重试上限、幂等判断与 `plugin:company/delegation-retry` 留痕；
  2. `workflow` / `quality_loop` 引擎在子步骤遭遇截断流或 `context_overflow` 时的错误归因与不静默吞错；
  3. Web 前端在真实 SSE 断流/重试/报错时的失败恢复 UI（无 key 即可驱动真实 Chromium 看到真实错误态！）。

---

### 域 C：Web 端到端、构建产物装配、ARIA 快照与性能/预算验证

#### C1. Built-Bundle jsdom 装配测试层（借鉴 `apps/web/tests/assembled-boot.ts` + `assembled-remote.ts`）〔**高价值架构级借鉴**〕
- **上游位置**：`vendor/dsh/apps/web/tests/assembled-boot.ts`、`vendor/dsh/apps/web/tests/assembled-remote.ts`。
- **机制解析**：
  - 用真实 `appBoot.composeEntries` 读取 bundle patch 与 `package.json` 的 `dsh.client` 元数据；
  - 用 `orderByModuleGraph` 排布启动顺序，在 jsdom 里经生产 `AppWebEntry` 的 `ModuleLoader`（`loadBundle` + `plugins/??a/client.js,b/client.js` combo 机制）**直接执行真实构建产物 `lib/client.js`**；
  - 传输层对接进程内 `RemoteMock`（零网络、零 Host 进程、零 Chromium），~1–2 秒即可完成全量 built bundle 启动与交互验证。
- **对本仓的价值**：填补本仓现有测试金字塔的一处关键断层——
  - `tests/client/`（`createClientTest`）走 Vitest 源码 `/src` 导入，**抓不到** `tsdown` 打包出的 client 产物（`./client` 导出）的 classic-script IIFE 故障（如 externals 漏配把第二份 React 打包进去、CSS 注入顺序错误、全局符号名与 `dsh.client` 清单不一致）；
  - 而 `client-load.entry` / `ui-scene.entry` 要起真 Host + Chromium（25–40s），不能放进秒级开发热路径或 pre-push。
  - 借鉴 `assembled-boot.ts` 为 `dsh-company-pack` 建一条轻量 `built-client-assembly` 检查，可在 **2 秒内免浏览器验证真实的构建后 `./client` bundle**，并能提前拦截原本要到 `client-load.entry` 或发布期才炸的打包事故！

#### C2. 冷启动 RPC 调用次数预算门禁（借鉴 `apps/web/tests/startup-rpc-budget.e2e.ts`）〔**0.2.2 强化，高 ROI**〕
- **上游位置**：`vendor/dsh/apps/web/tests/startup-rpc-budget.e2e.ts`。
- **机制解析**：用 Playwright `page.route` + `page.on('request')` 拦截所有 `/api/<method>` 请求，结合订阅波同步，断言冷启动阶段每个 RPC 端点的精确调用次数（如 `settings/describe <= 2`、`credentials/describe <= 3`），并等待 `pending.size === 0` 才收口。
- **对本仓的价值**：本仓 Client 侧有 10+ 槽位、多组面板数据源（`useCompanyData`、ledger、deliverables、cultivation、presence、pulse）与实时切会话/切语逻辑，极易在一次 React hook 依赖改动后悄然引入「打开页面连发 8 次重复 RPC」或「切会话产生风暴请求」的隐性退化。
- **借鉴落点**：在现有 `ui-scene.entry.mjs`（无需另起浏览器进程，直接复用同一次 Chromium 启动！）中顺手挂载 `page.on('request')` 统计 `/api/*` 调用频次并设上限预算（失败时打印完整 `/api` 调用序列），近乎零额外耗时就能守住前端通信效率。

#### C3. 稳定 ARIA 结构快照 + `web boot: warning` 控制台绊线 + 浏览器时钟冻结（借鉴 `apps/web/tests/scaffold.ts` & `support.ts`）
- **上游位置**：`vendor/dsh/apps/web/tests/scaffold.ts`（`captureStableAria`、`captureExpandedTurnProcessAria`、`compareOrRefreshGolden`、`watchConsole`、`acknowledgeReloadConnectionLoss`）与 `apps/web/tests/support.ts`（`pinBrowserClock`、`pinHostClock`、`expectTooltipOnTop`、`saveFailureShot`）。
- **机制解析**：
  1. **`captureStableAria`**：用 Playwright 原生 `region.ariaSnapshot()` 轮询到连续两次归一化快照完全一致才通过——既**零固定 `sleep`**，又比 `innerText` 更强（连按钮 `role`、`disabled`、`aria-expanded`、heading 层级、对话框结构一并锁定）；
  2. **`watchConsole` 绊线补强**：除了 `pageerror` 和 `connection lost|gap repair|discontinuous`，**特别拦截 `web boot: warning`**——因为生产 Web boot 对未激活的非必需 entry 只打 warning 不崩溃，但 E2E 必须把任何未激活插件当硬失败！另有 `acknowledgeReloadConnectionLoss` 精准区分「刻意 reload 后的断连告警」与「真正的意外断连」；
  3. **`pinBrowserClock`**：通过 `page.addInitScript` 冻结浏览器 `Date.now` / `Date`，彻底消灭相对时间（「刚刚」「3 分钟前」）导致的视觉/文本金样抖动；
  4. **`expectTooltipOnTop`**：直接校验浮层/tooltip 没被邻近 z-index 容器遮挡。
- **对本仓的价值**：对照本仓 `ui-scene.entry.mjs` 和 `cdp-probe.mjs`：① 立刻补上 `web boot: warning` 绊线可防止插件行静默未激活漏网；② 逐步将关键公司壳/看板区域升级或补充 ARIA 语义快照，能抓出「文字在但按钮不可点/折叠态错了/角色标签丢了」的真 UX 回归；③ `pinBrowserClock` 可消除动态时间字段的清洗规则负担。

#### C4. `@deepseek-ai/dsh-session-snapshot` `0.2.2` 增强能力与「Web 借用录制会话」模式
- **上游位置**：`vendor/dsh/packages/test-support/session-snapshot/`、`vendor/dsh/apps/web/tests/scaffold.ts`（`seedSession`、`realizeSeedFixture`）、`vendor/dsh/snapshots/web/`。
- **能力细节**：
  - **`pinsChildToolSchemas` & `pinsChildSystemPrompts`**：对多角色/子代理嵌套场景，独立锁定**子会话**的系统提示词与工具 schema sidecar（本仓 5 个 replay 场景目前主要锁父会话或独立单角色会话，若后续引入 CEO → VP-Eng / support-researcher 的真嵌套委派回放，此能力可直接钉死子代理工具面不泄漏）；
  - **`expectedPromptChanges`（配合 `in-history` 路由）**：锁定同一会话运行中途系统提示词变更的精确节数与内容；
  - **`waitForTurnStart` / `waitForTurnEnd` / `waitForSubagentTurnEnd` 等诊断增强（0.2.2）**：超时报错自带 sessionId、target turn、deadline 与底层 `cause`；
  - **Web 借用规范录制会话（`seedSession` + `snapshot.yml` `session.source`）**：Web 浏览器测试可以直接把一个已提交的 keyless 会话 JSONL（经过 `realizeSeedFixture` 注入真实 cwd/id）灌进临时隔离 Web 实例，**无需模型密钥即可在真实 Chromium 中渲染包含多轮对话、工具调用卡、委派进度、签核卡片、成品列表的完整有数据页面并比对 ARIA 金样**！
- **对本仓的价值**：直接解决本仓 `ui-scene.entry.mjs` 当前的最大缺口——目前 `--isolated --expected` 只能测「无会话的空壳公司页签」，真正高频出 bug 的「有活跃多角色动议 + 委派卡 + 签核卡 + 成品/培养记录」的真浏览器页面一直靠手动观察窗或带密钥 `--ask` 抽查。采用 `seedSession` 注入合成/录制会话后，可在 **keyless CI 中验证满载数据态的真实 Chromium 渲染**！

#### C5. 浏览器长会话压力、强制 GC 内存与缩放基准（借鉴 `benchmarks/` + `apps/web/stress-tests/` + `vitest.web.perf.config.ts`）
- **上游位置**：`vendor/dsh/benchmarks/{AGENTS.md,long-session-browser,conversation-fold,session-open,support/scaling-report.ts}`、`vendor/dsh/apps/web/stress-tests/reasoning-chunks.stress.ts`、`vendor/dsh/vitest.web.perf.config.ts`。
- **能力细节**：
  - 独立 opt-in 车道（不污染默认 `pnpm test`）：纯合成固定输入（不依赖录制会话/外部环境），在独立子进程中同时测 wall-clock、process CPU time 与 peak RSS；
  - `vitest.web.perf.config.ts` 通过 `--expose-gc` 做内存留存基线排查；
  - `scaling-report.ts` 输出结构化 HTML 报告，并严格区分参考机预算与 CI 缩放系数（内存与无量纲比率不乘时间缩放）。
- **对本仓的价值**：本仓 `tests/failure-classes.md` #11 明确登记「真实多 GB 盘 I/O 与浏览器渲染 FPS 属显式未覆盖」。可按需借鉴其**极简子集**（opt-in，不进常规 CI）：写一条公司面板大体积合成数据（如 500 条 deliverables + 200 条 ledger + 高频 pulse 更新）的浏览器渲染/内存压测，作为发版前或大改面板状态管理时的按需体检武器。

#### C6. GUI 变更演示 GIF 标准化证据链（借鉴 `vendor/dsh/.agents/skills/record-browser-gif/`）
- **上游位置**：`vendor/dsh/.agents/skills/record-browser-gif/SKILL.md` 及配套 `scripts/encode_gif.py`。
- **能力细节**：规范化「干净树 → 记录 commit SHA → 隔离 `DSH_HOME` + Playwright `recordVideo`（显式对齐 `viewport` 与 `recordVideo.size` 防默认 800×800 糊图）→ `ffmpeg` 确定性调色板编码 GIF（≤ 5 MiB，自动校验帧数/尺寸/时长）→ 落 gitignored 目录且视觉复检」。
- **对本仓的价值**：本仓有大量面向人类董事长的旗舰 UI 交互演进（如 V6.5 董事长驾驶舱、双闸签核卡片），目前只留静态截图；引入轻量版录制流程（落 `runtime/tmp/`）可在重大 UI 交付时提供直观的端到端动图证据。

---

### 域 D：静态侦测、Type-Aware Lint、包健康与测试可靠性护栏

#### D1. `oxlint` 开启 Type-Aware（`oxlint-tsgolint`）+ 精选高价值规则〔**极高 ROI**〕
- **上游位置**：`vendor/dsh/.oxlintrc.json`（`options.typeAware: true` + `oxlint-tsgolint` + `eslint-plugin-sonarjs`）。
- **对比差距**：本仓 `.oxlintrc.json` 第 4 行早已预留注释 `// type-aware 档（no-floating-promises 一类）需要 oxlint-tsgolint + program 接线`，至今尚未接通。
- **最值得引入的精选规则子集**（绝不搬 `@stylistic/*`）：
  - `typescript/no-floating-promises` & `typescript/no-misused-promises`（DSH 上游点名的 **agent loop 最高价值缺陷类**；对本仓大量 Cordis `ctx.effect` 异步清理、RPC 回调、事件监听器至关重要）；
  - `typescript/no-deprecated`（**升 DSH pin 神器**：上游标记 `@deprecated` 的 API 在 `pnpm lint` 秒级爆红，不再等下个大版本删除才踩雷）；
  - `typescript/switch-exhaustiveness-check` & `typescript/no-unnecessary-condition`（收紧状态机穷尽性与死分支）；
  - `no-restricted-properties` 禁止 `crypto.randomUUID()`（在非 HTTPS 局域网 Web 页面中浏览器会屏蔽 `crypto.randomUUID`，DSH 强制走 `@deepseek-ai/dsh-util-crypto`）；
  - `sonarjs/no-duplicate-test-title`、`sonarjs/no-identical-conditions`、`sonarjs/no-duplicated-branches`（防止测试重名静默覆盖或复制粘贴分支失效）。

#### D2. Vitest 未覆盖精准行/分支定位器 + Fork Worker 崩溃归因器〔**极低成本、极高体感提升**〕
- **上游位置**：
  - `vendor/dsh/scripts/coverage-uncovered-locations.cjs`（121 行零重依赖自定义 Istanbul Reporter）；
  - `vendor/dsh/scripts/coverage-fork-diagnostics.ts`（85 行自定义 `ForksPoolWorker` 包装器）。
- **能力细节**：
  - `coverage-uncovered-locations.cjs`：在 `vitest --coverage` 跑完阈值检查前，直接按 `path:line:col uncovered branch (if, path 2/2)` 列出每一处未覆盖语句/函数/分支（达标文件静默不刷屏），免去人肉翻 HTML/表格猜缺口；
  - `coverage-fork-diagnostics.ts`：当 Vitest worker 因 OOM / SIGKILL / 未捕获异常意外死亡时，打印 `{ pid, project, workerId, files, exitCode, signalCode }`，秒级锁定肇事测试文件（本仓已踩过多次 worker 并发 OOM/超时假红，见 `vitest.config.ts` BUG-406 注释）。
- **借鉴落点**：可直接参考/适配进本仓 `vitest.config.ts` 的 `coverage.reporter` 与 `checks/audit/coverage-ratchet.mjs` 排障输出（注意本仓 `vitest.config.ts` 当前使用 `pool: 'threads'`，若需要同样可给 threads/forks 补退出归因，或至少零改动成本先接入 `coverage-uncovered-locations.cjs` 思路）。

#### D3. TypeScript Program 级插件入口导出静态门禁（`verify-plugin-entry-exports.ts`）〔**0.2.2 全新**〕
- **上游位置**：`vendor/dsh/scripts/verify-plugin-entry-exports.ts`（配合 `docs/defensive-patterns/package-surface.zh.md`）。
- **能力细节**：
  - 用真实 `ts.Program` + `TypeChecker` 解析 Host 与 Client 两张编译面，精确区分运行态值导出与 `export type`、追踪 `export *` 与别名链；
  - 对 function 插件入口，只允许导出 Loader 消费的 `name`、`inject`、`Config`、`apply` 以及继承自 Cordis `Service` 或全局 `Error` 的类；拒绝 `default` export 及任何多余运行时值导出（防止被外部静态 import 绕过 Loader 生命周期）。
- **对本仓的价值**：本仓目前靠 `pack-exports.spec.ts` + 文本门禁守入口形态；随着 `packages/company-pack/src/index.ts` 与 `src/client/index.ts` 演化，把该规则并入 `company-static-audit.mjs`（复用已有的 `ts.Program`！）即可在静态层根治「入口顺手多导出工具函数」的隐患。

#### D4. 发布包 `publint` + `verify-no-top-level-await` + `verify-client-domain-graph` + `verify-cordis-config`
- **上游位置**：
  - `vendor/dsh/scripts/publint-all.ts` + `publint-browser-format.ts`；
  - `vendor/dsh/scripts/verify-no-top-level-await.ts`；
  - `vendor/dsh/scripts/verify-client-domain-graph.ts`；
  - `vendor/dsh/scripts/verify-cordis-config.ts`；
  - `vendor/dsh/scripts/verify-no-bare-dispatcher.ts`。
- **对本仓的价值**：
  1. **`publint`**（接进 `release:verify` / `shipped-shape`）：直接校验 `packages/company-pack` 真实发布视图的 `exports` / `types` / ESM-CJS 声明一致性（配合 `publint-browser-format` 逻辑放行 classic-script `lib/client.js`）；
  2. **`verify-no-top-level-await`**（并入 `company-static-audit.mjs` R5）：防止 `packages/company-pack/src/**` 引入模块顶层 `await` 破坏同步加载与错误边界；
  3. **`verify-client-domain-graph`**（并入 `src-layering` 或 `company-static-audit.mjs`）：强制 `src/client/<domain>/` 之间不得互相横向依赖，只可依赖共享契约层并由顶层装配文件（`index.ts` / `wiring/`）组装——对本仓已经拥有 10+ 子目录的 `src/client/` 极有架构防腐价值；
  4. **`verify-cordis-config`**（增强现有 `pack-shape` / `cordis.patch.yml` 校验）：静态验证 `!!js` 表达式只出现在 Loader 真正求值的 `config` 与 `disabled` 字段，不会误写到静态元数据字段上导致静默 truthy 错配。

#### D5. Client UI 全量文案扫描、AST 语法指纹棘轮与 Doc-Typecheck
- **上游位置**：
  - `vendor/dsh/scripts/verify-client-ui-i18n.ts`（AST 扫描 JSX 文本与 `aria-label`/`title`/`placeholder`/`cancelLabel` 等全部文案属性，不限中英文）；
  - `vendor/dsh/scripts/verify-no-unknown-casts.ts`（基于去掉空白与注释后的 AST token SHA-256 指纹做棘轮基线）；
  - `vendor/dsh/scripts/doc-typecheck.ts`（提取 Markdown 中的 `ts` 代码围栏走真实 `tsc` 校验）。
- **对本仓的价值**：
  - 本仓 R2（`no-literal-cjk-or-punct`）只拦中文，**拦不住研发在 `src/client/` 里直接写死英文文案**（导致中文模式下漏英文）；借鉴 `verify-client-ui-i18n.ts` 的 JSX 文本 + 文案属性 AST 检查可补齐双向 i18n 盲区；
  - 本仓 R3 类型逃逸棘轮按「文件计数」记录，存在「删旧加新同数绕过」缝隙；借鉴 `verify-no-unknown-casts.ts` 的语法指纹棘轮可升级为「**禁新增、只许消灭既有指纹**」。

#### D6. 测试代理环境净化、`fast-check` 属性测试与 Flake 诊断法
- **上游位置**：
  - `vendor/dsh/scripts/test-proxy-environment.ts`（Vitest setup 清除 `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`/`NO_PROXY` 大小写共 8 个宿主机环境变量）；
  - `vendor/dsh/package.json` `devDependencies` 中的 `fast-check`（property-based testing）；
  - `vendor/dsh/.agents/skills/dsh-ci-test-reliability/`（`SKILL.md` + `references/ci-flake-diagnosis.md` 8 类 Flake 分类法 + 5 级复现拓扑阶梯）；
  - `vendor/dsh/docs/event-producer-consumer.zh.md`（DSH 自动生成的全量事件生产方↔消费方权威矩阵，含全部 `emit` / `waterfall` / `serial` / `parallel` 事件声明位置）。
- **对本仓的价值**：
  - `test-proxy-environment.ts`（~30 行 Vitest `setupFiles`）：macOS 本地开发普遍开 Clash/企业代理，若未清理代理环境变量，发往 `127.0.0.1` 的 `llm-mock-server` 或本地 web 探测可能被意外劫持；这是几乎零成本的高可靠性防坑件；
  - `fast-check`：正好服务本仓 `tests/failure-classes.md`「复发棘轮」要求的 `generator / model` 资产形状——对 `src/lib/` 中的 `ledger` 折叠、`signoff` 状态机、`deliverables-catalog` 编号解析、`presence` 事件投影做随机状态机/边界序列属性测试；
  - `event-producer-consumer.zh.md`：维护 Host 事件监听与 `dsh-producer-consumer-contract.spec.ts` 时的官方速查真源（零代码改动即可使用）。

---

## 3. 按 ROI × 成本分级的借鉴优先级矩阵

| 优先级 | 编号 | 借鉴项 | DSH 来源（`0.2.2` 状态） | 解决本仓哪个真实痛点 | 改造成本 | 建议落点（仅作规划参考） |
|---|---|---|---|---|---|---|
| **P0 速赢** | A1 | `client-ui-stats` 接入 `debug.overlay.yml` + `window --debug` | `packages/experimental/client-ui-stats`（**0.2.2 全新**） | 多角色长会话排查缺少每步上下文增量、TTFT、缓存命中率、压缩与耗时瀑布图 | 极低（1–2 文件） | `tools/dev/overlays/debug.overlay.yml` + `tools/dev/window.mjs` |
| **P0 速赢** | A4 | `diagnose --live` 增扫 `logs/startup-*.log` | `apps/cli/src/startup-diagnostics.ts`（已有） | Boot 期提前崩掉时 `company-host.log` 为空，现场丢失 | 极低（~30 行） | `tools/drivers/dev-process.mjs` + `probes/analyze/diagnose-probe.mjs` |
| **P0 速赢** | C3-a | `ui-scene` / `cdp-probe` 控制台绊线补 `web boot: warning` + `pinBrowserClock` | `apps/web/tests/scaffold.ts` & `support.ts`（已有） | 插件行静默未激活不报错；动态时间文本引发金样清洗负担 | 极低 | `probes/browser-visual/cdp-probe.mjs` + `checks/lanes/ui-scene.entry.mjs` |
| **P0 速赢** | D2 | Vitest 未覆盖行/分支精准打印器 + 代理环境净化 setup | `scripts/coverage-uncovered-locations.cjs` + `scripts/test-proxy-environment.ts`（已有） | 覆盖率棘轮红灯需人肉猜行；本机代理偶发劫持 `127.0.0.1` 测试 | 极低 | `vitest.config.ts` + `tests/support/` |
| **P0 速赢** | B1/B3 | 接入 `@deepseek-ai/dsh-tool-testkit` + `unsupportedModel()` | `packages/test-support/tool-testkit`（**0.2.2 全新**）+ `agent-loop-testkit/src/model.ts`（**0.2.2 新增**） | 工具/守卫测试手写胶水易与最新执行管线漂移；松散 Agent stub 掩盖隐性依赖 | 低 | `vitest.config.ts` + `tsconfig.test-vendor-bridge.json` |
| **P1 高价值** | C1 | Built-Bundle `lib/client.js` jsdom 装配测试层 | `apps/web/tests/assembled-boot.ts`（0.2.2 更新） | 源码测试抓不到 `tsdown` 打包/externals/combo 事故，真浏览器又太慢 | 中 | `tests/client/` 或 `checks/lanes/`（built 产物冒烟） |
| **P1 高价值** | D1 | `oxlint` 开启 `typeAware: true`（`oxlint-tsgolint`）+ 精选规则 + `sonarjs` | `.oxlintrc.json`（0.2.2 成熟配置） | 遗漏 `no-floating-promises`、`no-deprecated`、LAN 禁 `crypto.randomUUID()` 与重名测试 | 中（需消化存量） | `.oxlintrc.json` + `package.json` |
| **P1 高价值** | A3 | `pluginInventory/list` 接入 `diagnose --live` 与 `ui-scene` / `client-load` | `packages/host/plugin-inventory`（已有） | 缺乏运行态真源核对 Loader Fiber 阶段与 7 角色 preset 压平健康度 | 低–中 | `tools/drivers/dev-process.mjs` + `checks/lanes/ui-scene.entry.mjs` |
| **P1 高价值** | B2 | `client-runtime` `StaticRemoteAccess` 权限拒绝测试 + `RemoteMock` 断流恢复测试 | `packages/test-support/client-runtime/src/access.ts`（**0.2.2 新增**）+ `remote-mock` | 只读/无权限分支与流中途断连恢复缺少毫秒级确定性单测 | 中 | `tests/client/` |
| **P1 高价值** | C2 | 冷启动 `/api/*` RPC 调用次数预算断言 | `apps/web/tests/startup-rpc-budget.e2e.ts`（0.2.2 强化） | 10+ 公司面板与 `useCompanyData` 易悄悄退化出冷启动 RPC 风暴 | 低–中 | `checks/lanes/ui-scene.entry.mjs` |
| **P1 高价值** | C4 | `seedSession` 有数据态无 key 真浏览器渲染 + ARIA 稳定快照 + 子会话 schema pin | `packages/test-support/session-snapshot`（0.2.2 强化）+ `apps/web/tests/scaffold.ts` | `ui-scene` 只测空壳无会话态；缺有委派/签核/成品数据的 keyless 真页面验证 | 中–高 | `checks/lanes/ui-scene.entry.mjs` + `checks/lanes/replay.e2e.mjs` |
| **P1 高价值** | B4 | `dsh-llm-mock-server` 系统压测 `subagent_retry` / `quality_loop` / 断流恢复 | `packages/test-support/llm-mock-server`（已有） | 仅有连通自检，未覆写真实 SSE 截断/429/stall 下的重试与前端恢复行为 | 中 | `tests/host/delegation/` + `checks/lanes/` |
| **P2 按需储备** | D3/D4/D5 | `publint` + `verify-plugin-entry-exports` + `verify-no-top-level-await` + `verify-client-domain-graph` + 双向 i18n AST + 语法指纹棘轮 | `scripts/verify-*.ts`、`scripts/publint-all.ts`（0.2.2 新增/强化） | 架构防腐、发布包契约与防止硬编码英文文案漏进中文界面 | 中 | `checks/lib/company-static-audit.mjs` + `tools/release/` |
| **P2 按需储备** | A2 | `dev-tab-diag` 可选桥接 `ctx.inspector.cordis.getTree()` | `packages/experimental/inspector`（0.2.2 强化） | 深度排查 Fiber 泄漏或断联客户端树 | 低–中 | `tools/dev/dev-tab-diag/` |
| **P2 按需储备** | D6 | `fast-check` 属性测试 + `dsh-ci-test-reliability` 8 类 Flake 手册内化 | `fast-check` + `.agents/skills/dsh-ci-test-reliability/` | 补齐纯逻辑 `generator/model` 资产形状与并发 flake 诊断规范 | 中 | `tests/lib/` + `.agents/skills/` |
| **P2 按需储备** | C5/C6 | 长会话浏览器渲染/强制 GC 内存 opt-in 压测 + 演示 GIF 录制脚本 | `benchmarks/`、`vitest.web.perf.config.ts`、`record-browser-gif` | 填补 `failure-classes.md` #11 浏览器渲染/内存盲区；提升大改版验收直观度 | 中 | `probes/` / `runtime/tmp/`（opt-in，不进常规 CI） |

---

## 4. 明确不搬清单（Owner 反过度工程红线）

`vendor/dsh` 是 100+ 包、跨 Windows/macOS/Linux、含 Electron Desktop 与 Python 单文件 SDK 的平台级 Monorepo；`ai_dsh_company` 是**单包垂直领域插件**。以下上游手段明确**不搬**，避免把维护成本拖垮：

| 上游手段 | 为什么明确不搬 | 重启条件 |
|---|---|---|
| **按文件 100% 覆盖率门禁 & 多分区并行覆盖率**（`coverage-partitions.ts`） | 本仓是单包插件，已有高风险模块阈值 + `coverage-ratchet` 只升不降棘轮 + 增量覆盖；强推 100% 会制造大量凑行数的低价值测试，反而违背 `docs/testing.md`「让绿有意义」原则。仅借用 `coverage-uncovered-locations.cjs` 定位器即可 | 不重启（除非拆分为多包核心库） |
| **把 `inspector` / `session-inspector` / `client-ui-stats` / `session-search` 塞进生产 `cordis.patch.yml`** | 违反两道硬红线：① 安全边界——`experimental-inspector` 开启未脱敏 `captureFetch` 与 loopback `Runtime.evaluate`；② Layer-0 董事长工作台界面纯净度与 7 角色 tool-diet 预算。它们只能停留在 `tools/dev/overlays/debug.overlay.yml` | 永不进默认生产包（用户如需可在 DSH 插件管理器自行开启官方 Developer Tools） |
| **OpenTelemetry 实时上报管线**（`dsh-otel` + `session-telemetry-otel`） | 本仓当前面向本机隔离开发与单机桌面安装，没有远端 OTLP collector，也已有脱敏离线 `feedback-trace-export`；硬接 OTel SDK 徒增运行与配置复杂度 | 仅当未来出现多租户/团队托管部署、且有明确远端遥测 collector 需求时再接入 |
| **上游 `@stylistic/*` oxlint 样式规则** | 本仓 `.oxlintrc.json` 已明确定案只守 correctness 不守 stylistic，搬入 140 列宽、无分号、单引号等样式规则会产生海量无意义 diff 噪音 | 除非团队明确决定统一代码风格 |
| **Windows Wine 门禁 / Electron Desktop 更新器 / Python Wheel 黑盒 CI / 8 语种翻译配对系统** | 超出本仓分发形态（npm/tgz DSH Web 插件包，zh + en 双语） | 仅当本仓正式支持 Windows 认证或扩充至 3+ 语种时局部按需引入 |
| **整套 `doc-typecheck` + 自动目录生成体系（`gen-*-catalog.ts`）** | 上游有上百包配置/工具目录需要自动生成；本仓已有精简的 `doc-examples-contract.spec.ts` + `checks/INDEX.generated.md` + `tests/CENSUS.generated.md`，全量照搬性价比低 | 仅当本仓文档中出现大量 TypeScript SDK 代码示例并频繁漂移时，再抽最轻量的 fenced-TS `tsc --noEmit` 检查 |

---

## 5. 后续可选立卡建议（仅作交接参考，本轮不执行）

若 Owner 决定采纳其中部分高 ROI 项，建议按「最小独立切片」拆成 3 个互不阻塞的小包，择需立卡推进（无需全做）：

1. **切片包 1 · 开发态诊断与测试体验秒级补齐（P0 速赢合集）**：
   - `debug.overlay.yml` 补 `client-ui-stats` + `window.mjs --debug`；
   - `diagnose --live` 增扫 `logs/startup-*.log` 并对接 `pluginInventory/list`；
   - `vitest.config.ts` 接入未覆盖精准行/分支打印器 + 宿主机代理清理 setup + `dsh-tool-testkit` 源码 alias；
   - `ui-scene` / `cdp-probe` 补 `web boot: warning` 绊线与冷启动 `/api/*` RPC 预算。
2. **切片包 2 · 类型感知静态防线与构建产物秒级装配（P1 工程底座）**：
   - `oxlint` 接入 `oxlint-tsgolint`（`typeAware: true`）+ 精选高价值规则 + `sonarjs`；
   - 借鉴 `assembled-boot.ts` 建立 `dsh-company-pack` 构建后 `./client` bundle 的秒级 jsdom 装配测试；
   - `release:verify` 补 `publint` 与入口导出/无顶层 `await` 守卫。
3. **切片包 3 · 有数据态无 key 真浏览器快照 + 权限/断流韧性补强（P1 行为与 UI 防回归）**：
   - 借鉴 `seedSession` + `captureStableAria` + `pinBrowserClock`，补齐一条「满载合成/录制公司数据」的无 key 真浏览器渲染快照；
   - 补齐 `StaticRemoteAccess` 只读/拒绝态测试与 `dsh-llm-mock-server` 驱动的 `subagent_retry` / 断流恢复测试。
