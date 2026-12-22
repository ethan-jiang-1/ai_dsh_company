---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1020：subagent-retry 在 startActivation 在途时 abort 会泄漏孤儿 child 会话

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c634a581）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 10a4f265 — 盲审拦截同步抛错回归后把调用移回 try 内并吞 late result reject
>
> **留痕**：commit c634a581
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
父会话在 `subagents.startActivation(...)` 已发出但未 resolve 时取消，`abortable()` 立即返回 `aborted`，但未对底层 Promise 挂载 `.then(act => subagents.interrupt?.(act.childId))` 清理，生成的子会话无人记录也无人终止。

## 运行面
host（委派重试）

## 复现
```sh
sed -n '322,356p' packages/company-pack/src/host/delegation/subagent-retry.ts
# 对比 :365-368（仅 activation.result 阶段做了 interrupt）
```

## 根因与证据
`packages/company-pack/src/host/delegation/subagent-retry.ts:324-354` 缺 `startActivation` 晚到 resolve 时的中断补偿。

## 失败类与同类排查
取消竞态 / 孤儿资源泄漏（RE-31 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
保存原始 `startPromise`，abort 分支挂载 `.then(act => subagents.interrupt?.(act.childId, ...)).catch(...)`。

## 已修判定
延迟 resolve 的 `startActivation` 在调用中 abort 后仍能触发 `subagents.interrupt`。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/subagent-retry.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/subagent-retry.spec.ts` BUG-1020 startActivation 晚到 resolve 未中断
- 绿：保存 startPromise 并在 abort 分支挂载补偿 interrupt 后 `pnpm exec vitest run tests/host/delegation/subagent-retry.spec.ts` 绿
- 提交：commit c634a581
