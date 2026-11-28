---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-419：`StrategyPanel` 窄栏 Wiki 框被挤塌、`onBlur` 吞重置点击且跨会话串写全局仓；`SignoffComposerCard` 缺 `key` 隔离与承诺快捷键失效

> 严重级别：P1（高频表单与核心双签交互缺陷：策略面板窄栏 Wiki 输入框被挤成 20–40px 不可编辑、改字后直接点「自动/恢复自动」被 `onBlur` 劫持反而保存草稿吞掉重置、切会话重读覆写全局仓；连续双签审批异步报错串台且未聚焦令按钮标明的 `(Enter)`/`(Esc)` 直接失效）｜发现：2026-11-28｜状态：已修（`14a34e75`）｜审查：独立只读盲审两轮通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`，0 阻断）｜留痕：[批次 Note](../../../notes/implemented/2026-11-28-round4-ux-and-runtime-bugfixes.md)

## 症状

1. **`StrategyPanel` 四重表单交互与跨会话竞态**：
   - 360px 窄栏内将 Wiki `<Input>` 与 `自动` 按钮、`wikiNote`（`在 workspace 内：角色可写`）、`checkedAt` 全塞在同一 `.wk-strategy-row-control` 中，因首个子项 `flex: 1 1 0; min-width: 0` 不触发换行，Wiki 输入框被挤压至 20–40px 几乎无法编辑；
   - 用户在 Wiki 输入框改字未失焦时直接点「自动」或「恢复自动」，`mousedown → blur` 先触发 `onBlur` 调 `onWiki(next)` 立即置 `busy=true`，把目标按钮在 `click` 完成前禁用——**原本想清空/重置，结果反而保存了草稿且清空被吞**；
   - `commit` 内 `await reload(new AbortController().signal)` 既不在卸载时中止、也不随 `sessionId` 切换中止，且无同步 `inFlightRef` 并发锁，切会话时旧会话重读后返回会覆写全局 `startupStore`；
   - 报错文案冻进 `errorState.message` 热切语言不刷新；回车未守卫 IME `isComposing` 且缺 `Escape` 撤销草稿；字段标题用 `<div>` 非 `<label>`，输入与菜单触发按钮均缺关联字段可访问名；`.wk-strategy-input:disabled` 样式因上游 `Input` 把 `className` 挂在外层 `<span>` 而永不生效。
2. **`SignoffComposerCard` 连续审批串台与承诺快捷键失灵**：
   - 未按 `matched.key` 隔离组件实例（对照上游 `ApprovalPanel.tsx:18` 使用 `key={approval.key}`）：审批 #1 的异步 `matched.answer()` 若在审批 #2 到达后 reject，`activeRef.current` 仍为 `true`，错误与 `waitingRef=false` 直接覆写到审批 #2 上；`<details>` 展开态与 IME ref 同样串台；
   - 审批卡接管隐藏原输入框后焦点掉回 `document.body`，卡片不主动聚焦却仅绑容器级 `onKeyDown`，按钮文案明确写着 `批准双签 (Enter)` / `拒绝 (Esc)`，但用户直接按 `Enter`/`Esc` 无任何反应；
   - `matched.answerable === false` 时按钮禁用，却仍显示 `待拍板` 与 `(Enter)`/`(Esc)` 正常操作提示，未告知不可操作原因。

## 运行面

- **面 = client**：
  - [StrategyPanel.tsx](../../../packages/company-pack/src/client/startup/StrategyPanel.tsx#L122-L185,L200-L226,L263-L271)
  - [styles.ts](../../../packages/company-pack/src/client/ui/styles.ts#L854-L868)
  - [signoff-card.tsx](../../../packages/company-pack/src/client/ux/signoff-card.tsx#L162-L272)

## 复现

```sh
pnpm test tests/client/startup/strategy-panel-input.spec.ts tests/client/ux/signoff-card.spec.ts
```

## 根因与证据

1. [StrategyPanel.tsx](../../../packages/company-pack/src/client/startup/StrategyPanel.tsx#L126-L149,L210-L225)：Wiki 辅助状态芯片塞在输入同排；`onBlur` 与清空/重置按钮之间无 `onMouseDown` 避让或统一意图协调；`commit` 临时 `new AbortController()` 脱离组件生命周期与 `sessionId` 守卫。
2. [signoff-card.tsx](../../../packages/company-pack/src/client/ux/signoff-card.tsx#L162-L229)：缺按 `matched.key` 拆分的子组件/请求代次守卫，缺挂载/`matched.key` 变更时的焦点管理与 `answerable === false` 只读态文案区分。

## 失败类与同类排查

- **失败类**：表单失焦自动保存与显式重置按钮的竞态；异步副作用脱离 `sessionId`/请求代次隔离；界面承诺的快捷键与实际焦点落点脱节。
- **同类排查**：核对 `CultivationCompose`（显式提交无 `onBlur` 保存），`StrategyPanel` 是全仓唯一 `onBlur` 保存表单；`SignoffComposerCard` 是唯一 composer 接管卡。

## 已修判定

- `StrategyPanel` 将 Wiki 状态芯片拆到输入行下方（输入框始终保证可用宽度）、解决 `onBlur` 与「自动/恢复自动」点击竞态、`commit` 加同步锁与受托管可中止 `reload`（切换 `sessionId`/卸载即中止不污染全局仓）、报错存结构化消息支持热切语、补 IME/`Escape`/`<label>`/可访问名及 `:has(input:disabled)` 样式；
- `SignoffComposerCard` 按 `matched.key` 隔离渲染与异步请求代次（旧审批 reject 绝不污染新审批、`<details>` 不串台）、就绪时合理接管焦点或对齐快捷键监听令 `(Enter)`/`(Esc)` 真实可用、`answerable === false` 明确展示只读态文案并隐去不可用快捷键后缀；
- 对应 spec 补齐全部场景先红后绿回归。

## 修复证据

- 改动面：`packages/company-pack/src/client/locales.ts` · `packages/company-pack/src/client/ui/styles.ts` · `packages/company-pack/src/client/startup/StrategyPanel.tsx` · `packages/company-pack/src/client/ux/signoff-card.tsx` · `tests/client/ui/client-css.spec.ts` · `tests/client/startup/strategy-panel-input.spec.ts` · `tests/client/ux/signoff-card.spec.ts`
- 红：`pnpm -s exec vitest run tests/client/ui/client-css.spec.ts tests/client/startup/strategy-panel-input.spec.ts tests/client/ux/signoff-card.spec.ts` 失败（3 failed：缺 `.wk-strategy-meta-row`/`.wk-strategy-input:has(input:disabled)`/`.wk-signoff-composer:focus-visible`、`StrategyPanel` 缺 `label htmlFor`/IME/避让/中断与热切语、`SignoffComposerCard` 缺 `key` 隔离/自动聚焦与只读文案）。
- 绿：`pnpm -s exec vitest run tests/client/ui/client-css.spec.ts tests/client/startup/strategy-panel-input.spec.ts tests/client/ux/signoff-card.spec.ts` 全数通过（48/48 含 `strategy-panel.spec.ts`），`pnpm typecheck` / `pnpm lint` / `pnpm dup` 均通过。
- 提交：commit 14a34e75
