---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1095：for-each-agent.ts 重入 attach 泄漏 fiber 且 readAgentPreset 瞬时抛错会卸载安全守卫

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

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
fail-open 守卫卸载 + 生命周期重入泄漏（RE-31 Ch.07 `RES-REM`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
区分「读取失败」与「preset 为空」（读取失败保留现有守卫不 detach）；重入防护记录占位状态；`:140` 判空 `payload?.agent`。

## 已修判定
`composedPreset` 瞬时抛错时活跃守卫不被卸载；回调内触发 `disposeAll()` 不泄漏 fiber。
