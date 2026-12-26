---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1234：StrategyPanel 的 pending 队列只有一个槽：一次保存未完成时连选两项，前一项被静默覆盖丢掉

> 严重级别：P1（用户选择静默丢失：改完 wiki 后连点 productType / deliveryMode，只保存后者）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

BUG-1192 的修法让 in-flight 期间的第二次 commit 排队，但 `pendingCommitRef` 只是一个对象：in-flight wiki 保存期间，先 pick productType=alpha 再 pick deliveryMode=gamma → `pendingCommitRef` 后写覆盖前写，alpha 永远不发。用例实测只发出 wiki 和 deliveryMode 两条，productType 仍是旧值。损失与 1192 同级，且是 1192 修法引入的新机制。

## 运行面

client StrategyPanel：blur autosave + 排队动作（commit / pendingCommitRef）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-decision/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-decision/queue-drop.spec.tsx --reporter=verbose
# calls after first save resolves: ["session-1:wiki:/new/wiki","session-1:deliveryMode:gamma"]
# 断言 productType=alpha 的那条 failed
```

## 根因与证据

- `packages/company-pack/src/client/startup/StrategyPanel.tsx:300-304`：`if (inFlightRef.current) { pendingCommitRef.current = { sessionId, action }; return }`（单槽覆盖）。
- `:331-336`：finally 只取最后一个 pending 再 `void commit(pending.action)`。

## 失败类与同类排查

失败类 9（异步状态机 / 排队容量）。同族 BUG-1192（已修）与 BUG-1211。去重：不同机制（覆盖丢动作）。

## 最低层下沉

client 组件交互（Slot/harness）。载体：`tests/client/startup/strategy-panel*.spec.ts`。

## 修复方案与范围

pending 改队列（逐条按序 drain，或在一次 reload 后合并最新值并发送最终有意状态）；禁止覆盖丢动作。

## 已修判定

in-flight 中连选两个字段：两个 save 都发（或最终值正确落盘），reload 后都生效。
