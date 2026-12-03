---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-439：`StrategyButton` 缺少公司角色（`agentPreset`）守卫，向非公司 `standard` 会话泄漏策略按钮

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：commit 45b3d56c

## 症状

在同一个 DSH 实例中打开非公司 `standard` 会话时：
1. 若工作区存在 `.dsh-company/startup.json` 覆盖项，普通 `standard` 会话的输入框左槽会渲染公司专属按钮 `策略：…`；
2. 即使在完全没有 `.dsh-company/` 的非公司工作区中，只要 `standard` 会话调用了 `present`、`ask_user_question`、`spawn_teammate` 或触发任意 `approval/asked`，全局注册的 `companySessionPulse` 会让 `deriveCompanySessionStage()` 返回 `'initiative'`/`'delivered'`，随即在普通编码会话输入框弹出 `策略：自动`，点击后跳转进入梦之队总部 HQ。

## 运行面

`client`（`packages/company-pack/src/client/startup/StrategyButton.tsx`）。

## 复现

```sh
git grep -n "ROLE_COPY\|agentPreset" packages/company-pack/src/client/startup/StrategyButton.tsx
```

`StrategyButton.tsx` 0 处检查 `agentPreset`（对比同槽位的 `MotionCommandDock`、`ComposerStatusPill`、`RoleBadge`、`SessionRowPulseHover`、`SessionRowHqMenuItem` 均严格检查 `ROLE_COPY`）。

## 根因与证据

1. `packages/company-pack/src/client/startup/StrategyButton.tsx:56-84` 仅用 `projectionsBySession[sessionId]?.values` 计算 `deriveCompanySessionStage(values)`，未校验 `values?.agentPreset` 是否属于公司角色，且第 `71-76` 行对非公司会话也无条件调用 `load(sessionId, signal)`。
2. `packages/company-pack/src/client/startup/startup-load.ts:26-40` 在缺少 `.dsh-company/startup.json` 时仍将 `loaded` 置 `true`。
3. `packages/company-pack/src/host/delegation/company-session-pulse.ts:239-247` 对所有宿主会话全局注册 `companySessionPulse`。

## 失败类与同类排查

- 失败类：**非公司会话优雅降级守卫缺口**。
- 同类排查：核查全部 8 处公司会话装饰组件，仅 `StrategyButton` 与 `CompanyHqPage`（见 `BUG-446`）漏检公司角色。

## 修复方案与范围

- 在 `StrategyButton.tsx` 读取 `values?.agentPreset`，非公司角色时跳过 `load()` 并直接返回 `null`；
- 在 `tests/client/startup/strategy-panel.spec.ts` 新增 `agentPreset: 'standard'` + `presentedCount: 1` / 非空覆盖返回 `null` 的负例测试。
- 零改 `vendor/dsh/`。

## 已修判定

- `agentPreset` 为 `'standard'` 或缺席时，无论存在策略覆盖还是 `companySessionPulse` 推进/交付计数，`StrategyButton` 均不触发 `load()` 且稳定返回 `null`。

## 修复证据

- 改动面：`packages/company-pack/src/client/startup/StrategyButton.tsx`
- 红：若移除 `StrategyButton` 的 `isRoleId(preset)` 守卫，运行 `npx vitest run tests/client/startup/strategy-panel.spec.ts` 中 `BUG-439` 用例红（`standard` 会话触发 `load()` 且露出按钮）
- 绿：加上 `isRoleId` 守卫早退后，同一命令 `npx vitest run tests/client/startup/strategy-panel.spec.ts` 全绿
- 提交：commit 45b3d56c
