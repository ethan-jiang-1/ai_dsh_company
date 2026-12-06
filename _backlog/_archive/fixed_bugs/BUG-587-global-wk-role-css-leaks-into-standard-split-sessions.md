---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-587：`:root[data-wk-role]` 全局 CSS 遮蔽泄漏到并排分栏中的非公司 `standard` 会话，隐藏其 ContextMeter 与思考力度标签

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（将角色样式遮蔽从全局 `:root[data-wk-role]` 收窄至单窗格 `[data-conversation-content][data-company-role]`）

## 症状

当主视图打开任意公司角色会话（使 `<html data-wk-role="ceo">` 生效），用户同时在分栏/侧栏打开非公司 `standard` 会话时，该 `standard` 会话的原生 `ContextMeter` token 占比环与 `ModelSelect` 思考力度尾标（`_triggerEffort`）被错误隐藏，破坏四维隔离契约。

## 运行面

`packages/company-pack/src/client/ui/styles.ts`（第 3232-3239 行）、`packages/company-pack/src/client/preset-picker/CuratedPresetHeaderLabel.tsx` / `src/client/ux/register-s1-ux.ts`（确认公司会话容器内的局部标记）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/ui/client-css.spec.ts
```

实测：`styles.ts:3232,3236` 存在全局祖先选择器 `:root[data-wk-role] [data-composer-dock] > span:has(> button[aria-haspopup='dialog'])` 与 `:root[data-wk-role] [data-composer-card] button[aria-haspopup='menu'] > span[class*='_triggerEffort']`，命中页面内所有会话（含非公司 `standard` 会话）。

## 根因与证据

`index.ts:648-650` 将主视图公司角色写入 `document.documentElement.dataset.wkRole`（服务顶栏色条），而 `styles.ts:3232-3239` 直接用 `:root[data-wk-role]` 隐藏 `ContextMeter` 与 `_triggerEffort`，导致作用范围扩散至整棵文档树。

## 失败类与同类排查

- 失败类：#9 client UI / 非公司 `standard` 会话四维隔离契约（`tests/failure-classes.md`）。
- 同类排查：核查 `styles.ts` 中全部 `:root[data-wk-role]` 规则——仅第 98 行 `body::before` 3px 窗口顶色条（页面级语义）与第 3232/3236 行（会话级控件，不应全局生效）。

## 修复方案与范围

- 将 `styles.ts:3232-3239` 的作用范围收窄至**当前会话容器本身具备公司身份标记**（`[data-conversation-content]:has([data-company-preset-seat] [data-wk-role])` 与 `[data-conversation-content]:has([data-company-preset-header])` —— 并确保 `CuratedPresetHeaderLabel` 仅对公司角色输出 `data-company-role-header="true"` 或在 `CuratedPresetHeaderLabel` 挂 `data-wk-role={preset}` 供精确匹配 6 高管角色！），彻底移除 `:root[data-wk-role]` 对 `[data-composer-dock]` / `[data-composer-card]` 的全局命中；
- 注意 `CuratedPresetHeaderLabel` 在窄栏时只隐藏文本 `.wk-preset-header-text`、节点本身始终留在 DOM 内（配合 `BUG-588`），因此 `[data-conversation-content]:has([data-company-preset-header] [data-wk-role])` 在宽窄屏与活跃/空白公司会话下 100% 稳定命中，且在 `standard` 会话（无 `data-wk-role`）100% 零泄漏！
- 补充 `BUG-587` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-587` 回归守卫验证 `styles.ts` 不再使用 `:root[data-wk-role]` 隐藏 `[data-composer-dock]` / `[data-composer-card]`，且公司会话与 `standard` 会话同屏共存时仅公司会话隐藏 `ContextMeter`/`_triggerEffort`、`standard` 会话保持可见；先红后绿；
- `pnpm exec vitest run tests/client/ui/client-css.spec.ts` 与真浏览器 `ui-scene --isolated --audit-layout` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ux/huddle-ribbon.tsx`、`packages/company-pack/src/client/preset-picker/CuratedPresetHeaderLabel.tsx`、`packages/company-pack/src/client/index.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/ux/huddle-ribbon.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ui/settings-narrow-layout.spec.ts tests/client/ui/client-css.spec.ts tests/client/wiring/dock-tab-strip-in-view.spec.ts tests/client/cultivation/cultivation-board.spec.ts` → 5 failed（`BUG-587`：全局 `:root[data-wk-role]` 规则把并排分栏中的 `standard` 会话 ContextMeter 与思考力度标签一并隐藏）
- 绿：改为按窗格同步 `data-company-role` 属性并收窄选择器后复跑 `npx vitest run tests/client/ui/settings-narrow-layout.spec.ts tests/client/ui/client-css.spec.ts tests/client/wiring/dock-tab-strip-in-view.spec.ts tests/client/cultivation/cultivation-board.spec.ts` → 84/84 PASS（`huddle-ribbon.spec.ts` 含双窗格 DOM 清理守卫全绿）
- 提交：commit b0114c90
