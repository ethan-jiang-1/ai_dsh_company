---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-418：台账缺空态且串会话搜索词、成品旧搜索词藏匿「核对草稿」跳转目标、DAG 与委派流程零键盘可达且英文 SVG 状态右溢跨卡重叠

> 严重级别：P1（右栏两大主工作区交互断链与无障碍缺失：台账 0 行或无匹配呈完全空白且切换会话残留旧搜索词；点击「核对草稿」因旧 `searchQuery` 被静默藏匿；DAG 与委派流程键盘用户完全无法选中或打开实时现场，且英文 SVG 状态文字右溢 +61px 叠入相邻节点卡）｜发现：2026-11-28｜状态：已修（`40bf09cd`）｜审查：独立只读盲审两轮通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`，0 阻断）｜留痕：[批次 Note](../../../notes/implemented/2026-11-28-round4-ux-and-runtime-bugfixes.md)

## 症状

1. **`LedgerTab`（台账）双重白板、跨会话串搜索词与悬空报错**：
   - 新盘台账 0 行或搜索无命中时只渲染空 `<div role="list"></div>`，无任何空态文案、无清空搜索按钮；
   - `query` 不随 `props.sessionId` 复位，切到新工作区后旧搜索词静默滤光列表呈现空白；
   - 表头不符时 `headerMismatch` 文案指着「下面的『共 0 场』」，但 `stats.total > 0` 门卫隐藏了该统计行，形成悬空指代；`key={row.slug}` 在重复/空 slug 下撞 key。
2. **`DeliverablesTab`（成品）旧搜索词藏匿「核对草稿」目标 + 高亮不滚动不清除**：
   - 因 `ArchiveHubTab` 对 `deliverables` 启了 `keepMounted: true`，若搜索框留有旧词（含此前点击 `REQ-###` 填入的词），用户再对另一终稿点「核对草稿」时，`applyFocus` 只重设了 `filter='all'` 漏清 `searchQuery`，Toast 声称已定位但目标成品被旧搜索词藏匿不可见；
   - `data-highlighted="true"` 行无 `scrollIntoView`（折下目标看不到）且永不清除；无筛选药丸仅搜索无结果时误报「没有符合筛选的成品。」且无清空按钮。
3. **`DagPanel` 与 `DelegationFlowPanel` 零键盘可达 + SVG 徽章跨卡重叠 + 跨会话串选中态**：
   - DAG 节点 `<g className="wk-node">` 与委派行 `<li>` 均无 `tabIndex`、`role="button"`、`onKeyDown`、`aria-pressed` 与 `:focus-visible`，键盘用户完全无法操作；
   - 176px 宽 DAG 卡片内 `ownerWidth` 最高达 ~110px，状态文字仅剩 38px；英文 `Waiting on 2 items`（~99px）向右溢出卡片 **+61px** 横跨 32px 间隙直接叠进相邻节点卡；
   - 切会话未重置 `selectedTaskId`/`inspectNotice`（任务均从 `task-1` 编号导致跨会话误高亮与带旧提示），且错误提示把译文冻进 state 热切语言不刷新；`DelegationFlowPanel` 不可点根节点仍绑 `onClick` 产生无法取消的假选中。

## 运行面

- **面 = client**：
  - [LedgerTab.tsx](../../../packages/company-pack/src/client/tabs/LedgerTab.tsx#L150-L234)
  - [DeliverablesTab.tsx](../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx#L122-L275)
  - [company-panels.tsx](../../../packages/company-pack/src/client/tabs/company-panels.tsx#L224-L375)
  - [DelegationFlowPanel.tsx](../../../packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx#L53-L115)
  - [company-tabs.tsx](../../../packages/company-pack/src/client/tabs/company-tabs.tsx#L191-L202)

## 复现

```sh
pnpm test tests/client/tabs/ledger-tab.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/tabs/dag-panel.spec.ts tests/client/tabs/delegation-flow-panel.spec.ts
```

## 根因与证据

1. [LedgerTab.tsx](../../../packages/company-pack/src/client/tabs/LedgerTab.tsx#L152,L186-L228) 缺 `rows.length === 0` 分支与 `useEffect([props.sessionId])` 搜索复位；`locales.ts:222/792` 仍引用已隐藏的「共 0 场」。
2. [DeliverablesTab.tsx](../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx#L133-L140) 仅在 `isRequirementRef(focus.target)` 时写 `searchQuery`，非 REQ 目标漏清 `searchQuery`，且缺滚动与清除交互。
3. [company-panels.tsx](../../../packages/company-pack/src/client/tabs/company-panels.tsx#L303-L343) 未按剩余卡宽预算截断 `badge.text` / 加 `<clipPath>`，`<g className="wk-node">` 与 [DelegationFlowPanel.tsx](../../../packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx#L78-L87) 缺键盘交互；`company-tabs.tsx:191-202` 漏传 `key={props.sessionId}` 且两组件把译文存进 state。

## 失败类与同类排查

- **失败类**：保活/复用面板缺跨会话状态复位与空态分支；自定义可点元素遗漏键盘无障碍契约；固定宽度 SVG 文本未按双语实测宽度做预算裁剪。
- **同类排查**：核对 `BoardPanel` 卡片走流式 HTML 换行无此 SVG 溢叠，问题聚焦于上述 4 个文件。

## 已修判定

- `LedgerTab` 补齐零动议空态、搜索无结果空态+清空按钮、切 `sessionId` 清搜索、校准 `headerMismatch` 文案与稳定行 key；
- `DeliverablesTab` 在非 REQ `applyFocus` 时清空旧 `searchQuery`、高亮行自动 `scrollIntoView` 并允许交互清除、区分搜索无结果与筛选无结果空态并附清空按钮；
- `DagPanel` 与 `DelegationFlowPanel` 全面支持 `tabIndex={0}`、`role="button"`、`Enter`/`Space` 键盘选中与 `:focus-visible`、按 `sessionId` 隔离状态、仅存状态码按当前语言渲染提示、根节点不误选中，且 DAG 节点内 `owner` + `badge.text` 严守 `node.width` 绝不右溢跨卡；
- 对应 4 份 spec 全部补齐先红后绿回归。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/LedgerTab.tsx` · `packages/company-pack/src/client/tabs/DeliverablesTab.tsx` · `packages/company-pack/src/client/tabs/company-panels.tsx` · `packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx` · `packages/company-pack/src/client/tabs/company-tabs.tsx` · `packages/company-pack/src/client/ui/styles.ts` · `packages/company-pack/src/client/locales.ts` · `tests/client/ui/client-css.spec.ts` · `tests/client/tabs/ledger-tab.spec.ts` · `tests/client/tabs/deliverables-tab-states.spec.ts` · `tests/client/tabs/dag-panel.spec.ts` · `tests/client/tabs/delegation-flow-panel.spec.ts` · `tests/client/tabs/company-panels.spec.ts`
- 红：`pnpm -s exec vitest run tests/client/ui/client-css.spec.ts tests/client/ux/company-user-text.spec.ts tests/client/ux/company-turn-tail.spec.ts tests/client/tabs/ledger-tab.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/tabs/dag-panel.spec.ts tests/client/tabs/delegation-flow-panel.spec.ts tests/client/tabs/company-panels.spec.ts` 失败（台账白板/串搜/悬空提示、成品旧搜索藏目标/无滚动、DAG 与委派无键盘可达/跨会话串态/SVG 状态右溢）。
- 绿：`pnpm -s exec vitest run tests/client/ui/client-css.spec.ts tests/client/ux/company-user-text.spec.ts tests/client/ux/company-turn-tail.spec.ts tests/client/tabs/ledger-tab.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/tabs/dag-panel.spec.ts tests/client/tabs/delegation-flow-panel.spec.ts tests/client/tabs/company-panels.spec.ts` 8 份 spec 共 73/73 通过，`pnpm typecheck` / `pnpm lint` / `pnpm dup` 均通过。
- 提交：commit 40bf09cd
