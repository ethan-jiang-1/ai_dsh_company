---
status: 已结
opened: 2026-12-31
---

# 推敲：源文件预览抽屉必须继承对话框焦点合约

> 立卡：2026-12-31 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审，Standards+Spec BLOCKER=0）
>
> **结论/去向**：note — [Note](../../../notes/implemented/feature/2026-12-31-hq-source-drawer-focus-contract.md)

**问题与期望结果：** 12-31 新增的 `HqSourcePreviewDrawer` 打开后焦点仍留在背后，Tab 依次穿到 `编辑公司档案 → FCFO → CCEO → 编辑 → 找 CFO 商议`，没有 `aria-modal`，Esc 关闭后也不还回触发点；同一窗口的 `?` 速查（上游 `Modal`）却正确把焦点锁在弹窗里并在关闭后归还。期望 drawer 遵守同一套可访问性合约。

**当前情况：** [研究题名页](../research/ui-e2e-adjustment-audit/README.md) C4；`hq-governance-sections.tsx` 的 `HqSourcePreviewDrawer` 仅注册 window keydown(Esc)，无初始 focus、无 Tab 圈闭、无焦点复位。`Modal` 可由 `hq-sample-preview.tsx` 对照验证。

**下一步：** 用最小 DOM 实验确认 focusables/inert/aria-modal 与 jsdom 的可测形态，然后实现（优先抽可复用的 focus trap 小 seam），补测试。

## 范围与排除项

- **范围内**：`HqSourcePreviewDrawer` 的初始焦点、Tab/Shift-Tab 圈闭、Escape 关闭、关闭后回触发点、`aria-modal=true`，以及打开期间的背景可访问性/焦点泄漏；对应组件测试与合同说明。
- **排除项**：不改 DSH `Modal`/vendor；不新建通用 UI primitives 到上游；不重构 source preview 的读取/内容；其他自绘浮层（若后续查出）另开卡。

## 已知与未决

- 复用 DSH `Modal` 内部 focus-trap 实现不可导入（vendor 内部实现）；本包可以按相同行为在 drawer 内实现，不触 vendor。
- 是否要把 `aria-hidden` / inert 施到背景根尚待查；本卡至少要 `aria-modal=true` + 焦点圈闭 + 归还。

## What 契约

- **Current -> Desired**：打开后焦点留在触发按钮、Tab 穿透背景、Esc 后悬空 → 打开即把焦点放进 dialog；Tab/Shift-Tab 只在 dialog 内可聚焦项循环；Esc 关闭后把焦点送回触发点；读屏知道它在 modal dialog 中。
- **失败路径 User Stories**：① 从源文件菜单进入 drawer → 焦点落在 dialog 的关闭或第一个可操作项；② 连按 Tab 不离开 drawer；③ 按 Esc/关闭 → focus 回「查看源文件」按钮；④ drawer 内容为空或只有“关闭” → Tab 只能留在关闭（不跑出去）；⑤ 关闭后再次打开仍可重复上述行为。
- **Schema / 硬不变量**：不添加全局 `tabindex`，不改隐藏元素；焦点处理只在 drawer mount 期间；`aria-modal` 与 `role=dialog` 同时存在；任何焦点/键盘行为不触发关闭之外的副作用。
- **预约定公开 Seam**：`HqSourcePreviewDrawer` 内一个纯/Focus helpers 或 hook；测试入口 `pnpm test tests/client/ux/company-hq-full-screen-ux.spec.ts`（happy-dom 下 focus 可测），真实浏览器 `ui-scene` 做一次键盘走查。
- **Out of Scope**：改 vendor Modal 的样式或事件；重做 source drawer 视觉；其他对话框。

## 方案与取舍

优先抽出小 `useDialogFocus`（初焦/圈闭/归还）让 drawer 用；不允许在 `Modal` 外再复制一个 z-index 系统。候选方案须先做行为实验：happy-dom 的 focus 是否可断言（可则直接测），不可则补最小 DOM 断言。对比方案：改用 DSH Modal 做右侧 panel（可能破坏样式/宽度）→ 放弃，保现值视觉、只补合约。

## 事实与读者

- 事实（新增/修改）：源文件抽屉的 keyboard/focus 行为与 `aria-modal`。
- 唯一入口：`hq-governance-sections.tsx` 的 `HqSourcePreviewDrawer` 生命周期；键盘/读屏用户与自动化用户是读者。
- 读载体 / 写载体：无写盘；focus 状态。
- 环境坏法：空文件文本、无 sessionId（无“在右侧工作区打开”按钮）、关闭后组件卸载、重复打开。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm test tests/client/ux/company-hq-full-screen-ux.spec.ts` | 开 drawer 后 activeElement 在 dialog 内；Tab 循环不外泄；Esc 关后 activeElement 回到触发按钮；`aria-modal='true'` | 删掉 focus 管理或恢复旧 drawer 即红 |
| `pnpm typecheck && pnpm lint` | 焦点 helper 类型正确、无 `any` | 类型/规则错即红 |
| `pnpm verify` | 门禁全绿 | 文档或 Note 缺边即红 |

## 落地证据

- 改动面：`packages/company-pack/src/client/ux/hq-governance-sections.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`（source menu trigger ref）、测试、合同与 `notes/implemented/feature/2026-12-31-hq-source-drawer-focus-contract.md`。
- 实跑：`pnpm test tests/client/ux/company-hq-full-screen-ux.spec.ts`（焦点断言通过）；`pnpm verify`（ALL PASS）；真窗打开后 active 在 drawer 的 close，Tab 留在 dialog，Esc 后 active 回「查看源文件 ▾」。

- 共同门禁：`pnpm test` 全量通过；`pnpm verify` ALL PASS；`ui-scene --isolated --audit-layout --slash-check` 与 `--lang en` ALL PASS。

## 关闭条件

- 焦点/键盘断言真红→真绿；`pnpm verify` 全绿；独立盲审 `BLOCKER=0`；Note 同 diff 写成并归档。
