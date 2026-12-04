---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-470：`handbook`、`startup-prompt` 与 `delegation-contracts`/`seat` 仅排除 support 黑名单，导致非公司 `standard` 会话也被注入全套公司提示词

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit abe11223

## 症状

在装有 `company-pack` 插件的工作区中开启 DSH 原生非公司预设 `standard`（普通编程助手）根会话时：
1. `handbook.ts` 依然向其注入整份公司手册（`company:handbook`，约 4.7KB 的 CEO/汇报线/产品交付制度）；
2. 若公司盘存在 `.dsh-company/startup.json` 覆盖，`startup-prompt.ts` 依然向 `standard` 会话注入 `company:startup-settings`（“本项目的启动策略：...”）；
3. `seat.ts` 将 `!isSupportPreset(preset)` 视作「公司角色」，导致无 `parentSession` 的 `standard` 根会话被判成 `teamLead: true` / `teamCollaborate: true`，从而由 `delegation-contracts.ts` 注入公司团队委派能力声明与提示段，污染 `standard` 会话系统提示词与上下文预算。

## 运行面

`host`（`packages/company-pack/src/host/prompt/handbook.ts`、`host/startup/startup-prompt.ts`、`host/delegation/seat.ts`、`host/prompt/delegation-contracts.ts`）。

## 复现

```sh
git grep -n "NON_ROLE_PRESETS\|COMPANY_POLICY_PRESETS\|teamLead:" packages/company-pack/src/host/
```

1. 对照 `packages/company-pack/src/host/prompt/language-policy.ts:21, 55`：正确采用白名单 `COMPANY_POLICY_PRESETS = new Set([...PRESET_KEYS, ...NON_ROLE_PRESETS])`，明确隔离 `'standard'`。
2. 核对 `packages/company-pack/src/host/prompt/handbook.ts:94, 106`：`skip` 默认等于 `NON_ROLE_PRESETS`（5 个 support preset），不包含 `'standard'`。
3. 核对 `packages/company-pack/src/host/startup/startup-prompt.ts:170`：仅检查 `(NON_ROLE_PRESETS as readonly string[]).includes(preset)`，放行 `'standard'`。
4. 核对 `packages/company-pack/src/host/delegation/seat.ts:127-128`：`teamLead: teamRole === 'lead' && !support`、`teamCollaborate: teamRole !== undefined && !support`——对于 `'standard'`（`support === false` 且 `teamRole === 'lead'`），两者均为 `true`，导致 `delegation-contracts.ts:153-169` 注入团队委派章节。

## 根因与证据

多处宿主 `injectEachAgent` 扩展把「不是非角色 support 预设」错误等价于「属于梦之队六高管角色」，遗漏了全局共用的 `standard` 及用户自定义非公司预设。

## 失败类与同类排查

- 失败类：**非公司会话提示词隔离漏网（黑名单代替白名单）**（与客户端 `BUG-439`/`BUG-446`/`BUG-448` 同根源，发生在宿主 `systemPrompt` 面）。
- 同类排查：`language-policy.ts` 已用 `COMPANY_POLICY_PRESETS` 白名单；`compliance-guards.ts` 通过 `COMPANY_ROLE_SET` / `isSupportPreset` 守卫（除未匹配角色外无副注入）；唯 `handbook.ts`、`startup-prompt.ts` 与 `seat.ts` 中招。

## 修复方案与范围

- `handbook.ts`、`startup-prompt.ts` 与 `seat.ts` / `delegation-contracts.ts` 改为显式校验 `preset` 属于公司角色/受控范围（而非仅排除 `NON_ROLE_PRESETS`），对 `standard` 与未知非公司预设零注入手册、启动策略与团队委派提示段（保留与测试 mock 兼容性约定）。
- 零改 `vendor/dsh/`。

## 已修判定

- `preset = 'standard'` 的 Agent 在装有 `company-pack` 与 `.dsh-company/startup.json` 的工作区创建时，不注入 `company:handbook`、`company:startup-settings` 与 `company:delegation-*`；单测红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/host/prompt/handbook.ts`、`packages/company-pack/src/host/startup/startup-prompt.ts`、`packages/company-pack/src/host/delegation/seat.ts`
- 红：三处宿主过滤仅排除 `NON_ROLE_PRESETS` 黑名单致使 `standard` 仍被注入公司手册、策略与委派声明，运行 `npx vitest run tests/host/prompt/handbook.spec.ts tests/host/startup/startup-prompt.spec.ts tests/host/delegation/seat.spec.ts tests/host/prompt/delegation-contracts.spec.ts` 中 `BUG-470` 用例红
- 绿：收紧为 `isRoleId` 白名单（并在 `a99be0ca` 收口自定义 `skipPresets` 下亦拒 `standard`），同一命令 `npx vitest run tests/host/prompt/handbook.spec.ts tests/host/startup/startup-prompt.spec.ts tests/host/delegation/seat.spec.ts tests/host/prompt/delegation-contracts.spec.ts` 全绿
- 提交：commit abe11223
