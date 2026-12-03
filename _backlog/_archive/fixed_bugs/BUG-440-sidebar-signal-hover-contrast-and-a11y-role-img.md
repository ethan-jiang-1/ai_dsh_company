---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-440：侧栏阶段信号与浅色悬停卡 `Tag[tone=info]` 对比度低于 WCAG 标准，且信号徽标缺 `role="img"` 致读屏失声

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：commit d7d225e7

## 症状

1. **侧栏 `.wk-session-signal` 对比度不达标（WCAG 1.4.11 ≥ 3.0:1）**：12×12px 细线（`1.35px`）图标在浅色模式下 `delivered`（`--dsw-static-green-500`）对侧栏底仅 **2.18:1**，选中/悬停行降至 **1.96:1**；深色模式下 `initiative`（`--dsw-static-blue-600`）选中/悬停行降至 **2.65:1**。
2. **浅色模式固定深底悬停卡 `<Tag tone="info">` 对比度仅 2.97:1（WCAG AA ≥ 4.5:1）**：DSH 侧栏 `HoverCard` 在浅/深色下均为 `#2C2C2E`，但 `SessionRowPulseHover` 中的 `<Tag tone="info">`（`已协作 N 次` / `正式推进中` / `任务 x/y`）在浅色模式下解析为深蓝 `--dsw-static-deepseek-500`，暗字压暗底难以辨认。
3. **无障碍失声**：`RoleBadge.tsx:140-172` 把 `aria-label` 写在无语义 `<span>`（role=`generic`）上并把 `<svg>` 标为 `aria-hidden="true"`，导致 VoiceOver/NVDA 完全忽略「正式推进中 / 已出成品」信号；非 CEO 单聊行首则直接读出单字母 `F`/`E`/`M` 而非完整角色名。

## 运行面

`client`（`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ui/RoleBadge.tsx`、`packages/company-pack/src/client/ux/session-chrome.tsx`）。

## 复现

```sh
git grep -n "wk-session-signal\|wk-session-pulse-tag" packages/company-pack/src/client/ui/styles.ts packages/company-pack/src/client/ui/RoleBadge.tsx
```

可见 `.wk-session-signal` 硬用静态 `--dsw-static-green-500` / `--dsw-static-blue-600`、`.wk-session-pulse` 漏覆盖 `Tag[data-tone="info"]`，且 `RoleBadge.tsx:143,159` 的 `<span>` 无 `role="img"`。

## 根因与证据

1. `packages/company-pack/src/client/ui/styles.ts:76-85` 未按主题自适应色值（同文件第 `681` 行已记录浅色 `green-500` 仅 2.28:1 并用 `color-mix` 解决；上游 `design-platform.css` 用 `--dsw-alias-state-business-primary` 适配蓝字）。
2. `packages/company-pack/src/client/ui/styles.ts:1677-1694` 在 BUG-412 仅覆盖了 `.wk-session-pulse` 正文、CEO 徽标与 `outline` Tag，漏了 `Tag[data-tone="info"]`（`vendor/dsh/packages/client/ui-primitives/src/HoverCard.module.css:9-19` 固定 `#2C2C2E`）。
3. `packages/company-pack/src/client/ui/RoleBadge.tsx:140-180` 与上游同槽组件 `vendor/dsh/packages/client/ui-workspace/src/client/rows/Rows.tsx:413-420`（显式 `role="img"`）及 `SessionScheduleMark.tsx:53-56`（`.visuallyHidden`）不一致。

## 失败类与同类排查

- 失败类：**固定深底/双主题对比度漏覆盖 + WAI-ARIA `generic` 禁命名违规**。
- 同类排查：已查 `styles.ts` 其他悬停卡样式与 `RoleBadge` 全分支，集中在上述三处。

## 修复方案与范围

- `.wk-session-signal` 改用双主题自适应高对比令牌（如 `color-mix` / `--dsw-alias-state-business-primary` / 深色亮绿亮蓝），使静置与选中/悬停态均 ≥ 3.0:1；
- `.wk-session-pulse` 补齐 `info` Tag 的浅色静态高对比覆写（≥ 4.5:1，如 `--dsw-static-deepseek-400`）；
- `RoleBadge.tsx` 为信号 `<span>` 与单字母角色标补齐 `role="img"` + 完整角色/阶段 `aria-label`。
- 零改 `vendor/dsh/`。

## 已修判定

- `delivered`/`initiative` 在浅/深色静置与选中行均 ≥ 3.0:1；浅色 HoverCard 中 `info` Tag 文本 ≥ 4.5:1；
- `RoleBadge` 输出带 `role="img"` 与完整 `aria-label`，`role-badge.spec.ts` 与 `client-css.spec.ts` 新增断言全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`
- 红：若 `.wk-session-signal` 回退静态绿/蓝或 `.wk-session-pulse` 漏覆写 `[data-tone='info']`，运行 `npx vitest run tests/client/ui/client-css.spec.ts` 中 `BUG-440` 用例红
- 绿：混色对比度令牌与 `RoleBadge` `role="img"` 上线后，同一命令 `npx vitest run tests/client/ui/client-css.spec.ts` 全绿
- 提交：commit d7d225e7
