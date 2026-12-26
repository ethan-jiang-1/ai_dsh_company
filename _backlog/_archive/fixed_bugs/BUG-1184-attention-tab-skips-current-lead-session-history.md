---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1184：AttentionTab 扫描目标漏掉当前 lead 会话 → follow 窗口外的待答问询在「等你处理」里消失

> 严重级别：P1（局部漏检：同一会话旧 pending 在右栏失明，顶部 attention 源能看到）｜发现：2026-12-27｜状态：已修（5ae9de73）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 5ae9de73）— PASS（BLOCKER=0；首轮 3 blocker 修复后复验通过；2 条非阻断留痕）
>
> 来源：用户 2026-12-27「界面调整后的多样端到端探索」委托 → [用户故事第二轮](../../research/user-story-e2e-round2/README.md) C-18
>
> **留痕**：commit 5ae9de7368b9c3dda3999efbcbd49f673037b62b

## 症状

会话 `session/follow` 的打开快照被 50-message 默认窗截断（`hasMore=true`）时，更早的 `ask_user_question` 仍然挂起（`tool/result` pending，BUG-557 后能跨 `turn/end` 存活）。共享 attention 源（顶部角标 / HQ 徽标）能从 lead 自己的 page history 读出它，**右栏 AttentionTab 的「等你处理」却读不出来**：同一个假 pageHistory，同一条旧问题，shared attention-source items 有、AttentionTab text 没有；并且 AttentionTab 从未对 lead 调 `pageHistory`。

## 运行面

client UI：右栏 作战室 → 本案现场 → 等你处理（`AttentionTab`）。共享 attention 源（`createMergedAttentionObservable`）为对照。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run runtime/tmp/hunt-ops-attention-own.spec.ts --config runtime/tmp/hunt-ops-vitest.config.ts --reporter=verbose
# 实跑 2 passed；探针固化当前（错误）观察：
#   AttentionTab text has old question: false
#   pageHistory called for lead after mount? []
#   shared attention-source items: [ { kind: 'question', what: '旧问题：超过 50 条消息窗口的待答问询', jumpTo: 'session-lead' } ]
# 同文件第一条测试还直接调用 readPendingAcrossSessions(page, ['session-lead']) 读出「旧问题」。
```

窗口实测（真 session）：

```sh
cd "$(git rev-parse --show-toplevel)" && npx tsx runtime/tmp/hunt-ops-live-12.ts
# maxMessages=50 → records 343, hasMore=true, first seq 316/658; maxMessages=800 → 659 hasMore=false
```

## 根因与证据

- `packages/company-pack/src/client/tabs/AttentionTab.tsx:200-214`：`scanTargets = [...candidates.ids, ...subTargets]`。`candidates` 来自 `historyCandidates(byId, leadId, …)`，而 `packages/company-pack/src/client/contract/attention-history.ts:346-369` 的筛选明确 `summary.id !== currentSessionId`——**当前 lead 从不进入 pageHistory 扫描**。
- `rootParents = [leadId, ...candidates.ids]` 只交给 `subagentHistoryTargets`（子代理目标），lead 自己的 page 不会作为 target。
- `ownAsks` 只从内存 follow `events` 读取；而 vendor follow 打开快照默认 `maxMessages=50`（vendor/dsh …session-controller `DEFAULT_MAX_MESSAGES=50`，实测见上），被截掉的历史即失明。
- 对照：`attention-source.ts` 的 `createMergedAttentionObservable` 扫 lead base，能读出同一条（探针第二用例）。
- 相关旧卡：BUG-292（跨会话重建）、BUG-899/931（hasMore / ownAsks leadId）；本卡是「同会话 base 从不进 pageHistory」这处**残留不对称**，不是重复。

## 失败类与同类排查

失败类 9（client UI / 浏览器）。同类：`historyCandidates` 的 `id !== currentSessionId` 也被用于筛选「同工作区其它会话」；需在 caller 侧为 current 单独补 target，或让 helper 返回 base。可参照同一函数在 HQ/attention-source 的 base 扫描。去重：`_backlog/_archive/fixed_bugs` 无此症状卡（2026-12-27 grep）。

## 最低层下沉

最低能看见它的层 = **client Slot 级组件测试**（`AttentionTab` 接假 `pageHistory`/`follow`，无浏览器）。现有载体：`tests/client/tabs/attention-tab*.spec.ts` 同级 + 探针 harness (`hunt-ops-attention-own.spec.ts`)；不需要真浏览器，也不新增 lane。

## 修复方案与范围

把当前 lead 会话纳入 `scanTargets`（pageHistory 只读扫描；与 `ownAsks` 的 merge 去重沿用现有 `mergeAttention`），补 lead 旧 pending 的组件 spec；不扩到真浏览器、不扩到 vendor。修完同时核对 [BUG-1187](BUG-1187-attention-events-window-copy-1000-vs-follow-50.md) 的边界文案。

## 已修判定

同一假 pageHistory（旧 pending 只在 lead 自身 page、follow 快照被截）下：AttentionTab DOM 出现「旧问题」，`pageHistory` 被以 `session-lead` 调用；与 shared attention-source 的 item 集合一致。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`tests/client/tabs/attention-tab.spec.ts`、`tests/client/company-client-composition.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1184 的回归测试）运行 `npx vitest run tests/client/tabs/attention-tab.spec.ts -t "BUG-1184|BUG-1186|BUG-1187"` 实测 3 failed（BUG-1184：follow 快照被截后 lead 旧 pending 不可见）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/tabs/attention-tab.spec.ts -t "BUG-1184|BUG-1186|BUG-1187"` 实测 3 passed；同批 7 套 192 用例 + 盲审后 4 套 124 用例全绿，typecheck/lint 绿。
- 提交：commit 5ae9de7368b9c3dda3999efbcbd49f673037b62b
