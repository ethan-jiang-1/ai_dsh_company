---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1015：hub-duty 在 Hub epoch 变更时未中断或清理 inFlightConsults/inFlightControllers

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
worker 正在执行 epoch A 的 consult 时 Hub 重置到 epoch B，同确定性 ID 的新 consult 因 `!inFlightConsults.has(message.id)` 为 `false` 被静默丢弃，同时旧 turn 继续向 epoch B 调 `postResult`。

## 运行面
host（协作 HubDuty）

## 复现
```sh
sed -n '265,295p' packages/company-pack/src/host/company-node/hub-duty.ts
# epoch 变更仅重置 cursor=0 和 recovered=false，未 abort 或清空 inFlight 集合
```

## 根因与证据
`packages/company-pack/src/host/company-node/hub-duty.ts`（L267-276,284-291） 仅重置游标，未清理在途状态也未将 turn 绑定到发起时的 `hubInstanceId`。

## 失败类与同类排查
跨 epoch 状态残留 / 并发竞态（RE-31 Ch.05）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
epoch 变更时 abort 旧 epoch `inFlightControllers` 并按 epoch 隔离在途表，阻止旧 turn 向新 epoch `postResult`。

## 已修判定
模拟 epoch 切换后旧 turn 被取消且不向新 Hub 上报结果，新同 ID consult 正常接单。
