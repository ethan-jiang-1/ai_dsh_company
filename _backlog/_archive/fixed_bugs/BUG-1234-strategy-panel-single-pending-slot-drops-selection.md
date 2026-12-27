---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1234：StrategyPanel 的 pending 队列只有一个槽：一次保存未完成时连选两项，前一项被静默覆盖丢掉

> 严重级别：P1（用户选择静默丢失：改完 wiki 后连点 productType / deliveryMode，只保存后者）｜发现：2026-12-27｜状态：已修（0a743349）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 0a743349）— PASS（BLOCKER=0；1241 按证伪+护栏收口，独立复验确认原诊断前提不成立）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7

## 症状

BUG-1192 的修法让 in-flight 期间的第二次 commit 排队，但 `pendingCommitRef` 只是一个对象：in-flight wiki 保存期间，先 pick productType=alpha 再 pick deliveryMode=gamma → `pendingCommitRef` 后写覆盖前写，alpha 永远不发。用例实测只发出 wiki 和 deliveryMode 两条，productType 仍是旧值。损失与 1192 同级，且是 1192 修法引入的新机制。

## 运行面

client StrategyPanel：blur autosave + 排队动作（commit / pendingCommitRef）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1234" --reporter=verbose
# 修复前（红）：in-flight 保存时连选 productType/deliveryMode，前一项被单槽覆盖丢失；修复后（绿）：队列按序都发出。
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

## 修复证据

- 改动面：`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`tests/client/startup/strategy-panel.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1234 的回归测试）运行 `npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1234"` 实测 1 failed | 35 skipped (36)（in-flight 保存时单槽覆盖，连选两项前一项丢失）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1234"` 实测 1 passed | 35 skipped (36)；同批受影响 spec 与 typecheck/lint/dup 绿、全量 pnpm test 之后跑。
- 提交：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7
