---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-455：`createMergedAttentionObservable` 在实时会话切换为 `standard` 预设后漏调 `recompute()` 导致待办滞留

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit abe11223

## 症状

当工作区仅有一个活跃公司会话 `S1`（例如 `ceo`）且当前存在一条实时待办（来自内存态 `attention` 注册表的待审批或 `ask_user_question`，非历史扫描结果）时，用户在实时运行期间把 `S1` 切为非公司预设 `standard`（`/preset standard`）：
`switchableAttention` 订阅源不会立即清除 `S1` 的实时待办，顶栏角标与待处理徽标会在已切出的 `standard` 会话上继续显示旧公司待办，直到无关的归档或注意力事件发生为止。

## 运行面

`client`（`packages/company-pack/src/client/wiring/attention-source.ts`、连带 `packages/company-pack/src/client/tabs/AttentionTab.tsx`）。

## 复现

```sh
git grep -n -C 6 "offSessions\|recompute" packages/company-pack/src/client/wiring/attention-source.ts
```

1. 核对 `packages/company-pack/src/client/wiring/attention-source.ts:212-218, 255-259`：`offWorkspaces`（归档变化）同时调用了 `syncFromSessions(false)` 与 `recompute()`；但 `offSessions`（会话列表/预设变化）只调用了 `syncFromSessions(false)`。
2. 当最后一个公司会话转为 `standard` 时，`plan.key` 因 `excludedSig` 变化进入 `runScan(plan)`，命中 `if (plan.ids.length === 0)` 后因当前 `historical.length === 0` 在第 212 行直接 `return` 且未调用 `recompute()`；就算尚有其他公司会话，`recompute()` 也会被拖延到所有历史 RPC 结束。
3. 同时核对 `attention-source.ts:72, 109` 与 `AttentionTab.tsx:199`：三处直接读 `byId[id]?.projectionValues`，未像 `workspace-text.ts:196` / `company-hq.tsx:255` 那样优先回退 `projectionsBySession[id]?.values`。

## 根因与证据

`syncFromSessions` 的 `excludedSig` 更新没有触发立即可用的 `recompute()` 对内存态 `attention.snapshot()` 重算过滤（或被 `ids.length === 0 && historical.length === 0` 早退分支跳过）；此外部分读取路径未统一兼容 `projectionsBySession`。

## 失败类与同类排查

- 失败类：**响应式汇总源在多上游合并时遗漏失效重算**。
- 同类排查：对照 `offWorkspaces`（`attention-source.ts:256-259`）已补 `recompute()`，`offSessions` 遗漏；`attention-source.ts:72, 109` 与 `AttentionTab.tsx:199` 与 `company-hq.tsx:255` 读 `projectionsBySession` 不一致。

## 修复方案与范围

- 在 `createMergedAttentionObservable` 的 `excludedSig` 变化或 `offSessions` 变更路径中立即调用 `recompute()` 重过滤实时 `attention`（不依赖 `runScan` 的异步结果或非空条件），并将 `collectExcludedSessionIds` 与 `readCompanyPulse` 读取兼容 `projectionsBySession[id]?.values ?? byId[id]?.projectionValues`。
- 零改 `vendor/dsh/`。

## 已修判定

- 唯一公司会话挂起实时待办期间切为 `standard`（仅通过 `sessionsList` 通知），`switchableAttention.getSnapshot()` 同步变为空数组 `[]` 且顶栏角标立即消失；单测红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/attention-source.ts`
- 红：会话实时切换 `standard` 使 `plan.ids` 归零或排除集变更时未清空历史且未调 `recompute()`，运行 `npx vitest run tests/client/wiring/attention-source.spec.ts` 中 `BUG-455` 用例红
- 绿：统一在排除集变更或扫描清单归零时同步清空历史并调用 `recompute()` 且兼容 `projectionsBySession`，同一命令 `npx vitest run tests/client/wiring/attention-source.spec.ts` 全绿
- 提交：commit abe11223
