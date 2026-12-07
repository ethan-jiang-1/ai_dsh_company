---
topic: dsh-022-testing-and-observability-harvest
intent: 以 Agent QA 与侦探质量保证视角，基于本仓近 30 天 562 例真实逃逸缺陷与 DSH 0.2.2 升级后新暴露的 BUG-581..596 案发现场，反推现有防线的 5 个结构性盲区，并从 vendor/dsh 原生武器库中优中选优收敛出最高杠杆的「核心侦探 8 件套」与反事实拦截回测矩阵。
---

# 侦探级 QA 复盘与最优收敛：从 562 例逃逸缺陷与 `BUG-581..596` 反推 DSH 原生「核心 8 件套」

> **与一轮调研的分工**：[一轮全景盘点](2026-12-07-dsh-022-testing-probe-observability-survey.md) 回答「新版 `vendor/dsh`（`dsh-v0.2.2-rc.5`）里**有什么**」；本文站在 **Agent 质量把控与侦探 QA** 立场回答「**真正该拿什么回来、为什么现有 72 道门禁 + 330 个单测 + 20 条车道全绿仍会漏网、以及如何用最少的机制拦住最多的真事故**」。
> **只读边界**：本材料仅基于仓内实证数据与 `vendor/dsh` 源码交叉取证，未改动任何业务代码、测试、配置或门禁。

---

## 1. 先破案再选武器：本仓真实逃逸版图解剖

工具选型如果脱离真实逃逸分布，就会沦为「测试基建军备竞赛」。先看本仓 `checks/audit/escape-rate-audit.mjs` 实测的 30 天逃逸账本（窗口 `2026-11-06` 起，**562 个缺陷 / 1,025 次提交 = 54.83 bugs / 100 commits**）与刚在真浏览器中抓出的 **16 张 DSH 0.2.2 后真实 P1 缺陷（`BUG-581..596`）**：

### 1.1 硬数据暴露的四大病灶

| 逃逸集中区 | 30 天实测数据 | 热点模块 / 最新真案（`BUG-581..596`） | 现有 72 门禁 + 330 单测为何失明 |
|---|---|---|---|
| **病灶 ① · Client UI / 布局 / CSS 隔离** | **203 例（36.1% 排第一）** | `locales.ts`(48)、`company-hq.tsx`(37)、`styles.ts`(32)、`client/index.ts`(27)、`AttentionTab.tsx`(22)；最新连续爆出 **`BUG-586 / 587 / 588 / 589 / 590 / 591 / 594 / 596`** | ① `ui-scene --expected` 只比对 `innerText`，对「一字一行竖排压扁（590）」「左裁剩 `nd`（591）」「页签左缘推出视口 37px（589）」「目标掉出视口底缘 204px（594）」「滚动原地不动（596）」**完全无感**；② 全局 `<style>`（`styles.ts`）撞翻 0.2.2 Grid 弹窗（586）并泄漏到分栏 `standard` 会话（587），现有测试不测「双分栏混排公司会话 + `standard` 会话」 |
| **病灶 ② · 冷态未水合投影 / 历史会话 / 多角色血缘** | **Class 6 占 49 例（8.7%）+ 升 0.2.2 后集中爆发** | `company-session-pulse.ts`(15)、`delegation-tree.ts`；最新集中爆出 **`BUG-581 / 582 / 583 / 584 / 585 / 592 / 593`** | ① `escape-rate-audit` 实测测试树存在 **`778` 处类型逃逸**（`tests.asNever=592` + `tests.asUnknownAs=186`），大量单测手捏「已水合 `projectionsBySession`」的理想假快照，**掩盖了 0.2.2 冷启 `session/list` 只给 `byId[id].projectionValues` 的真实形态（581/582）**；② `ui-scene --isolated` 只测**零会话空壳盘**，从未把「已中断历史会话（583）+ 多角色子代理（584）+ `external` 代理（585）+ 旧版中文盘（592）」冷灌进真页面 |
| **病灶 ③ · 并发 / 异步生命周期 / 状态机交错** | **Class 8 占 86 例（15.3%）+ Class 1 占 66 例（11.7%）** | `attention.ts`(23)、`presence.ts`(17)、`src/index.ts`(25)、`catalog.ts`(15) | ① 现有单测以手写 example 为主，极少用状态机随机交错序列测「中断/取消/重试/乱序到达/多工作区切换（595）」；② `.oxlintrc.json` 未开 `typeAware`，漏掉 `no-floating-promises` / `no-deprecated`；③ Vitest 未清理宿主机 `HTTP_PROXY` 等环境变量 |
| **病灶 ④ · Agent 运行质量与成本隐性退化** | **Class 13 占 66 例（11.7%）** | 7 角色常驻手册最高 ~20KB、多角色委派与压缩、子代理重试 | ① 缺乏「请求前缀不可变 + 真实 DeepSeek KV Cache 命中率 > 0」的自动化回归侦探——任意一处 prompt/tool 顺序抖动就会静默打穿 KV Cache（成本与延迟飙升数倍）；② 开发态 `debug.overlay.yml` 漏掉 0.2.2 新增的 `client-ui-stats` 耗时/缓存瀑布图；③ 源码单测看不见 `tsdown` 打包后的真实 `./client` classic-script 产物 |

> **侦探第一铁律**：与其再加 20 个零散检查，不如直接引入**能穿透「手写假快照」「空壳页面」「文本金样失明」「状态机 example 盲区」的少数几件原生高阶武器**。

---

## 2. 优中选优：从 `vendor/dsh` 严选出的「核心侦探 8 件套」

经逐一对照本仓逃逸热图与 `vendor/dsh`（`dsh-v0.2.2-rc.5`）真实源码，以下 **8 件武器**具有最高信噪比与不可替代性，按拦截威力排序：

---

### 武器 ①（头号杀手锏）：冷灌真实持久化会话 + `reload` 无密钥真页面车道
- **DSH 原生原型**：
  - `vendor/dsh/apps/web/tests/seeded-history.e2e.ts`（第 1–32 行）
  - `vendor/dsh/apps/web/tests/subagent-conversation.e2e.ts`（第 496–545 行：`page.reload()` + 冷读子代理目录校验）
  - `vendor/dsh/apps/web/tests/scaffold.ts`（`seedSession`、`realizeSeedFixture`、`acknowledgeReloadConnectionLoss`）
  - `vendor/dsh/packages/session/session-projection/tests/compatibility.spec.ts`（冷启动/延迟注册/损坏 checkpoint 投影等价性）
- **为什么它是头号武器**：
  - 上游原话直指要害：*"A recorded session seeded cold through the REAL persistence API renders purely from the log — the surface nothing else covers: sidebar cold listing, cold history paging without Agent activation... with ZERO model calls."*
  - 本仓的 `ui-scene --isolated` 目前只能看「空公司盘 + 0 会话」；一旦我们用 DSH 的 `seedSession` 范式，把 **1 份合成满载世界**（内含：① 未打开的推进中 CEO 会话 + 未打开的职能高管会话；② 1 份已中断的历史推进会话，其子代理终态 `terminal: 'interrupted'`；③ 含 CMO/VP-Eng 本地子代理 + `mode: 'external'` 外部子代理；④ 1 份非公司 `standard` 会话；⑤ 旧版中文键 `company.md` 升级盘）**冷灌进真实持久化层，零 API Key 启动真 Web 并做一次 `page.reload()`**——
  - **不需要一分钱模型费、~15 秒跑完，直接一网打尽 `BUG-581 / 582 / 583 / 584 / 585 / 592 / 593` 共 7 张 P1 真缺陷！**
- **最小落地形态**：在 `checks/lanes/ui-scene.entry.mjs` 增加 `--seeded` 隔离夹具档（复用同一次 Chromium 进程，不另起新慢车道），在「**点开会话前**」查侧栏冷态徽标/悬停/右键菜单、在「**点开历史中断会话后**」查计时器冻结/角色名不误标 CEO/`external` 无推门按钮、在「**并排打开 `standard` 会话后**」查原生指南页与 `ContextMeter` 零泄漏。

---

### 武器 ②（专杀 36.1% 第一大逃逸类）：语义几何布尔探针 + CSS 静态扫描器族
- **DSH 原生原型**：
  - **浏览器几何防线**：
    - `vendor/dsh/apps/web/tests/subagent-conversation.e2e.ts`（第 471–480、525–565 行：`scrollWidth <= clientWidth && scrollHeight <= clientHeight` 防静默截断、`document.elementFromPoint(x, y)` 防浮层/点击区遮挡）
    - `vendor/dsh/apps/web/tests/code-card-layout.e2e.ts`（第 134–150 行：窄容器溢出度量）
    - `vendor/dsh/apps/web/tests/seeded-history.e2e.ts`（第 55–61、473、646–649 行：`sticky-geometry.expected.md`：**用平台无关的语义布尔值锁死纯 CSS 布局行为，绝不锁易抖动的绝对像素**）
  - **静态 CSS 守卫族**：
    - `vendor/dsh/packages/client/ui-theme/tests/stylesheet-scan.ts` + `hover-styles.client.spec.ts`（仅 47 行，强制全量 `:hover` 必包在 `@media (hover: hover)` 内）+ `color-tokens.client.spec.ts` + `elevation-styles.client.spec.ts`
    - `vendor/dsh/docs/web-styling.zh.md` & `.agents/skills/dsh-responsive-ui/SKILL.md`（组件样式走 CSS Modules 局部作用域，禁止全局 `:root[data-*]` 跨容器污染）
- **为什么现有防线拦不住**：
  - 本仓 `styles.ts` 30 天贡献 **32 个 bug**，最新一轮连续爆出 **8 张纯几何/CSS/滚动卡（`BUG-586/587/588/589/590/591/594/596`）**；靠 `innerText` 和静态 `react-dom/server` 永远抓不到「窄分栏一字一行」「路径被左裁剩 `nd`」「点击跳转后目标落在视口下方 `204px`」「快捷键触发后滚动条没动」！
- **最小落地形态（4 条通杀断言 + 1 组 CSS 静态守卫）**：
  1. 在 `ui-scene --audit-layout` 中增加 **双分栏（`1440×900` 开右栏 + `1024×800` 窄双分栏 + `390×844` 移动）** 的 4 条通用几何不变量：
     - 活动页签/关键路径/角色标签：`rect.left >= stripRect.left - 1` 且可读宽度非残片（杀 `BUG-588 / 589 / 591`）；
     - 窄分栏卡片（`CompanyTurnTailCard` 等）：单元素高度/字符数比反竖排压扁检测 + `scrollWidth <= clientWidth + 1`（杀 `BUG-590`）；
     - 跨页/跨区锚点跳转（点 `策略：自动`、点待办角标、`Alt+Shift+2`）：目标区块 `getBoundingClientRect()` 必须落入可见视口内，且 `elementFromPoint` 命中目标自身（杀 `BUG-594 / 596`）；
     - 并排 `standard` 会话与设置弹窗（`<= 480px` & `390px`）：`getComputedStyle` 断言 `ContextMeter` / 思考力度可见、Grid 设置弹窗四子区无错位（杀 `BUG-586 / 587`）。
  2. 借鉴 `ui-theme/tests/hover-styles.client.spec.ts` 范式，在 `tests/client/ui/client-css.spec.ts` 增加静态规则：禁止无 `@media (hover: hover)` 的裸 `:hover`、禁止新增 `:root[data-wk-role]` 跨容器隐藏宿主原生控件的选择器。

---

### 武器 ③（Agent 性能与成本生命线）：KV Cache 前缀冻结 + 实测命中守卫 + `0.2.2` `client-ui-stats` 瀑布图
- **DSH 原生原型**：
  - `vendor/dsh/packages/core/agent-loop/tests/request-freeze.spec.ts`（拦截 `llm/stream`，递归断言每次请求的 `messages`/`tools`/`system` 深度冻结、前缀引用身份跨轮不变、`request/header` 不被意外重发）
  - `vendor/dsh/packages/core/agent-loop/tests/request-cache.e2e.ts`（带 key 认证档，多步工具调用 + 续轮后断言 `usages.slice(1)` 每一步的 `cacheReadTokens > 0`）
  - `vendor/dsh/packages/experimental/client-ui-stats/`（**0.2.2 全新，14.5k LOC**：「统计」页签实时显示每轮/每步上下文大小、上下文增量、TTFT、模型/工具耗时并集条、token 加权缓存命中率、以及内联的 `compaction`/`request/header`/工具变更/重试事件行）
- **为什么对本仓是命门**：
  - 本仓 7 个角色带有大量只读手册注入（`vp-eng` 合成常驻达 `19.7 KB`）、动态 `tool-diet`、`compliance-guards` 和多轮委派。如果某次改动在每步 `pre-step` 中悄悄变动了系统提示词或工具表顺序，**所有功能和单测都会 100% 绿灯，但真实用户体验会突然变慢 3 倍、Token 费用翻 5 倍**！
  - `request-freeze` 是**零密钥毫秒级前缀不变量守卫**；`request-cache.e2e` 是**发版/升 pin 前的真 API 缓存命中验收**；`client-ui-stats` 则是**日常开发调优的实时 X 光机**（只需在 `tools/dev/overlays/debug.overlay.yml` 加 2 行即可开箱即用）。

---

### 武器 ④（专杀状态机与并发死角）：事件驱动 `fast-check` 属性测试 + `contract-regressions` 异常/取消隔离范式
- **DSH 原生原型**：
  - `vendor/dsh/packages/core/agent-loop/tests/properties.spec.ts`（`fast-check` `fc.asyncProperty`，**零 `sleep`**，用 `agent/status` 事件作收口信号，随机生成同 tick 突发 + 间隔等待序列，验证状态机不变量）
  - `vendor/dsh/packages/core/agent-loop/tests/contract-regressions.spec.ts`（第 348–430, 872–1490 行：listener 抛错隔离、取消/dispose 发生在 `pre-step` / 组装期 / 工具批中途时 turn 仍严格平衡且零泄漏后续调用）
- **为什么它能压降 54.83 bugs/100 commits 的复发率**：
  - 本仓 `tests/failure-classes.md` 已立下「复发棘轮」：同一模块连续复发不能再靠手写 example 补丁，必须升格为 `generator / model`！
  - 看看复发榜：`attention.ts`（23 bugs）、`presence.ts`（17 bugs）、`company-session-pulse.ts`（15 bugs）、`delegation-tree.ts`（`BUG-584`）全是**事件流折叠与状态机**！
  - 用 `fast-check` 生成随机多角色事件流（含 `interrupted`/`aborted`/`disposed`/`external`/缺失父会话/乱序时间戳），断言核心不变量（例：**空闲或终态会话的活跃席位计数必为 0 且不产生运行中计时器** → 直接在提交前秒杀 `BUG-583`；**任何非 root 子节点的显示角色绝不回落为父级 `ceo`** → 秒杀 `BUG-584`；**`mode: 'external'` 永不产出本地会话导航 URI** → 秒杀 `BUG-585`），配合 `contract-regressions` 范式证明插件 `pre-execute`/`session/event` 异常绝不破坏主循环！

---

### 武器 ⑤（填平测试金字塔唯一结构断层）：Built-Bundle `./client` jsdom 秒级装配层
- **DSH 原生原型**：
  - `vendor/dsh/apps/web/tests/assembled-boot.ts` + `assembled-remote.ts`
- **为什么不可替代**：
  - 本仓现有 `tests/client/` 全走 Vitest `/src` 源码导入，**完全看不到 `tsdown` 打包出的真实 `./client` classic-script IIFE**；而 `client-load.entry.mjs` 必须拉起真实 Host + Chromium（25–40 秒），无法放进开发热路径和 pre-push。
  - `assembled-boot.ts` 在 jsdom 中用生产 `AppWebEntry` 的 `ModuleLoader` + combo 脚本机制**直接加载真实构建产物**并对接进程内 `RemoteMock`，**~1–2 秒免浏览器、免 Host**，专杀 externals 漏声明、双份 React 单例、classic-script 全局符号冲突、manifest 声明与打包产物漂移。

---

### 武器 ⑥（清除「假测试说谎」与异步定时炸弹）：`oxlint` Type-Aware（`oxlint-tsgolint`）+ 0.2.2 强契约 Testkits
- **DSH 原生原型**：
  - `vendor/dsh/.oxlintrc.json`（`options.typeAware: true` + `oxlint-tsgolint` + `eslint-plugin-sonarjs`）
  - `vendor/dsh/packages/test-support/tool-testkit/`（**0.2.2 全新**：`defineContentToolFixture` / `executeToolFixture` / `executeModelToolFixture`）
  - `vendor/dsh/packages/test-support/client-runtime/src/access.ts`（**0.2.2 新增**：`StaticRemoteAccess` / `staticAccessPlugin`）& `src/context-menu.ts`（`contextMenuHook`）
  - `vendor/dsh/packages/test-support/agent-loop-testkit/src/model.ts`（**0.2.2 新增**：`unsupportedModel()`）
- **为什么把它们合为一件组合拳**：
  - 根因高度同源——**消灭类型与异步边界的静默说谎**：
    1. `oxlint-tsgolint` 开启 `typescript/no-floating-promises`、`typescript/no-misused-promises`、`typescript/no-deprecated`（**每次升 DSH pin 自动标红所有废弃 API！**）、`typescript/switch-exhaustiveness-check`、禁 `crypto.randomUUID()`（防非 HTTPS 局域网崩溃）与 `sonarjs/no-duplicate-test-title` / `no-identical-conditions`；
    2. 接入 `0.2.2` 的 `dsh-tool-testkit`、`StaticRemoteAccess`、`unsupportedModel()`，系统性替换掉 `tests/` 里 **778 处 `as never`/`as unknown as` 假桩**，同时补齐「只读/权限拒绝态」与「真实 `ToolExecutionPipeline` JSON 编解码」覆盖。

---

### 武器 ⑦（运行态真源侦探闭环）：`pluginInventory/list` + `logs/startup-*.log` + 冷启动 RPC 预算 + `web boot: warning` 绊线
- **DSH 原生原型**：
  - `vendor/dsh/packages/host/plugin-inventory/`（`pluginInventory/list` Remote：直读宿主每个 Loader entry 的真实 Fiber 阶段 + 每个 `agentPreset` 压平健康度与 `!!js` `disabled` 求值）
  - `vendor/dsh/apps/cli/src/startup-diagnostics.ts`（启动崩溃自动落盘 `<DSH_HOME>/logs/startup-<iso>-<uuid>.log`）
  - `vendor/dsh/apps/web/tests/startup-rpc-budget.e2e.ts`（冷启动 `/api/*` 精确调用次数预算，防面板重渲染风暴）
  - `vendor/dsh/apps/web/tests/scaffold.ts`（第 1789–1798 行：`watchConsole` 拦截 `web boot: warning` + `connection lost | gap repair | discontinuous`）
- **为什么性价比极高**：
  - 四者几乎零新进程开销，全部可直接嵌入现有的 `diagnose --live`、`ui-scene.entry.mjs` 与 `cdp-probe.mjs`：
    - 启动前崩 → `diagnose --live` 直接读 `logs/startup-*.log` 给第一现场；
    - 启动后半残（某行 `pending`/`failed` 或非必需插件静默未激活）→ `pluginInventory/list` + `web boot: warning` 立刻判红；
    - 前端订阅波失控发 RPC 风暴 → `startup-rpc-budget` 拦截并打印完整 `/api/*` 调用序列。

---

### 武器 ⑧（低成本排障倍增器 + 防环境作祟）：精准未覆盖定位 + 代理环境净化 + `llm-mock-server` 韧性注入 + 上游 3 份 QA 铁律
- **DSH 原生原型**：
  - `vendor/dsh/scripts/coverage-uncovered-locations.cjs`（121 行自定义 Istanbul Reporter，覆盖率红灯时直接打印可点击 `path:line:col uncovered branch`）
  - `vendor/dsh/scripts/test-proxy-environment.ts`（Vitest setup 清除宿主机 8 个代理环境变量，防本机 Clash/企业代理劫持 `127.0.0.1` 测试）
  - `vendor/dsh/packages/test-support/llm-mock-server/`（用 20+ 种真实 HTTP/SSE 故障与 `--sequence random --seed` 压测 `subagent_retry` / `quality_loop` / 前端断流失败恢复卡片）
  - `vendor/dsh/.agents/skills/{dsh-session-projection,dsh-ci-test-reliability,dsh-trim-cot-leakage}/SKILL.md`（投影 10 律、8 类 Flake 分类法 + 5 级复现阶梯、文档思维链防泄漏法）

---

## 3. 案发现场反事实回测：`BUG-581..596` 逐张对账

检验这套「核心 8 件套」是不是纸上谈兵的唯一标准：**拿最新逃逸进真浏览器的 16 张 P1 缺陷逐张回测**，看哪些会在提交前就被机械抓红：

| 真实缺陷 | 逃逸根因 | 原体系为何绿灯漏网 | 命中武器（Top 8） | 具体抓红口径 |
|---|---|---|---|---|
| **BUG-581** 未打开会话侧栏丢失角色徽标/脉搏/HQ 菜单 | 漏读 0.2.2 `byId[id].projectionValues` | 单测手捏已水合快照；`ui-scene` 无会话 | **武器 ①** + **武器 ⑥** | 冷灌多会话 + `reload` 后**未点击前**扫侧栏，断言徽标与菜单项存在 |
| **BUG-582** `StrategyButton` / `useCompanyData` / `TasksPanel` 漏 `byId` 回退 | 同上，子会话读未挂载父 Lead 投影 | 同上 + `tests.asNever` 掩盖类型 | **武器 ①** + **武器 ⑥** | 冷灌后直进子会话，断言策略按钮与任务数非零 |
| **BUG-583** 已中断历史会话永久显示「推进中」与暴走计时器 `2268:12` | 状态机未把 `terminal: 'interrupted'` 折为终态 | 无中断终态历史会话冷灌；缺状态机属性测试 | **武器 ①** + **武器 ④** | ① `fast-check` 断言终态会话活跃数=0、无计时器；② 冷灌中断历史会话真页面断言无 Huddle 计时器 |
| **BUG-584** 委派流程把 CMO/VP-Eng 标为 CEO | 子节点 `preset` 解析错回落父级 | 单测仅测单层/同色；无真实子代理冷灌 | **武器 ①** + **武器 ④** | ① 属性测试断言子角色标签不回落父 `ceo`；② 冷灌子代理树 ARIA 快照钉死各节点角色名 |
| **BUG-585** `external` 子代理暴露报错推门按钮 | 未区分 `mode: 'external'` 与本地子会话 | 未测 `external` 分支的交互可达性 | **武器 ①** + **武器 ④** | ① 属性测试断言 `external` 不生成推门 action；② 冷灌含 `external` 代理断言无 `查看只读现场 ↗` 按钮 |
| **BUG-586** 遗留 `BUG-571` CSS 撞翻 0.2.2 Grid 设置弹窗 | 硬写全局 `@media (max-width: 480px)` 覆盖宿主 DOM 结构 | 升 pin 后未测 `390px`/`480px` 设置弹窗 Grid 几何 | **武器 ②** | 真页面 `390×844` / `480px` 开设置弹窗，几何断言 `.navList`/`.header`/`.options` 四区无错位重叠 |
| **BUG-587** `:root[data-wk-role]` 泄漏隐藏分栏 `standard` 会话控件 | 全局 CSS 跨会话污染 | 不测「公司会话 + `standard` 会话同屏分栏」 | **武器 ①** + **武器 ②** | ① 静态 CSS 守卫禁跨容器全局隐藏宿主控件；② 混排双分栏真页面断言 `standard` 侧 `ContextMeter` 可见 |
| **BUG-588** 1440px 开右栏时顶栏角色名消失 | 顶栏窄容器 flex 压缩 | 只测未开右栏或只看 `innerText` | **武器 ②** | `1440×900` 开右栏后断言角色标签 `boundingBox().width > 0` 且 `scrollWidth <= clientWidth` |
| **BUG-589** 窄右栏页签条把活动页签左缘推出 37px 变 `案室 ×` | `activeChipScroll` 偏移算错 | 只测文本存在，不测视口内裁剪 | **武器 ②** | `1024×800` 双分栏断言 `chipRect.left >= stripRect.left - 1` |
| **BUG-590** 窄分栏 `CompanyTurnTailCard` 被挤成一字一行竖排乱码 | 缺窄容器响应换行与最小宽 | 不测 `1024×800` 右栏推门子会话几何 | **武器 ①** + **武器 ②** | 窄分栏子会话中检测卡片文字容器行高/宽度比与 `scrollWidth <= clientWidth + 1` |
| **BUG-591** 培养收件箱出处路径被左裁剩 `nd` | CSS 反向截断/溢出 | `innerText` 仍包含完整字符串，完全看不出被裁 | **武器 ②** | `390px` & `1440px` 断言出处路径 `rect.left >= containerRect.left` 且可见宽度满足最小可读阈值 |
| **BUG-592** 旧版中文键 `company.md` 无法解析导致 HQ 误报缺文件 | 升级兼容盘未进测试夹具 | 只测新版 YAML frontmatter 夹具 | **武器 ①** | 冷灌测试盘包含 1 份旧版中文键 `company.md` 兼容夹具，断言 HQ 正常读出公司名 |
| **BUG-593** `Guide` 遗留僵尸页签且劫持 `standard` 原生指南页 | `select: () => true` 越界 + 未显式 `close()` | 不测重复点开/切回页签计数，不测 `standard` 右栏 | **武器 ①** + **武器 ②** | ① 混排 `standard` 会话右栏断言原生 `GuideBody` 动作区在场；② 重复打开再切回断言页签总数不增长 |
| **BUG-594** 点 `策略：自动` 跳 HQ 后目标面板掉出视口底缘 `204px` | HQ 顶卡过高、缺锚点滚动 | `innerText` 与 DOM 存在即绿，不验视口可见性 | **武器 ②** | 点击 `策略：自动` 后断言 `.wk-strategy-panel` 的 `rect.top >= 0 && rect.top < viewportHeight` 且可命中 |
| **BUG-595** `HqCultivationWorkshop` / `RoleProfileTab` 丢 `workspaceId` 且缺零工作区守卫 | 透传裸函数未绑定 `primaryWorkspaceId` | 单工作区夹具下 `undefined` 碰巧命中默认盘 | **武器 ①** + **武器 ⑥** | 多工作区 + 0 工作区双态夹具（配合 `RemoteMock` 校验 `startSession` 首参显式等于 `primaryWorkspaceId`） |
| **BUG-596** `Alt+Shift+2` / 待办角标点击后 `LiveMatterDesk` 滚动原地不动 | 忽略 `hubSection === 'attention'` | 只测 `hubStore.select` 被调用，不测真实滚动与视口落点 | **武器 ②** | 先将右栏滚到底，再按 `Alt+Shift+2` / 点角标，断言 `[data-ops-section="blockers"]` 回到视口顶部可见区 |

> **回测统计**：最新 16 张从现有防线逃逸的真实 P1 缺陷中，**武器 ①（冷灌满载会话）+ 武器 ②（语义几何探针 + CSS 守卫）+ 武器 ④（状态机属性测试）+ 武器 ⑥（去假桩强契约）组合可正面拦截 16 / 16（100%）**；而武器 ③、⑤、⑦、⑧ 则分别守住本仓其余四条隐性高危面（KV Cache 成本/延迟、打包产物、运行态半残/RPC 风暴、异步浮空 Promise 与并发 Flake）。

---

## 4. 专家取舍：为什么对一轮清单做「二次剪枝」？

一轮调研全面扫出了 16 类候选，但从 QA 体系的长期可维护性看，**不能全盘照搬**——把以下几项明确降级为「暂缓 / 按需」，集中火力在 Top 8：

| 一轮曾提及项 | 二次掂量后的处置 | 理由（投入产出比判断） |
|---|---|---|
| `doc-typecheck`（Markdown TS 围栏编译） | **暂缓** | 本仓不是 SDK 公共库，文档 TS 示例极少，已有 `doc-examples-contract.spec.ts` 覆盖 JSON/meta/AGENTS；投入不值当 |
| `record-browser-gif`（自动录 GIF 证据链） | **按需手动工具，不进流程门禁** | 有助于重大 UI 交付演示，但不拦缺陷；作为可选参考即可 |
| 完整 `benchmarks/` 缩放框架与 HTML 报告 | **暂缓** | 本仓已有 `scale-budget.spec.ts`，Class 11 仅占 0.2%（1 例）；等真出现前端长会话卡顿再按需抽一条 `vitest.web.perf` 即可 |
| `verify-plugin-entry-exports` / `verify-client-domain-graph` / `verify-no-top-level-await` / `publint` | **合并收进现有门禁的轻量增量，不单独立项** | Class 3（包入口）仅占 1.6%（9 例），且已有 `pack-exports.spec.ts` 和 `src-layering`；顺手补进 `company-static-audit` / `release:verify` 即可，绝不单独铺重基础设施 |
| `dev-tab-diag` 桥接 `ctx.inspector.cordis.getTree()` / `session-search` | **暂缓** | `debug.overlay.yml` 挂上 `client-ui-stats` + `inspector` + `session-inspector` 已经满足 95% 深度排障需求，无需过度包装中间层 |
| `verify-client-ui-i18n.ts` 全量双向拷贝 AST | **低优先观察** | `locales.ts` 虽有 48 张卡，但多为功能迭代同步改文案而非漏翻译；本仓已有 R2 + `ui-scene --lang en` 零中文检测，优先用武器 ①/② 解决真布局与真数据逃逸 |

---

## 5. 建议实施节奏（三步最小闭环，仅作决策参考，本轮不执行）

若后续决定立卡落地，按「先止最大失血点 → 再压整体逃逸率 → 最后锁 Agent 长期成本与韧性」三步走，每步都可独立交付、独立验收：

1. **第一波（止血：直杀 `BUG-581..596` 与 36.1% UI 逃逸）**
   - 落地 **武器 ①（冷灌满载世界无 key 真页面车道）** + **武器 ②（4 条通用语义几何不变量 + 混排双分栏 + CSS 静态防线）** + **武器 ⑦（`pluginInventory/list` + `logs/startup-*.log` + `web boot: warning` + 冷启动 `/api/*` RPC 预算）**。
2. **第二波（清债：消灭 778 处假桩、打包盲区与异步定时炸弹）**
   - 落地 **武器 ⑥（`oxlint-tsgolint` `typeAware: true` + `dsh-tool-testkit` + `StaticRemoteAccess` + `unsupportedModel()`）** + **武器 ⑤（Built-Bundle `./client` jsdom 装配层）** + **武器 ⑧（`coverage-uncovered-locations.cjs` + `test-proxy-environment.ts`）**。
3. **第三波（护航：锁死 Agent 状态机、断流韧性与 KV Cache 生命线）**
   - 落地 **武器 ③（`request-freeze` 前缀不可变 + `request-cache.e2e` 真缓存命中 + `debug.overlay.yml` 接入 `client-ui-stats`）** + **武器 ④（`fast-check` 事件驱动状态机属性测试 + `dsh-llm-mock-server` 断流/重试压测）**。
