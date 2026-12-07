# Agent Note: 防线重构 Wave 2 — 真实 DSH 契约工厂、R3/R4/R5 架构适应度函数与热点 Spec 迁真

Status: implemented

> Owns: `tests/support/dsh-contract-fixtures.ts`
> Pin: `tests/host/contract/dsh-producer-consumer-contract.spec.ts`
> Supersedes: 无

> （2026-12-05）

## 问题

[post-ux-bug-leakage-anatomy](../../../_backlog/_archive/research/post-ux-bug-leakage-anatomy/README.md) 暴露出近期 P0/P1 逃逸的头号结构根因——「自洽幻觉替身」与静态适应度盲区：
1. 测试侧累积了大量 `as never` 与 `as unknown as` 类型擦除，把上游不存在的字段（如 `data.callId`、`parentSessionId`、`kind: 'settled'`）或忽略 `this` 的裸函数桩写进绿灯单测，掩盖了 26+ 个与 `vendor/dsh` 真实运行时契约错配的缺陷（含 `BUG-432`、`BUG-473`、`BUG-515`、`BUG-523`、`BUG-526`、`BUG-533`、`BUG-540`）；
2. [company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) R4 仅查同步 `try/catch`，漏扫 Promise `.catch(() => {})` / `.catch(() => null)`；R3 未对 `src/` 的 `as unknown as`/`Record<string, unknown>` 与 `tests/` 的 `as never`/`as unknown as` 设棘轮；R5 未封锁槽位 `inject` 返回静态 `t`、`src/host/**` 裸 `node:fs` 扩散与冻结 `.header.cwd`/`.header.agentPreset` 直读；
3. [client-css.spec.ts](../../../tests/client/ui/client-css.spec.ts) 未拦截用裸单类 `(0,1,0)` 覆写上游 `<Tag>`/`<Modal>`/`<HoverCard>` 样式的空转修复（`BUG-488`）。

## 决定

不新增 `checks/gates/` 结构门禁、零改动 `vendor/dsh/`，按三切片落地架构适应度与契约迁真：

1. **R3/R4/R5 架构适应度函数与 CSS 原语特异性守卫**：
   - 在 [company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) 配合 [static-audit-baselines.json](../../../checks/lib/static-audit-baselines.json) 新增：R4 `silentPromiseCatch` 棘轮锁零（清理并标注现存 8 处合法降级/关闭 `.catch()`）；R3 按文件只降不升棘轮锁死 `src/` `as unknown as`/`Record<string, unknown>` 与 `tests/` `as never`/`as unknown as`（经轻量 `ts.createSourceFile` 扫描，新文件零容忍）；R5 拦截 `src/client/**` 槽位 `inject` 返回静态 `t`（首跑即抓出并根治 [index.ts](../../../packages/company-pack/src/client/index.ts) `StrategyButton` 与 [CommandScopeHint.tsx](../../../packages/company-pack/src/client/startup/CommandScopeHint.tsx) 两处生产级 `BUG-483` 同类缺陷）、锁死 `src/host/**` 裸 `node:fs` 白名单与冻结 `.header.cwd`/`.header.agentPreset` 读点白名单；
   - 在 [client-css.spec.ts](../../../tests/client/ui/client-css.spec.ts) 用真实 TSX AST 收集 `src/client/**/*.tsx` 传给 `<Tag>`/`<Modal>`/`<HoverCard>` 的类名，禁止全局/模块 CSS（原 `styles.ts`，现已拆入 `global.css` 与 `*.module.css`）用裸单类 `(0,1,0)` 覆写其颜色/边框/宽高样式。
2. **强类型 DSH 真实契约工厂与 Producer-Consumer 集成回归**：
   - 新增 [dsh-contract-fixtures.ts](../../../tests/support/dsh-contract-fixtures.ts) 与客户端分离件 [dsh-client-contract-fixtures.ts](../../../tests/support/dsh-client-contract-fixtures.ts)（零 `as never` / 零 `as unknown as`，客户端分离避免 `ISessions` 与 Host `SessionStore` 的 Cordis 声明合并冲突），提供严格对齐上游 `UserMessage` / `DeliverablesPresented` / `TurnEndReason` 形状的真实 v4 事件构造器、`SessionSummary` / `makeSessionsHook`（强制 `parentId` 并在 [attention-tab.spec.ts](../../../tests/client/tabs/attention-tab.spec.ts) 中直接消费并带 `@ts-expect-error` 编译期否定 `parentSessionId`）、`this` 敏感 `ThisSensitiveSessionStub` 与跨会话子代理 `SubagentContractSessionManager`；
   - 新增 [dsh-producer-consumer-contract.spec.ts](../../../tests/host/contract/dsh-producer-consumer-contract.spec.ts)，直驱真实 `SessionStore` + `SessionProjectionRegistry` + `JsonlSessionPersistence`（含 `store.fork()` `inheritedEventCount > 0`），并导入上游真实 `foldUserQuestions`，向 `foldUserQuestions` / `pendingQuestions` / `companySessionPulse` / `session-events` 喂真实事件流与夹具构造器验证三向同构。
3. **Top 6 高逃逸热点 Spec 迁真并下调棘轮**：
   - 定向迁移 `company-hq.spec.ts`、`company-turn-tail.spec.ts`、`signoff-card.spec.ts`、`ambient-chrome.spec.ts`、`compliance-guards.spec.ts`、`attention-tab.spec.ts` 使用强类型 `Partial<Props>` 工厂与真实 DSH 事件/契约桩（期间直接暴露并清理 `MotionCommandDock` 不存在的 `session`/`input` 与 `SignoffToolView` 幻觉 `kind: 'settled'` 块），合并压降 80%+ 类型逃逸且零丢失 `BUG-nnn` 守卫，同步下调 [static-audit-baselines.json](../../../checks/lib/static-audit-baselines.json) 锁死战果。

## 备选方案

1. **一次性重写全部 310+ 支历史稳定 spec 清零所有类型逃逸**：被否。改动面过大易引入噪声且收益递减；对新文件零容忍 + 定向迁出 Top 6 高密度热点 + 其余锁只降不升棘轮，性价比最高。
2. **把新增静态规则拆进独立 `checks/gates/*.mjs` 门禁**：被否。违背 `policy.md §P2` 门禁总量封顶，且 `company-static-audit.mjs` 已持有缓存的 TS 编译程序。
3. **在客户端和宿主共用同一份引入 `@deepseek-ai/dsh-api-session-controller/client` 的 fixture 文件**：被否。该包声明合并 `Context.sessions: ISessions`，放入 `tsconfig.test-vendor-bridge.json` 会与宿主 `SessionStore` 冲突；拆分客户端与宿主通用两件零冲突。

## 后果

- **买到**：新增静态适应度规则在 `pnpm lint` 秒级拦住静默 Promise `.catch`、新测试类型擦除、槽位静态 `t` 覆盖与裸 `node:fs`/冻结头扩散；上线前即清掉两处生产静态 `t` 克隆和两处旧测试幻觉 prop；真实 `SessionStore` + `SessionProjectionRegistry` 保障事件 Producer↔Consumer 零偏移；Top 6 热点逃逸大幅压降并被棘轮永久锁死。
- **付出**：新增测试文件默认禁止 `as never` / `as unknown as`，须使用 `satisfies`、`Partial<ComponentProps<...>>` 或 `tests/support/dsh-*contract-fixtures.ts`；新增合法降级 Promise `.catch()` 须显式写 `/* intentional-fallback: <理由> */`。
- **显式未覆盖缺口**：除 Top 6 外的存量老 spec 仍按 [static-audit-baselines.json](../../../checks/lib/static-audit-baselines.json) 渐进消化；存量 31 个 `src/host/**` 裸 `node:fs` 文件只锁不增、随后续改动迁入 `host/fs/`；六维正交世界矩阵、客户端单一作用域缝与双引擎流程度量归 Wave 3。

## 验证

- 静态适应度与 CSS 原语特异性：[company-static-audit.spec.ts](../../../tests/tools/company-static-audit.spec.ts)（R4 Promise `.catch`、R3 `src`/`tests` 棘轮、R5 静态 `t`/裸 `node:fs`/冻结头白名单全带虚拟程序与临时盘负控）与 [client-css.spec.ts](../../../tests/client/ui/client-css.spec.ts)（裸单类 `.wk-session-pulse-tag-outline { color: red; }` 覆写 `<Tag>` 必红）。
- 真契约 Producer-Consumer 集成：[dsh-producer-consumer-contract.spec.ts](../../../tests/host/contract/dsh-producer-consumer-contract.spec.ts)（改读不存在 `data.callId` 或去掉 `inheritedEventCount` 守卫即红；解构 `session.rename` 必抛 `TypeError`，裸子代理 `retain` 必抛 `unknown session`）。
- Top 6 热点迁真与基线锁紧：`pnpm lint`、`pnpm typecheck` 与 [bug-coverage.spec.ts](../../../tests/repo/budget/bug-coverage.spec.ts)（向任一已迁热点回增 `as never` / `as unknown as` 或删任一 `BUG-nnn` 守卫即红）。
