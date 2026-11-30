---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-413：培养「撤回…」`<Modal>` 被遗留样式拉爆至全屏宽度，且撤回失败时报错被遮罩彻底掩盖

> 严重级别：P1（严重弹窗版式破坏与错误反馈静默：桌面 1440px 下撤回弹窗被拉成 ~1392px 横穿整屏宽条；撤回命令失败时弹窗留在屏幕中央但错误信息渲染在被模糊遮罩盖住的底层卡片，用户零报错反馈）｜发现：2026-11-28｜状态：已修（`690360ad`）｜审查：独立只读盲审两轮通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`，0 阻断）｜留痕：[批次 Note](../../../notes/implemented/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)

## 症状

1. **撤回弹窗暴撑全屏宽度**（真 Chromium 实拍 `runtime/tmp/ux-deep-hunt/zh/10b-hq-cultivation-revoke-modal.png` 与 `en/10b-hq-cultivation-revoke-modal.png` 亲证）：
   - 在培养看板「已采纳的方法」点击 `撤回…` / `Revoke…` 打开原生 `<Modal>` 后，对话框并非 380px 居中确认框，而是从屏幕最左侧栏一路拉满至最右侧边缘（~1392px 宽），标题字面写着带省略号的按钮文案 `撤回...` / `Revoke...`，内容与底部按钮区间距塌陷。
2. **撤回失败时 Modal 内零错误反馈**：
   - 点击「确认撤回」后若 Host 命令返回 `ok: false` 或超时，`use-cultivation-board.tsx:141` 不执行 `after()` 回调，`<Modal>` 保持打开；但失败文案 `outcome.text` 仅渲染在底层方法卡（`CultivationBoardSections.tsx:286-290`），被 `z-index: 1000` 的模态遮罩完全盖住，用户只看到按钮灰一下又恢复，不知为何未生效；且提交进行中按钮文案未切为处理中状态。

## 运行面

- **面 = client**：
  - [CultivationBoardSections.tsx](../../../packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx#L286-L326)
  - [styles.ts](../../../packages/company-pack/src/client/ui/styles.ts#L529)
  - [cultivation-copy.ts](../../../packages/company-pack/src/client/cultivation/cultivation-copy.ts)

## 复现

```sh
pnpm test tests/client/cultivation/cultivation-board-actions.spec.ts tests/client/ui/client-css.spec.ts
```

及真 Chromium 实拍：`node runtime/tmp/ux-deep-hunt/hunt.mjs --lang zh` 产出 `10b-hq-cultivation-revoke-modal.png`（暗色中文）与 `--lang en` 产出 `10b-hq-cultivation-revoke-modal.png`（浅色英文），肉眼可见弹窗拉满整个 1440px 视口。

## 根因与证据

1. [CultivationBoardSections.tsx](../../../packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx#L303) 向 `<Modal>` 传入迁移前内联确认框遗留的 `className="wk-cultivation-confirm"`；上游 `vendor/dsh/packages/client/ui-primitives/src/Modal.tsx:64` 将其直接拼接至对话框本体 `clsx(css.dialog, className)`。由于 `installStyles()` 后注入 `<style>`，[styles.ts](../../../packages/company-pack/src/client/ui/styles.ts#L529) 的 `.wk-cultivation-confirm { display: grid; gap: 6px; width: 100%; }` 同优先级覆盖了上游 `Modal.module.css:37-40` 的 `display: flex; flex-direction: column; gap: 20px; width: min(380px, 100%)`。
2. [CultivationBoardSections.tsx](../../../packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx#L323-L325) 未在 Modal 正文内渲染 `outcomeOf(revokingRecord.id)`，仅依赖被遮罩覆盖的卡片行展示报错；`title` 直接复用带省略号的 `CULTIVATION_COPY.revoke`。

## 失败类与同类排查

- **失败类**：从内联确认框迁移到上游 `<Modal>` 原语时，沿用旧 `width: 100%` 容器类覆写原生弹窗宽度契约，且未将异步错误反馈迁入弹窗前景层。
- **同类排查**：全量检索 `packages/company-pack/src/client/` 内全部 `<Modal` 消费点，确认本处为唯一 `<Modal>` 消费方。

## 已修判定

- 移除 `<Modal>` 上覆盖宽度的 `width: 100%` / `display: grid` 规则（回归上游 `min(380px, 100%)` 居中弹窗几何），为弹窗标题提供独立无省略号的双语文案（如 `确认撤回方法` / `Revoke method`）；
- 撤回失败（`outcome?.ok === false`）时在 `<Modal>` 内以 `role="alert"` 明确展示错误原因，pending 期间确认按钮显示运行中态并禁用；
- 补齐 `cultivation-board-actions.spec.ts` 与 `client-css.spec.ts` 先红后绿单测，真 Chromium 重拍 `10b` 确认浅/深与中/英弹窗均为紧凑居中 380px 框。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts` · `packages/company-pack/src/client/cultivation/cultivation-copy.ts` · `packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx` · `tests/client/ui/client-css.spec.ts` · `tests/client/cultivation/cultivation-board-actions.spec.ts`
- 红：`pnpm -s exec vitest run tests/client/ui/client-css.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts` 失败（存在覆盖 `<Modal>` 宽度的 `.wk-cultivation-confirm`、弹窗标题带 `…` 且失败时弹窗内无 `role="alert"`）。
- 绿：`pnpm -s exec vitest run tests/client/ui/client-css.spec.ts tests/client/cultivation/cultivation-board-actions.spec.ts` 62/62 通过（20 + 42），`pnpm typecheck` / `pnpm lint` / `pnpm dup` 均通过。
- 提交：commit 690360ad
