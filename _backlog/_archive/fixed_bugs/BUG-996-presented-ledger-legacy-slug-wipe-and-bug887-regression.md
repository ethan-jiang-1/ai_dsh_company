---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-996：presented-ledger 清空旧 slugs 延续且归档审计删除共享 dirVeto 反转 BUG-887

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（342691a6）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagent ec76c89a — 盲审抓出 legacySlugs 漏 live、applyAuditToLedger 漏拷贝与不反对除非条件，全部修复复核；306/306 + typecheck 绿
>
> **留痕**：commit 342691a6

## 症状
1) 旧账本首次调用 `mergePresented` 初始化 `dirSlugs` 后，所有仅在旧 `slugs` 的历史归档延续从 `true` 变 `null`；2) 对已否决（`false`）路径仍写 `dirSlugs[dir]=true`；3) `applyAuditToLedger` 审 archive 路径 `true` 时删除共享 `dirVeto`，把已被否决的 live 同名交付物翻回 `true`。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
# 输出：
# G5 legacy slug archive: { beforeLegacy: true, afterLegacy: null }
# G5 veto dirSlugs: { '2026-12-01-bad': true }
# G6 archive audit flips live veto: { b6Before: false, b6After: true }
```

## 根因与证据
`dirSlugs` 与旧 `slugs` 双 schema 切换无迁移；`applyAuditToLedger` BUG-897 修复删除了 live/archive 共享的 `dirVeto`（与 BUG-887 不变量冲突）。第四轮候选复核确认。

## 失败类与同类排查
双投影漂移 / 回归（BUG-887 反转）。

## 修复方案与范围
初始化 `dirSlugs` 时保留/兼容 `slugs`；`paths[rel]===false` 不置 `dirSlugs=true`；为 archive 与 live 隔离 veto 作用域。

## 已修判定
三项断言全部保持 `beforeLegacy === afterLegacy`、`dirSlugs` 不置 `true`、live veto 保持 `false`。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-ledger.ts`、`packages/company-pack/src/host/ledger/presented-domain.ts`
- 红：修复前 `pnpm exec vitest run tests/host/ledger/catalog.spec.ts tests/host/ledger/presented-domain.spec.ts` BUG-996 旧 slugs 清空、veto 写 dirSlugs=true、archive true 删共享 dirVeto 反转 BUG-887
- 绿：保留 legacySlugs（仅 archive 回查且透传 domain schema）、veto 不置 dirSlugs=true、archive true 优先于 dirVeto 且保留 live veto 后 `pnpm exec vitest run tests/host/ledger/catalog.spec.ts tests/host/ledger/presented-domain.spec.ts` 绿
- 提交：commit 342691a6
