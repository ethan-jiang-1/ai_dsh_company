---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-538：`checks/lanes/attention-e2e.entry.mjs` 仍按旧版顶层 `button` 查找「待办」，在现行 `OpsHubTab`（`作战室` + `role="tab"`）下必超时失败

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（attention-e2e 对齐 OpsHub -> Attention 嵌套 tab 选择器）

## 症状

`attention-e2e.entry.mjs` 的 `openAttentionPanel` 即使切到 `--profile company` 后，仍固定在 15 秒等待 `page.getByRole('button', { name: /^待办/ })` 后抛出 `TimeoutError`，无法验证任何待办流转。

## 运行面

- `checks`：`checks/lanes/attention-e2e.entry.mjs:155-165`
- 对照实现：`packages/company-pack/src/client/tabs/company-tab-registration.ts:67-86`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx:133-153`、`vendor/dsh/packages/client/ui-primitives/src/SegmentedControl.tsx:120-135`。

## 复现

```sh
npx vitest run tests/repo/structure/dev-entry-guards.spec.ts -t BUG-538
```

在 Playwright 对接真实 `--profile company` 实例创建 `cfo` 会话并展开右栏实测：展开右栏仅见引导标签 `['作战室', '档案室']`；点开 `作战室` 前 `getByRole('button', { name: /^待办/ }).count === 0`，点开 `作战室` 后 `getByRole('button', ...)` 仍为 `0`，而 `getByRole('tab', { name: /^待办/ }).count === 1`（元素为 `<button id="company-ops-r15-attention" type="button" role="tab">待办</button>`）。

## 根因与证据

W1 聚合页签重构后，右栏顶层只注册 `作战室` 与 `档案室`；`待办` 被收归 `OpsHubTab` 内部的 `SegmentedControl`（渲染为 `role="tab"` 覆写了 `<button>` 的隐式 `button` role）。`attention-e2e.entry.mjs:155-165` 未先打开 `作战室`，也未按 `role="tab"` 定位 `待办`。

## 失败类与同类排查

- 失败类：**E2E 测试选择器与 W1 聚合页签重构后的真实 DOM/ARIA 角色脱节**。
- 同类排查：同步检查 `attention-e2e.entry.mjs` 在 `--dual-gate` 模式下的选择器与断言。

## 修复方案与范围

- `openAttentionPanel` 先点开右栏 `作战室` tab（若尚未打开），再定位并点击 `getByRole('tab', { name: /^待办/ })`（兼容中英文）。
- 零改 `vendor/dsh/`。

## 已修判定

- `attention-e2e.entry.mjs` 对 `--profile company` 真实实例可稳定点开 `作战室 -> 待办` 子视图并跑完后续断言。

## 修复证据

- 改动面：`checks/lanes/attention-e2e.entry.mjs`
- 红：旧版按顶层 `button` 查找「待办」在现行 `OpsHubTab` 下超时失败；运行 `npx vitest run tests/repo/structure/dev-entry-guards.spec.ts -t BUG-538` 红
- 绿：改为幂等展开「作战室 / Ops Hub」再点击 `role="tab"` 的「待办 / Attention」；同一命令 `npx vitest run tests/repo/structure/dev-entry-guards.spec.ts -t BUG-538` 全绿
- 提交：commit 46bc57a1
