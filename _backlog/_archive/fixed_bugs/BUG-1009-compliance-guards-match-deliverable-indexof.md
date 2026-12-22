---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1009：BUG-997 同类：matchNormalizedDeliverable 仍用 indexOf 被祖先目录遮蔽

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（9fa8b887）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent dcfcfba6 — 盲审 PASS（0 blocker）
>
> **留痕**：commit 9fa8b887
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
当工作区位于含 `.dsh-company/deliverables/` 的祖先路径下时，非 CEO 角色写入内层 `final.md` 或缺 MRD 的 `drafts/prd.md` 会彻底绕过归属、`final.md` 锁、代写与 MRD 先行守卫。

## 运行面
host（委派守卫）

## 复现
```sh
sed -n '244,266p' packages/company-pack/src/host/delegation/compliance-guards.ts
# norm.toLowerCase().indexOf(marker) 命中外层祖先目录
```

## 根因与证据
`packages/company-pack/src/host/delegation/compliance-guards.ts:246-263` 仍用 `indexOf`，未像围栏那样锚定到当前工作区相对路径。

## 失败类与同类排查
双解析分裂 / 第五轮同类遗漏。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
复用相对于 `anchorRoot` 的规范化路径匹配（或遍历全部匹配段），与 `workspace-fence-rules.ts` 共享同一原语。

## 已修判定
祖先含 `.dsh-company/deliverables/archive/ws/` 时，非 CEO 写内层 `final.md` 仍被拦截。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`、`packages/company-pack/src/host/fs/workspace-fence-rules.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts` BUG-1009 祖先含 deliverables/ 时放行内层 final.md 与缺 MRD 的 prd.md
- 绿：复用 `collectDeliverableSegments` 检查全部匹配段后 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts` 绿
- 提交：commit 9fa8b887
