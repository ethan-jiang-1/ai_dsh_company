---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-476：`compliance-guards` 用冻结的 `session.header.cwd` 解析写路径，`cd` 切换目录后即可完全绕过所有交付物写守卫

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 71f8ed42

## 症状

非 CEO 高管（如 `vp-eng` / `cmo`）先调用 `cd`（或更新 `ctx.workingDirectory`）进入 `<workspace>/.dsh-company/deliverables/<slug>`，随后以相对路径调用 `write` / `edit` 写 `final.md` 或 `drafts/mrd.md`（甚至 `drafts/prd.md`）：
- DSH 的 `tool-fs` 会按 `ctx.workingDirectory.ensure()` 将其真实落盘到 `<workspace>/.dsh-company/deliverables/<slug>/final.md`；
- 但合规围栏 `compliance-guards.ts` 仍以创建时冻结的 `exec.agent.session.header.cwd`（`<workspace>`）解析相对路径，得出 `<workspace>/final.md` 并误判为“非交付物路径”放行，造成所有 `final.md` 独占、`drafts/` 防代笔与 MRD 前置门禁全部被相对路径绕过。
（同时 CEO 在 `cd` 后调用 `spawn_teammate` 时，第 222 行读取 `org.md` 也读 `header.cwd` 而非实际工作目录。）

## 运行面

`host`（`packages/company-pack/src/host/delegation/compliance-guards.ts`）。

## 复现

```sh
git grep -n -C 5 "header\?\.cwd\|parseDeliverableTarget" packages/company-pack/src/host/delegation/compliance-guards.ts
```

1. 核对 `vendor/dsh/packages/fs/tool-fs/src/session-cwd.ts:21-24` 与 `working-directory/src/index.ts:122-124`：`write`/`edit` 工具通过 `workingDirectory.ensure(agent)` 解析相对路径，而 `session.header.cwd` 在 `cd` 后保持不变。
2. 核对 `packages/company-pack/src/host/delegation/compliance-guards.ts:179-192, 222`：`const cwd = exec.agent?.session?.header?.cwd`，完全没有像 `workspace-fence.ts:124-131` / `prd-gate.ts` 那样查询 `workingDirectory.ensure`；并且 `tools.guard` 是同步签名，若不缓存/同步读取当前 workingDirectory 就会持续误判。

## 根因与证据

`compliance-guards.ts` 使用了 `tools.guard`（同步回调），仅读静态 `header.cwd` 而未像同仓的 `workspace-fence.ts` 与 `prd-gate.ts`（`BUG-154` 教训）那样消费会随 `cd` 变更的会话 `workingDirectory` 服务或事件追踪。

## 失败类与同类排查

- 失败类：**安全闸门工作目录与 `tool-fs` 不一致（`header.cwd` 过时绕过）**。
- 同类排查：`workspace-fence.ts:124-131` 与 `prd-gate.ts` 已在 `'tools/pre-execute'` 钩子消费 `workingDirectory.ensure`；唯 `compliance-guards.ts` 仍读取 `header.cwd`。

## 修复方案与范围

- `registerComplianceGuards` 对标 `workspace-fence` / `prd-gate` 迁移至支持异步读取 `workingDirectory.ensure` 的拦截点（如 `'tools/pre-execute'` 钩子）或在 guard 外同步追踪该 agent 的 `workingDirectory` 投影/变更状态，使相对路径解析与 `tool-fs` 严格同源。
- 零改 `vendor/dsh/`。

## 已修判定

- `vp-eng` 会话 `cd` 进 `.dsh-company/deliverables/<slug>` 后，尝试 `write({ path: 'final.md' })` 或无 `mrd.md` 写 `drafts/prd.md`，仍被合规守卫精确拒绝。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：`cd` 改变工作目录后仍用冻结 `header.cwd` 解析相对路径绕过交付护栏；运行 `npx vitest run tests/host/delegation/compliance-guards.spec.ts` 中 `BUG-476` 相关断言红
- 绿：优先读取实时 `workingDirectory`（降级 `header.cwd`）阻断越权写与越编 spawn；同一命令 `npx vitest run tests/host/delegation/compliance-guards.spec.ts` 全绿
- 提交：commit 71f8ed42
