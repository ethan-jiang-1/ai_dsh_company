---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-939：`/req check` 不校验 AC 编号与所在 REQ 小节一致，`/prd check` 判红——同一个 AC 两套判据分裂

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 7a2dd0cf2b3c5a16d7eeacb4ec0d2018d94b6a99

## 症状
把模板 `### REQ-002` 小节里的 `AC-002-1` 改成 `AC-001-1`：`/prd check` 报「REQ-002.acceptance 的 id 与父 REQ 编号不一致：AC-001-1」；`/req check` 仍 `ok=true`（父号边由 AC 编号派生 → 指向 REQ-001，而 REQ-001 存在、类型检查就过）。同一份 PRD 一个判绿一个判红；只跑 `/req check` 的操作员拿到假绿回执。

## 运行面
`host/lib`（`packages/company-pack/src/lib/docs/requirements-check.ts:237-254`、`:678-679`、`:691-693`；对照 `packages/company-pack/src/lib/docs/prd-check.ts:557-558`）。

## 复现
```sh
node --import tsx/esm runtime/tmp/round4/w7-probe2.mjs
```
实跑输出：
```text
AC-mismatch prd ok= false [ 'REQ-002.acceptance 的 id 与父 REQ 编号不一致：AC-001-1' ]
AC-mismatch req ok= true []
```

## 根因与证据
- `requirements-check.ts:237-254` 的 headingDefinitions 扫到 `- AC-xxx-y` 就 push Definition，不记录它挂在哪个 REQ 小节下。
- `:678-679`：`const ac = AC_PATTERN.exec(definition.id); if (ac !== null) edges.push({ from: definition.id, to: \`REQ-${ac[1]}\`, type: 'parent', ... })` —— 父号只由 id 派生。
- `:691-693`：`if (edge.type === 'parent') { if (targets[0]?.kind !== 'REQ') errors.push(...); continue }` —— 只查父号存在且是 REQ，不查与所在小节一致。
- 对照 `prd-check.ts:557-558` 有该检查；json-ledger 兼容路径同样不查。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑）与 `#12`（文档 / 生成物 / 契约）。
- 同类排查：AC 编号一致性只有 prd-check 一家；requirements-check 其余 AC 检查（AC_PATTERN、父号类型）都过，不是 BUG-901（那是 source 引号）。

## 修复方案与范围
- 根因方向（未修）：requirements-check 在遍历小节时记录 AC 归属，比对 id 派生的父号与所在 REQ 一致（与 prd-check 同判据/共享）。补 AC 跨小节负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- 上述 `AC-001-1` 写在 `### REQ-002` 下时 `/req check` 也 `ok=false` 并给同义错误。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/requirements-check.ts`、`tests/lib/docs/requirements-check.spec.ts`
- 红：临时回退本批源码后 `pnpm exec vitest run tests/lib/docs/requirements-check.spec.ts tests/host/commands/delivery-command.spec.ts tests/host/commands/req-command.spec.ts tests/host/ledger/catalog.spec.ts` → 6 failed / 173 passed（BUG-939 的断言红）
- 绿：接回后 `pnpm exec vitest run tests/lib/docs/requirements-check.spec.ts tests/host/commands/delivery-command.spec.ts tests/host/commands/req-command.spec.ts tests/host/ledger/catalog.spec.ts` → 179 passed
- 提交：commit 7a2dd0cf2b3c5a16d7eeacb4ec0d2018d94b6a99
