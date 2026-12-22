---
status: 已修
severity: P1
opened: 2026-12-22
---
# BUG-931：子代理主视图：follow 实际跟的是 lead，AttentionTab 却把 ownAsks 的 jumpTo 写成子代理——lead 的挂起审批/问询被错标、点「去处理」跳错会话

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 9455f4f3

## 症状
主视图是子代理会话（`sessionId = sub-a`）时，`AttentionTab` 的 `follow(sessionId)` 经 `createCompanySessionAdapters` 换成 `leadOf(sessionId)` → 收到的是 **lead 会话事件**。BUG-922 的修复把 `ownAsks` 改成 `pendingAsks(events, sessionId)`，于是 lead 的挂起审批/问询的 `jumpTo` 变成子代理，`who` 也用子代理标题；点「去处理」走 `resolveAttentionOpenTarget` 得到 `{parentSessionId:'lead-a', childSessionId:'sub-a'}` → 打开子代理。同文件另一消费者 `streamAttention(events, leadId, 'CEO')` 仍用 leadId，同一条事件流两套归属。BUG-922 的测试自己 mock 了「跟 sub 的 follow」（`tests/client/tabs/attention-tab.spec.ts:842-843`），挡不住生产寻址。

## 运行面
`client`（`packages/company-pack/src/client/tabs/AttentionTab.tsx:267`、`:277`、`:350-355`；`client/contract/company-session-adapters.ts:58-61`；`client/contract/attention-history.ts:375-389`）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w6-subagent-follow-probe.ts
```
实跑输出：
```text
leadOf(sub-a)= lead-a  remote.follow address.sessionId= [ 'lead-a' ]
ownAsks(events, sessionId=sub-a).jumpTo= [ 'sub-a' ]
ownAsks(events, leadId=lead-a).jumpTo= [ 'lead-a' ]
resolveAttentionOpenTarget(item from ownAsks)= { parentSessionId: 'lead-a', childSessionId: 'sub-a', mode: 'unknown' }
correct target if jumpTo=lead-a= lead-a
```

## 根因与证据
- `client/contract/company-session-adapters.ts:58-61`：
  ```ts
  const follow = async function* (sessionId, signal) {
    const address = { kind: 'session' as const, sessionId: leadOf(sessionId) }
    yield* companyFrames(remote.follow({ address }, signal))
  }
  ```
  生产经 `company-data-plane.ts:74-88` 注入（`client/index.ts:567`），所以 `AttentionTab.tsx:170` 的 `follow(sessionId, ...)` 收到的始终是 lead 的事件。
- `AttentionTab.tsx:267`：`const ownAsks = useMemo(() => pendingAsks(events, sessionId), [events, sessionId])`（BUG-922 的修改处）—— 把 lead 事件流套上子代理 `jumpTo`。
- 同文件 `:277`：`streamAttention(events, leadId, 'CEO')` 仍用 leadId（同一事件流两套归属）。
- 测试盲区：`tests/client/tabs/attention-tab.spec.ts:842-843` 自己传 `follow: async function* () { yield {kind:'history', events:[question]} }`（mock 成跟 sub 的 follow），生产 follow 并不这样寻址。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client UI / 浏览器）与 `#1`（纯逻辑）。
- 同类排查：`whoOf(item)`（`:290-299`）同样读 `byId[sub-a]` 的标题；`resolveAttentionOpenTarget` 的 `directParent` 命中把子代理视为可跳目标（`attention-history.ts:375-389`）。同文件 `streamAttention` 用 leadId 与 ownAsks 矛盾——本卡以生产 follow 寻址为准，streamAttention 一侧是对的。

## 修复方案与范围
- 根因方向（未修）：`ownAsks` 必须用 `leadOf(sessionId)`（即 `leadId`）当 jumpTo，或让 `follow` 真跟 `sessionId`；两处消费者须一致。补一条**走真 adapter**（不是 mock follow 直接 yield sub 事件）的子代理用例，断言 lead 挂起审批的 jumpTo 为 lead-a。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- 子代理主视图下，lead 会话的挂起审批 `jumpTo` 为 lead-a，点「去处理」打开 lead 会话（`resolveAttentionOpenTarget` 不再返回 `{childSessionId:'sub-a'}`）；同一条流 `streamAttention` 的归属一致。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`tests/client/tabs/attention-tab.spec.ts`
- 红：临时回退 `ownAsks` 的 leadId→sessionId后 `pnpm exec vitest run tests/client/tabs/attention-tab.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/contract/workspace-text.spec.ts` → 4 failed / 70 passed（BUG-931 断言红）
- 绿：接回后 `pnpm exec vitest run tests/client/tabs/attention-tab.spec.ts tests/client/wiring/attention-source.spec.ts tests/client/contract/workspace-text.spec.ts` → 74 passed
- 提交：commit 9455f4f341739dded38cd269ad06d9864246250b
