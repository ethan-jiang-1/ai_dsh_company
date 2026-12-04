---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-512：`/delivery check` 把不安全的 symlink/越界文件折算为 `missing`，绕过 `validateDeliveryRules` 不安全路径拒绝并硬编码英文报错

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 43c802c8

## 症状

尽管底层 `validateDeliveryRules`（[delivery-check.ts:95-100](../../../packages/company-pack/src/lib/docs/delivery-check.ts#L95-L100)）及 [delivery-command.ts:106-108](../../../packages/company-pack/src/host/commands/delivery-command.ts#L106-L108) 的 `formatDeliveryProblems` 都专门区分了 `unsafe`（符号链接/越界/非普通文件）与 `missing`（文件缺失），`/delivery check` 命令自身（第 163-169 行）调用 `validateDeliveryRules` 时仍用 `readTextInside(...)` 把所有异常读失败一律折算为 `{ kind: 'missing' }`。当 `drafts/sow.md` 或 `sla.md` 是指向工作区外部的 symlink 时，与 `prd-gate` 不同，`/delivery check` 只报错「缺 SOW」而不报不安全路径；此外 `formatDeliveryProblems` 第 107 行在中文模式下也硬编码英文 `'Unsafe path for ...'`。

## 运行面

`host`（`packages/company-pack/src/host/commands/delivery-command.ts`）。

## 复现

```sh
sed -n '102,113p;163,174p' packages/company-pack/src/host/commands/delivery-command.ts
```

1. 构造 `deliveryMode: project-services` 的动议，使 `drafts/sow.md` 指向工作区外部 symlink。
2. 触发 `present_deliverables` 时 `prd-gate.ts:263-267` 返回 `unsafe-delivery-file` 拒绝；而人工跑 `/delivery check <slug>` 因第 166-167 行把 `readTextInside === undefined` 转成 `{ kind: 'missing' }`，只输出 `缺 SOW（drafts/sow.md）`。

## 根因与证据

[delivery-command.ts:165-168](../../../packages/company-pack/src/host/commands/delivery-command.ts#L165-L168) 沿用了丢弃错误原因的 `readTextInside`，未像 [prd-gate.ts:263](../../../packages/company-pack/src/host/commands/prd-gate.ts#L263) 那样使用区分 `missing` / `unsafe` 的 `readCompanyFileAt`；且第 107 行未包进 `tr(...)`。

## 失败类与同类排查

- 失败类：**安全路径三态被命令适配层折叠成二态 `missing` + 错误模板硬编码单语**。
- 同类排查：`prd-gate.ts` 与 `delivery-command.ts` 同为 `validateDeliveryRules` 消费方，`req-command.ts` 有同类 `readTextInside` 折叠（另记于 `BUG-513`）。

## 修复方案与范围

- 将 `/delivery check`（含 `meta.md`）的文件读取对齐 `readCompanyFileAt`，真实传播 `{ kind: 'unsafe', reason }` 并双语化第 107 行 `unsafe` 提示。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/safe-file.ts`、`packages/company-pack/src/host/commands/delivery-command.ts`
- 红：`/delivery check` 将 symlink/越界读取折叠成 `missing` 且 `unsafe` 提示硬编码英文；运行 `npx vitest run tests/host/commands/delivery-command.spec.ts` 中 `BUG-512` 相关断言红
- 绿：改用 `readFileInsideState` 区分 `missing`/`unsafe` 并走 `tr(reasonZh, reasonEn)`；同一命令 `npx vitest run tests/host/commands/delivery-command.spec.ts` 全绿
- 提交：commit 43c802c8
