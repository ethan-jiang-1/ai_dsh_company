---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1119：replay-scene-liveness.ts 在 snapshots/replay/ 缺失时输出 ok() 而非 skip()/fail()

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`snapshots/replay/` 被误删或重命名时，门禁在 `else` 分支调用 `ok('replay-fixture-freshness（无 replay 场景，跳过）')`，绕过 `run-gates.ts` 的 `EXPECTED_SKIPS` 防静默跳过守卫。

## 运行面
checks（重放门禁）

## 复现
```sh
sed -n '215,224p' checks/gates/replay-scene-liveness.ts
# 定位：:219 调用 ok('replay-fixture-freshness（无 replay 场景，跳过）')
```

## 根因与证据
`checks/gates/replay-scene-liveness.ts:218-220` 且未在 `checks/run-gates.ts:375` 登记。

## 失败类与同类排查
静默跳过伪装 PASS（RE-51 Ch.05）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
缺失 `snapshots/replay/` 时改为 `fail()` 或 `skip()` 并按契约登记预期跳过。

## 已修判定
空目录/删目录测试中不再出现 `PASS replay-fixture-freshness`。
