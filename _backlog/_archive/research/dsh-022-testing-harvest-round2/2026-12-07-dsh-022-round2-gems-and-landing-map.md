---
topic: dsh-022-testing-harvest-round2
intent: 基于 vendor/dsh（dsh-v0.2.2-rc.5 @ 9c2670d3bc）真实源码与 0.2.1 到 0.2.2 变更差值，盘点一轮漏挖的 15 项原生高价值机制，并按少而精、极顺手、直击真逃逸严选二轮核心 7 件套与一轮 4 处收尾，输出按目录归属的落地蓝图与 33/33 反事实拦截矩阵。
---

# `vendor/dsh` 0.2.2 一轮遗漏深挖、二轮核心 7 件套与落点地图

> **研究边界**：严格遵守 `vendor/dsh/` 只读铁律，全部 API、符号、文件名与机制均经 `vendor/dsh`（钉位 `dsh-v0.2.2-rc.5` @ `9c2670d3bc`）真实源码及 `0.2.1-rc.5..dsh-v0.2.2-rc.5`（注：此为历史版本对拍区间）实测核验。本文只停留在 `_backlog/research/` 研究输出，后续是否立卡与落地由 Owner 裁决。

---

## 0. 二轮收割选型原则（Owner 视角）

二轮绝不把一轮没做的清单照单全收变成臃肿基建。我们只追求一个目标：**用最顺手、最贴合 DSH 0.2.2 原生骨架、最低维护成本的少量改动，穿透「局部子集装配幻觉」「只看横向不管纵向」「兄弟读取方漂移」「带 Key 车道自腐烂」四层屏障，正面对齐近两波逃逸与历史 E2E 痛点**：

1. **红线不变**：`vendor/dsh/` 零字节改动、零新增结构门禁名额（维持 72/72，能塞进现有 spec 或 static audit 绝不单立门禁）、零重型外部依赖（不强上 `fast-check` / OTel / Playwright `page.clock`）。
2. **顺手优先**：优先「在现有文件上接通已存在的原生能力」（例如 `vitest.config.ts`、`ui-scene.entry.mjs`、`tools/drivers/explore-session.mjs`、`tools/lib/probe/browser-audit.mjs`、`tools/dev/dev-tab-diag/`、`probes/analyze/diagnose-probe.mjs`），而不是另起十几个孤立慢脚本。
3. **带负控自证**：借鉴 DSH 0.2.2 浏览器端到端自带「临时破坏 CSS 证明断言真能红」与「双点位/正反命中探测」的做法，拒绝写不会变红的假防御。

---

## 1. `vendor/dsh`（`dsh-v0.2.2-rc.5`）一轮漏挖的 15 项原生机制

在核对一轮调研材料后，实测从 `vendor/dsh` 源码与 `0.2.1`→`0.2.2` 演进差值（参见 `vendor/dsh/docs/upgrade-guide/`）中挖出 **15 项一轮完全遗漏或只扫过标题、但极实用顺手的原生机制**：

| # | DSH 0.2.2 真实源码路径与关键符号 | 状态 & 与一轮差值 | 真实机制与为什么极顺手 |
|---|---|---|---|
| **1** | `vendor/dsh/packages/boot/app-boot/src/startup-diagnostics.ts`：`captureStartupComposition(ctx)` | 已有 · **一轮全漏** | 启动失败 teardown 前抓取受限清单（256 条，inactive 优先），并遍历 `ctx.reflect.store` 的 Symbol 键判定缺失服务的 `visibility: 'same-scope' \| 'other-scope'`——**一秒抓出 Cordis `isolate` 作用域遮蔽导致的静默 `pending` 挂死**。 |
| **2** | `vendor/dsh/packages/test-support/client-runtime/src/assembly/test-client.ts`（`TestClient.reload` / `unload` / `allowInactiveEntries`）+ `bundle-roster.ts`（`WEB_PROFILE_BUNDLES` / `bundleRoster`） | 0.2.2 强化 · **一轮浅尝** | 一轮只提到 `createClientTest`，完全漏掉：① `allowInactiveEntries` 默认为 `false`（强制校验全部 roster 条目激活，任何 `pending`/`failed` 即红）；② `TestClient.reload(name)` 跑生产 `tearDownEntryFiber` + `entry.refresh()` 做**真 jsdom HMR 测试**；③ `bundleRoster` 直接读真实 YAML patch 并对 `!!js` `disabled` 表达式求值。 |
| **3** | `vendor/dsh/apps/web/tests/composer-tab-geometry.e2e.ts`（`withPageStyle`）+ `vendor/dsh/apps/web/tests/plugin-market-toolbar.e2e.ts` | 0.2.2 新/强 · **一轮全漏** | **浏览器 E2E 内建负控范式**：在 Playwright 测试内部临时往页面注入破环布局的 CSS（如强制 `flex-wrap: nowrap` 或去掉 `scrollbar-gutter`），证明几何断言真会立刻失败后再还原；同时覆盖 `390/430/768/1280` 四宽度的 `contained`/`reachable`/`separated`/`!overflow`/`!pageOverflow`/`singleLine`/`focused` 六重不变量。 |
| **4** | `vendor/dsh/apps/web/tests/connection-recovery.e2e.ts` | 0.2.2 强化 · **一轮全漏** | 用 Playwright 原生 `page.routeWebSocket('**/api/remote.mux', ...)` 拦截真实复用 WebSocket，统计 `ready` 与 `session/follow` 基线帧，主动以 `1012` 双端连杀 3 次并验证零整页刷新、零根节点重挂载（`root.isConnected`）以及未发送草稿原封保留。 |
| **5** | `vendor/dsh/apps/web/tests/lifecycle-chrome.e2e.ts` + `hover-input.e2e.ts` + `client-plugin-live.e2e.ts` + `sessionless-header.e2e.ts` + `menu-position.e2e.ts` | 0.2.2 新/强 · **一轮全漏** | 实战级浏览器交互探针集合：① **真 CDP IME 组词**（`Input.imeSetComposition` / `Input.insertText`）；② `hasTouch: [false, true]` + `data-input-modality` 的 `observe(resting/dark/light/hover/focus/narrow/touch)` 完整状态矩阵；③ `addInitScript` 模拟 `win32`/`darwin`/`web` 桌面 `window.dshDesktop`；④ `Emulation.setPageScaleFactor` 缩放与临时 `<span>` 计算 CSS 变量颜色探针。 |
| **6** | `vendor/dsh/apps/web/tests/sidebar-alignment.e2e.ts` + `vendor/dsh/apps/web/tests/sidebar-right.e2e.ts` + `vendor/dsh/apps/web/tests/support.ts` | 0.2.2 新/强 · **一轮浅尝** | ① `collectWindowSurface(page, controlProbe)` 用 5 点 `document.elementFromPoint` 查控件是否被拖窗区/透明遮罩吞点击；② `measureRowActions` 用 8 点内命中 + 4 点外负命中查按钮热区越界；③ 监听 `transitionrun` 用 Web Animations API 暂停并按 `[0, 0.25, 0.5, 0.75, 1]` 进尺扫过渡帧；④ `TreeWalker`+`Range.getBoundingClientRect` 测图标与文字光学基线；⑤ `writeComposerDraft` 防止 Lexical 吞 `fill()`。 |
| **7** | `vendor/dsh/packages/client/ui-theme/tests/`（全部 11 个规范）+ `vendor/dsh/packages/client/ui-chat/tests/sticky-header-styles.client.spec.ts` | 0.2.2 强化 · **一轮仅提 3 个** | 一轮只引了 `hover-styles`/`color-tokens`/`elevation-styles`，漏掉完整家族：`app-region-styles.client.spec.ts`（登记全部 `data-window-drag` 行与高度）、`focus-ring-styles.client.spec.ts`（禁脱离模态抑制的自定义焦点框）、`focus-styles.client.spec.ts`（`focusWithoutRing` 行为）、`radius-styles.client.spec.ts`、`scrollbar-styles.client.spec.ts`、`client-styles.client.spec.ts`（8 张全局表加载序与 DPR `1..4` 发丝线）。 |
| **8** | `vendor/dsh/scripts/verify-client-route-resolution.ts` + `vendor/dsh/apps/web/tests/prefix-proxy.ts` | 已有 · **一轮全漏** | AST 静态门禁强制浏览器代码使用相对文档路径（`api/...` / `plugins/...`），封杀根绝对 `/api/*` 与基于 `location` 的路径拼接；配套最小 HTTP+WS 前缀剥离代理验证反向代理子路径挂载。 |
| **9** | `vendor/dsh/scripts/verify-cordis-config.ts`（`validatePresetPlaneSeparation()` & `validateClientHalvesDeclared()`） | 0.2.2 强化 · **一轮仅提 `!!js`** | 一轮只看到它查 `!!js` 字段，漏掉它最狠的两招：**禁止任何 Agent Preset 重复声明宿主层已激活的插件行**（防双挂载与 `isolate` 遮蔽），以及 **逐包校验 `exports['./client']` 与 `dsh.client` 清单双向一致**。 |
| **10** | `vendor/dsh/packages/test-support/llm-replay/src/index.ts` | 0.2.2 强化 · **一轮全漏** | 解决真实回放脆性的四件套：`{{fromRequest:<regex>}}` 动态回显运行时生成的随机 ID（goal/task/signoff ID）、`{ patches: [{ at, entry }] }` 手术式局部覆盖、`hang.readyFile` 确定性流中取消同步屏障、`paceMs` 流式节拍与 `ReplayHandle.assertConsumed()` 未耗尽报错。 |
| **11** | `vendor/dsh/apps/web/tests/subagent-summary.e2e.ts` + `vendor/dsh/packages/test-support/session-snapshot/src/harness.ts` | 0.2.2 新增 · **一轮全漏** | **零密钥实时流式浏览器测试法**：直接用 `AssistantStreamAccumulator` + `scaffold.ctx.emit('agent/assistant-stream', ...)` 分片推送半截 JSON 参数到活体 Chromium，测试工具卡从 `preparing` → 展开 → 落盘 → `reload` 全过程，**零 LLM 调用、零录制文件**；另 0.2.2 新增 `REPLAY_CREDENTIAL_ENV` 防止无 Key 回放丢掉 `web_search`。 |
| **12** | `vendor/dsh/apps/web/tests/navigation-panes.e2e.ts` + `vendor/dsh/apps/web/tests/support.ts` | 0.2.2 强化 · **一轮漏关键细节** | ① ErrorBoundary 兜住的 Slot 崩溃不会冒泡 `pageerror`，必须像它一样单独拦截 `console.error` 中的 `/slot entry crashed/i`；② `support.ts` 血泪注释揭露 **Playwright `page.clock` 配 `pinHostClock()` 会因负延迟截断为 32 位正整数导致页面定时器冻死数周**，因此必须用不干扰原生调度的 `Proxy(Date)` 版 `pinBrowserClock`。 |
| **13** | `vendor/dsh/packages/util/error/src/index.ts`（`HarnessError`）+ `vendor/dsh/.agents/skills/dsh-error-handling/references/error-codes.md` + `vendor/dsh/docs/ui-design-review-cases.zh.md` + `vendor/dsh/.agents/skills/cordis-styling-nitpicking/SKILL.md` | 0.2.2 新增 · **一轮全漏** | ① 0.2.2 新增 `HarnessError` 与封闭 `UPPER_SNAKE_CASE` 错误码契约，确保守卫拒绝把 `{ name, code }` 持久化进 `tool/result` `error.info`；② 445 行视觉关系审查 18 案例手册；③ Cordis `fiber` 兄弟并发清理竞态（`ctx.effect(function* () { yield res; yield provide })` 逆序清理范式）。 |
| **14** | `vendor/dsh/scripts/coverage-canonical-locations.ts` + `coverage-file-times.ts` + `attribute-chunk-bytes.mjs` + `verify-plugin-record-callers.ts` + `verify-optional-dependency-imports.ts` | 0.2.2 新/强 · **一轮全漏** | ① `coverage-canonical-locations.ts` 修复 `ast-v8-to-istanbul` 输出 `column: Infinity` 合并覆盖率时制造的幽灵未覆盖红灯；② `attribute-chunk-bytes.mjs` 零依赖解析 sourcemap 归因浏览器包体积暴涨；③ 另两组 AST/Program 门禁防漏声明 `PluginRecordMap` 与静态实值导入可选依赖。 |
| **15** | `vendor/dsh/apps/cli/src/args.ts` + `vendor/dsh/packages/experimental/inspector/src/host/plugin.ts` + `vendor/dsh/packages/session/session-persistence-jsonl/src/migration-verifier.ts` + `vendor/dsh/packages/test-support/client-runtime/src/sessions.ts` | 0.2.2 强化 · **一轮全漏** | ① CLI 新增 `dsh plugin allow-version/revoke-version/version-exemptions` 豁免命令；② `web-app` 支持隐藏 `--inspect` 启动自动拉起 Host DevTools；③ `migration-verifier.ts` 用 Worker 信号量做只读日志迁移复核；④ `TestSessions` 新增 `initialOpen(signal)` 异步屏障专门复现打开中取消与 `openState: 'error'`。 |

---

## 2. 二轮严选：「极顺手、最解渴的核心 7 件套」

> 按「直接消灭两波 33 张逃逸（含 4/4 P0）+ 替掉历史最脆 E2E + 提升日常开发调试顺滑度」收敛出 **7 件高杠杆组件**，件件可在不改 `vendor/dsh/` 前提下直接落入本仓现有目录。

### 件 ①：全量 `WEB_PROFILE_BUNDLES`（含 `official` 档）+ Built-Bundle `./client` jsdom 装配 + `TestClient.reload()` HMR
- **DSH 0.2.2 原生原型**：`vendor/dsh/apps/web/tests/assembled-boot.ts`、`assembled-remote.ts`、`vendor/dsh/packages/test-support/client-runtime/src/assembly/{test-client.ts,bundle-roster.ts}`、`vendor/dsh/packages/client/ui-layout/tests/document-title.client.spec.tsx`。
- **为什么特别好用通畅**：
  - 现在 `tests/client/` 只挂载 3–5 个手挑插件的最小闭包，既测不到 `tsdown` 打包后的真实 classic-script `./client` 产物（如 externals 漏配、CSS 注入、全局符号撞车），也永远看不到旁边的 `ui-brand-official` 和 `ui-layout`（`<DocumentTitle>`）。
  - 照搬 `assembled-boot.ts` 在 jsdom 里 ~1–2 秒加载真实构建后的 `./client` 产物并配齐 `WEB_PROFILE_BUNDLES`（含模拟 `official` 档与 `dev-tab-diag` 叠加场景），再配上 `TestClient.reload('dsh-company-pack')` 真走一遍 `tearDownEntryFiber` + `entry.refresh()`，比起完整 Chromium + Host 快 15–20 倍，而且**一轮漏掉的同级插件崩溃和标题/品牌冲突直接在秒级 Vitest 爆红**。
- **专杀逃逸**：`BUG-610`（P0，`ui-brand-official` 碰撞与 `PixelWhale` 泄露）、`BUG-612`（`ui-layout` `<DocumentTitle>` 异步覆写 + 与 `dev-tab-diag` 标题死循环）、`BUG-597`（P0，上游瀑布顺序短路）、`BUG-576`（P0，loader 异步激活停滞）。
- **建议落点**：`tests/client/`（复用现有 `company-client-lifecycle-and-surface.spec.ts` 或新增同目录 jsdom 装配 spec；前置依赖 `pnpm build` 产出，未构建时明确提示先构建）。

---

### 件 ②：浏览器「纵向滚动陷阱 × 容器内裁剪 × 模态/短窄视口 × 内建负控」引擎 + `--seeded` 高危场景补齐
- **DSH 0.2.2 原生原型**：`vendor/dsh/apps/web/tests/{composer-tab-geometry,plugin-market-toolbar,sidebar-alignment,hover-input,lifecycle-chrome}.e2e.ts` + `support.ts`（`collectWindowSurface` / `writeComposerDraft`）。
- **为什么特别好用通畅**：
  - 本仓已经搭好 `tools/lib/probe/browser-audit.mjs`（纯无副作用、带 `tests/tools/browser-audit.spec.ts` 秒级单测）、`tools/drivers/explore-session.mjs` 与 `tools/drivers/seed-session.mjs`——**底座已经是现成的，只需要把缺的几个几何/交互算子顺手嵌进去**：
    1. **纵向滚动死锁 & 多消息上滑可达性（`browser-audit.mjs`）**：对公司页签滚动宿主（`.wk-resource-pane`、`.wk-guide-hub`、工坊对话区等）检测 `overflowY === 'hidden'` 截断及真实 `scrollTop += 120` 后的可位移量，并种入多条消息断言首条消息可滚回视口且不被 `justify-end` 剪成负 Y（直杀 `BUG-611` P0、`BUG-613`）；
    2. **容器级裁剪 + 8 点 `elementFromPoint` 命中 + 暗色对比度 + `<Tag>` 不降级**：在 `browser-audit.mjs` 中对比「子元素 rect vs 最近裁剪祖先 `overflow: hidden|clip|auto` rect」（抓 `BUG-589/590/591`），补 `elementFromPoint` 防遮挡与 `expectTooltipOnTop`，把 `BUG-488` 类 `<Tag>` 对比度回归从「静默进 telemetry」改回可区分会社样式与纯上游默认样式，并在 `--seeded` 补跑暗色主题（抓 `BUG-609`）；
    3. **内建负控 `withPageStyle`（`ui-scene` / `tests/tools/browser-audit.spec.ts`）**：在几何断言后或专门自检里用注入破坏 CSS 证明滚动死锁与容器裁剪扫查真会变红；
    4. **补齐 `--seeded` + `seed-session.mjs` 六个空档**：
       - **真正点击进入已种入的 `deliveredBlocked` 会话并断言工具卡渲染态**（`DelegationCard` `[data-state]` 非绿色已完成且不含裸 `'started subagent'`、`TeamToolCard` 超时 JSON 不标完成——直接收掉 `BUG-616` P0、`BUG-617`）；
       - 补种 **普通 `fork`**（`parentSession` 在场但 `origin !== 'subagent'`，`BUG-621`）、**子代理作为 `mainView` + 双工作区**（`BUG-622`）、**纯草稿无 `final.md` 的 WIP 动议**（`BUG-627`）、**>24 行策略内容但 <500 行的文件**（`BUG-628`）；
       - 增加 **双分栏并排（公司 + `standard` 同时打开）+ `1024×800` 窄分栏 + `1024×500` 短屏弹窗 + `540px` 窄桌面 + `390px` EN 表单** 视口巡检（直杀 `BUG-586..590`、`BUG-615`）；
       - 增加 **指针点击置顶行→移开鼠标（`data-input-modality="pointer"`）→验证 `.rowActions` 不残影叠盖（`BUG-614`）**、**`standard` 下按 `Alt+Shift+1/2/3` & 点原生 `+` 指南（`BUG-605/618`）**、**CDP `Input.imeSetComposition` Enter 不提前提交（`BUG-629`）**、**策略/签核/跳转锚点进视口检查（`BUG-594/596`）** 与 **切会话/HQ 往返后 `document.title` 仍保 `【CEO】` 且零 `canvas[data-home-whale]`（`BUG-610/612`）**。
- **建议落点**：`tools/lib/probe/browser-audit.mjs`、`tools/drivers/seed-session.mjs`、`tools/drivers/explore-session.mjs`、`checks/lanes/ui-scene.entry.mjs`；同时清理 `probes/browser-visual/cdp-probe.mjs` 中与 `browser-audit.mjs` 重复的绊线/关遮罩胶水，并按需给 `tools/drivers/cdp-driver.mjs` 补齐组合键或进一步把交互测试收拢到 Playwright 引擎。

---

### 件 ③：冷启动/切会话 `/api/*` RPC 预算 + `routeWebSocket('/api/remote.mux')` 真断连恢复 + `pinBrowserClock`
- **DSH 0.2.2 原生原型**：`vendor/dsh/apps/web/tests/startup-rpc-budget.e2e.ts`、`connection-recovery.e2e.ts`、`support.ts`（`pinBrowserClock`）。
- **为什么特别好用通畅**：
  - **零额外起进程成本**：`ui-scene.entry.mjs --isolated --seeded` 已经把真实 Chromium 与隔离 Host 跑起来了！顺手挂上 `page.on('request')` 统计冷启动与切会话期间的 `/api/*` 调用频次并设预算上限，就能在 **0 秒额外开销**下自动捕获类似 `BUG-627`（`useEffect` 依赖循环导致反复 `abort/refetch`）和 `BUG-384`（P0 死循环建会话）的隐性请求风暴；
  - 用 `pinBrowserClock(page)`（`Proxy(Date)`，避开 Playwright `page.clock` 与虚拟时钟冲突的 32 位负超时陷阱）冻结相对时间，彻底告别相对时间文案波动；
  - 借用 `page.routeWebSocket('**/api/remote.mux', ...)` 在真实浏览器里对正在填写的 `BoardDecisionCard` / 培养工坊会话打断 WS（`code: 1012`）并放行重连，同时在 `tests/client/` 里启用已导入却长期闲置的 `mock.streams.fail('session/follow', ...)`，把「WebSocket 断连→重连→草稿与状态零丢失」（`BUG-604/625`）在纯无密钥下一次性测透。
- **建议落点**：`tools/drivers/explore-session.mjs`、`checks/lanes/ui-scene.entry.mjs`、`tests/client/company-panel-contract-generator.spec.ts` / `tests/client/`。

---

### 件 ④：无密钥流式与 HITL 端到端驱动（彻底治好 `attention-e2e` / `human-loop-e2e` 自腐烂 + 零成本压测重试断流）
- **DSH 0.2.2 原生原型**：`vendor/dsh/apps/web/tests/subagent-summary.e2e.ts`（`AssistantStreamAccumulator` + `ctx.emit('agent/assistant-stream')`）、`vendor/dsh/packages/test-support/llm-replay/src/index.ts`（`{{fromRequest:<regex>}}`、`hang.readyFile`）、`vendor/dsh/packages/test-support/llm-mock-server/`、`vendor/dsh/packages/test-support/session-snapshot/`（`pinsChildToolSchemas`/`pinsChildSystemPrompts`/`REPLAY_CREDENTIAL_ENV`）。
- **为什么特别好用通畅**：
  - 历史上 `attention-e2e.entry.mjs` 与 `human-loop-e2e.entry.mjs` 之所以动辄静默坏掉（`BUG-285..289, 537..539, 580`），根因在于它们**绑定了真实 API Key**，平时 CI 根本不跑，UI 按钮或审批流一改就过几个星期才发现碎了；
  - 用 `dsh-llm-mock-server`（把真正跑起来的隔离 `dsh` Profile 的 LLM 指向本地 mock server）或 `dsh-llm-replay`（带 `{{fromRequest:<regex>}}` 匹配动态生成的请求 ID、`hang.readyFile` 精准卡在流中途再测试取消/审批）+ `AssistantStreamAccumulator` 直接向活体前端推流：
    1. **免 Key 在 CI 秒跑真实的「审批卡片 / 问询多选批 / BoardDecisionCard 焦锁与隐藏保护 / `DelegationCard` 流中 `preparing`→激活态→结果态」全链路**（直杀 `BUG-392` P0、`BUG-616` P0、`BUG-625`）；
    2. 在 `tests/host/delegation/` 让真实 `AgentLoop` 接上 `dsh-llm-mock-server` 跑出真实 `stream_disconnect` / `partial_disconnect` / `stall` / `context_overflow` / 503，真实验证 `subagent_retry` 幂等上限与 `quality_loop` 故障归因；
    3. 为 `checks/lanes/replay.e2e.mjs` 补 1 个多角色父子嵌套回放场景并开启 `pinsChildToolSchemas` / `pinsChildSystemPrompts`（+ `REPLAY_CREDENTIAL_ENV` 防丢工具），锁死子代理权限与提示词不漂移。
- **建议落点**：`tests/host/delegation/`、`checks/lanes/`（改造或给 `attention-e2e.entry.mjs` / `human-loop-e2e.entry.mjs` / `replay.e2e.mjs` 增加免 Key mock/replay 驱动能力）。

---

### 件 ⑤：静态 CSS 守卫族 + Cordis 平面隔离 + 客户端相对路由 + 入口导出 / `publint`
- **DSH 0.2.2 原生原型**：`vendor/dsh/packages/client/ui-theme/tests/{stylesheet-scan,hover-styles,focus-ring-styles,app-region-styles}.client.spec.ts`、`vendor/dsh/scripts/verify-cordis-config.ts`、`verify-client-route-resolution.ts`、`verify-plugin-entry-exports.ts`、`publint-all.ts` + `publint-browser-format.ts`。
- **为什么特别好用通畅**：
  - 这组全是**毫秒级 keyless 静态拦截器，不需要起浏览器、不需要新增门禁名额**（直接并入现有 `tests/client/ui/client-css.spec.ts`、`checks/lib/company-static-audit.mjs`、`tests/repo/`、`checks/lanes/release.entry.mjs`）：
    1. **CSS 静态规则补齐（`tests/client/ui/client-css.spec.ts`）**：按 `hover-styles.client.spec.ts` 模式把 `packages/company-pack/src/client/ui/styles.ts` 里现存的 **15 条裸 `:hover`** 收进 `@media (hover: hover)`；禁止任何新增通用 `:root[data-wk-role]` 隐藏宿主原生控件；全面扫描 `> input` 直代选择器防被 `ui-primitives` 外包 `<span>` 静默打穿（直杀 `BUG-614, 615, 587`）；按 `app-region-styles` 核对主视图与顶栏 `data-window-drag`（防 `BUG-607`）；
    2. **Cordis 配置平面与双端一致性（并入 `tests/repo/` 或 `preset-required-config`）**：按 `verify-cordis-config.ts` 查 `validatePresetPlaneSeparation()`（确保 `packs/` 或 preset 组合不重复声明宿主已激活行）与 `validateClientHalvesDeclared()` + `verify-plugin-entry-exports`（复用已有 `ts.Program` 检查函数入口零多余导出且无 `top-level await`）；
    3. **客户端相对路由校验（并入 `company-static-audit.mjs`）**：按 `verify-client-route-resolution.ts` 禁止 `src/client/**` 写死根绝对 `/api/*`（确保反向代理子路径部署可用）；
    4. **`publint`（并入 `checks/lanes/release.entry.mjs`）**：校验对外发布 tarball 的 `exports`/`types` 完整性。

---

### 件 ⑥：运行态诊断最后一公里（`captureStartupComposition` + `dev-tab-diag` 升级 + `slot entry crashed` + `window --debug`）
- **DSH 0.2.2 原生原型**：`vendor/dsh/packages/boot/app-boot/src/startup-diagnostics.ts`、`vendor/dsh/apps/web/tests/navigation-panes.e2e.ts`、`vendor/dsh/packages/host/plugin-inventory/`、`vendor/dsh/packages/experimental/inspector/`。
- **为什么特别好用通畅**：平时开发或用户提报「页面白屏/某面板没出来/莫名一直 loading」，维护者最痛的是拿不到第一现场全貌。四处极轻顺手改动就能把排障闭环拉满：
  1. **`tools/dev/dev-tab-diag/` 升级（顺带彻底修掉标题死循环）**：去掉 `client.js` 与 `company-pack` 冲突的裸 `MutationObserver` 抢改循环（改为通过状态同步或只在无业务前缀时/用兼容标记共存，避免无限 microtask 乒乓）；新增拦截 `console.error` / `console.warn`（含 `web boot: warning`、`slot entry crashed`、wire resync）、HTTP 200 JSON-RPC `{ error }` 载荷与 WebSocket 异常关闭，并在 `index.js` 的 `/api/dev-diag/snapshot` 附带实时 `ctx.loader.entries()` 阶段摘要；
  2. **`tools/drivers/dev-process.mjs` & `probes/analyze/diagnose-probe.mjs --live`**：直接调用 `/api/pluginInventory/list`（复用已拿到的 auth cookie），一行标红 `failed` 或意外 `pending` 的插件与 11 个预设健康度；遇到 boot 失败时结合 `logs/startup-*.log`（已可配合借鉴 `captureStartupComposition` 的 `same-scope`/`other-scope` 归因思路定位 `isolate` 遮蔽）；
  3. **`tools/dev/window.mjs`**：补 `--debug` 开关一键加载 `tools/dev/overlays/debug.overlay.yml`（内含 `client-ui-stats` + `inspector` + `session-inspector`），自检补查 `pluginInventory/list`；
  4. **`checks/lanes/client-load.entry.mjs` & `explore-session.mjs`**：统一加入 `web boot: warning` + `/slot entry crashed/i` 绊线，并让 `client-load.entry.mjs` 补齐 `pluginInventory/list` 断言。

---

### 件 ⑦：开发体验与防假绿底层倍增器（`oxlint` `typeAware` + `coverage` 三件套 + 跨兄弟同源矩阵 + 严格 `SessionReference` 桩）
- **DSH 0.2.2 原生原型**：`vendor/dsh/.oxlintrc.json`、`vendor/dsh/scripts/{coverage-uncovered-locations.cjs,coverage-canonical-locations.ts,coverage-fork-diagnostics.ts}`、`vendor/dsh/packages/test-support/client-runtime/src/sessions.ts`（`initialOpen(signal)`）、`vendor/dsh/packages/util/error/src/index.ts`（`HarnessError`）。
- **为什么特别好用通畅**：
  1. **`oxlint` 启用 `typeAware: true` + 覆盖维护脚本**：接入 `oxlint-tsgolint`，开启 `typescript/no-floating-promises`、`typescript/no-misused-promises`、`typescript/no-deprecated`（**下次升 pin 秒级标红所有废弃 API！**）、`typescript/switch-exhaustiveness-check`、`no-restricted-properties`（禁 `crypto.randomUUID`）及 `sonarjs` 重复测试名/分支检查；同时让 `pnpm lint` 一并检查 `tools/`、`checks/`、`probes/` 下的 `.mjs` 脚本；
  2. **Vitest 覆盖率与崩溃排障三件套**：引入 `coverage-uncovered-locations`（红灯直接列 `file:line:col` 未覆盖分支）+ `coverage-canonical-locations`（修 `column: Infinity` 假红）+ 线程/worker 异常退出归因（快速定界 OOM/挂起文件），在不动 72 个门禁配额的情况下把 `checks/lib/company-static-audit.mjs` 的按文件逃逸基线（目前测试侧高达 778 处）逐步收紧并扩大 `R5:no-fake-cordis-ctx` 到全部 `tests/`；
  3. **把「修 1 漏 N」和「宽松桩撒谎」从源头封死**：
     - 给「角色展示名归属」「冷/活投影合并」「普通 `fork` vs 子代理识别」「`leadOf` 多跳回溯」「策略选项枚举→标签映射」建立**跨全部消费方的共享单测/矩阵合约**（一处改动漏掉 `DagTab`/`PresenceTab`/`contextual-actions`/`HuddleRibbon`/`CompanyHqPage`/`StrategyPanel` 任一处即红——正杀 `BUG-600/601/602/621/622/623/624/628`）；
     - 将 `company-hq.spec.ts` 等测试中使用的 `ClientSessionReference` 替身严格对齐 DSH 0.2.2 `TestSessions`（`release()` 同步清空 `.record` 且再读 `.binding` 必抛错、支持 `initialOpen(signal)` 中断与 `openState: 'error'`——正杀 `BUG-619`）；
     - 对 `signoff.ts`、培养回执正则等格式化↔解析字符串协议补加**零依赖对抗字符集往返属性校验**（括号、中英文冒号、全角 `（`、换行、超限截断——正杀 `BUG-626/629`），并在关键 Host 守卫（`compliance-guards`、`revoke-journal` 等）对齐 `HarnessError` `info.code` 持久化与双语英文边界断言。

---

## 3. 一轮半成品「4 处顺手收尾」（立竿见影消债）

除上述 7 件核心工具外，第 1 章审计揭露的 **4 处一轮遗留手尾**几乎零设计成本，可优先清理：

1. **让 CI 真正跑起 `--seeded`**：在 `.github/workflows/ci.yml` 与 `.github/workflows/fresh-clone.yml` 的浏览器验收命令中追加 `node checks/lanes/ui-scene.entry.mjs --isolated --seeded`（及 `--seeded --lang en`），防止一轮成果离网腐烂；
2. **彻底拔除外部 `zstd` CLI 与旧版日志驱动残留**：将 `checks/lanes/replay.e2e.mjs`、`checks/lanes/snapshot-motion.e2e.mjs`、`checks/audit/deliverables-check.mjs`、`checks/audit/quality-loop-audit.mjs`、`checks/audit/journal-audit.mjs` 全部切换为 `tools/lib/session/zstd-frames.mjs` / `tools/drivers/zstd.mjs`（Node 24 原生）；让 `probes/lib/session-drive.mjs` 复用 `persistSeedSessions`；让 `probes/analyze/explore-evidence-probe.mjs` 改走 `pickSessionLog` 兼容 `.v4.jsonl` 与 `.v4.jsonl.zstd`；
3. **盘活一轮已导出却闲置的 0.2.2 测试原语并消除重复代码**：在 `tests/client/` 中用 `tests/support/company-slot-runtime.ts` 已导出的 `StaticRemoteAccess` / `staticAccessPlugin` / `contextMenuHook` 写出真实只读拒绝态与右键菜单交互测试；在 `probes/browser-visual/cdp-probe.mjs` 删去重复的 `WIRE_RESYNC_TRIPWIRE` 与 `closeGetStarted`，改从 `tools/lib/probe/browser-audit.mjs` 导入单一源；
4. **立刻修掉实锤的 `dev-tab-diag` × `BUG-612` 标题 `MutationObserver` 死循环**：消除 `pnpm window` 开发窗开启具名公司会话时的后台无限微任务空转。

---

## 4. 反事实拦截总对账（`BUG-597..629` 全量 33 张卡 & 历史 0.2.1 痛点）

### 4.1 33 张二轮逃逸缺陷拦截矩阵（按家族汇总，覆盖 33/33 与 4/4 P0）

| 家族（卡数） | 全部命中 BUG | 直接拦截的二轮核心件 / 收尾 | 拦截原理与可证红方式（推论，基于各卡真实根因反推） |
|---|---|---|---|
| **F1**（8 卡，含 **3 P0**） | **`BUG-597`**, `599`, `607`, **`610`**, `612`, **`616`**, `617`, `619` | **件 ①** + **件 ②** + **件 ⑤** + **件 ⑦** | 全量 `WEB_PROFILE_BUNDLES`+`official` 档拦 `BUG-597/610/612`；`--seeded` 实查对话流 `DelegationCard` / `TeamToolCard` 拦 `BUG-616/617` 与 `599`；`app-region-styles` 拦 `BUG-607`；严格 0.2.2 `ClientSessionReference` 桩拦 `BUG-619`。 |
| **F2**（7 卡） | `BUG-598`, `600`, `601`, `602`, `621`, `622`, `623` | **件 ②** + **件 ⑦** | `--seeded` 补入普通 `fork`、depth-2 与双工作区子代理 `mainView` 拦 `BUG-601/621/622`；跨全部兄弟消费者的同源不变量矩阵一次性封死 `BUG-598/600/602/623`。 |
| **F3**（5 卡，含 **1 P0**） | `BUG-609`, **`BUG-611`**, `613`, `614`, `615` | **件 ②** + **件 ⑤** | `browser-audit` 纵向滚动死锁+多消息上滑可达+暗色对比度+容器裁剪拦 `BUG-609/611/613`；指针/键盘模态矩阵+`@media (hover: hover)`+`1024×500`/`540px`/`390px` EN+`> input` 扫查拦 `BUG-614/615`。 |
| **F4**（4 卡） | `BUG-605`, `606`, `618`, `620` | **件 ②** + **收尾 ③** | 扩展的 `--seeded` 真页面流程实操 `Alt+Shift+1/2/3`、原生 `+` 指南、树 `Tab`/方向键走过 `display: none` 行、工作区行内 `+` 与 DockKit 浮窗替换。 |
| **F5**（5 卡） | `BUG-603`, `604`, `624`, `625`, `627` | **件 ②** + **件 ③** + **件 ④** + **件 ⑦** | `/api/*` RPC 预算与 WIP 草稿动议拦 `BUG-627`；WS `routeWebSocket` 断连+重挂载保草稿+`TestSessions.initialOpen(signal)`+`loadSeq` 竞态单测拦 `BUG-603/604/624/625`。 |
| **F6**（4 卡） | `BUG-608`, `626`, `628`, `629` | **件 ②** + **件 ⑦** | 对抗字符串往返fuzz+CDP IME `isComposing`+Host 枚举↔Client 标签穷尽对拍+>24 行策略夹具+多 Toast `seq`+`en` 宿主错误路径单测全拦 `BUG-608/626/628/629`。 |

### 4.2 对历史 0.2.1 脆性 E2E 痛点的核心收益

- **让「带 Key 跑又贵又常腐烂」的浏览器 E2E 退回到无密钥稳态层**：历史上的 `BUG-392(P0)`、`BUG-432(P0)`、`BUG-285..289`、`BUG-537..539`、`BUG-580` 等审批/问询/委派流验收，依托 **件 ④**（`AssistantStreamAccumulator` + `dsh-llm-replay` + `dsh-llm-mock-server`）即可进入常驻 keyless CI，不再等人工带 Key 冒烟才发现按钮或卡片已坏。
- **彻底终结「测试里全绿、上线就炸」的四大真源断点**：Built-Bundle jsdom（**件 ①**）补平源码到构建产物的断层；`/api/*` RPC 预算（**件 ③**）守住前端重渲染风暴；`oxlint` `typeAware`（**件 ⑦**）守住升 pin API 废弃与浮空 Promise；运行态诊断链路（**件 ⑥**）让日常 `pnpm window` 与 `pnpm diagnose --live` 真正好使。

---

## 5. 按目录汇总的未来落点地图与三波最小落地建议

> 以下仅作后续 Owner 拍板立卡时的目录导航参考，**本轮不做任何代码或配置修改**。

| 目标目录 | 二轮核心改进落点清单 |
|---|---|
| **`tools/`** | • `tools/dev/dev-tab-diag/client.js` & `index.js`：修掉与 `company-pack` `registerTitle` 的标题 `MutationObserver` 死循环；补 `console.error/warn`、HTTP 200 RPC `{ error }`、WS 断连与 `ctx.loader.entries()` 摘要<br>• `tools/dev/window.mjs`：加 `--debug` 挂载 `debug.overlay.yml`；启动自检补 `pluginInventory/list`<br>• `tools/drivers/dev-process.mjs`：活体诊断接入 `pluginInventory/list`；可选识别 `captureStartupComposition` 隔离作用域报告<br>• `tools/lib/probe/browser-audit.mjs`：加纵向滚动锁死、容器级裁剪、多消息上滑可达、`elementFromPoint`、暗色与 `<Tag>` 区分、内建 CSS 负控<br>• `tools/drivers/seed-session.mjs` & `explore-session.mjs`：补普通 `fork` / 双工作区 subagent `mainView` / WIP 草稿动议 / >24 行策略；集成 `pinBrowserClock`、`/api/*` RPC 预算与更安全的 dialog 关闭<br>• `tools/drivers/cdp-driver.mjs`：按需补组合键或加速剥离纯 Playwright 交互检查 |
| **`probes/`** | • `probes/analyze/diagnose-probe.mjs --live`：呈现 `pluginInventory/list` 实时 Fiber 健康度与异常详情<br>• `probes/analyze/explore-evidence-probe.mjs` & `probes/lib/session-drive.mjs`：统一走 `pickSessionLog` 与 `persistSeedSessions` 消除 `.v4.jsonl` 盲区与手写 zstd<br>• `probes/browser-visual/cdp-probe.mjs`：删除与 `browser-audit.mjs` 重复的绊线/关遮罩逻辑，用真实渲染面板替代合成注入 `<div>` 检查 |
| **`tests/`** | • `tests/client/`：引入 Built-Bundle `./client` jsdom 装配 + 全量 `WEB_PROFILE_BUNDLES`/`official` 档 + `TestClient.reload()`；让已导出的 `StaticRemoteAccess`/`contextMenuHook` 落地行为测试；补 `mock.streams.fail('session/follow')`；建立跨兄弟消费者同源不变量矩阵与严格 `ClientSessionReference` 桩<br>• `tests/client/ui/client-css.spec.ts`：落地 `@media (hover: hover)`（收口 15 条裸 `:hover`）、通用 `:root[data-wk-role]` 与 `> input` 直代选择器禁令、`data-window-drag` 清单检查<br>• `tests/host/`：让真实 `AgentLoop` 接入 `dsh-llm-mock-server` 测试 `stream_disconnect`/`stall`/`context_overflow`；扩大 `dsh-tool-testkit` 与 `HarnessError` `info.code` 覆盖；Host 枚举↔Client 标签穷尽对拍；`en` 报错路径实测<br>• `tests/lib/`：在 `signoff`、培养回执正则等协议上加零依赖对抗字符往返属性校验 |
| **`checks/` & CI** | • `checks/lanes/ui-scene.entry.mjs`：补实查 `DelegationCard`/`TeamToolCard`、双分栏隔离、`1024×500`/`540px`/EN 表单、指针/键盘模态、CDP IME、`Alt+Shift+1/2/3`、标题往返、`canvas[data-home-whale]` 零残留、`slot entry crashed` 绊线、RPC 预算与暗色对比度<br>• `checks/lanes/client-load.entry.mjs`：补 `pluginInventory/list`、`web boot: warning`、一般 `console.error`/`pageerror` 与 host 日志校验<br>• `checks/lanes/attention-e2e.entry.mjs` & `human-loop-e2e.entry.mjs` & `replay.e2e.mjs`：增加免 Key 流式/Replay/Mock-LLM 驱动路径，并在 `replay.e2e` 启用子会话 `pinsChildToolSchemas`/`pinsChildSystemPrompts` + `REPLAY_CREDENTIAL_ENV`<br>• `checks/lanes/release.entry.mjs` & `checks/lib/company-static-audit.mjs`：并入 `publint`、Cordis 平面隔离、相对路由检查、插件入口导出 Program 校验；`R5` 扩至全 `tests/`<br>• `checks/lanes/` & `checks/audit/` 清理最后 5 处外部 `zstd` CLI；`checks/audit/coverage-ratchet.mjs` 与 `vitest.config.ts` 接入未覆盖行打印与 canonical 合并修复；`.github/workflows/{ci,fresh-clone}.yml` 接通 `--seeded`；`.oxlintrc.json` 启用 `typeAware: true` 并纳入 `tools/`、`checks/`、`probes/` |

### 建议三波收敛节奏（最小切片原则）
1. **第一波（止血 + 消债：直击 4 张 P0 与死循环）**：修 `dev-tab-diag` 标题死循环 + 接通 `--seeded` 进 CI + 清掉最后 5 处外部 `zstd`；在 `ui-scene --seeded` / `browser-audit.mjs` 补上纵向滚动锁死、容器裁剪、`DelegationCard`/`TeamToolCard` 实查、双分栏/`1024×500`/`540px`/指针模态/标题往返检查与 `/api/*` RPC 预算。
2. **第二波（全量装配 + 静态护栏）**：Built-Bundle `./client` jsdom 装配 + `WEB_PROFILE_BUNDLES`/`official` 档 + `TestClient.reload()`；CSS `@media (hover: hover)`/`> input`/`data-window-drag` 守卫 + `oxlint` `typeAware: true` + `coverage` 定位器 + `diagnose --live` 接 `pluginInventory/list` + `window --debug`。
3. **第三波（免 Key 流式 HITL + 兄弟契约收口）**：`AssistantStreamAccumulator` / `dsh-llm-replay` / `dsh-llm-mock-server` 打通免 Key 审批/问询/断流重试端到端；收口兄弟消费者同源不变量矩阵、严格 `ClientSessionReference` 桩、`RemoteMock` 断流、`StaticRemoteAccess`/`contextMenuHook` 实战测试与对抗字符串往返属性检查。

---

## 6. 明确不搬 / 暂缓红线（反过度工程守门表）

| 上游 `vendor/dsh` 机制 | 处置 | 原因与重启条件 |
|---|---|---|
| `packages/experimental/webworker-runtime` & `webworker-packer` | **明确不搬** | 本仓插件重度依赖宿主真实文件系统隔离（`workspace-fence`、`revoke-journal`、`child_process`），运行载体是 DSH 桌面/Web Host 而非纯浏览器沙盒 Worker。不重启。 |
| `packages/experimental/liveshare` & `cua` / `cua-macos` | **明确不搬** | 属于 DSH 官方多端协同与 OS 级电脑操作产品能力，与本仓单包垂直高管协作插件定位无关；浏览器调试靠现有 Playwright + CDP 足够。 |
| `packages/telemetry/otel` & `session-telemetry-otel` | **继续不搬** | 与一轮结论一致，本地隔离开发与单机桌面版没有远端 OTLP Collector，已有轻量脱敏 `feedback-trace-export` 与 `dev-blackbox.jsonl`。仅多租户托管化时重启。 |
| Linux cgroup v2 `systemd-run` 4G/8G 内存压测框架（`run-memory-pressure-bench.ts`） | **明确不搬** | 强绑定 Linux cgroup，而本仓认证开发与 CI 主力在 macOS；若有长会话卡顿需要，按需用 `--expose-gc` 写一条合成单测即可。 |
| `verify-type-equiv.ts` / `verify-node-next-types.ts` / `verify-v3-event-vocabulary.ts` | **明确不搬** | 分别服务于上游「100+ 公共 SDK 包接口文档」「NodeNext 子包互调」「历史 V3 事件兼容表」问题域，本仓单私有/插件包不具备对应维护痛点。 |
| 引入 `fast-check` 第三方重包（`vendor/dsh` `devDependencies`） | **暂缓 / 用零依赖生成器替代** | `tests/client/ux/delegation-invariants.spec.ts` 已证明零依赖确定性 PRNG（mulberry32 + 固定种子打印复现参数）即可跑通数百轮随机交错，配合轻量字符串变异器就能写往返属性检查，暂不打破本仓零重型第三方依赖红线；只有出现极复杂数据结构收缩需求时再重估。 |
| 整套 Playwright `page.clock` 模拟时间方案 | **禁止照搬（改用 `Proxy(Date)` 版 `pinBrowserClock`）** | `vendor/dsh/apps/web/tests/support.ts:182-190` 已写明 `page.clock` 在与宿主时钟叠加时存在 32 位负延时溢出导致页面定时器永久挂起的实测缺陷，必须严格沿用其修复后的 `Proxy(Date)` 实现。 |
| 上游 `@stylistic/*` oxlint 样式规则 & 100% 强制文件覆盖率门禁 | **继续不搬** | 维持「只查 correctness / type-aware，不制造海量样式 diff 噪音」与「核心高风险阈值 + 覆盖棘轮只升不降 + 拒绝凑行数测试」的现行宪法。 |
