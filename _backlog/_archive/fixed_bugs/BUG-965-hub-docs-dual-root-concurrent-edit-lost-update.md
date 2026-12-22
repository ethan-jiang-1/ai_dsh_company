---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-965：hub-docs 双根并发修改静默覆盖较旧根的未同步改动且无冲突告警

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（6a7a1769）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagent 7a5f5294 — 盲审抓出 safe-file.ts 父目录 EACCES 折叠 missing 残留并修复复核；28/28 + safe-file + typecheck 绿
>
> **留痕**：commit 6a7a1769

## 症状
在 `[ownerRoot, dutyRoot]` 双根下，两根同时产生不同的未同步本地修改（`V2a` vs `V2b`）时，bridge 按 `mtimeMs` 选 `V2b` 推送，同一 tick 的 pull 循环随后静默用 `V2b` 覆盖 `ownerRoot` 的 `V2a`，`onError` 为空。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-hub-docs.ts
# 输出：C4 dual-root lost update: { r0: 'V2b-duty', r1: 'V2b-duty', errors: [] }
```

## 根因与证据
`localOwned` 选赢家后未记录落败根仍有未同步脏改动，pull 循环仅对比 tick 内是否变化（未比 baseline）。第四轮候选复核确认。

## 失败类与同类排查
并发竞态 / 静默丢更新。

## 修复方案与范围
发现多根同时相对 baseline 出现不同 sha256 修改时标记冲突并加入 `blockedPull`，保留两边内容并回调 `onError`。

## 已修判定
双根并发不同修改下不静默覆盖 `r0`，且报告冲突。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-docs.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts` BUG-965 双根并发不同未同步编辑按 mtimeMs 静默丢更新
- 绿：识别 dualRootConflicts 隔离冲突保留双端并上报 onError 后 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts` 绿
- 提交：commit 6a7a1769
