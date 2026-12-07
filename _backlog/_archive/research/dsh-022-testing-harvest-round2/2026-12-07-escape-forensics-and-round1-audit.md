---
topic: dsh-022-testing-harvest-round2
intent: 复盘一轮收割（37d2f530 / c9d4b322）实际落地差值与半成品账单，解剖一轮之后仍逃逸的 33 张 DSH 0.2.2 缺陷（BUG-597..629，含 4 张 P0）与历史 0.2.1/早 0.2.2 端到端捕获逃逸（BUG-001..580，579 卡），锁定 6 类仍在失血的结构性盲区。
---

# 现状对账与逃逸解剖：一轮半成品、`BUG-597..629` 全量复盘及历史 E2E 盲区

> **审计基线**：本仓 `feat/dsh-0.2.2-upgrade` 分支 `HEAD 30c571c6`，`vendor/dsh` 钉位 `dsh-v0.2.2-rc.5`（`@ 9c2670d3bc`）；`checks/audit/escape-rate-audit.mjs` 实测 30 天逃逸窗口（`2026-11-07` 起）：**593 张已修缺陷 / 1,022 次提交 = 58.02 bugs/100 commits**（总池 628，不含当前未入库整理的 `BUG-610..629` 增量或随生成表部分计入——其中 Client UI 占 **37.9%**〔225 例〕、子进程/沙箱/并发 **14.8%**〔88 例〕、Agent 行为与 Judge **11.6%**〔69 例〕、纯逻辑 **11.1%**〔66 例〕、会话/持久化/迁移 **8.3%**〔49 例〕）。
> **事实与推论边界**：文中每一处文件行号、基线计数、测试状态、以及 `BUG-NNN` 症状与根因均逐项核对自盘上文件与 git 历史；凡属规律归因或原因推理处均显式标为「推论」。本文件仅作只读研究记录，不修改任何代码、配置、测试或门禁。

---

## 0. 一轮时间线与核心判断

理解二轮该拿什么，必须先把**一轮两次落地与两波持续逃逸的精确时间顺序**摆清楚：

1. **一轮 A 批（`37d2f530`）**：引入真实 `JsonlSessionPersistence` 种盘驱动（`tools/drivers/seed-session.mjs`）、`checks/lanes/ui-scene.entry.mjs --seeded`、`@deepseek-ai/dsh-tool-testkit` spec、`tests/client/ux/delegation-invariants.spec.ts`（320 轮随机交错）、`checks/lanes/preset.entry.mjs` 接入 `pluginInventory/list` + `--dump-config-schema`、`diagnose --live` 扫描 `logs/startup-*.log`、Node 24 原生多帧 Zstd 解码器、`tools/dev/overlays/debug.overlay.yml` 挂上 `client-ui-stats`、以及 `tests/host/prompt/contracts.spec.ts` 5 贡献者 KV Cache 前缀守卫。
2. **Wave A 逃逸（`BUG-597..609`，共 13 卡：1 P0 + 12 P1，修于 `01319ad8`）**：紧随 `37d2f530` 之后在真浏览器与源码对拍中爆发。
3. **一轮 B 批（`c9d4b322`）**：直接针对 Wave A 加固——沉淀 `tools/lib/probe/browser-audit.mjs`（泛化 `[class*="wk-"]` WCAG 对比度与整页水平溢出）、`tools/drivers/explore-session.mjs`、`seed-session.mjs` 新增 `buildDeliveredThenBlockedSessionSpecs`、`tests/client/company-client-lifecycle-and-surface.spec.ts` 新增 `WATERFALL_COEXIST_ROSTER`，以及 `ui-scene --seeded --lang en` 品牌词标检测。
4. **Wave B 逃逸（`BUG-610..629`，共 20 卡：3 P0 + 17 P1，修于 `35239a81..6cf19a2b`，卡片位于工作区未追踪文件）**：**在 `37d2f530` 与 `c9d4b322` 全部落地之后依然漏出**，且 20 张卡实际包裹了约 **45+ 个独立子缺陷**（14/20 张卡为同根因或同面打包 2–4 个子 defect）。

> **核心判断（事实支撑 + 推论）**：一轮拿回了不少好底座，但有两个致命断点：其一，一轮内部**留下了一批「导出了没消费 / 加了 `--seeded` 没进 CI / Zstd 只清了一半」的半成品**；其二，Wave B 的 **3 张 P0 与 17 张 P1 证明**：只要还存在「隔离小数个插件子集掩盖全量冲突」「只查水平溢出不管纵向滚动锁死」「只测空壳与少数单点而不看渲染态工具卡/短高窄分栏/pointer-vs-keyboard 模态/兄弟消费者一致性」，逃逸就会继续以高密度发生。

---

## 1. 一轮收割（`37d2f530` + `c9d4b322`）现态对账

### 1.1 已经真正跑通并发挥作用的底座

| 能力面 | 现行真实落点 | 实测作用与核验状态 |
|---|---|---|
| 真持久化冷灌满载世界 | `tools/drivers/seed-session.mjs` + `checks/lanes/ui-scene.entry.mjs`（`--seeded`） | 走真 `Context` + `@deepseek-ai/dsh-session-persistence-jsonl` 写 v4 日志，已覆盖冷读 `vp-eng` 徽标、中断历史会话 HuddleRibbon 计时器、已交付后追问遇阻（`continuable` v3 + `one-shot` v1 + depth-2）、`standard` 隔离与旧版中文 `company.md` |
| 预设全量组合与 Schema 健康 | `checks/lanes/preset.entry.mjs` | 已实跑 `pluginInventory/list`（非空行、0 `failed` fiber、11 预设 non-broken）与 `--dump-config-schema`（11 预设与 `x-cordis.diagnostics`） |
| 真实工具执行管道单测 | `tests/host/contract/tool-pipeline-testkit.spec.ts` | 接入 `@deepseek-ai/dsh-tool-testkit`（`defineContentToolFixture` / `executeToolFixture` / `executeModelToolFixture`）与 `unsupportedModel()` + 两半 HMR 清理 |
| Node 24 原生多帧 Zstd & Stats 对拍 | `tools/lib/session/zstd-frames.mjs` + `tests/host/contract/dsh-producer-consumer-contract.spec.ts` | 替代 `tools/drivers/zstd.mjs` 对外部 `zstd` 的依赖，并对拍 `sessionStatsProjectionDefinition` 与 `summarizeSessionEvents()` |
| 上游瀑布挂载顺序与 KV 前缀 | `tests/client/company-client-lifecycle-and-surface.spec.ts`（`WATERFALL_COEXIST_ROSTER`）+ `tests/host/prompt/contracts.spec.ts` | 补齐 `ui-sidebar-right`/`ui-approval`/`ui-user-questions` 先挂载时的瀑布短路同步测试，以及 5 贡献者 4 步 KV Cache 前缀字节恒定断言 |
| 运行态日志与调试叠加层 | `tools/drivers/dev-process.mjs:497-521` + `tools/dev/overlays/debug.overlay.yml` + `tests/support/test-proxy-env.ts` | `diagnose --live` 已读 `logs/startup-*.log`；`debug.overlay.yml` 已挂 `client-ui-stats`；Vitest 启动清理 9 个宿主机代理环境变量 |

### 1.2 实锤发现的 8 处半成品、遗漏与现役隐患

#### 隐患 ①（现场实锤高危 bug）：`dev-tab-diag` × `BUG-612` 标题双 `MutationObserver` 无限乒乓循环
- **事实**：
  - `packages/company-pack/src/client/index.ts:738-745`（为修 `BUG-612` 新增）在 `document.head` 上挂了 `MutationObserver`：只要 `!reapplying && desiredTitle !== undefined && document.title !== desiredTitle`，立即强制 `writeTitle(desiredTitle)`（把标题刷回 `【CEO】...`），且 `reapplying` 在 `finally` 同步复位为 `false`（微任务回调触发时已为 `false`）。
  - `tools/dev/dev-tab-diag/client.js`（第 71–80、187–191 行）（`pnpm window` **默认启用** `--diag` 挂载）在 `<title>` 上挂了 `MutationObserver`：只要 `document.title` 不以 `[dev:<port>] ` 开头，立即改写 `document.title = tag + ' ' + cleaned`。
- **推论与后果**：在 `pnpm window` 开发观察窗中一旦打开带标题的公司会话，`registerTitle`（去掉 `[dev:port]`）与 `ensureTitleTag`（强加 `[dev:port]`）会在浏览器微任务队列里**无限相互触发死循环**，持续占用主线程与触发无效 DOM 变更。两者此前在测试与 `ui-scene` 中从未同台挂载过。

#### 隐患 ②：`ui-scene --seeded` 完全未进入自动化 CI
- **事实**：`.github/workflows/ci.yml:90` 与 `.github/workflows/fresh-clone.yml:80` 在真实 Chromium 验收步骤中只跑了 `ui-scene.entry.mjs --isolated --audit-layout --slash-check` 和 `ui-scene.entry.mjs --isolated --lang en`，**两条流水线都完全没有调用 `--seeded`**。
- **后果**：`seed-session.mjs` 与 `ui-scene --seeded` 仅靠手动执行保鲜，极易重演历史车道「不在 CI 就会静默腐烂」的老路（如 `BUG-580`、`BUG-538`）。

#### 隐患 ③：一轮引入的多项 0.2.2 测试原语呈「零行为消费」或「仅连通冒烟」
- **事实 1（权限与右键菜单原语零消费）**：`tests/support/company-slot-runtime.ts:22` 重新导出了 `allowAllAccess`、`staticAccessPlugin`、`StaticRemoteAccess`、`contextMenuHook`。但全仓 `tests/` 中，`staticAccessPlugin` 与 `allowAllAccess` **0 次使用**；`StaticRemoteAccess` 与 `contextMenuHook` 仅在 `tests/client/ux/delegation-invariants.spec.ts:267-268` 各有 1 行 `expect(typeof ...).toBe('function')` 存在性断言，**0 条真实行为用例**测过只读/无权限 UI 或右键菜单手势。
- **事实 2（`dsh-tool-testkit` / `unsupportedModel()` 仅单点采用）**：全仓只有 `tests/host/contract/tool-pipeline-testkit.spec.ts` 使用了两者，其余 Host 工具与守卫 spec 仍沿用 `as never` 手捏桩。
- **事实 3（`dsh-llm-mock-server` 仍停留在合成 `fetch` 冒烟）**：全仓仅 `tests/host/index/host-loader-and-testkit.spec.ts:151-228` 和 `tests/session/motion-trajectory-vendor-bridge.spec.ts:182-326` 导入它，且两处都**仅写 `sequence: ['rate_limit', 'success']` 并手工 `fetch(server.baseURL + '/v1/messages')`**，**从未把真实 DSH `AgentLoop` / LLM Provider 连到该 Mock Server**；`stream_disconnect`、`partial_disconnect`、`stall`、`malformed_json`、`context_overflow`、503、`quality_loop` 故障与无密钥 Chromium 断流恢复 UI **全部 0 覆盖**。
- **事实 4（`RemoteMock` 流控零故障测试）**：`tests/client/company-panel-contract-generator.spec.ts`（第 448/612/757/857/918/1124/1364 行） 一律用 `'session/follow': frames([])` 占位，全仓 `tests/` 对 `mock.streams.fail(...)` 的调用次数为 **0**。

#### 隐患 ④：外部 `zstd` CLI 仍有 5 处硬依赖残留，且 2 处日志工具存在格式/写法漂移
- **事实**：
  1. 仍有 5 个检查脚本直接 `spawnSync('zstd', ...)` / `execFileSync('zstd', ...)`：`checks/lanes/replay.e2e.mjs:363`、`checks/lanes/snapshot-motion.e2e.mjs:44`、`checks/audit/deliverables-check.mjs:127`、`checks/audit/quality-loop-audit.mjs:48`、`checks/audit/journal-audit.mjs:47`（其中 `journal-audit.mjs:30` 已 import `zstdText` 却仍在 `:47` 强检 `zstd --version` 缺失即 exit 2）。
  2. `probes/lib/session-drive.mjs:66` 仍手工 `zstdCompressSync` 单帧写盘，未复用 `tools/drivers/seed-session.mjs` 的 `persistSeedSessions`。
  3. `probes/analyze/explore-evidence-probe.mjs`（第 149/161/187 行） 只识别 `.jsonl.zstd`，静默跳过未压缩 `.v4.jsonl` 日志。

#### 隐患 ⑤：`browser-audit.mjs` / `cdp-probe.mjs` / `explore-session.mjs` 存在多处结构性失明
- **事实**：
  1. **纵向滚动死锁与容器内裁剪完全失明**：`tools/lib/probe/browser-audit.mjs:312-334`（`buildOverflowAuditScript`）仅对比 `window.innerWidth` 判 `r.left < -tol || r.right > viewportWidth + tol`，完全抓不到「在窄分栏/页签条内部被祖先 `overflow: hidden` 截断」（`BUG-589`、`BUG-590`、`BUG-591`）和「`scrollHeight > clientHeight` 但 `overflow: hidden` 导致 `scrollTop` 彻底卡死在 `0`」（`BUG-611` P0）以及 `justify-content: flex-end` 把首条消息推到负 Y 不可滚动区（`BUG-613`）。
  2. **`<Tag>` 对比度降级放行**：`browser-audit.mjs:265-280` 将所有命中 `[data-tone], [data-ref-chip], [data-disclosure-row]` 祖先的元素直接分流到 `upstreamTagTelemetry` 而不入 `issues`，若公司插件自己覆盖了 `<Tag>` 颜色会静默放行。
  3. **`--seeded` 漏扫暗色对比度**：`checks/lanes/ui-scene.entry.mjs:720` 只调用了 `{ themeName: 'light' }`，漏掉了暗色主题下的 `TurnTail`/`HuddleRibbon`。
  4. **`cdp-probe.mjs` 仍背着重复绊线与假 DOM 测试**：`probes/browser-visual/cdp-probe.mjs` 长达 1,867 行，含 ~25+ 处 `sleep()`，`:186` 与 `:206-224` 仍复制着与 `browser-audit.mjs` 重复的 `WIRE_RESYNC_TRIPWIRE` / `closeGetStarted`；`:806-835` 测试培养工坊 `justify-end` 时靠往页面临时塞一个空 `<div>` 测算，而非测真实渲染的工坊面板；`tools/drivers/cdp-driver.mjs:123` 仅支持 5 个单键（发不出 `Alt+Shift+2` 快捷键）。
  5. **`explore-session.mjs:59-63` 盲按 `Escape`**：见到任何 `[role="dialog"]` 都发 `Escape`，可能误关正常打开的设置或确认弹窗；且没有挂载 RPC 请求报错（HTTP 200 `{ error }`）与 WS 断连监听，也未暴露独立 CLI 入口。

#### 隐患 ⑥：运行态观测与装配门禁的最后一公里未打通
- **事实**：
  1. `probes/analyze/diagnose-probe.mjs --live`（`tools/drivers/dev-process.mjs:523-645`）明明已经交换了 auth cookie，却**未请求 `pluginInventory/list`** 与 `ctx.inspector` 状态。
  2. `tools/dev/window.mjs` 启动自检只查 `agentPresets/list` 与 Hero 页，未查 `pluginInventory/list`；也缺少 `--debug` 快捷开关（需用户手输 `--patch tools/dev/overlays/debug.overlay.yml`）。
  3. `checks/lanes/client-load.entry.mjs:71-91` 只检查 `'Failed to load plugins'` 字面量、`'failed to apply loader entry'` 报错与品牌文字，**不拦截 `web boot: warning`**、不拦一般 `console.error`/`pageerror`/`HTTP>=400`、不查 `pluginInventory/list`、不扫 `company-host.log`，且依赖可变 dev home。
  4. `tools/dev/dev-tab-diag/client.js` 不拦截 `console.error`/`console.warn`（漏记 `web boot: warning` 与连接断连/gap repair）、不拦截 HTTP 200 JSON-RPC 错误或 WS 关闭，`currentSessionId()`（`:22-32`）仅解析 URL 路径/参数在 SPA 下常为空；`index.js` 未摘要 `ctx.loader.entries()` 阶段。

#### 隐患 ⑦：一轮原已识别的多项核心底座仍处于未落地状态
- **事实**：
  - Built-Bundle `./client` jsdom 装配层（明确留在一轮 Note `notes/implemented/testing/2026-12-07-dsh-022-native-testing-and-observability-harvest.md:38`「显式未覆盖缺口」）；
  - 冷启动/切会话 `/api/*` RPC 调用次数预算与 `pinBrowserClock`；
  - `oxlint` `typeAware: true`（`.oxlintrc.json:4` 仍为注释，`pnpm lint` 仍只扫 `packages/company-pack/src tests`，不含 `tools/`、`checks/`、`probes/` 的 `.mjs`）；
  - `vitest.config.ts:83` 仍仅配置 `['text']`，缺 `coverage-uncovered-locations` 与 worker 崩溃归因；
  - `publint` 未安装/未接 `release:verify`；
  - `checks/lanes/replay.e2e.mjs` 仍只测 5 个单会话场景，0 次启用 `pinsChildToolSchemas` / `pinsChildSystemPrompts` / `expectedPromptChanges`；
  - CSS 静态守卫缺失：实测 `packages/company-pack/src/client/ui/styles.ts` 目前存在 **15 条裸 `:hover` 规则**（`:153,382,566,660,819,836,888,921,1234,1293,1868,1885,2162,2484,2635,2927`）且 **0 块 `@media (hover: hover)`**；`tests/client/ui/client-css.spec.ts` 仅点名禁了 2 个 `:root[data-wk-role]` 选择器和 1 个 `.wk-hq-rule-verify-form > input`，未成通用家族守卫。

#### 隐患 ⑧：存量 `778` 处测试类型逃逸 & `R5` 扫描面偏窄
- **事实**：`checks/lib/static-audit-baselines.json` 中测试类型逃逸基线仍高达 **`testAsNever = 592` + `testAsUnknownAs = 186` = 778 处**，且 `checks/lib/company-static-audit.mjs` 的逃逸棘轮按文件计数而非语法指纹；`R5:no-fake-cordis-ctx`（`:1119`）仅扫描 `tests/host/index/`，忽略了 `tests/client/` 与其余 `tests/host/**`。

---

## 2. 一轮之后仍逃逸的 33 张 DSH 0.2.2 缺陷深度解剖（`BUG-597..629`）

### 2.1 六个「铁证级」现场：为什么已有底座与一轮补强仍抓不住它们？

1. **证据就在自己种的盘里却没看（`BUG-616` P0）**：一轮 B 批 `tools/drivers/seed-session.mjs:213` 已经把真实 DSH 0.2.2 激活文案 `'started subagent vp-eng'` 种进了 `deliveredBlocked` 会话，且 `ui-scene --seeded` 也点开了该会话（`:690-724`），但只查了 `turnTailCompact`、`huddleRibbon` 和对比度，**压根没断言对话流里渲染出来的 `DelegationCard` `[data-state]` 和中文文案**——结果把异步启动误判成绿色「已交稿」的 P0 在眼皮底下漏出。
2. **只挂局部 3–5 个插件子集，看不到全量同级插件冲突（`BUG-610` P0 & `BUG-612`）**：`tests/client/company-client-lifecycle-and-surface.spec.ts` 用 `FULL_COMPANY_ROSTER.closure(['dsh-company-pack'])` 只启动传递依赖，**不包含 `ui-brand-official` 和 `ui-layout`**；同时 `ui-scene`/`client-load` 只跑 `local` 构建档而非 `DSH_CLIENT_BUILD_PROFILE=official`，结果 `ui-brand-official` 碰撞崩 `SlotCore` 与泄露 `canvas[data-home-whale]`（`BUG-610` P0）、`ui-layout` `<DocumentTitle>` 异步覆盖角色前缀标题（`BUG-612`）全部逃过回归（甚至修复后的回归测试 `:650-759` 仍只能退回手工 `new Context()` 假装挂载）。
3. **只查水平溢出、甚至旧测试反向锁定错规则（`BUG-611` P0 & `BUG-613`）**：`browser-audit.mjs` 没有「可滚动容器 `scrollHeight > clientHeight` 时 `scrollTop` 必须真实可增」探针，放过了 DSH 0.2.2 `.tabBody { overflow: hidden }` 把右侧栏 Dossier/Role/Guide 彻底锁死在 `scrollTop === 0` 的 P0 缺陷（`BUG-611`）；而 `tests/client/ui/client-css.spec.ts:418` 和 `cdp-probe.mjs:806` 甚至**显式断言**工坊对话区必须用 `justify-content: flex-end`，只在空会话验输入框贴底，彻底遮蔽了多轮对话上方消息被裁进负 Y 且滚不到顶的 `BUG-613`。
4. **「修 1 漏 N」兄弟消费者持续漂移（7/33 卡：`BUG-598/600/601/602/621/622/623`）**：一轮 `delegation-invariants.spec.ts` 只钉了 `buildDelegationTree`、`reconcilePulseDelegations`、`mergeExecutiveSeats` 这 3 个函数，结果同一个「冷 `byId` vs 活 `projectionsBySession`」「继承 `agentPreset: 'ceo'`」「1 跳 `parentId`」「普通 `fork` 误当子代理」「子代理当 `mainView` 缺 `leadOf` 锚点」问题，在 `contextual-actions`、`huddle-ribbon`、`CuratedPresetHeaderLabel`、`company-hq.tsx`、`presence.ts:synthesizeTeamViewFromCatalog`、`DeliverablesTab`、`LedgerTab`、`AttentionTab` 等兄弟读取方连续 3 轮复发。
5. **交互入口、快捷键、模态/输入法与多视口矩阵空白（`BUG-605/606/614/615/618/620/629`）**：没有真实测试在 `standard` 会话按 `Alt+Shift+1/2/3` 或点原生 `+` 指南，没测指针点击已置顶行后移开鼠标的 `:focus-within` 残影（`BUG-614`），没测 `display: none` 隐藏工坊行在键盘树与归档回落里的死锁（`BUG-620`），没测短屏 `1024×500` / 窄桌面 `540px` / `390px` EN 表单 / 打开中的弹窗与中文输入法 `isComposing` Enter（`BUG-615/629`）。
6. **宽松测试替身掩盖 0.2.2 真实生命周期 + 协议字符串缺少对抗往返（`BUG-603/604/619/624/625/626/627/628/629`）**：`company-hq.spec.ts` 用的假 `ClientSessionReference` 既不在同步 `release()` 后访问 `.binding` 时抛错，也不返回 `openState: 'error'` 的 `ready`（`BUG-619`）；单轮静态用例测不出 `BoardDecisionCard` 切会话丢草稿/挂焦点冻计时器（`BUG-604/625`）、`MotionDossierTab` 自取消循环（`BUG-627`）或错位 `loadSeq`（`BUG-624`）；`signoff` 与中文回执正则只喂干净样本，从未用对抗字符（括号/冒号/全角 `（`/超 24 行策略/`productized` 枚举）做往返fuzz（`BUG-626/628/629`）。

### 2.2 33 张缺陷（`BUG-597..629`）MECE 盲区家族分布

| 盲区家族 | 总数（Wave A / Wave B） | 精确 BUG 清单（**粗体 = P0**） | 核心失明机制 |
|---|---:|---|---|
| **F1. 上游 DSH 0.2.2 壳/线协议/生命周期漂移与同级插件未联装** | **8**（3 / 5） | **`BUG-597`**, `BUG-599`, `BUG-607`, **`BUG-610`**, `BUG-612`, **`BUG-616`**, `BUG-617`, `BUG-619` | 局部子集装配漏同级插件；`local` 档替代 `official` 档；模拟 `darwin` 拖窗空白；假桩宽容 0.2.2 `ClientSessionReference`；已种入 0.2.2 工具事件却不查渲染结果卡片。**4 张 P0 占 3 张。** |
| **F2. 兄弟消费者漂移与血缘/投影收敛不完整（「修 1 漏 N」）** | **7**（4 / 3） | `BUG-598`, `BUG-600`, `BUG-601`, `BUG-602`, `BUG-621`, `BUG-622`, `BUG-623` | 不变量只守少数核心函数，3–7 个兄弟组件各自拼接「冷/活投影」「`agentPreset` 回退」「1 跳 `parentId`」「普通 fork vs subagent」「subagent 当主视图时的 `leadOf`」。 |
| **F3. 真浏览器几何、纵向滚动死锁、短/窄/模态与输入法/指针模态** | **5**（1 / 4） | `BUG-609`, **`BUG-611`**, `BUG-613`, `BUG-614`, `BUG-615` | 只有水平溢出 + 浅色可见对比度；无 `scrollTop` 真实滚动探针、无多消息上滑可达性、无 pointer/keyboard 模态互检、无 `1024×500`/`540px`/打开弹窗/`> input` 包装检查。**第 4 张 P0 在此。** |
| **F4. 旁路入口、键盘树/快捷键/浮窗与 `standard`/工坊隔离** | **4**（2 / 2） | `BUG-605`, `BUG-606`, `BUG-618`, `BUG-620` | 静态检查 `standard` 无标记，从未真按 `Alt+Shift+1/2/3`、点原生 `+` 指南、按 `Tab`/方向键走过 `display: none` 行、点工作区行内 `+` 或操作 DockKit 浮窗 `replaceTab`。 |
| **F5. 多步有状态流、异步竞态、草稿/焦点/计时器与 `keepMounted` 刷新** | **5**（2 / 3） | `BUG-603`, `BUG-604`, `BUG-624`, `BUG-625`, `BUG-627` | 单次挂载即断言，漏掉切会话/重载保草稿、冷组件异步挂载重试（`switched===false`）、`holdFocus()` 冻计时器、乱序 `loadSeq`、self-abort 循环与 `bindCommands({ refresh })`。 |
| **F6. 枚举/双语穷尽、字符串对抗往返解析、IME 与诚实边界** | **4**（1 / 3） | `BUG-608`, `BUG-626`, `BUG-628`, `BUG-629` | 干净测试输入掩盖括号/冒号/全角 `（` 往返失真；缺 Host 枚举→Client 标签穷尽对拍；缺 `>24` 行但 `<500` 行截断语义区分；缺输入法 `isComposing` 守卫与 `en` 报错路径测试。 |
| **合计** | **33**（13 / 20） | **4 P0 + 29 P1** | **F1 + F2 + F3 占 20/33 卡（60.6%）且包揽 4/4 P0** |

### 2.3 `BUG-597..629` 逐卡解剖总表

| 卡号（级别/波） | 家族 | 一句话症状与根因 | 发现途径 | 现有体系 + 一轮为何仍漏掉 |
|---|---|---|---|---|
| **BUG-597** (P0/A) | F1 | `attention-observers` 挂 `remote.$on` 晚于上游 FIFO 瀑布被短路，跨工作区待办角标全灭 | 0.2.2 源码审计 | 此前只用孤立 mock 测 `$on`，未按真实装配顺序挂载（后在 `c9d4b322` 补了 `WATERFALL_COEXIST_ROSTER`） |
| **BUG-598** (P1/A) | F2 | `HuddleRibbon` 在 `delivered` 阶段隐藏阻塞条；4 处读取方漏读实时 `projectionsBySession` | 真浏览器探索 | `37d2f530` 无已交付后遇阻场景，不变量测试无活/冷双源冲突输入（后在 `c9d4b322` 补了场景） |
| **BUG-599** (P1/A) | F1 | `CompanyTurnTailCard` 漏读 0.2.2 `turn.data.get('deliverables')`，导致里程碑卡与原生卡叠罗汉 | 真浏览器探索 | 单测 mock 的 `turn` 不带 `deliverables`；`37d2f530` 未种入 `deliverables/presented` |
| **BUG-600** (P1/A) | F2 | 4 处兄弟读取方（操作栏/横幅/顶栏/HQ 状态映射）仍优先读继承 `ceo`，且 HQ 漏跨区 `cwd:undefined` | 真浏览器 + 审计 | 一轮只验了 `buildDelegationTree`，未覆盖兄弟消费方；`ui-scene` 未进子会话点「记成规矩」 |
| **BUG-601** (P1/A) | F2 | `createLeadLookup` 只跳 1 跳断掉 depth-2 孙代理；HQ 给工坊传原始而非展开的 `archivedSet` | 源码审计 | `37d2f530` 种子与适配单测均止于 depth-1，HQ 单测未查工坊收到的 `archivedSet` |
| **BUG-602** (P1/A) | F2 | `openMemberAside` / `DagTab` / `PresenceTab` 仍把 `external` 与 `one-shot` 强转成 `continuable` 裂屏 | 源码审计 | 不变量单测只保了 `mergeExecutiveSeats`，未约束其余 3 个跳转调用方 |
| **BUG-603** (P1/A) | F5 | `prefillPromptToMain` 在 `switched===false` 跳过异步重试；与 `relayMentionToMain` 同用 50ms 盲等且缺取消 | 审计 + 交互分析 | 面板单测给的是同步 `composerFor` 假件，从不测异步延迟挂载或 HQ→Lead 同 ID 跳转 |
| **BUG-604** (P1/A) | F5 | `BoardDecisionCard` 草稿仅放组件 `useState`，切会话/进 HQ/刷新即清空（未对齐 0.2.2 持久化） | 审计 + 交互分析 | 卡片单测只测单次挂载提交，从未测卸载→相同 `matched.key` 重挂载恢复 |
| **BUG-605** (P1/A) | F4 | `standard` 会话点原生指南 `+` 仍出现公司页签条目，且切回不调用 `close()` 遗留僵尸页签 | 源码审计 | `ui-scene --seeded` 只查 `[data-company-guide]` 不存在，从未点击原生 `+` 与重复切换 |
| **BUG-606** (P1/A) | F4 | 工作区行内 `+` 拦截冒泡后丢回焦；侧栏树 `tabIndex=0` 滞留在第 0 行而非跟踪 `aria-selected` | 真浏览器探索 | 焦点回归单测只点顶栏 `+`；浏览器端从未用 `Tab` 键入侧栏树或点工作区行内 `+` |
| **BUG-607** (P1/A) | F1 | `CompanyHqPage` 顶栏漏加 0.2.2 macOS 桌面 `data-window-drag`，折叠侧栏时窗口无法拖动 | 源码审计 | 无人模拟 `data-platform="darwin"` 或检查主视图区域拖窗属性 |
| **BUG-608** (P1/A) | F6 | 出厂中文样例 `company.md`（`sample: true`）在 `en` 与 0.2.2 新增 6 语种界面直出中文品牌 | 真浏览器探索 | `ui-scene --lang en` 原本不配 `--seeded` 旧版样例底牌（后在 `c9d4b322` 补上） |
| **BUG-609** (P1/A) | F3 | 浅色下紧凑 `MarkdownText` 与 18 处样式用了 `--dsw-alias-label-tertiary`（3.71:1 < AA 4.5:1） | 真浏览器探索 | `37d2f530` 仅白名单抽查组件（后在 `c9d4b322` 收敛至 `browser-audit.mjs` 泛化扫） |
| **BUG-610** (P0/B) | F1 | 漏禁用 `ui-brand-official` 且未设 `priority:-1`：`official` 构建必崩 `SlotCore`，所有环境漏 `PixelWhale` | 真浏览器(`explore`) + 审计 | **穿破两轮**：客户测试从不挂 `WEB_PROFILE_BUNDLES` 或模拟 `official` 档；浏览器不检 `canvas[data-home-whale]` |
| **BUG-611** (P0/B) | F3 | 0.2.2 右栏 `.tabBody { overflow: hidden }` 把 Dossier/Role/Guide 纵向滚动彻底锁死在 `scrollTop===0` | 真浏览器(`explore2`) | **穿破两轮**：`browser-audit.mjs` 只算水平溢出，从未对可滚动区域验证 `scrollTop` 可变与短屏可滚 |
| **BUG-612** (P1/B) | F1 | 0.2.2 `ui-layout` `<DocumentTitle>` 异步覆写 `【CEO】` 标题；卸载时残留 `dataset.wkRole` | 真浏览器(`explore2`) + 审计 | **穿破两轮**：`ui-scene` 只查刚启动那一下，不查切会话/HQ 往返；单测未合装 `ui-layout` |
| **BUG-613** (P1/B) | F3 | `.wk-hq-cultivation-chat` 用 `justify-content: flex-end`，多轮对话顶部消息被裁进不可滚动负 Y | 源码审计 | **被旧测试反向护航**：`client-css.spec.ts:418` 与 `cdp-probe` 只测空会话输入框贴底，反而强制锁死 `flex-end` |
| **BUG-614** (P1/B) | F3 | `styles.ts:2116` 无模态守卫的 `:focus-within` 使鼠标点击置顶行后永远叠显 `.rowActions` 与双图标 | 真浏览器(`explore`) + 审计 | **穿破两轮**：树键盘单测只测键盘模式，无「鼠标点行→移开→指针态互斥」浏览器探针 |
| **BUG-615** (P1/B) | F3 | 4 处 `ui-primitives` 几何错配：`1024×500` 弹窗裁切、`390px` EN 签核换行、`<Input>` 包裹导致 `> input` 失效、`540px` 预设压扁 | 审计 + 真浏览器验证 | **穿破两轮**：`ui-scene` 只测普通聊天 `390×844`，不测 `1024×500` / `540px` / 开弹窗 / EN 表单 / `> input` |
| **BUG-616** (P0/B) | F1 | `DelegationCard` 把 0.2.2 异步激活（`'started subagent vp-eng'`）标成绿钩「已交稿」且露英文原串 | 真浏览器(`explore`) | **铁证**：`seed-session.mjs:213` 已种入该字符串且 `--seeded` 打开过它，但未断言工具卡 `[data-state]` |
| **BUG-617** (P1/B) | F1 | `TeamToolCard` 在 `standard` 越界映射 `lead → CEO`，把 `wait_agent` 超时 JSON 错标成完成并裸吐 JSON | 真浏览器 + 审计 | **穿破两轮**：种子与单测均无 `standard` 内 team 调用及 0.2.2 `{"timedOut":true}` 载荷 |
| **BUG-618** (P1/B) | F4 | `Alt+Shift+1/2/3` 穿透 `standard`/工坊；浮窗开最近成品误关面板而非 `replaceTab`；`guide.select` 在冷态劫持 `standard` | 真浏览器(`explore`) + 审计 | **穿破两轮**：未在 `standard` 态按快捷键、未测浮窗替换逻辑、未测 `mounted===undefined` 边界 |
| **BUG-619** (P1/B) | F1 | `HqCultivationWorkshop` 踩中 0.2.2 `ClientSessionReference` 同步 `release()` 后读 `.binding` 抛异常与 `openState:'error'` 漏接，且取消造匿名废会话 | 对比 `vendor/dsh` 审计 | **穿破两轮**：HQ 单测使用宽容 mock `SessionReference`（不抛错/不返回 error），未测取消路径 |
| **BUG-620** (P1/B) | F4 | CSS `display: none` 隐藏工坊行卡死侧栏平铺模式方向键导航，并被归档回落选作自动打开目标 | 源码审计 | **穿破两轮**：键盘单测只设 `hidden` 属性未算样式 `display:none`，归档回落夹具不含隐藏工坊行 |
| **BUG-621** (P1/B) | F2 | 4 处血缘读取方把普通历史分叉（`parentId` 在但 `origin !== 'subagent'`）当子代理致报错；未知 mode 强转 `continuable` | 对比 `vendor/dsh` 审计 | **穿破两轮**：种子、矩阵与属性测试全都没有「普通分叉」或 `mode: null` 样本 |
| **BUG-622** (P1/B) | F2 | 当 `mainView` 本身是子代理（`cwd===undefined`）时，7 处组件误拿子代理 ID 当 Lead 或漏 `leadOf`，在双工作区下跳错盘/停摆 | 源码审计 | **穿破两轮**：从无「双工作区 + 子代理处于 `mainView`」组合用例，直聊测试也只传根会话 ID |
| **BUG-623** (P1/B) | F2 | `presence.ts:synthesizeTeamViewFromCatalog` 仍让继承 `ceo` 覆写目录真实角色且漏活投影（`BUG-584/600` 第三次复发） | 源码审计 | **穿破两轮**：不变量单测未覆盖 `synthesizeTeamViewFromCatalog`，`presence` 单测漏组合条件 |
| **BUG-624** (P1/B) | F5 | `subagentHistoryTargets` 1 跳漏 depth-2；`AttentionTab` 切盘残留前盘 `boundaries` 横幅；与 `useWorkspaceText` 同缺 `loadSeq` | 源码审计 | **穿破两轮**：attention 历史单测止于 depth-1，竞态测试未测横幅切盘清零或可见性+定时器重叠 |
| **BUG-625** (P1/B) | F5 | `BoardDecisionCard` 挂载即抢 `holdFocus()` 冻结 120s 计时器；瀑布提交未结束就早删草稿；RPC 期间未锁 `hide` | 对比 `vendor/dsh` 审计 | **穿破两轮**：单测仅测 `BUG-604` 草稿存留，未断言焦点锁、瀑布 `continued` 竞态或 `dismissal` |
| **BUG-626** (P1/B) | F6 | `parseSignoffReason` 把无 detail 单行尾部括号切进折叠详情（藏起毛利数值）且被正文中英文冒号误切 | 源码审计 | **穿破两轮**：签核与变异测试全用无括号无冒号的干净字符串，缺对抗往返属性测试 |
| **BUG-627** (P1/B) | F5 | `MotionDossierTab` 无 `finalPath` 有草稿时空白；`draftCache` 入 deps 致失败 `ceo.md` 自取消循环；`keepMounted` 漏注册 `refresh` | 真浏览器(`explore2`) + 审计 | **穿破两轮**：`ui-scene` 只种已定稿成品不种纯草稿动议；无 `AbortController` 并发与刷新命令单测 |
| **BUG-628** (P1/B) | F6 | 策略卡裸露宿主枚举 `'productized'`；HQ 错把 24 行策略上限报成「前 500 行」；`CompanyToast` 缺 `seq` 致旧定时器杀新提示 | 真浏览器(`explore`) + 审计 | **穿破两轮**：无 Host 策略选项↔Client 标签穷尽对拍；无 >24 行策略夹具；无并发双 Toast 计时测试 |
| **BUG-629** (P1/B) | F6 | 培养 3 层连环：中文回执正则 `\S+` 吞全角 `（` 丢高亮；驳回框缺 IME `isComposing`；`en` 下 2 处宿主报错直出中文 | 源码审计 | **穿破两轮**：回执提取未与真实中文回执做往返对拍；无 AST 检查 `isComposing`；`en` 宿主错路未测 |

---

## 3. 历史 0.2.1 与早 0.2.2 端到端逃逸盘点（`BUG-001..580`）

### 3.1 历史全库基线与反复印证的一条规律

- **盘上存量事实**：`_backlog/_archive/fixed_bugs/` 中 `BUG-001..580` 共 **579 张已归档缺陷卡**（**8 张 P0**、**207 张 P1**、**364 张 P2**）。
- **8 张历史 P0 全部落点**：`BUG-384`（HQ 工坊无限建会话死循环）、`BUG-392`（签核输入框 Enter 误触与状态错）、`BUG-393`（HQ 右栏裸露英文报错与工坊卡死）、`BUG-432`（`pendingQuestions` 错读不存在的 `tool/result.data.callId` 与影子事件）、`BUG-523`（热切 `agentPresets.select` 冻死合规守卫与工具饮食）、`BUG-527`（`working_directory` 内置 `cd` 绕过写入围栏）、`BUG-559`（`.wk-hub-bar` 折叠到 14–18px 遮挡点击区）、`BUG-576`（早期 0.2.2 升级 Cordis 4.1 `async apply()` `fiber.inertia` 误判破坏 `storageDomain` 台账——靠真安装车道 `install-lifecycle.entry.mjs` 才抓出）。
- **三轮历史复盘的实证结论**：
  - `bug-prevention-and-discovery`（`BUG-283..332`，49 卡）：6 轮 E2E 验收抓出的缺陷中 **87.8%（43/49）** 最终可在无密钥 `vitest` 中复现；
  - `post-ux-bug-leakage-anatomy`（`BUG-400..543`，144 卡）：**97.9%（141/144）** 最终可在无密钥 `vitest` 中复现，但同期 30 天/14 天逃逸率仍停在 **51.16 → 51.58 bugs/100 commits**；
  - `ui-ux-change-regression-prevention`（`BUG-544..574`，31 卡）：即使每个历史 `BUG-xxx` 都配有命名守卫（100% 覆盖），Client UI 仍占逃逸 **54.9%**。
- **推论**：历史上真正靠 E2E / 探索抓出来的绝大多数 bug，**并不是「必须依赖大模型智商才能复现」**，而是因为只有真浏览器或真挂载运行，才会同时捅破单元测试里的三大假象——① 宽松的 DSH 契约替身、② 空壳单工作区单一世界、③ 未经过真实 CSS 级联与全插件同台竞争的组件快照。

### 3.2 历史 E2E 捕获的十大缺陷家族现状分流表

*(以下统计按卡片标题 + `## 症状` + `## 根因` 在 `BUG-001..580` 579 张卡中按主题归类，部分跨层缺陷可跨族出现；结合已归档三轮研究定量结论互校。)*

| # | 历史 E2E 捕获家族 | 规模与代表卡（0.2.1–早 0.2.2） | 今天防线现状：已收口 vs 仍脆弱/漏网 | DSH 0.2.2 原生机制如何大幅简化或硬化 |
|---|---|---|---|---|
| **1** | **真浏览器视觉、CSS 级联、对比度、窄/短视口、滚动与键盘焦点** | **~115 卡**（4 P0: `392, 393, 559, 384`；70 P1）<br>代表：`BUG-023, 386, 387, 395, 396, 402, 403, 412, 440, 488, 545, 550, 556, 559(P0), 560, 569..572` | **仍在持续漏网**（二轮再出 `BUG-606, 609, 611(P0), 613..615`）。泛化对比度已收口，但纵向滚动死锁、`flex-end` 顶裁、`1024×500`/`540px` 窄桌面、指针/键盘双模态、键盘导航与 `--seeded` 缺席 CI 仍是主要失血点 | `vendor/dsh` `support.ts`（`collectWindowSurface` 5 点 `elementFromPoint`、`pinBrowserClock`、`expectTooltipOnTop`）、内建 CSS 负控注入（`withPageStyle`）、`sidebar-alignment`/`plugin-market-toolbar` 多宽几何与过渡停表、`hover-input` 触屏/键盘模态矩阵、`ui-theme/tests/` CSS 静态扫描族 |
| **2** | **上游 DSH 运行时 / DTO / Cordis / FiberState / Slot 契约失真（「影子替身幻觉」）** | **~36–103 卡**（3 P0: `432, 523, 576`；21+ P1）<br>代表：`BUG-074, 146, 293, 417, 423, 432(P0), 473, 483, 500, 515, 523(P0), 524, 526, 533, 540, 548, 576(P0)` | **部分收口但 P0 仍在漏**（二轮再出 `BUG-597(P0), 599, 610(P0), 612, 616(P0), 617, 619`）。`SlotRenderer`、`ResourceRegistry`、`dsh-tool-testkit` 与 `WATERFALL_COEXIST_ROSTER` 堵住局部，但缺全量 `WEB_PROFILE_BUNDLES` 装配、`official` 档、真实打包 `./client` 检验与严格 `ClientSessionReference` 桩，且仍存 **778 处测试类型逃逸** | `assembled-boot.ts` 构建产物 jsdom 装配 + `TestClient.reload()` + `allowInactiveEntries: false` + `bundleRoster(WEB_PROFILE_BUNDLES)`、`captureStartupComposition` 隔离诊断、`oxlint` `typeAware`（`no-deprecated`/`no-floating-promises`）、`verify-cordis-config` 平面隔离、`HarnessError` |
| **3** | **正交多世界隔离：多工作区、`standard`、子代理/分叉/队友、归档与热切换** | **~144 卡**（3 P0: `384, 393, 523`；85 P1）<br>代表：`BUG-081, 090, 323, 394, 415, 416, 439, 444, 450, 465, 470, 489, 517, 523(P0), 535, 540, 547, 549, 555, 558, 563, 573` | **部分收口，边缘组合继续漏**（二轮再出 `BUG-598, 600..602, 605, 618, 620..624`）。现有 `world-matrix` 缺「双工作区 + 子代理作 `mainView`」「普通 `fork`」「depth-2」「`standard` 快捷键/工具卡/指南」，且 `StaticRemoteAccess` 零实际消费 | 扩充 `seed-session.mjs` 场景维度 + 真正消费 `StaticRemoteAccess` / `staticAccessPlugin` + `RemoteMock` 乱序/断流控制 + 跨兄弟消费者同源不变量矩阵 |
| **4** | **冷会话 / v3–v4 持久化 / 投影与实时-历史视图分歧** | **~64 卡**（2 P0: `393, 432`；31 P1）<br>代表：`BUG-019, 026, 030, 032, 230, 292, 299, 304, 312, 317, 325, 409, 423, 432(P0), 433..437, 456, 493, 524, 526, 554, 557` | **宿主与回放基本收口，前端双源仍易漂移**（二轮 `BUG-598, 623, 624`）。v4 Zstd + `JsonlSessionPersistence` + 5 场景回放 + `sessionStats` 对拍稳健；缺口在 `byId` 冷投影与 `projectionsBySession` 活投影优先级不一致、以及 `replay.e2e` 缺子会话 pin | 遵循 `dsh-session-projection/SKILL.md`（`cached` vs `sequenced` 唯一合并器）、`dsh-session-snapshot` `pinsChildToolSchemas`/`pinsChildSystemPrompts`、`ui-scene --seeded` 进 CI |
| **5** | **真实模型运行：多角色委派、Workflow、审批/签核 HITL 与工具边界** | **~94 卡**（4 P0: `392, 393, 432, 523`；42 P1）<br>代表：`BUG-001..003, 009, 010, 021, 022, 037..040, 045, 050..053, 072, 076..079, 425, 427, 496, 519, 520` | **无密钥契约强，但端到端活链路极脆且贵**。`preset.entry`、`behavior-eval`、`workflow-contract.e2e`、`delegation.entry` 已接住大多数静态与行为规则；但 `attention-e2e` / `human-loop-e2e` 长期因 UI 文案/按钮变化在无人带 Key 跑时反复自腐烂（`BUG-289, 538, 539, 580`），且流中途断连/`subagent_retry` 韧性无低成本演练 | `AssistantStreamAccumulator` + `ctx.emit('agent/assistant-stream')`（免模型驱动浏览器流式工具卡）、`dsh-llm-replay` `{{fromRequest:<regex>}}` + `hang.readyFile`、`dsh-llm-mock-server` 真连 `AgentLoop` 与无密钥浏览器 HITL/断流演练 |
| **6** | **并发会话、Writer Lease / 锁竞争、崩溃恢复与客户端异步竞态** | **~69 卡**（1 P0: `384`；23 P1）<br>代表：`BUG-033, 041, 044, 053, 101, 106, 115, 119, 124, 126, 254, 284, 384(P0), 400, 449, 482, 484, 533, 534, 574` | **宿主写锁稳，但客户端异步竞态频繁复发**（二轮 `BUG-603, 619, 624, 625, 627, 628`）。`company-root-process.e2e` 与租约单测守住了宿主写锁；客户端轮询乱序、自取消重取、`holdFocus` 与 Toast 竞态仍无系统拦截 | `startup-rpc-budget.e2e.ts`（`/api/*` 请求数上限直接抓死循环/重取风暴）、`TestSessions.initialOpen(signal)` 延迟与取消屏障、`RemoteMock` 乱序应答与 `mock.streams.fail`、`page.routeWebSocket('**/api/remote.mux')` |
| **7** | **安装生命周期、发布形态、`fresh-clone` CI 与 CLI 启动崩溃** | **~50 卡**（1 P0: `576`；6 P1）<br>代表：`BUG-087, 094, 213..228, 233..256, 263..284, 296, 576(P0), 577, 578` | **基本收口，剩 2 个轻量缺口**。`install-lifecycle`（现场抓出 `BUG-576` P0）、`channel-matrix`、`release.entry`、`pluginInventory/list` 与 `logs/startup-*.log` 覆盖了绝大部分历史安装启动雷。缺 `publint` 与 `client-load.entry` 接入 `pluginInventory/list` / `web boot: warning` | `publint`（兼容 classic-script `./client`）进 `release:verify`、`client-load.entry` 补 `pluginInventory/list` + `web boot: warning`、`assembled-boot` 秒级验证打包产物 |
| **8** | **物理文件系统安全：符号链接逃逸、`cd` 绕过与写围栏** | **~71 卡**（1 P0: `527`；28 P1）<br>代表：`BUG-031, 084, 102, 122, 127..137, 141..156, 467, 497, 507, 508, 527(P0), 528..530, 536` | **已全面收敛（高成功样本）**。收口到唯一物理路径锚点原语 + 工具变更注入守卫 + R5 禁直调 `fs` 后，在 `BUG-576..629` 连续 **0 复发** | 保持现行防线，用 `dsh-tool-testkit` 与 `provideWorkingDirectoryFixture` 稳固测试写法即可 |
| **9** | **有界截断谎言、静默吞错、宽松正则归一化与空态误报** | **~173 卡**（4 P0: `393, 432, 527, 576`；63 P1）<br>代表：`BUG-291, 294, 303..305, 310..314, 368..382, 420, 491..506, 568` | **主干收敛，字符串往返与语义混淆仍在边角漏出**（二轮 `BUG-626, 628, 629`）。R1/R4 与 `metaFieldOf` 效果显著；但双截断源混标与格式/解析器往返边界仍漏 | 零依赖对抗字符串往返属性检查（`parse(format(x)) === x`）+ `oxlint` `typeAware`（`switch-exhaustiveness-check`、`no-unnecessary-condition`）+ `HarnessError` |
| **10** | **双语 i18n 泄漏与 E2E/探针车道自身腐烂** | **i18n ~56 卡**（`BUG-080, 083, 287, 300, 308, 326, 397, 552, 579`）+ **车道腐烂 ~55 卡**（`BUG-007, 048, 184, 285..289, 406, 422..424, 531, 537..539, 580`） | **仍在漏**（二轮 `BUG-608, 617, 628, 629`；5 处外部 `zstd` 残留；`--seeded` 没进 CI）。带 Key 车道在 UI 改版后悄悄碎裂直到人工跑才炸 | `dsh-llm-mock-server` / `dsh-llm-replay` 让 HITL/审批浏览器车道实现免 Key CI 保活；`verify-client-ui-i18n` 双向扫描；`ui-scene --seeded` 进 `ci.yml` |
