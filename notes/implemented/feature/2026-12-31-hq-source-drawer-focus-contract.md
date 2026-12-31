# Agent Note: 源文件预览抽屉复用 DSH modal 焦点合约

Status: implemented

> Owns: `packages/company-pack/src/client/ux/hq-governance-sections.tsx#HqSourcePreviewDrawer`
> Pin: `tests/client/ux/company-hq-full-screen-ux.spec.ts`
> Supersedes: 无

> 2026-12-31；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)。

## 问题

[HqSourcePreviewDrawer](../../../packages/company-pack/src/client/ux/hq-governance-sections.tsx) 12-31 新增时只手写 `window.keydown(Esc)`：打开后焦点留背后、Tab 穿到背景按钮、无 `aria-modal`、Esc 后焦点不归还。同一窗口的 `?` 速查用 DSH `Modal` 则焦点正确圈闭/归还。这是新浮层绕过了已有 modal 合约（研究 C4）。

## 决定

- 改用上游 primitives 已导出的 `useModalLayer(dialogRef, kind !== null, onClose)`（与 `Modal` 同一个钩子），删掉自写 window Escape。
- `<aside>` 加 `tabIndex={-1}`、`aria-modal="true"`；关闭按钮挂 `data-modal-autofocus` 作为初始焦点。
- 菜单点击会先把焦点带到菜单项，菜单卸载后 `useModalLayer` 的 previous 可能已落到 body；因此 `CompanyHqPage` 用 `sourceMenuButtonRef` 记住「查看源文件」按钮，`sourcePreviewKind` 从非空归空后用 effect 显式 focus 回去。

## 备选方案

- 在现有 drawer 上补一句 `focus()`：能过初焦但不圈闭 Tab、没有 `aria-modal`，一按键仍穿出。
- 复制 `useModalLayer` 的逻辑：第二份焦点策略会与上游漂移；直接复用已公开导出的同一钩子。

## 后果

- 买到：开→Tab/Shift-Tab 在 dialog 内循环→Esc 关→焦点回「查看源文件」；读屏知道是模态。
- 付出：抽屉就在页面 DOM 树内（非 portal），`useModalLayer` 用 document 级 capture 管理；内部菜单弹层必须继续让 Menu 自己的层为 top（本抽屉当前没有嵌套菜单）。

## 验证

- [`tests/client/ux/company-hq-full-screen-ux.spec.ts`](../../../tests/client/ux/company-hq-full-screen-ux.spec.ts)：打开后 activeElement 是 `data-hq-source-close`、`aria-modal=true`、Tab 被捕获拉回、Esc 后 activeElement 回到 `sourceMenuBtn`。
- 真窗复验：drawer active = close；Tab 后仍在 dialog（`在右侧工作区打开 ↗`）；Esc 后 active = `查看源文件 ▾`。
