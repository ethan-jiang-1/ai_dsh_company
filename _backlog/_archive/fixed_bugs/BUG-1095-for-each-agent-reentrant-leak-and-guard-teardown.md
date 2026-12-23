---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1095：for-each-agent.ts 重入 attach 泄漏 fiber 且 readAgentPreset 瞬时抛错会卸载安全守卫

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（76c535eb）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 3a6b8111）— 修复全部 6 处 blocker（prd-gate 全量扫描 .dsh-company 段、lease per-call owner symbol 与 runtime-guard 传递、compliance-guards 三处 Object.hasOwn、duty-tools 共享 resolveDutySessionCwd、for-each-agent 瞬时抛错与重入保护、verdict-hash-tool O_NOFOLLOW+fstat+大小上限）并去重 workspace-fence helper 后复验通过
>
> **留痕**：commit 76c535eb
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`attach` 在 `fibers.set(agent, fiber)` 之前同步调 `callback`，导致重入 `disposeAll()` 或 "tools/change" 事件漏释放或双挂；且 `reconcileAgent` 遇 `readAgentPreset` 抛错返回 `undefined` 后误判 preset 变更，直接 `detach` 卸载 `tool-diet` 与 `team-seat-guard`。

## 运行面
host（run-bundle）

## 复现
```sh
sed -n '60,68p;86,142p' packages/company-pack/src/host/run-bundle/for-each-agent.ts
# 定位：:64 吞异常返 undefined；:94-105 先 callback 后 fibers.set；:120-127 误卸守卫
```

## 根因与证据
`packages/company-pack/src/host/run-bundle/for-each-agent.ts`（行 64,86-105,118-131,140）。

## 失败类与同类排查
fail-open 守卫卸载 + 生命周期重入泄漏（RE-31 Ch.07 `RES-REM`）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
区分「读取失败」与「preset 为空」（读取失败保留现有守卫不 detach）；重入防护记录占位状态；`:140` 判空 `payload?.agent`。

## 已修判定
`composedPreset` 瞬时抛错时活跃守卫不被卸载；回调内触发 `disposeAll()` 不泄漏 fiber。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/for-each-agent.ts`
- 红：修复前 `pnpm exec vitest run tests/host/run-bundle/for-each-agent.spec.ts` BUG-1095 composedPreset 瞬时抛错误卸守卫且 dispose/reconcile 重入竞态
- 绿：修复后 `pnpm exec vitest run tests/host/run-bundle/for-each-agent.spec.ts` 引入 PresetLookup 区分瞬时错误与非公司预设，并加 attaching/pendingReconcile/stillActive 重入保护
- 提交：commit 76c535eb
