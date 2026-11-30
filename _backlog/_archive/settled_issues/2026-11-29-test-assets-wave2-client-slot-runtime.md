---
status: 已结
opened: 2026-11-29
---

# 推敲：测试资产整备 Wave 2 — `tests/client/` 全面迁移 `SlotTestRuntime`、清零类名断言与补齐 HMR 守卫

> 立卡：2026-11-29 ｜ 状态：已结（2026-11-29） ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — 独立只读盲审 `7aa3b396-fe25-40ef-981e-54adcac314a5` 两轮复核 PASS（0 Blocker）
>
> **结论/去向**：note — [Wave 2 实施 Note](../../../notes/implemented/testing/2026-11-29-test-assets-wave2-client-slot-runtime.md)

**问题与期望结果：** 2026-11-29 审计显示 `tests/client/`（91 文件 / 20,206 LOC）存在四重结构负债：① **25 支文件**手搓假 Cordis `ctx`/`slots`/`sessions`/`remote`/`locale` 服务，仅 1 支用过 DSH 原生 `SlotTestRuntime`；② **5 支客户端注册 spec 对 `dispose()` 零断言**（违背 DSH HMR-safety 铁律），`register-s2-ux.ts` 零直接单测；③ **27 支 UI spec（107 处）直接锁 `.wk-*` CSS 类名**（违背 `vendor/dsh/packages/client/AGENTS.md`「测用户可见行为」）；④ **23 支面板/i18n spec 按 SSR/DOM/en-shadow 碎片拆分**（其中 `tests/client/i18n/` 6 支是重复挂载面板的影子套件）。期望全面依托已接通的 `SlotTestRuntime.create()` + `LocaleRuntime` + `TestRemote`，消灭全部手写假 `slots`/`ctx`、补齐 100% HMR `dispose()` 覆盖、收敛碎片文件并清零组件行为测试里的 `.wk-*` 类名断言。
**当前情况：** Wave 0（`12de1183`）已把顶层 `@deepseek-ai/dsh-client-test-runtime` 接入 `vitest.config.ts` 与 `tsconfig.test-client.json` 并用 `company-slot-interactions.spec.ts` 跑通 16ms 真实 `SlotRenderer` 切语 + HMR 卸载示范。
**未决问题：** `happy-dom` vs `jsdom` 保持现状（`happy-dom` 已跑通 `SlotTestRuntime`；仅当具体 spec 撞到 `happy-dom` DOM 差异时按单文件切 `jsdom` 并登记理由）。
**下一步：** 用户以 `/goal` 触发本卡后，按 P0 → P1 → P2 三个独立可验证切片落地并独立盲审归档。

## 范围与排除项

- **在范围内**：
  1. **Slice 2A（P0：消灭全部手写假 `ctx`/`slots` + 补齐 5 处缺失 HMR `dispose()` + `register-s2-ux` 直测，6 文件 ~3,180 LOC）**：
     - 迁移并拆瘦 `tests/client/ux/company-hq.spec.ts`（1,627L 巨无霸拆为纯逻辑视图模型 spec + `SlotTestRuntime` 注册/交互 spec）；
     - 迁移 `tests/client/ux/company-resources.spec.ts`、`company-turn-tail.spec.ts`、`contextual-actions.spec.ts`、`tests/client/startup/command-scope-hint.spec.ts` 至 `SlotTestRuntime.create()` + `LocaleRuntime` + `TestRemote`，全部补齐 `await provider.dispose()` 零残留断言；
     - 清除 `tests/client/company-client-composition.spec.ts` 尾部手写 `fakeCtx`/`fakeS3Ctx`（L606–661）与 `90_000`ms 超时坏味道；
     - 新增对 `packages/company-pack/src/client/ux/register-s2-ux.ts` 的直接 `SlotTestRuntime` 注册 + HMR `dispose()` 测试。
  2. **Slice 2B（P1：合并 23 支碎片 SSR/DOM/`i18n/` 影子套件 → ~8–10 支内聚 `SlotTestRuntime` 面板 spec）**：
     - 合并 Ledger 组（`tabs/ledger-summary` + `ledger-summary-interaction` + `ledger-tab` + `i18n/ledger`）；
     - 合并 Deliverables 组（`tabs/deliverables-catalog` + `deliverables-tab-states` + `i18n/panels` 成品段）；
     - 合并 Strategy 组（`startup/strategy-panel` + `strategy-panel-input` + `i18n/cultivation-and-strategy` 策略段）；
     - 合并 Ops/Board/DAG/Attention 组（按功能内聚收敛 `company-tabs-body`、`company-panels`、`board-panel`、`dag-panel`、`delegation-flow-panel`、`tasks-table`、`panel-frame`、`panel-freshness`、`attention-tab` 与 6 支 `i18n/` 影子文件），每支面板 spec 直接用真 `LocaleRuntime` 实测 `zh ↔ en` 实时切换 + `assertEnglishUiClean`。
  3. **Slice 2C（P2：清零组件行为测试里的 `.wk-*` CSS 类名断言 & `TestRemote`/`RemoteError` 升级）**：
     - 把 27 支 UI 组件 spec 中 107 处 `.wk-*` 类名查询/断言全部替换为语义查询（`getByRole` / `getByText` / `getByLabelText` / `data-*` 合同属性），保留 3 支真正的 CSS 样式表守卫（`client-css` / `motion-css` / `client-face`）；
     - 将 `startup/startup-handlers.spec.ts`、`wiring/attention-observers.spec.ts`、`wiring/company-context-wiring.spec.ts`、`cultivation/cultivation-data.spec.ts` 等手写 `remote` 对象升级为 DSH `TestRemote` / `RemoteError`（按 `code` 判别错误）。
- **不在范围内**：
  - 严禁修改 `vendor/dsh/` 任何字节；
  - 保留本就健康的 ~38 支纯函数 / 状态机 / 属性 / CSS 样式表 spec（如 `tests/client/presence/*`、`tests/client/data/*` 纯单测、`tests/client/ui/client-css.spec.ts`、`tests/client/i18n/{locales,role-copy,default-locale-runtime}.spec.ts`），不为迁移而重写；
  - 不在本卡改 Host 侧或 `checks/lanes/`（归 Wave 3）。

## 已知与未决

- **已确认事实（2026-11-29 审计 + Wave 0 实跑）**：
  - `SlotTestRuntime.create()` 在 `happy-dom` 下 15ms 可挂载真 `SlotRegistry` + 真 `SlotRenderer` + 真 `LocaleRuntime`；
  - 现有 5 支无 `dispose()` 的注册 spec 全部位于 `tests/client/ux/` 与 `tests/client/startup/`；
  - 27 支含 CSS 类名断言的重灾区前 5：`company-tabs-body`（13）、`dag-panel`（12）、`company-hq`（12）、`cultivation-board-actions`（11）、`deliverables-tab-states` & `company-resources`（各 8）。

## 方案与取舍

- **不强求把纯视图模型测试塞进 `SlotTestRuntime`**：纯函数测纯函数（<5ms），槽位挂载/组件交互/实时切语/HMR 全部走 `SlotTestRuntime.create()`（~15ms），跨插件裁剪组合走 `createClientTest`（~2s）。
- **允许每个切片后立即跑局部验证 + 小步提交**，避免 30 个文件混改后排错困难。

## /goal 执行防踩坑手册（流程顺畅保障）

1. **开工必读 Skill**：`.agents/skills/test-asset-definition/SKILL.md` 与 `.agents/skills/close-out-definition/SKILL.md`。
2. **两条已实踩的 `SlotTestRuntime` API 铁律（别猜！）**：
   - `runtime.sessions.setProjection()` 只写单会话 `session.projections`；组件若读 `useSessions(s => s.projectionsBySession[id])`，必须用 `act(() => { runtime.sessions.list.update(draft => { draft.projectionsBySession = { ...draft.projectionsBySession, [id]: { revision: 1, values: { ... } } } as typeof draft.projectionsBySession }) })`（不可变替换，不可直接下标赋值否则 TS2542）；
   - 要让真 `SlotRenderer` 自动响应 `locale.setLocale(...)`，必须成对调用 `runtime.ctx.provide('locale', locale)` + `runtime.slots.installLocale(locale)`；并在 `finally { await runtime.dispose() }` 清理。
3. **绝对守住 `BUG-nnn` 守卫账本（防 `guard-red-record` / `bug-coverage` 失败）**：
   - 合并或删除任何旧 spec 文件**之前**，先跑 `rg -n "BUG-[0-9]+" <待合并旧文件>` 列出全部历史 BUG 编号与 `// 负例留证` 行，确保合并后的目标 spec 100% 保留每个 `BUG-nnn` 断言与负例留证，并在合并后立刻跑 `pnpm vitest run tests/repo/budget/bug-coverage.spec.ts`！
4. **防 `tests-literals` 与 `src-tests-dir-alignment`（镜像目录门禁）**：
   - 禁止在 client spec 写死中文文案字面量，一律从 `companyZh` / `companyEn`（`packages/company-pack/src/client/locales.ts`）读取；
   - 合并后目录结构须符合 `tests/repo/structure/mirror.spec.ts`（`tests/client/` 子目录名镜像 `src/client/` 组名，保留 `i18n/` 属性区里的字典/runtime 3 支核心 spec）。
5. **覆盖率只升不降**：每完成一个切片跑一次 `pnpm vitest run tests/client/` + `pnpm typecheck`，全部完成后跑 `pnpm coverage:ratchet` 验证 249 文件覆盖率只升不降（零回退）。
6. **严禁新增生产代码 hack 迁就测试**：若在 `SlotTestRuntime` 实跑中撞出新的真实 Cordis/HMR 生命周期 Bug（如同上一轮撞出 4 处一样），按事实修复生产代码并在 Note 中记录红→绿证据！

## 事实与读者

- 事实（新增/修改）：`tests/client/**` 迁移至 DSH `SlotTestRuntime` / `LocaleRuntime` / `TestRemote`，清零组件 `.wk-*` 类名断言，补齐全部注册模块 HMR `dispose()` 覆盖。
- 唯一入口：`vitest.config.ts`、`tsconfig.test-client.json`、`tests/client/**`。
- 读载体 / 写载体：`pnpm test`、`pnpm typecheck`、`pnpm coverage:ratchet`、`tests/repo/budget/bug-coverage.spec.ts`。
- 环境坏法：合并旧文件漏搬 `BUG-nnn` 标题导致 `bug-coverage` 红；`SlotTestRuntime` 忘记 `finally { await runtime.dispose() }` 导致跨用例 DOM/listener 污染。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `rg -n "slots:\s*\{\s*(register\|inject)" tests/client/` | 返回 **0 命中**（全部手写假 `slots` 注册表清零，改走真 `SlotRegistry` / `SlotTestRuntime`） | 仍残留手写假 `slots` 对象 |
| 审阅 `tests/client/` 全部客户端注册 spec（含 `register-s1..s4-ux`、`company-resources`、`command-scope-hint`、`company-turn-tail`、`contextual-actions`） | **100%** 具备真实 `dispose()` / HMR 卸载零残留断言，`register-s2-ux.ts` 有直接单测 | 任一客户端注册模块无 `dispose()` 断言 |
| `rg -n "querySelector(All)?\(['\"][^'\"]*\.wk-\|toContain\(['\"]wk-" tests/client/ --glob '!tests/client/ui/{client-css,motion-css}.spec.ts' --glob '!tests/client/wiring/client-face.spec.ts'` | 返回 **0 命中**（组件行为测试全部改用可见文本/角色/ARIA/`data-*` 语义查询） | 仍存在 `.wk-*` CSS 类名行为断言 |
| 统计 `tests/client/**/*.spec.ts` 文件数与 `tests/client/i18n/` | `tests/client/` 从 91 支收敛至 **≤ 68 支**；`tests/client/i18n/` 仅留字典/角色/默认 locale 核心 spec，6 支影子挂载文件已并入各面板 spec 并用 `LocaleRuntime` 实测 `zh ↔ en` | 仍保留重复挂载面板的 `i18n/` 影子文件 |
| `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test && pnpm coverage:ratchet` | 全链 exit 0：`verify` 75/75 PASS、`typecheck` 0 errors、`lint` 0/0、`dup` 0、`test` 全绿、`coverage:ratchet` PASS、`bug-coverage.spec.ts` PASS、`vendor/dsh/` 0 字节改动 | 任一门禁/覆盖率/BUG 守卫红或改动 `vendor/dsh/` |
| 独立只读 `research` 子代理盲审（Policy §P5） | 0 Blocker（确认零真断言缩水、零假壳残留、所有合并文件的 `BUG-nnn` 守卫完整保留） | 存在未清零 Blocker |

## 落地证据

- **终态实跑与红→绿记录（2026-11-29）**：
  - **改动面**：新增 [tests/support/company-slot-runtime.ts](../../../tests/support/company-slot-runtime.ts)（接入 `tsconfig.test-client.json`）与 [tests/client/ux/register-s2-ux.spec.ts](../../../tests/client/ux/register-s2-ux.spec.ts)；迁移 6 支假 `slots` spec（`company-turn-tail`、`contextual-actions`、`command-scope-hint`、`company-resources`、`company-hq`、`company-client-composition`）至真 `SlotTestRuntime` + `await handle.dispose()` 并清除 `company-client-composition.spec.ts` 全部 `90_000` 超时；删除并合并 25 支碎片与 `i18n/` 影子 spec（`tests/client/` `91 → 67`，`i18n/` 仅留 3 支核心 spec，6 支面板合并落点全接 `translateWithLocaleRuntime` 真 `LocaleRuntime`）；清零组件行为 `.wk-*` 类名断言（精确验收正则 `92 → 0` 命中，修复 `company-tabs-body.spec.ts` `.wk-dag-node` 空转循环，保留 3 处 `BUG-413`/`BUG-414` 布局回归钉）；4 支 wiring/data/startup spec 升级 `TestRemote` + `RemoteError('gateway/internal', ..., {})`；清理 `packages/company-pack/src/client/ux/register-s3-ux.ts` 死 `else` 分支并同步重建客户端产物；窄化 `tools/lib/core/asset-lanes.mjs` `tsconfig*.json → lint`；刷新 `BUG-COVERAGE.generated.md` / `CENSUS.generated.md` 与活/归档文档指针（`link-debt` 维持 `4/0/0`）；
  - **红→绿实证**：① `RemoteError` 双参触发 `tsc` 与运行态参序红，改用真 Typert 三参 `new RemoteError('gateway/internal', ..., {})` 绿；② 删除假壳后 `coverage-ratchet` 实报 `register-s3-ux.ts` `84% < 100%` 与 `sidebar-right-guard.ts` `66.66% < 72.22%` 真红，在真 `SlotTestRuntime` 中补全 `COMPANY_HQ_CULTIVATION_SLOT` / `openRoleProfile` / 异步 `mounted` 与 `trackReturnToMain` 卸载覆盖后升至 `100%/100%` 与 `97.91%/83.33%`；
  - **全量验收链**：`set -o pipefail && pnpm verify`（75/75 PASS，`vendor/dsh/` 0 字节改动，`link-debt` 4/0/0）+ `pnpm typecheck`（0 errors）+ `pnpm lint`（0/0）+ `pnpm dup`（0）+ `pnpm test:checks`（12/12）+ `pnpm notes:audit`（全 0）+ `pnpm test`（285/285 文件，2,893/2,893 用例全绿）+ `pnpm coverage:ratchet`（242 文件 PASS）；
  - **独立只读盲审（`7aa3b396-fe25-40ef-981e-54adcac314a5`）**：首轮检出 2 Blocker（`strategy-panel`/`company-tab-registration` 未接 `LocaleRuntime`、`company-client-composition:169` 残留 `90_000`）+ 3 Suggestion，全清后二轮 **PASS（0 Blocker）**；详见 [Wave 2 实施 Note](../../../notes/implemented/testing/2026-11-29-test-assets-wave2-client-slot-runtime.md)。

## 关闭条件

- 完成 Slice 2A–2C 与上述 `## 验收标准` 全绿，独立盲审 0 Blocker；
- 在 `notes/implemented/` 产出 `2026-11-29-test-assets-wave2-client-slot-runtime.md`（含迁移前后指标对照、若新挖出生产生命周期 Bug 的红→绿记录与盲审结论）；
- 填实卡顶 `结论/去向` 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档。
