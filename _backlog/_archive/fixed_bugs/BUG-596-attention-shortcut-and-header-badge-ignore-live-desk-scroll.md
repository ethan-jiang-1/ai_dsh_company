---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-596：`Alt+Shift+2`（「打开待办收件箱」）与顶栏待办角标点击在 `LiveMatterDesk` 中忽略 `'attention'` 定位，滚动位置原地不动

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（`hubSubViewStore` 增一次性 `opsFocusPending` 令牌驱动 `LiveMatterDesk` 精准定位且重挂载不重滚）

## 症状

当用户在右栏「本案现场」（`LiveMatterDesk`）向下滚动查看「边跑边读 · 过程草稿」或「任务拆解与依赖」后：
1. 点击主会话顶栏的 `HeaderAttentionUtility`（「N 项待我拍板」）或按下快捷键 `Alt+Shift+2`（「打开待办收件箱」）；
2. `hubStore.select('ops', 'attention')` 虽被调用，但 `LiveMatterDesk` 完全忽略 `hubSection === 'attention'` 与 `'presence'`，右栏停在原滚动位置不动，`Alt+Shift+1` 与 `Alt+Shift+2` 在运行态表现完全无差别，用户必须手动滚回顶部才能找到待拍板卡点。

## 运行面

`packages/company-pack/src/client/tabs/hub-subview-store.ts`、`packages/company-pack/src/client/tabs/live-matter-desk.tsx`。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/ux/company-hub-tabs.spec.ts
```

实测：`live-matter-desk.tsx:446-449` 仅监听 `hubSection === 'board' || hubSection === 'dag'` 展开底部 `<details>`，对 `'attention'`（卡点与待拍板区 `[data-ops-section="blockers"]`）与 `'presence'`（参与高管席位区 `[data-ops-section="seats"]`）零响应。

## 根因与证据

V6.5 Slice 2 将 `OpsHubTab` 从 4 子页签收敛为单一纵轴「本案现场」后，保留了 `hubStore.select('ops', 'attention' | 'presence' | 'board' | 'dag')` 四个语义路由与 `Alt+Shift+1/2` 快捷键，但在 `LiveMatterDesk` 中只接入了 `board`/`dag` 的 `<details>` 展开，遗漏了 `attention` → 卡点区、`presence` → 席位区、`board`/`dag` → 详情区的纵轴滚动定位（以及连续同段重复触发所需的单调序号）。

## 失败类与同类排查

- 失败类：#9 client UI / 快捷键与子视图导航契约（`tests/failure-classes.md`）。
- 同类排查：核查 `hub-subview-store.ts` 的两个消费面——`ArchiveHubTab`（仍有 `deliverables`/`ledger` 双页签，正常工作）与 `LiveMatterDesk`（单纵轴，需纵轴区段定位）。

## 修复方案与范围

- 在 `hub-subview-store.ts` 为每次 `select(hub, section)` 维护单调递增 `seq`（允许用户滚动后再次按 `Alt+Shift+2` 或点顶栏角标重复触发定位）；
- 在 `live-matter-desk.tsx` 为三个纵轴区段挂载 ref（`blockersRef` 对应 `'attention'`，`seatsRef` 对应 `'presence'`，`detailsRef` 对应 `'board' | 'dag'`），监听 `(hubSection, opsSeq)` 变化时将对应区段 `scrollIntoView` 至可视区顶部（遵循 `prefers-reduced-motion`），彻底区分 `Alt+Shift+1`（席位/现场）与 `Alt+Shift+2` / 顶栏待办角标（卡点与待拍板）；
- 补充 `BUG-596` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-596` 回归用例验证：① `hubStore.select('ops', 'attention')` 滚动定位到 `[data-ops-section="blockers"]`，即使重复触发仍生效；② `hubStore.select('ops', 'presence')` 定位到 `[data-ops-section="seats"]`；③ `hubStore.select('ops', 'board')` 展开并定位到 `<details>`；先红后绿；
- `pnpm exec vitest run tests/client/ux/company-hub-tabs.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/hub-subview-store.ts`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`、`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`tests/client/ux/company-hub-tabs.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-resources.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/ux/company-hub-tabs.spec.ts` → 4 failed（`BUG-596`：`Alt+Shift+2` 与顶栏待办角标点击传 `"attention"` 到 `LiveMatterDesk` 后未滚到待拍板区，且二次切回/重挂载行为失控）
- 绿：新增 `opsRequestNonce` + 一次性 `consumeOpsFocus()` 驱动三段锚点 `scrollIntoView`（含重挂载防重滚负例）后复跑 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-resources.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/ux/company-hub-tabs.spec.ts` → 53/53 PASS
- 提交：commit b0114c90
