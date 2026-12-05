---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-549：非公司 `standard` 会话输入 `@` 仍泄漏「公司角色」补全菜单

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit e9b51358
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
在切换到「标准模式」（`standard`）的非公司会话中，于输入框键入 `@` 或 `@vp`/`@ceo`，补全菜单仍弹出置顶（`order: 20` 压过 `@file` 的 `30`）的「公司角色 / Company roles」分组（`VP-Eng`、`VP-Sales`、`CEO`、`COO`、`CFO`、`CMO`）。选中后会往标准会话插入 `@vp-eng `，但标准会话并无公司委派与角色语义，且 `CompanyRoleReference`（`BUG-448`）会将其退化为纯文本，破坏非公司会话隔离。

影响面：`preset+client`（`inputTriggers` `@` 补全源）。

## 运行面
`client`（`packages/company-pack/src/client/ux/register-s2-ux.ts`、`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts`）。

## 复现
```sh
node --import tsx/esm -e "import { createCompanyRoleTriggerSource } from './packages/company-pack/src/client/ux/company-triggers-shortcuts.ts'; import { zh } from './packages/company-pack/src/client/locales.ts'; const src = createCompanyRoleTriggerSource((k) => zh[k]); const items = await src.candidates({ sessionId: 'standard-session' }, { query: 'vp', position: 'inline', drilled: false, signal: new AbortController().signal }); console.log(JSON.stringify({ count: items.length, names: items.map(i => i.name) })); if (items.length > 0) process.exit(1);"
```

关键输出（exit 1）：
```text
{"count":2,"names":["vp-eng","vp-sales"]}
```
（真浏览器在隔离 `dsh --profile company` 切至「标准模式」后输入 `@vp`，`[role="listbox"]` 同样弹出 `"公司角色VP-Eng · 工程副总裁..."`。）

## 根因与证据
1. `packages/company-pack/src/client/ux/register-s2-ux.ts:30-35` 在注入 `['inputTriggers']` 后无条件调用 `createCompanyRoleTriggerSource(t)`，未注入 `sessions` 也未校验当前会话预设。
2. `packages/company-pack/src/client/ux/company-triggers-shortcuts.ts:106-136` 的 `candidates(_session, req)` 忽略了首参 `_session.sessionId`。按上游 `vendor/dsh/packages/client/ui-input-trigger/src/client/controller.ts:547` 契约，trigger provider 应从自身注入的 `sessions` 服务按 `session.sessionId` 读取当前会话状态并过滤。

## 失败类与同类排查
- 失败类：#9 Client UI / 非公司 `standard` 会话隔离（D1 维度）。
- 同类排查：`company-user-text.tsx:138-157`（`useCompanyUserTextAllowed` 已按 `isRoleId(preset)` 门控）；`company-slot-register.ts:43-63`（`withCompanySessionGuard` 已按 `isNonCompanyPreset` 守卫）。

## 修复方案与范围
- 在 `registerWaveS2Ux`（`register-s2-ux.ts`）同注 `sessions`，将 `canSuggestRoles(sessionId)`（读 `readPresetOf(list, sessionId)`，命中公司角色 `isRoleId` 且非内嵌培养会话）传入 `createCompanyRoleTriggerSource`。
- 非公司 `standard` 会话或内嵌培养会话在 `candidates` 中直接返回 `[]`。
- 不改 `vendor/dsh/`。

## 已修判定
在 `standard` 非公司会话的输入框键入 `@` 或 `@vp`，补全列表不再出现「公司角色」分组，而公司角色会话仍正常补全 6 位高管。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/register-s2-ux.ts`、`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts`
- 红：`pnpm test tests/client/ux/register-s2-ux.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/ux/register-s2-ux.spec.ts`（修复后同命令实跑通过）
- 提交：commit e9b51358
