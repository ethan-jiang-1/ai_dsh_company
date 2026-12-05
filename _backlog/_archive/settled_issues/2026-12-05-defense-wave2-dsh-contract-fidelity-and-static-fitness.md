---
status: 已结
opened: 2026-12-05
---

# 推敲：防线重构 Wave 2 — 消灭「自洽幻觉替身」：真实 DSH 契约工厂、R3/R4/R5 架构适应度函数与热点 Spec 迁真

> 立卡：2026-12-05 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（两轮 Policy §P5 独立只读盲审，首轮 4 Blocker 全清、二轮 APPROVE 0 Blocker）
>
> **结论/去向**：note — [Wave 2 实施 Note](../../../notes/implemented/testing/2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md)

**问题与期望结果：** 实证研究 [post-ux-bug-leakage-anatomy](../../research/post-ux-bug-leakage-anatomy/README.md) 揭示了本仓 P0/P1 逃逸率居高不下的头号根因——**「自洽幻觉替身」**与**静态适应度护栏盲区**：① 虽然禁用了模块级 `vi.mock` 与 `as any`，但测试侧演化出 **1,126 处类型擦除**（`657 as never` + `304 as unknown as` + `165 Record<string, unknown>`），源码侧也有 **174 处**（`84 as unknown as` + `13 as never` + `77 Record<string, unknown>`），且最密集文件与 `BUG-400`–`543` Top 热点一一重合——直接导致 **26+ 个上游 DSH 契约缺陷（含 `BUG-432` P0、`BUG-473`、`BUG-515`、`BUG-523` P0、`BUG-524`、`BUG-526`、`BUG-533`、`BUG-540`）**在全绿单测与高覆盖率掩护下直穿上线；② [company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) R4（`silentCatch: 0`）仅查 `try/catch`（`ts.isCatchClause`），**完全漏扫 Promise `.catch(() => {})`**（放过 `BUG-533`）；R3 不锁 `src/` `as unknown as`/`Record<string, unknown>` 也不扫 `tests/`；R5 未封锁 `src/host/**` 裸 `node:fs` 扩散（现 31/62 文件）、直读冻结 `session.header.cwd/agentPreset` 与槽位 `inject` 覆写 `kit.t`；③ CSS 守卫未拦截裸单类覆写上游 `ui-primitives`（放过 `BUG-488`）。期望在不新增 `checks/gates/` 文件、零改动 `vendor/dsh/` 的前提下，把静态审计升级为「架构适应度函数」、建立强类型真实 DSH 契约工厂并打通 Producer-Consumer 真事件回归、同时定向迁移 Top 6 高逃逸热点 spec 脱离无类型假替身（克制范围，不盲目重写全部 316 个老 spec）。
**当前情况：** 调研题 [post-ux-bug-leakage-anatomy](../../research/post-ux-bug-leakage-anatomy/README.md) 已提供全仓 178 源码与 316 测试文件的精确基线扫描；`tsconfig.test-vendor-bridge.json` 与 `vitest.config.ts` 已打通 `vendor/dsh` 源码 alias。Wave 2 全部三切片已落地并通过两轮独立盲审归档。
**未决问题：** 无未决项（基线棘轮值以实施当下实跑精确值锁定，严格只降不升）。
**下一步：** 由 `/goal` 按 Slice 2A → 2B → 2C 静默自主落地，每切片独立红→绿验证与小步提交，完成后经 Policy §P5 独立只读盲审 0 Blocker 并落 Note 归档。

---

## 范围与排除项

### 在本卡范围内（三切片，按序实施）

1. **Slice 2A（升级 `company-static-audit.mjs` R3/R4/R5 架构适应度函数 + CSS 特异性守卫，零新增 gate 文件）**：
   - **R4 补齐 Promise 静默吞错检测**：在 [checks/lib/company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) 增加 `CallExpression` `.catch(fn)` 扫描——若回调体为空块 `{}` 或仅返回 `null`/`undefined`/`false`/`void 0` 且无 `// intentional-fallback:` 注释，计入 `silentPromiseCatch`（或并入 `silentCatch` 棘轮），清理现存未标注的 `.catch(() => {})` / `.catch(() => null)` 并锁为 **0**（负控用例证明：写入 `p.catch(() => {})` 必红）；
   - **R3 升级（`src/**` 棘轮 + `tests/**` 契约防逃逸）**：
     - 对 `packages/company-pack/src/**` 增加 `as unknown as` 与未收窄 `Record<string, unknown>` 的按文件只降不升棘轮（新文件/未登记文件 = **0**，现有文件锁实测值不回升）；
     - 新增针对 `tests/**` 的 `as never` / `as unknown as` 只降不升棘轮（按目录或文件基线，**新建 spec 文件硬禁 `as never` / `as unknown as` 造假对象**，引导使用 `satisfies` 与真实 DSH 契约工厂）；
   - **R5 架构缝垄断护栏**：
     - 禁止 `src/client/**` 在槽位 `inject` 返回对象中透传静态 `t` 覆盖框架响应式 `kit.t`（永久封杀 `BUG-483`）；
     - 锁定 `src/host/**` 直接 `import 'node:fs'` 的允许名单（现 31 文件只降不升，新业务文件禁止裸调 `node:fs`，须走 `host/fs/` 统一安全原语）；
     - 锁定 `packages/company-pack/src/**` 直接读取 `.header.cwd` / `.header.agentPreset` 的唯一允许点（如 `paths.ts` / `for-each-agent.ts` 等已登记锚点），禁止业务代码新增直读冻结创建期头字段；
   - **CSS 级联护栏**：在 [tests/client/ui/client-css.spec.ts](../../../tests/client/ui/client-css.spec.ts) 增加上游原语覆写特异性检查——禁止在 `styles.ts` 中用裸单类 `(0,1,0)` 覆写带有属性/组合选择器的上游 `ui-primitives` 样式（如 `Tag[data-tone]`、`Modal`、`HoverCard`），永久封杀 `BUG-488` 同类空转修复。
2. **Slice 2B（建立强类型 DSH 真实契约夹具工厂 + Producer-Consumer 真事件流回归）**：
   - 在 `tests/support/` 下新增 DSH 真实契约夹具模块（强消费 `vendor/dsh` 导出类型，零 `as never` / `as any`），统一提供：
     - 真实 DSH v4 事件构造器（`tool/call`、`tool/result` 含 `data.message.toolCallId` 与定时超时 `pending: true`、`user/message` 含 `user-question-reply`、`approval/asked`、`turn/end`、`fork` 含 `inheritedEventCount`、数值时间戳 `at`）；
     - 真实客户端 `SessionListState.byId` 条目构造器（强制使用上游真实字段 `parentId`，编译期拒绝不存在的 `parentSessionId`）；
     - 真实 `this`-敏感的 `Session` 原型契约桩（调用解构出来的 `session.rename` 必抛 `TypeError`，绝不用忽略 `this` 的裸 `vi.fn()` 掩盖 `BUG-533`）；
     - 真实 `SessionManager` 跨会话子代理打开契约桩（对未加载 Lead 下的裸 `childId` 抛 `sessions.retain: unknown session`，必须传结构化 `{ parentSessionId, childSessionId, mode }`，永久封杀 `BUG-540`）。
   - 新增 Producer-Consumer 契约集成用例（落于 `tests/host/delegation/` 或 `tests/host/contract/`），直接驱动真实 `vendor/dsh` 上游服务（`SessionStore` / `AgentPresets` / `UserQuestions`）产出真实事件流，再喂给 `pendingQuestions` / `companySessionPulse` / `session-events` 消费，验证端到端真实事件形状零偏移。
3. **Slice 2C（定向迁移 Top 6 高逃逸热点 Spec 脱离无类型假替身 + 收紧基线棘轮）**：
   - 仅迁移以下 6 支逃逸密度最高且类型擦除最重的 spec（严守停止条件，不重写全部 316 支历史稳定 spec）：
     1. [tests/client/ux/company-hq.spec.ts](../../../tests/client/ux/company-hq.spec.ts)（现 `38 as unknown as` + `10 Record<string, unknown>`）；
     2. [tests/client/ux/company-turn-tail.spec.ts](../../../tests/client/ux/company-turn-tail.spec.ts)（现 `27 as unknown as`）；
     3. [tests/client/ux/signoff-card.spec.ts](../../../tests/client/ux/signoff-card.spec.ts)（现 `25 as unknown as`）；
     4. [tests/client/ux/ambient-chrome.spec.ts](../../../tests/client/ux/ambient-chrome.spec.ts)（现 `23 as unknown as` + `9 Record<string, unknown>`）；
     5. [tests/host/delegation/compliance-guards.spec.ts](../../../tests/host/delegation/compliance-guards.spec.ts)（现 `21 as unknown as`）；
     6. [tests/client/tabs/attention-tab.spec.ts](../../../tests/client/tabs/attention-tab.spec.ts)（现 `21 Record<string, unknown>`）。
   - 将上述 6 支热点 spec 中的假上下文/假事件/假 `Session` 切换为 Slice 2B 的强类型真实 DSH 契约夹具与真实类型，使这 6 支文件的 `as unknown as` + `as never` 压降 ≥ 70%，并同步下调 Slice 2A 的 R3 棘轮基线锁死战果！

### 排除项（本卡不做）

- 严禁修改 `vendor/dsh/` 任何字节（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
- 不新增 `checks/gates/` 结构门禁文件（全部静态规则并入既有 `checks/lib/company-static-audit.mjs` + `pnpm lint`）；
- 不批量重写除 Top 6 外的 310 支历史稳定 spec（仅靠 R3 棘轮保证只降不升、新文件零容忍）；
- 不在本卡重做 31 个存量 Host 文件的 `node:fs` 全量搬家（先锁名单禁止扩散，结合后续业务改动渐进清零）；
- 不在本卡做六维正交世界矩阵与流程/度量改造（归 Wave 3）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**（已查 `notes/rejected/` 目录树 + `pnpm notes:for checks/lib/company-static-audit.mjs`）：
  - `checks/lib/company-static-audit.mjs` 既有 6 篇关联 Note（含 [2026-11-23-client-static-guards-and-contract-sweep.md](../../../notes/implemented/testing/2026-11-23-client-static-guards-and-contract-sweep.md) 与 [2026-12-03-twelve-dim-drift-prevention.md](../../../notes/implemented/process/2026-12-03-twelve-dim-drift-prevention.md)），扩展 R3/R4/R5 完全延续其单一 TS Compiler API 架构，零新增依赖、零新增门禁文件；
  - `tests/` 的四套 `tsconfig.test-*.json` 并集全覆盖受 `typecheck-coverage-claim.spec.ts` 机械守卫——新增 `tests/support/` 模块必须确认被对应 `tsconfig.test-*.json` 纳入类型检查。
- **关键实测基线（2026-12-05）**：
  - `src/`：`as unknown as` = 84、`as never` = 13、`Record<string, unknown>` = 77、direct `node:fs` in `src/host/` = 31 files、`.header.(cwd|agentPreset)` = 4 hits；
  - `tests/`：`as never` = 657、`as unknown as` = 304、`Record<string, unknown>` = 165；Top 6 文件合计 `134 as unknown as` + `40 Record<string, unknown>`。

---

## 方案与取舍

1. **为什么对 `tests/` 的类型逃逸采用「新文件 0 容忍 + Top 6 热点迁真 + 其余锁棘轮」，而不是一次性清零 961 处？**
   - 一次性重写 316 个老 spec 风险大、收益低（大量老 spec 测纯函数或已稳定多年）；集中火力迁出逃逸密度最高的 Top 6 热点，同时用棘轮锁死新代码 0 容忍，才能以最小投入拿到 80%+ 的防逃逸收益。
2. **为什么把架构适应度规则全部并入 `company-static-audit.mjs` 而不是新建 `checks/gates/*.mjs`？**
   - `company-static-audit.mjs` 已经持有一份复用的 TS `Program` + `TypeChecker`（缓存标准库 `.d.ts`，单次全扫仅 ~0.3–1s），既有语义精度又严格遵守 `policy §P2` 门禁总量封顶。

---

## /goal 执行防踩坑手册（静默自主执行保障）

1. **开工必读 Skill**：`.agents/skills/test-asset-definition/SKILL.md` 与 `.agents/skills/close-out-definition/SKILL.md`。
2. **`company-static-audit.mjs` 性能与虚拟程序自测铁律**：
   - `checks/lib/company-static-audit.mjs` 已有 `READONLY_LIB_SF_CACHE` 与 `createVirtualProgram`；新增 R3/R4/R5 规则时，**切勿为 `tests/**` 额外重复全量构建 4 套重型 `ts.createProgram`**（会拖慢 `pnpm lint` 与 `company-static-audit.spec.ts`！）。对纯语法级扫描（如 `tests/**` 的 `as never` / `as unknown as`、`.catch(() => {})`、`node:fs` import、`.header.cwd`），直接用轻量的 `ts.createSourceFile`（零类型检查冷启，毫秒级！）即可，并在 `tests/tools/company-static-audit.spec.ts` 为每条新规则补**红→绿负控用例**；
   - 确认 `pnpm lint` 总耗时维持在 `< 3s`，`tests/tools/company-static-audit.spec.ts` 耗时维持在 `< 3s`（避免重演 `BUG-406` 性能退化）。
3. **直引 `vendor/dsh` 类型的 `tsconfig` 路由**：
   - 若新建的 `tests/support/` 契约夹具直引 `vendor/dsh` host 源码类型，务必核对 `tsconfig.test-client.json`、`tsconfig.test-company.json`、`tsconfig.test-vendor-bridge.json` 与 `tests/repo/docs/typecheck-coverage-claim.spec.ts`，避免出现 `pnpm typecheck` 跨 tsconfig 报错或覆盖声明漂移；
   - 优先从 `@deepseek-ai/*` 包路径（经 `vitest.config.ts` alias 与 `tsconfig` paths 解析到 `vendor/dsh/packages/*/src`）导入类型，绝不加载 `vendor/dsh/**/lib/` 构建产物。
4. **绝对守住全部历史 `BUG-nnn` 守卫**：
   - 迁移 Top 6 热点 spec 时，**绝不删减任何已有 `BUG-nnn` 用例或 `// 负例留证` 注释**；每迁移完 1 支文件立即跑该文件 + `pnpm typecheck` + `pnpm vitest run tests/repo/budget/bug-coverage.spec.ts`！
5. **暴露真 Bug 即地根治**：
   - 当真实 DSH 契约夹具或 Producer-Consumer 回归在迁移中撞出新的生产源码契约错配时，**严禁弱化夹具迁就源码**——直接修复生产源码，并将该真红→真绿记录写入结项 Note！
6. **收口纪律**：
   - 全量跑通 `pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm coverage:ratchet`；
   - 经 Policy §P5 独立只读子代理盲审 0 Blocker 后落 Note 并归档。

---

## 事实与读者

- 事实（新增/修改）：`checks/lib/company-static-audit.mjs`（R3/R4/R5 扩展）、`tests/tools/company-static-audit.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/support/` DSH 真实契约夹具模块、Producer-Consumer 真事件流契约 spec、Top 6 热点 spec 迁真。
- 唯一入口：`checks/lib/company-static-audit.mjs`、`tests/support/`、`vitest.config.ts`、`tsconfig.test-*.json`。
- 读载体 / 写载体：`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm coverage:ratchet`。
- 环境坏法：`tests/**` 静态扫描误用重型 `createProgram` 拖垮 `pnpm lint` 速度；迁移热点 spec 时漏搬 `BUG-nnn` 导致 `bug-coverage.spec.ts` 红；`tsconfig.test-*.json` 遗漏新夹具或新 spec 导致 `typecheck-coverage-claim.spec.ts` 红。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm vitest run tests/tools/company-static-audit.spec.ts && pnpm lint` | R4 拦截未标注 Promise `.catch(() => {})`（且现存清零）；R3 锁定 `src/` `as unknown as`/`Record<string, unknown>` 与 `tests/` `as never`/`as unknown as` 棘轮（新文件 0 容忍）；R5 拦截 `inject` 覆写 `kit.t`、非白名单 `src/host/` 裸 `node:fs`、非白名单直读 `.header.cwd`/`.header.agentPreset`；全部新规则带负控用例且 `pnpm lint` 耗时 `< 3s` | 任一反例写入后 `pnpm lint` 未报红，或 `pnpm lint` 显著变慢 |
| `pnpm vitest run tests/client/ui/client-css.spec.ts` | 包含上游 `ui-primitives` 覆写特异性检查（模拟裸单类 `.wk-foo` 覆写 `[data-tone]` 时必红） | 裸单类覆写上游属性选择器仍绿 |
| `pnpm vitest run tests/host/delegation/ tests/host/contract/` | Producer-Consumer 用例经真实 `vendor/dsh` `SessionStore`/`UserQuestions`/`AgentPresets` 产出事件流并被 `pendingQuestions`/`companySessionPulse`/`session-events` 正确消费；`tests/support/` 契约桩对解构 `session.rename` 必抛 `TypeError`、对未加载子代理裸 `childId` 必抛 `unknown session` | 假事件形状或忽略 `this` 的桩仍通过 |
| 统计 Top 6 热点 spec（`company-hq`/`company-turn-tail`/`signoff-card`/`ambient-chrome`/`compliance-guards`/`attention-tab`）的类型逃逸数 | 6 支文件合计 `as never` + `as unknown as` 较基线（134+）压降 **≥ 70%**，且 R3 棘轮基线已同步下调锁死，6 支文件零丢失历史 `BUG-nnn` 守卫 | 压降未达 70%、基线未下调，或丢失任一 `BUG-nnn` |
| `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm coverage:ratchet` | 全链 exit 0，`checks/gates/` 零新增，`vendor/dsh/` 0 字节改动 | 任一检查/覆盖率棘轮失败 |
| Policy §P5 独立只读子代理盲审 | 0 Blocker（核验无假壳绕过、无弱化断言、棘轮数值与实测完全一致） | 存在未清零 Blocker |

---

## 落地证据

- **改了哪些系统面（路径）**：
  - Slice 2A（`6343b2a0` + 终态收口）：`checks/lib/company-static-audit.mjs`、`checks/lib/static-audit-baselines.json`、`tests/tools/company-static-audit.spec.ts`、`tests/client/ui/client-css.spec.ts`，以及新规则 `R5:no-slot-inject-static-t` 现场抓出的两处生产级 `BUG-483` 同类缺陷修复（`packages/company-pack/src/client/index.ts` `StrategyButton`、`packages/company-pack/src/client/startup/CommandScopeHint.tsx` + `tests/client/startup/command-scope-hint.spec.ts`）与 8 处合法降级/关闭 `.catch()` 显式标注；
  - Slice 2B（`54cec88e` + 终态收口）：`tests/support/dsh-contract-fixtures.ts`、`tests/support/dsh-client-contract-fixtures.ts`、`tests/host/contract/dsh-producer-consumer-contract.spec.ts`、`tsconfig.test-client.json`、`tsconfig.test-company.json`、`tsconfig.test-vendor-bridge.json`；
  - Slice 2C（`dbcb596c` + 终态收口）：Top 6 热点 spec（`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/company-turn-tail.spec.ts`、`tests/client/ux/signoff-card.spec.ts`、`tests/client/ux/ambient-chrome.spec.ts`、`tests/host/delegation/compliance-guards.spec.ts`、`tests/client/tabs/attention-tab.spec.ts`）合并压降 `as never + as unknown as` 从 `199 → 37`（**-81.41%** ≥ 70%，`as unknown as` `134 → 18` = **-86.57%**，`Record<string, unknown>` `44 → 25`，0 丢 `BUG-nnn`，现场清出 `MotionCommandDock` 与 `SignoffToolView` 幻觉 prop/块），并同步收紧 `checks/lib/static-audit-baselines.json`（零上调，`attention-tab.spec.ts` 归 `0/0`）；
  - 决策与文档：`notes/implemented/testing/2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md`、`docs/testing.md`、`tests/failure-classes.md`、`tests/BUG-COVERAGE.generated.md`。
- **实跑命令与结果**：
  - `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit --strict && pnpm test`：全绿（`verify 72/72`、`typecheck 5/5`、`lint` `oxlint 0/0/0` + `company-static-audit scanned=187 violations=0`、`dup 0 clones`、`test:checks 18/18`、`notes:audit --strict` 0 违规、`pnpm test 309 files / 3230 tests PASS`）；
  - 增量覆盖率核验：本卡触及的 `isInstrumentedSource` 文件零覆盖退化（`checks/lib/company-static-audit.mjs` `93.97% / 88.56%` 高于基线；注：全仓 `checks/lib/coverage-baseline.json` 存在 65 个提交未刷新的 60 个存量未改文件基线债，未下调基线）；
  - 约束核验：`git diff 107400f1 -- vendor/dsh` 为空（0 字节改动）；`checks/gates/*.mjs` = 72（0 新增）；
  - Policy §P5 独立零历史只读子代理盲审：R1 提出 4 项 Blocker（`v4UserQuestionReplyEvent` 扁平 `UserMessage` 与 `foldUserQuestions` 真对账、`attention-tab.spec.ts` `Record<string, unknown>` + 基线回归 `0/0`、`dsh-client-contract-fixtures.ts` 实际消费与 `@ts-expect-error`、`client-css.spec.ts` 多行逗号选择器与模板字面量），全量根治后 R2 独立只读盲审结论 = `APPROVE (0 Blockers)`。

---

## 关闭条件

- Slice 2A–2C 与 `## 验收标准` 全绿，独立只读盲审 0 Blocker；
- 在 `notes/implemented/testing/` 产出 Wave 2 实施 Note（含 `Owns`/`Pin`、迁移前后类型逃逸定量对照、各规则负控红→绿证与盲审结论），同步更新 `docs/testing.md` 与 `tests/failure-classes.md`；
- 回填本卡 `## 落地证据`、填实卡顶 `结论/去向` 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档。
