# Agent Note: 防线重构 Wave 3 — 六维正交世界矩阵、客户端单一作用域与槽位缝、平台红区登记与双引擎工程纪律

Status: implemented

> Owns: `packages/company-pack/src/client/contract/scoped-store.ts`
> Pin: `tests/host/contract/host-world-matrix.spec.ts`
> Supersedes: 无

> （2026-12-05）

## 问题

防线重构调研暴露出除上游契约假替身（Wave 2）与真浏览器缺位（Wave 1）外的第三重结构根因——「单世界假设」与客户端缺少不可绕过的单一架构缝：
1. Host 与 Client 新能力长期在「单工作区 × 主公司会话 × 静止 preset/cwd」下单点验证，导致非公司 `standard` 隔离、次工作区、多拓扑（`subagent`/`fork`/`archived`）、运行期热切换、物理文件系统（symlink/大小写/别名根/停写闸）与异常边界 6 大正交维度反复跨波次复发；
2. 客户端多个自定义状态仓与 UI 槽位各自手写隔离键与 `isCompanySession` / `locale: COMPANY_NS` 守卫，容易漏防串盘（`BUG-451`/`452`/`454`）或覆写响应式 `kit.t`（`BUG-483`）；
3. 平台红区外挂（`workshop-sessions.ts` 动态藏行样式与 `DreamTeamHeroMark` 兄弟节点隐藏）未显性登记退役条件；[escape-rate-audit.mjs](../../../checks/audit/escape-rate-audit.mjs) 仅报宏观逃逸率，看不见 14 天高频复发模块链与源码/测试类型逃逸存量；开发环与收尾定义尚未固化 8 步结构化探索走查单与二次复发强制收敛法则。

## 决定

零改动 `vendor/dsh/`、零新增 `checks/gates/` 或 `probes/` 文件，按三切片落地长期自免疫防线：

1. **Host + Client 六维正交世界矩阵（Slice 3A）**：
   - 新增 [host-world-matrix.spec.ts](../../../tests/host/contract/host-world-matrix.spec.ts)（`shape: generator`，零 `as never`/`as unknown as`/`as any`，已接入 `tsconfig.test-vendor-bridge.json` 与 [generative.e2e.mjs](../../../checks/lanes/generative.e2e.mjs)），在真实 Cordis + 真实 `SystemPrompt`/`ToolRuntime`/`CommandRuntime`/`SessionStore`/`SessionProjectionRegistry` + 隔离临时双公司盘上一次性验证 D1–D6 六大维度；首跑即抓出并根治 [compliance-guards.ts](../../../packages/company-pack/src/host/delegation/compliance-guards.ts) 未校验 `isCompanyScopedPreset` 误拦 `standard` 会话写盘的真实生产缺陷；
   - 升级 [company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts) 纳入多维世界种子，动态遍历发现的全部公司会话 Chrome 槽与核心面板，验证 `standard` 零公司元素泄漏、双工作区 `ws-alpha`/`ws-beta` 切换零残留、子代理（`cwd: undefined` + `parentId`）待办不黑屏及归档会话过滤。
2. **客户端单一作用域与槽位包装缝 + 平台红区登记（Slice 3B）**：
   - 新增 [scoped-store.ts](../../../packages/company-pack/src/client/contract/scoped-store.ts)（`createScopedStore` 按 `(workspaceRoot, sessionId)` 分桶）并在 [startup-store.ts](../../../packages/company-pack/src/client/contract/startup-store.ts) 与 [company-identity.ts](../../../packages/company-pack/src/client/contract/company-identity.ts) 复用；
   - 新增 [company-slot-register.ts](../../../packages/company-pack/src/client/contract/company-slot-register.ts)（`registerCompanySlot` 强制 `locale: COMPANY_NS` 且经 `InjectWithoutStaticT` 在编译期拒绝 `inject()` 返回静态 `t`，`withCompanySessionGuard` 统一屏蔽 `standard` 非公司会话与 HQ 内嵌培养工坊），接入 [company-tab-registration.ts](../../../packages/company-pack/src/client/tabs/company-tab-registration.ts) 与 [CommandScopeHint.tsx](../../../packages/company-pack/src/client/startup/CommandScopeHint.tsx)；
   - 在 [client-ui.md](../../../docs/contracts/client-ui.md) 显式登记现存平台红区外挂（`workshop-sessions.ts`、`DreamTeamHeroMark`）及其上游 DSH 退役条件。
3. **诚实北极星度量与双引擎工程纪律（Slice 3C）**：
   - 升级 [escape-ledger.mjs](../../../tools/lib/repo/escape-ledger.mjs) 与 [escape-rate-audit.mjs](../../../checks/audit/escape-rate-audit.mjs)，在保持原有逃逸率与 13 失败类字段兼容的基础上，新增窗口高频跨波次复发热点链（`recurrenceHotspots`，`>= 3` 张卡/模块，目标 = 0）与 `static-audit-baselines.json` 源码/测试类型逃逸存量快照（`typeEscapeInventory`）；
   - 将收口前 8 步结构化探索走查单的主家落位 [.agents/skills/close-out-definition/SKILL.md](../../../.agents/skills/close-out-definition/SKILL.md)，并在 [dev-loop.md](../../../docs/guides/dev-loop.md) 与 [testing.md](../../../docs/testing.md) 固化平台红黄绿三区审问、UI/UX 垂直小切片与二次复发强制收敛架构缝四条长期纪律（全部严守 `doc-budget` 5% headroom）。

## 备选方案

1. **顺手大规模拆分 `company-hq.tsx` 与 `styles.ts`**：被否。无业务需求驱动的大面积纯重构易在样式级联与导入面上引入回归；按 Boy Scout Rule 留待后续业务改动在六维矩阵与真浏览器对比度车道护持下渐进拆分。
2. **立刻重写 HQ 培养工坊以消除 `workshop-sessions.ts` 红区藏行外挂**：被否。涉及高风险产品交互形态改动；先登记红区边界与上游 DSH 退役条件、用六维矩阵与红黄绿三区纪律遏止新增外挂，风险收益比最优。
3. **把 8 步结构化探索走查单全文塞进 `docs/guides/dev-loop.md` 并申请调高 `doc-budget`**：被否。违背 One Home Per Fact 与不盲提预算原则；正文主家落于 `close-out-definition/SKILL.md`，`docs/` 仅留精炼原则与链接。

## 后果

- **买到**：Host 与 Client 核心能力上线前即自动经受 6 大正交维度检验，首跑即拦截生产级 `compliance-guards.ts` `standard` 越界缺陷；客户端新增工作区/会话仓与槽位拥有单一防串盘、防静态 `t` 与防非公司泄漏原语；`escape-rate-audit.mjs` 让 14 天复发链与类型逃逸债一目了然。
- **付出**：新增客户端工作区/会话缓存须经 `createScopedStore`；新增公司槽位须经 `registerCompanySlot` / `withCompanySessionGuard`；14 天内二次复发模块禁再打第 3 个局部补丁。
- **显式未覆盖缺口**：`company-hq.tsx` 与 `styles.ts` 按后续业务改动渐进拆薄；`workshop-sessions.ts` 与 `DreamTeamHeroMark` 两处既有红区外挂待上游 DSH 补齐原生能力后按登记条件退役。

## 验证

- Host 与 Client 六维正交世界矩阵：[host-world-matrix.spec.ts](../../../tests/host/contract/host-world-matrix.spec.ts)（临时放行 `standard` 注入、`cd` 越界或去掉大小写归一均必红）与 [company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts)。
- 客户端单一作用域缝与槽位包装：[scoped-store.spec.ts](../../../tests/client/contract/scoped-store.spec.ts) 与 [company-slot-register.spec.ts](../../../tests/client/wiring/company-slot-register.spec.ts)（含 `InjectWithoutStaticT` `@ts-expect-error` 编译期反证与 `standard` 隔离守卫）。
- 北极星度量与文档预算：`node checks/audit/escape-rate-audit.mjs --self-test`、[escape-ledger.spec.ts](../../../tests/tools/escape-ledger.spec.ts)、[audit-scripts.test.mjs](../../../tests/checks/audit-scripts.test.ts) 及 `pnpm verify`。
