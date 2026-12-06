---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-581：DSH 0.2.2 下未打开会话在侧栏丢失角色徽标、阶段信号、悬停脉搏与「在总部查看进展」菜单项

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（客户端冷会话投影合并，对齐 DSH 0.2.2 `byId[id].projectionValues` 读契约）

## 症状

在 DSH 0.2.2 真浏览器（`pnpm window --detach`）冷启或未点开会话前：
1. 左侧栏中所有未打开的职能高管单聊会话丢失 `12px` 角色色标（`E`/`F`/`O`/`M`/`S`），所有未打开的 CEO 推进中/已出成品会话（如 `委派 CMO 起草 MRD 并评审`）丢失行首组织阶段信号图标；
2. 鼠标悬停未打开的公司推进会话，不显示 `SessionRowPulseHover`（`CEO · 首席执行官 / 任务 1/2`）；
3. 右键或点击未打开公司推进会话的 `...` 菜单，`在总部查看进展`（`SessionRowHqMenuItem`）完全消失；只有把该会话点开挂载到主视图后，上述三处才突然出现。
4. 同步受累的还有读 `readPresetOf` 的窗口标题 `【角色】`、`:root[data-wk-role]`、空白会话命令回执与 `@` 角色补全门控（在实时 `projectionsBySession` 尚未水合前静默返回 `null`）。

## 运行面

`packages/company-pack/src/client/ui/RoleBadge.tsx`（`readPresetFromSnapshot` / `readLeadingStateKey`）、`packages/company-pack/src/client/ux/session-chrome.tsx`（`SessionRowPulseHover` / `SessionRowHqMenuItem` / `SessionRowCultivateMenuItem`）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/ui/role-badge.spec.ts tests/client/ux/session-chrome.spec.ts
```

实测：在 `projectionsBySession` 为空、仅 `byId[sessionId].projectionValues` 携带 `agentPreset` 与 `companySessionPulse`/`agentTeam`（DSH 0.2.2 `session/list` 对未打开会话的真实快照形态）时，`RoleBadge`、`SessionRowPulseHover` 与 `SessionRowHqMenuItem` 全部返回 `null`。

## 根因与证据

DSH 0.2.2 `vendor/dsh/packages/api/session-controller/src/client/sessions/manager.ts:753-799` 中，`session/list` 将每个会话的投影摘要写入 `byId[id].projectionValues`，而 `projectionsBySession` 只包含当前已打开/已关注会话的实时投影仓。`RoleBadge.tsx:92,114` 与 `session-chrome.tsx:72,159,192` 仅读 `projectionsBySession[sessionId]?.values`，漏合并 `byId[sessionId]?.projectionValues`。

## 失败类与同类排查

- 失败类：#9 client UI / DSH 0.2.2 会话投影读面契约（`tests/failure-classes.md`）。
- 同类排查：全仓 `rg -n "projectionsBySession" packages/company-pack/src/client/` 另检出 `StrategyButton.tsx`、`use-company-data.ts` 与 `TasksPanel.tsx` 同类缺口，单立为 `BUG-582` 同组共修。

## 修复方案与范围

- 在 `RoleBadge.tsx` 扩展 `RoleBadgeSourceFace` 支持可选 `byId`，在 `readPresetFromSnapshot` 与 `readLeadingStateKey` 中以 `{ ...byId[id]?.projectionValues, ...projectionsBySession[id]?.values }` 合并读值；
- 在 `session-chrome.tsx` 的 `SessionRowPulseHover`、`SessionRowHqMenuItem` 与 `SessionRowCultivateMenuItem` 同步合并 `byId[sessionId]?.projectionValues` 与 `projectionsBySession[sessionId]?.values`。
- 补充 `BUG-581` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-581` 回归用例在仅 `byId[sessionId].projectionValues` 有值（`projectionsBySession` 为空）时验证 `RoleBadge`、`readPresetFromSnapshot`、`SessionRowPulseHover` 与 `SessionRowHqMenuItem` 全部正常渲染，先红后绿；
- `pnpm exec vitest run tests/client/ui/role-badge.spec.ts tests/client/ux/session-chrome.spec.ts` 全绿；真浏览器打开 dev 窗口未点击 `委派 CMO` 前即在侧栏看到阶段图标、悬停脉搏与右键「在总部查看进展」。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/ui/RoleBadge.tsx`、`packages/company-pack/src/client/ux/session-chrome.tsx`、`tests/client/ui/role-badge.spec.ts`、`tests/client/ux/session-chrome.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ui/role-badge.spec.ts tests/client/ux/session-chrome.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/data/company-data-lifecycle.spec.ts tests/client/tabs/company-tabs-body.spec.ts` → 5 failed（`BUG-581`：未打开会话仅在 `byId[id].projectionValues` 有投影时 `RoleBadge` / `SessionRowHoverPulse` / `SessionRowHqMenuItem` 全空）
- 绿：合并 `byId[id].projectionValues` 与实时 `projectionsBySession` 后复跑 `npx vitest run tests/client/ui/role-badge.spec.ts tests/client/ux/session-chrome.spec.ts tests/client/startup/strategy-panel.spec.ts tests/client/data/company-data-lifecycle.spec.ts tests/client/tabs/company-tabs-body.spec.ts` → 55/55 PASS；真浏览器冷启实测侧栏即显推进信号与角色标
- 提交：commit b0114c90
