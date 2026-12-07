---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-615：4 处窄屏/矮视口控件未适配 DSH 0.2.2 `ui-primitives` 包裹与弹性契约（`Modal` 溢框裁切、`390px` 按钮换行溢高、HQ 校验输入框未匹配且溢出、`540px` 设置行竖条挤碎）

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `35239a81`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

在 DSH 0.2.2 `ui-primitives` 与窄桌面窗口下出现 4 处同源容器/包裹失配：
1. **`InlineCoachingOverlay`（一句话立规矩弹窗）在矮视口（如 `1024×500`）或展开「补充做法」+ 报错时顶部关闭与底部提交钮被裁出屏幕**：`Modal.module.css:4-5,40-42` 要求消费方自行设 `max-height: 100%` 与内滚 `contentClassName`，但 `inline-coaching-overlay.tsx:189-227` 均未传；
2. **`SignoffComposerCard` 底部操作行 `.wk-signoff-actions` 在 `390px` 英文模式下按钮溢框**：`Button size="sm"` 固定 `height: 28px`（`Button.module.css:28-34`），而 `.wk-signoff-actions`（`styles.ts:1074-1079`）缺 `flex-wrap: wrap`，3 个英文按钮被迫压缩换行到 2 行并冲出 `28px` 边框；
3. **HQ 规矩验证表单 `.wk-hq-rule-verify-form > input` 选择器空转且 `390px` 溢出**：DSH `<Input>` 渲染 `<span className={css.wrap}><input /></span>`（`Input.tsx:18-22`），`> input` 命中 0 个元素，输入框死锁固定宽度并把确认/取消按钮挤出 `390px` 边界；
4. **`CuratedPresetSettingsSection` 在 `481–767px` 窄桌面（macOS/Windows 仍保留 `188px` 左侧栏）高管说明被挤成窄竖条**：`styles.ts:2269-2328` 仅在 `@media (max-width: 480px)` 堆叠，未按容器宽度自适应。

## 运行面

`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`packages/company-pack/src/client/ui/styles.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ux/inline-coaching-overlay.spec.ts tests/client/ui/client-css.spec.ts
```

1. 检查 `inline-coaching-overlay.tsx:189-227`：`<Modal>` 未传 `className` 与 `contentClassName`；
2. 检查 `styles.ts:1074-1079`（缺 `flex-wrap: wrap`）、`3196-3208`（`> input` 不匹配 `Input` 的 `<span>` 包裹层且缺 `flex-wrap: wrap`）、`2269-2328`（仅 `@media (max-width: 480px)` 堆叠）。

## 根因与证据

1. `vendor/dsh/packages/client/ui-primitives/src/Modal.module.css:4-5` 明文要求消费方传 `max-height: 100%` 与滚动容器；
2. `vendor/dsh/packages/client/ui-primitives/src/Input.tsx:18-22` 外包 `<span>` 导致直接子代 `> input` 失效；
3. `vendor/dsh/packages/client/ui-settings-general/src/client/SettingsRoot.module.css:258-266` 在 `darwin`/`windows-titlebar` 窄桌面仍保留 `188px` 侧栏，`480px` 视口断点完全覆盖不到 `540px` 窗口。

## 失败类与同类排查

- 失败类：#9 client UI / 窄屏与上游原语几何适配（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：扫描 `packages/company-pack/src/client/` 全部 `<Modal>` 与 `<Input>` 规则及 `@media (max-width: 480px)`：`CultivationCompose` 已在容器内滚，其余 `<Modal>` 仅有 `inline-coaching-overlay.tsx` 未限高内滚。

## 修复方案与范围

- `packages/company-pack/src/client/ux/inline-coaching-overlay.tsx` + `styles.ts`：为 `<Modal>` 传入 `className="wk-coaching-modal"`（`max-height: 100%; display: flex; flex-direction: column;`）与 `contentClassName="wk-coaching-modal-content"`（`flex: 1 1 auto; min-height: 0; overflow-y: auto;`）；
- `packages/company-pack/src/client/ui/styles.ts`：`.wk-signoff-actions` 加 `flex-wrap: wrap;`；`.wk-hq-rule-verify-form` 加 `flex-wrap: wrap;` 并把 `> input` 改为 `> :first-child { flex: 1 1 140px; min-width: 0; }`；`.wk-preset-settings` 设 `container-type: inline-size;` 并在 `@container (max-width: 420px)` 与 `@media (max-width: 640px)` 下切单列堆叠；
- `tests/client/ux/inline-coaching-overlay.spec.ts` & `tests/client/ui/client-css.spec.ts`：补齐 `BUG-615` 守卫；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/ux/inline-coaching-overlay.spec.ts tests/client/ui/client-css.spec.ts` 全绿（先红后绿）；
- 真 Chromium 下 `1024×500` 展开立规矩弹窗可内部滚动不裁按钮、`390px` HQ 校验行不溢出且 `540px` 设置高管行自适应堆叠。

## 修复证据

- 改动面：`docs/contracts/client-ui.md`、`packages/company-pack/README.md`、`packages/company-pack/cordis.patch.yml`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`probes/browser-visual/cdp-probe.mjs`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/ui/ui-surface.spec.ts`
- 红：新增与收严 `ui-brand-official`、`cordis.patch.yml`、`styles.ts`、`<title>`、`isVisibleTreeRow`、`inline-coaching-overlay` 等回归守卫前，实跑 `tests/ui/ui-surface.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/client/ux/inline-coaching-overlay.spec.ts`、`tests/client/wiring/title-state.spec.ts` 失败（含 Chromium 探索 `PixelWhale`/滚动锁死/标题覆写/悬停动作错显/窄屏截断实测），实跑 6 档失败（`npx vitest run tests/ui/ui-surface.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/wiring/title-state.spec.ts`）
- 绿：补齐插件禁用、`priority: -1`、内滚、`MutationObserver`、`margin-top: auto`、模态输入态及容器查询并再生 `package-catalog` 与压缩 `client-ui.md` 后，上述 6 档 122 用例与 `pnpm typecheck && pnpm lint && pnpm dup` 及 `client-load`/`ui-scene` 全绿（`npx vitest run tests/ui/ui-surface.spec.ts tests/client/ui/client-css.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/wiring/sidebar-tree-keyboard.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/wiring/title-state.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 35239a81
