---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-445：非 CEO 直聊进入推进/成品态后侧栏 `RoleBadge` 丢失角色身份，且空闲非 CEO 菜单「在总部查看进展」跳往 HQ 却被隐藏

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：commit 45b3d56c

## 症状

非 CEO 职能直聊（`cfo` / `coo` / `cmo` / `vp-eng` / `vp-sales`）在侧栏与总部之间存在两处体验断层：
1. **角色身份丢失**：非 CEO 直聊在普通态显示彩色角色标（`F`/`O`/`M`/`E`/`S`），一旦进入 `initiative` 或 `delivered` 态，`RoleBadge` 直接替换为通用的蓝/绿阶段图标且 `title` 变为「正式推进中 / 已出成品」，不再体现是哪位高管的会话，与 CEO 会话完全无法区分。
2. **菜单入口空跳**：空闲且 `stage === 'normal'` 的非 CEO 直聊，其侧栏 `...` 菜单会显示「在总部查看进展」（`SessionRowHqMenuItem` 仅过滤 `roleId === 'ceo' && stage === 'normal'`），但点击跳进 HQ 总览后，`formalSessionEntries` 仅保留 `stage !== 'normal' || item.running === true`，反把该高管直聊藏进了「已自动收起 N 条日常对话」，界面展示「还没有正在推进的正式事项」。

## 运行面

`client`（`packages/company-pack/src/client/ui/RoleBadge.tsx`、`packages/company-pack/src/client/ux/session-chrome.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`）。

## 复现

```sh
git grep -n "if (stage === 'delivered')\|roleId === 'ceo' && stage === 'normal'\|stage !== 'normal' || item.running" packages/company-pack/src/client/
```

可见三处判据直接错位：`RoleBadge.tsx:140` 先于角色分支短路；`session-chrome.tsx:176` 放行空闲非 CEO，而 `company-hq.tsx:744` 将其滤入 `hiddenCasual`。

## 根因与证据

1. `packages/company-pack/src/client/ui/RoleBadge.tsx:140-181`：`stage === 'delivered'` / `'initiative'` 分支排在角色渲染之前且不携带 `data-wk-role` 或角色名。
2. `packages/company-pack/src/client/ux/session-chrome.tsx:176` 与 `packages/company-pack/src/client/ux/company-hq.tsx:744` 对「哪些会话进总部」采用两套不一致的布尔谓词。

## 失败类与同类排查

- 失败类：**跨表面可见性谓词分叉（侧栏菜单 vs HQ 列表）+ 信息维度覆盖**。
- 同类排查：`SessionRowPulseHover`（`session-chrome.tsx:104-114`）同时渲染角色标与阶段 Tag，未丢失身份。

## 修复方案与范围

- `RoleBadge.tsx` 对非 CEO 会话在 `initiative`/`delivered` 态保留角色身份（例如至少在 `title`/`aria-label` 合并角色与阶段，或保留角色色标并用边框/角点体现阶段）；
- 统一 `SessionRowHqMenuItem` 与 `CompanyHqPage` 的纳入条件（空闲 `normal` 的非 CEO 直聊要么两边都不入 HQ「正式事项」菜单仅在 `stage !== 'normal'` 露出，要么 HQ 明确展示之，消除点进去找不到自己的死胡同）。
- 零改 `vendor/dsh/`。

## 已修判定

- 非 CEO 直聊在 `initiative`/`delivered` 态可辨识所属高管；
- 凡侧栏 `...` 菜单提供「在总部查看进展/查看成品」的会话，点击后在 HQ 总览必可见且不再被归入「已自动收起」。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/RoleBadge.tsx`
- 红：若 `RoleBadge` 在 `initiative`/`delivered` 提前吞掉非 CEO 角色分支或 `SessionRowHqMenuItem` 放行空闲 `normal` 职能直聊，运行 `npx vitest run tests/client/ui/role-badge.spec.ts` 中 `BUG-445` 用例红
- 绿：非 CEO 全阶段保留色标并叠加信号属性，且菜单与 HQ 统一 `stage !== 'normal' || isRunning` 谓词后，同一命令 `npx vitest run tests/client/ui/role-badge.spec.ts` 全绿
- 提交：commit 45b3d56c
