---
status: 已结
opened: 2026-12-07
closed: 2026-12-07
---

# 推敲：DSH 0.2.2 测试与探索探针工具的顺滑度、满载世界覆盖与真实装配保真度提升

> 立卡：2026-12-07 ｜ 状态：已结 ｜ 类型：Testing/Infra ｜ 毕业：做 ｜ 审查：agent — 独立只读盲审子代理 54203585 单轮审核 APPROVE（0 Blocker） ｜ 可关闭：是
>
> **结论/去向**：note — [DSH 0.2.2 测试与探针顺滑度与保真度增强 Note](../../../notes/implemented/testing/2026-12-07-dsh-022-testing-and-probe-ergonomics.md)

**问题与期望结果：** 刚在 commit `37d2f530` 引入 DSH `0.2.2-rc.5` 原生测试、探针与观测能力后，在紧接着的第二轮 UI/UX 探索测试（立案 `BUG-597`..`BUG-609`，含 1 张 P0 与 12 张 P1）中实地检验了这批工具。底座设计干净、零外部重依赖，但在「拿来即用顺滑度」「真浏览器剧本抗脆性」「满载世界场景覆盖」「通用对比度巡检」「真挂载顺序瀑布组合」五处仍存在显著短板。期望通过一轮有边界的轻量增强，让下一轮探索测试与日常回归都能更顺滑、更少漏网。
**当前情况：** 已结归档。5 项工具与保真度增强及验收中现场捕获的 2 个真实缺陷（`HuddleRibbon` catalog-cold 子代理语义与 `TabTitle` 图标/文字对比度泄漏）已按仓内流程全部落地提交（`c9d4b322`），独立只读盲审 APPROVE（0 Blocker）。
**未决问题：** 无。
**下一步：** 已结归档。

## 范围与排除项

- **范围**：
  1. `checks/lanes/ui-scene.entry.mjs` `--seeded` 引导卡关闭与等待抗脆性；
  2. `tools/drivers/` 下极薄的 Playwright 探索会话脚手架（读活实例 URL、关遮罩、挂错误/HTTP≥400 绊线、内置对比度与横向溢出扫描，供一次性 `runtime/tmp/scratch/` 探针复用）；
  3. `tools/drivers/seed-session.mjs` 扩充高危可组合场景 builder（`delivered` 后再遇阻、含 `deliverables/presented`、`external`/`one-shot` 子代理与 depth-2 子代理链、非 `zh` 语言叠加出厂样例 `company.md`）；
  4. `probes/browser-visual/cdp-probe.mjs` `--audit-layout` 补泛化可见公司文本（`.wk-*` / `[data-company-*]`）WCAG AA 4.5:1 扫描，取代仅抽查少量固定选择器；
  5. `tests/client/` whole-client 组合测试补齐「真实 `web-app/cordis.patch.yml` 挂载顺序」下的上游事件/瀑布/指南槽验证（先挂 `ui-approval` / `ui-user-questions` / `ui-sidebar-right` 再挂 `dsh-company-pack`）。
- **排除项**：
  - 严禁触碰 `vendor/dsh/`（零字节铁律）；
  - 不新增静态门禁（维持 72/72 封顶）且不引入外部重型 E2E 框架；
  - 一次性探索脚本仍留 `runtime/tmp/scratch/<topic>/`，不把脆弱的一次性脚本入库为常驻回归。

## 已知与未决

- 历史 ADR 与否决边界核对（所属域合同挂链 + `pnpm notes:for` + `notes/rejected/`）：
  - 沿用 [DSH 0.2.2 原生测试与观测借鉴 Note](../../../notes/implemented/testing/2026-12-07-dsh-022-native-testing-and-observability-harvest.md) 与 [测试宪法](../../../docs/testing.md)「能低不升、真运行时优先、零外部重包」原则；
  - 本轮实测暴露的 5 处具体证据：
    1. **`ui-scene.entry.mjs --isolated --seeded` 实跑超时脆性**：无凭据隔离盘在 `page.reload()` 后弹出的 DSH 0.2.2「开始使用（添加 API Key / 登录）」全屏遮罩遮住侧栏，`ui-scene.entry.mjs:573-587` 仅靠 `[role="dialog"]` 4 次循环未关闭成功，导致 `locator.click('已中断 MRD 委派现场')` 5s 超时（现场留痕 `runtime/harness-home/diagnosis/ui-scene-seeded-2026-12-07T02-19-11-968Z/page.png`）；
    2. **一次性探索脚本样板负担重**：本轮连写 7 份探索探针，每次均需重复编写 `playwright.mjs` 导入、读取活 dev 窗 URL/token、关闭引导遮罩、挂 `pageerror`/`console.error`/HTTP≥400 绊线、适配 0.2.2 折叠搜索与设置菜单路径、以及手写 WCAG 对比度公式；
    3. **`seed-session.mjs` 满载世界缺 4 类高危交互态**：未覆盖 `delivered` 后再遇阻（`BUG-598`）、原生 `deliverables/presented` 混合回合（`BUG-599`、`BUG-609`）、`external`/`one-shot` 与 depth-2 子代理（`BUG-601`、`BUG-602`）、以及非 `zh` 语言叠加出厂样例 `company.md`（`BUG-608`）；
    4. **`--audit-layout` 对比度盲区**：白名单抽查漏掉 `styles.ts` 18 处 `--dsw-alias-label-tertiary`（3.71:1）及 `MotionDossierTab`/`DeliverablesTab` 使用 `MarkdownText variant="compact"` 导致正文 3.71:1 浅灰（`BUG-609`）；
    5. **Whole-Client 真挂载顺序瀑布缺口**：`attention-observers.spec.ts` 仅用孤立 mock 测 `remote.$on`，未按真实 `web-app/cordis.patch.yml` 顺序先挂 `ui-approval`/`ui-user-questions`，放过生产环境 100% 死掉的 P0（`BUG-597`）。

## 方案与取舍

- **取舍 1（探索脚手架放 `tools/drivers/` 还是放 `probes/`）**：建议放在 `tools/drivers/` 下（如探索会话脚手架模块，不占 `probes/` 配额上限），仅提供连接活实例 + 通用断言工具函数，不承载具体业务场景剧本。
- **取舍 2（对比度守卫下沉到哪一层）**：双层守卫——低层在 `tests/client/ui/styles-contrast.spec.ts` 毫秒级守死 `styles.ts` 不再把 `--dsw-alias-label-tertiary` 用于可读文本 `color:`；高层在 `cdp-probe --audit-layout` 增加对所有可见 `.wk-*` / `[data-company-*]` 文本节点的泛化计算对比度扫查（捕获上游组件如 `MarkdownText compact` 继承的低对比度）。
- **取舍 3（`--seeded` 扩充边界）**：保持 `--seeded` 单次运行耗时可控（≤ 45s），用可组合 spec builder 扩充，不无限堆砌慢路径；纯交互状态机与真挂载顺序优先下沉到 Vitest `SlotTestRuntime` / whole-client 毫秒级测试。

## 事实与读者

- 事实（新增/修改）：测试/探针驱动工具与满载世界规格（`tools/drivers/`、`checks/lanes/ui-scene.entry.mjs`、`probes/browser-visual/cdp-probe.mjs`、`tests/client/`）。
- 唯一入口：`docs/testing.md` 与 `tests/failure-classes.md`。
- 读载体 / 写载体：维护工程师 / 探索测试 Agent 读取并复用；代码在 `tools/drivers/`、`checks/lanes/`、`probes/browser-visual/`、`tests/client/`。
- 环境坏法：无凭据隔离盘弹窗时机变化（生命周期/来源）、上游 DOM 控件折叠方式变化（来源）。

## 关闭条件

- 用户确定本卡 5 项增强的取舍与落地节奏，完成实施与回归验证后结项归档（去向 = `implementation` 或 `note`），或由用户决定暂缓/拆分。

## 交付与结项证据

- **主实现提交**：`c9d4b322`（`vendor/dsh/` 零字节改动、零新增门禁 72/72、零外部重包、`probes/` 数量不变）
- **5 项落地内容与现场捕修**：
  1. `tools/lib/probe/browser-audit.mjs`（keyless WCAG 数学、泛化可见公司文本对比度与溢出脚本构造器、tripwire URL 过滤、`readLiveWindowState`）+ `tests/tools/browser-audit.spec.ts`（4 tests）；
  2. `tools/drivers/explore-session.mjs`（复用 Playwright 探索脚手架：`dismissOnboardingOverlays`、`attachPageTripwires`、`scanVisibleCompanyContrast`、`scanHorizontalOverflow`、`openExplorationSession`）；
  3. `probes/browser-visual/cdp-probe.mjs` 删去 140 行内联对比度重复代码，改为复用 `buildContrastAuditScript` 对所有可见 `.wk-*` / `[data-company-*]` 文本执行 WCAG AA 巡检；
  4. `tools/drivers/seed-session.mjs` 抽共享构造器实现 `0` `jscpd` 克隆并新增 `buildDeliveredThenBlockedSessionSpecs`（`completed` + `deliverables/presented` -> 遇阻 + `continuable` v3 + `one-shot` v1 + depth-2 子代理），与 `checks/lanes/ui-scene.entry.mjs` Check 2d/4/4b、`--seeded` / `--seeded --lang en` 协同验证；
  5. `tests/client/company-client-lifecycle-and-surface.spec.ts` 新增 `WATERFALL_COEXIST_ROSTER` + `waterfallCoexistTest`，按真实 `web-app/cordis.patch.yml` 顺序加载 `ui-sidebar-right` / `ui-approval` / `ui-user-questions` 先于 `dsh-company-pack` 并验证 `$events` 瀑布与 `sidebar.right.tab.guide` 两半 HMR 对称清理；
  6. **加固检查现场捕修 2 个真实缺陷**：`packages/company-pack/src/client/ux/huddle-ribbon.tsx`（DSH 0.2.2 catalog-cold child 条目区分异常终结与正常 `completed` 父会话，配 `tests/client/ux/huddle-ribbon.spec.ts` TDD 回归）与 `packages/company-pack/src/client/ui/tab-icons.tsx` / `styles.ts`（`TabTitle` 将 `wk-tone-*` 收敛回 `.wk-tab-icon` 避免标签文字被染成浅色低于 AA 阈值，配 `company-tab-registration.spec.ts` 守卫）；
  7. 落盘 [实施 Note](../../../notes/implemented/testing/2026-12-07-dsh-022-testing-and-probe-ergonomics.md) 并挂链至 [docs/testing.md](../../../docs/testing.md)。
- **验证与审查**：
  - `pnpm verify` 72/72、`pnpm notes:audit --strict`、`pnpm typecheck` 5/5、`pnpm lint`、`pnpm dup` 0 克隆、`pnpm test` 335/335（3464 tests）、`pnpm test:checks` 19/19 与 Chromium `client-load` / `ui-scene --isolated --audit-layout --slash-check` / `--isolated --seeded` / `--isolated --seeded --lang en` 全部通过；
  - 独立只读盲审子代理 `54203585-a935-445e-984d-425486a2f8b9` 单轮审核 `APPROVE`（0 Blocker）。
