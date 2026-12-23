---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1132：tools/repo/converge.ts rewriteRefs 非递归扫描 notes/implemented/，漏改全部子目录 Note

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（ab488e9e）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：2682e7f4 (3 BLOCKERs + NITs fixed: restore-local.sh RESTORING=0 guard & per-item exit aggregation & real failing-mv rollback test; host-observability/dev-instance/dev-tab-diag opposite-quote credential redaction & authority-bounded URL_USERINFO; team.ts try/finally around hubServer.close(); feedback-trace Basic prose non-FP & JSON Cookie; non-vacuous BUG-1132 assertion; BUG-1123 sibling survival check)
>
> **留痕**：commit ab488e9e
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`notes/implemented/` 已按 `{class}/` 子目录分层，但 `rewriteRefs()` 仅 `readdirSync(implDir)` 并跳过非 `.md` 目录，导致收敛后全部活跃 implemented Note 中的交付路径保持过期死链。

## 运行面
tools（repo / converge）

## 复现
```sh
sed -n '302,332p' tools/repo/converge.ts
# 定位：readdirSync(implDir) 无递归遍历 class 子目录
```

## 根因与证据
`tools/repo/converge.ts:303-328` 未随 `notes/{lifecycle}/{class}/` 布局迁移同步递归（RE-51 Ch.04）。

## 失败类与同类排查
目录布局漂移 / 静默漏改。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
复用 `tools/lib/core/agent-note-tree.ts` 遍历器递归扫描 `notes/implemented/<class>/*.md`。

## 已修判定
`notes/implemented/process/*.md` 内的旧交付路径在 `converge` 后被正确改写。

## 修复证据

- 改动面：`tools/repo/converge.ts`、`tests/checks/round7-r8-ops.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-r8-ops.test.ts` rewriteRefs 非递归扫描 notes/implemented/ 漏改全部 <class>/ 子目录 Note
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-r8-ops.test.ts` 5/5 passed（复用 walkAgentNoteTree 递归覆盖全部 217 篇 implemented Note）
- 提交：commit ab488e9e
