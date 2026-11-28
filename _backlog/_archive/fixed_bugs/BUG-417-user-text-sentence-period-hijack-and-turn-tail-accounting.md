---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-417：英语句末 `@role.` 遭上游劫持为坏文件芯片；`TurnTail` 错读 `event.surface`、计入失败工具、压扁并行计数且非公司会话误弹

> 严重级别：P1（对话流核心高光功能失真与交互报错：用户英文输入句末 `@ceo.` 变成坏文件芯片点击弹报错弹窗；工具失败/报错仍弹正向里程碑卡、并行委派计数被压成 `1`，且普通非公司会话调 `present` 误弹梦之队里程碑卡）｜发现：2026-11-28｜状态：已修（`40bf09cd`）｜审查：独立只读盲审两轮通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`，0 阻断）｜留痕：[批次 Note](../../../notes/implemented/2026-11-28-round4-ux-and-runtime-bugfixes.md)

## 症状

1. **`userText` 边界规则与上游 `fileReferenceRule` 冲突**：
   - 输入英文自然句 `"Please align with @ceo."` 或 `"Check with @vp-eng. Thanks!"` 时，句末 `.` 导致 `companyRoleUserTextRule`（order 20）放弃匹配，紧接着上游 `fileReferenceRule`（order 30）剥掉句号把 `@ceo.` 渲染成**普通文件芯片 `ceo`**，点击后试图打开名为 `ceo` 的文件并弹出上游打开失败 Modal；
   - 输入 `https://medium.com/@ceo`、`org/@cfo` 等 URL/路径时，因左边界未排除 `/` 与 `:` 而被硬切成高管芯片；
   - 输入 `REQ-001.md` / `foo.REQ-001` 时，`companyReqUserTextRule` 未校验 `.` 后接字母数字，将文件名截断为 `REQ-001` 芯片 + 残余 `.md`。
2. **`CompanyTurnTailCard`（`company-turn-tail.tsx`）四重统计与作用域失真**：
   - 过滤替换事件读的是不存在的 `event.surface === 'replace'`（上游真实字段为 `event.surfaceOp`）；
   - 未跳过 `event.data.message.isError === true` 的失败工具结果，委派/双签失败报错仍被计入「已完成」并弹出正向里程碑卡；
   - 按 `toolName` 而非 `callId` 去重，单轮并行 4 次 `spawn_teammate` 或 5 次 `team_task_create` 全被压成 `1 项公司动作已完成`（英文同时输出 `1 company actions settled`）；
   - 未检查当前会话是否为公司角色，任何普通非公司会话调用 DSH 内置 `present` 工具后，回合末尾都会误弹梦之队里程碑卡（「查看作战室 / 查看档案室」）。

## 运行面

- **面 = client**：
  - [company-user-text.tsx](../../../packages/company-pack/src/client/ux/company-user-text.tsx#L33-L94)
  - [company-turn-tail.tsx](../../../packages/company-pack/src/client/ux/company-turn-tail.tsx#L50-L109,L164-L206)

## 复现

```sh
pnpm test tests/client/ux/company-user-text.spec.ts tests/client/ux/company-turn-tail.spec.ts
```

对照上游契约：`vendor/dsh/packages/client/ui-reference/src/client/user-text-rules.ts:16-39`（`fileReferenceRule` order 30 剥除末尾标点）与 `vendor/dsh/packages/client/ui-deliverables/src/client/turn-deliverables.ts`（L182、L213，读取 `surfaceOp` 并跳过 `isError === true`）。

## 根因与证据

1. [company-user-text.tsx](../../../packages/company-pack/src/client/ux/company-user-text.tsx#L33-L44)：`WORD_CHAR_RE` 无条件包含 `.`，未区分「句末标点 `.`（后接空白/换行/行尾/右括号）」与「文件后缀 `.md`（`.` 后紧跟 `[A-Za-z0-9]`）」；`LEFT_WORD_RE` 遗漏 `/` 与 `:`；`companyReqUserTextRule`（L82-83）遗漏 `.` 邻接字母数字检查。
2. [company-turn-tail.tsx](../../../packages/company-pack/src/client/ux/company-turn-tail.tsx#L68-L108)：误写 `event.surface`、缺 `isError` 守卫、`completedTools` 用工具名数组去重、组件侧缺 `agentPreset` 公司角色守卫。

## 失败类与同类排查

- **失败类**：未按上游事件字段名与词法规则优先级对账，留下影子字段与边界缝隙。
- **同类排查**：核查 `company-session-pulse.ts` 与 `attention-history.ts` 均未读 `event.surface`，本处为唯一误读点。

## 已修判定

- `companyRoleUserTextRule` 正确匹配句末 `@ceo.`/`@vp-eng.`（`.` 后非字母数字），同时仍拒绝 `@ceo.md`、`a@ceo.com`、`https://medium.com/@ceo`、`org/@cfo`；`companyReqUserTextRule` 不再截断 `REQ-001.md` / `foo.REQ-001`；
- `companyTurnSummaryDefinition` 对齐上游 `surfaceOp`、跳过 `isError === true` 失败结果、按 `callId` 计数真实完成动作数（并修复英文单复数），且 `CompanyTurnTailCard` 仅在公司角色会话（或存在专属公司工具）渲染；
- 对应 spec 补齐上述全部正反例先红后绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-user-text.tsx` · `packages/company-pack/src/client/ux/company-turn-tail.tsx` · `packages/company-pack/src/client/locales.ts` · `tests/client/ux/company-user-text.spec.ts` · `tests/client/ux/company-turn-tail.spec.ts`
- 红：`pnpm -s exec vitest run tests/client/ui/client-css.spec.ts tests/client/ux/company-user-text.spec.ts tests/client/ux/company-turn-tail.spec.ts tests/client/tabs/ledger-tab.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/tabs/dag-panel.spec.ts tests/client/tabs/delegation-flow-panel.spec.ts tests/client/tabs/company-panels.spec.ts` 失败（句末 `@ceo.` 失配、`https://medium.com/@ceo` 误拆、`REQ-001.md` 截断、`TurnTail` 读旧 `surface`/计入 `isError`/压扁并行 `callId`/非公司会话误弹）。
- 绿：`pnpm -s exec vitest run tests/client/ui/client-css.spec.ts tests/client/ux/company-user-text.spec.ts tests/client/ux/company-turn-tail.spec.ts tests/client/tabs/ledger-tab.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/tabs/dag-panel.spec.ts tests/client/tabs/delegation-flow-panel.spec.ts tests/client/tabs/company-panels.spec.ts` 8 份 spec 共 73/73 通过，`pnpm typecheck` / `pnpm lint` / `pnpm dup` 均通过。
- 提交：commit 40bf09cd
