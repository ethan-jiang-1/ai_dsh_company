---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-437：`deriveCompanySessionStage` 把任意 `pendingSignoffs > 0` 升格为 `initiative`，导致日常轻聊问询时界面闪烁错态

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：Note notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md

## 症状

在一次普通 CEO 轻聊中（零委派、零团队任务、零终稿），一旦 CEO 调用 `ask_user_question` 澄清一句细节，或任意普通工具触发 `approval/asked`，`pendingSignoffs` 临时变为 `1`，`deriveCompanySessionStage()` 即把该会话判为 `'initiative'`：
- 输入框突然弹出「交付前检查 ▾」（`/req check`/`/prd check`/`/delivery check`）与「策略：自动」；
- 总部 HQ「正在推进与近期成品」将该轻聊列为「正式推进中」；
- 侧栏 `...` 菜单冒出「在总部查看进展」。
用户回复后 `pendingSignoffs` 归零，所有控件与 HQ 条目又突然全部消失，产生明显界面闪烁与误导。

## 运行面

`client`（`packages/company-pack/src/client/data/workspace-text.ts`）与 `host`（`company-session-pulse.ts`）。

## 复现

```sh
node --input-type=module -e "
import { deriveCompanySessionStage } from './packages/company-pack/src/client/data/workspace-text.ts'
console.log('during ask_user_question:', deriveCompanySessionStage({ companySessionPulse: { delegationCount: 0, activeDelegations: 0, pendingSignoffs: 1, presentedCount: 0 } }))
console.log('after reply:', deriveCompanySessionStage({ companySessionPulse: { delegationCount: 0, activeDelegations: 0, pendingSignoffs: 0, presentedCount: 0 } }))
"
```

输出由 `initiative` 闪回 `normal`。

## 根因与证据

1. `packages/company-pack/src/host/delegation/company-session-pulse.ts:140-146, 173-182` 把所有 `ask_user_question` 与任意 `approval/asked`（不区分是否 `request_signoff`）都混入 `pendingSignoffs`。
2. `packages/company-pack/src/client/data/workspace-text.ts:55-68` 的 `deriveCompanySessionStage()` 将 `(pulse?.pendingSignoffs ?? 0) > 0` 直接等同于 `initiative`。
3. 实际上「等你拍板 / 待回答」在侧栏已由 DSH 原生 `SessionStatusDots` 与顶栏/HQ「需要你拍板」独立表达，不应把非单调的普通澄清问询当成「已立项正式推进」。

## 失败类与同类排查

- 失败类：**单调组织阶段信号与瞬态交互信号混叠**。
- 同类排查：全仓消费 `deriveCompanySessionStage` 的 6 处（`RoleBadge`、`SessionRowPulseHover`、`SessionRowHqMenuItem`、`StrategyButton`、`MotionCommandDock`、`CompanyHqPage`）均受同一单一事实源驱动。

## 修复方案与范围

- `deriveCompanySessionStage` 仅以单调组织信号（`presentedCount > 0` → `delivered`；`delegationCount > 0 || activeDelegations > 0 || liveTeamTasks > 0` 或真正的 `request_signoff` → `initiative`）判定阶段，不再由普通 `ask_user_question` / 通用工具审批触发 `initiative` 闪烁；
- 对齐更新 `role-badge.spec.ts`、`session-chrome.spec.ts` 与 `company-hq.spec.ts`。
- 零改 `vendor/dsh/`。

## 已修判定

- 普通 CEO 会话仅含 `ask_user_question` 时 `deriveCompanySessionStage` 保持 `'normal'`，不闪现「交付前检查」或 HQ「正式推进中」，同时待办仍由原生 `SessionStatusDots` 与 HQ「需要你拍板」正常展示。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/workspace-text.ts`
- 红：若 `deriveCompanySessionStage` 仍因 `pendingSignoffs > 0`（含普通 `ask_user_question`）将日常对话升格为 `initiative`，运行 `npx vitest run tests/client/ui/role-badge.spec.ts` 中 `BUG-437` 断言红
- 绿：改为严格识别高管双签 `signoffCount > 0` 后，同一命令 `npx vitest run tests/client/ui/role-badge.spec.ts` 全绿
- 提交：commit 690ef1c1
