---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-845：多节点 HQ Bucket 1 冷子代理崩溃、React key 碰撞与压制 `needs-owner`，且开新会话落入 `duty-workspace` 绕过 `BUG-812`

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
多节点总部（HQ）与 `duty-workspace` 隔离存在两类紧耦合高危缺陷：
1. **Bucket 1 崩溃、key 碰撞与漏显**：多节点 HQ 调 `deriveFourBuckets` 时丢弃了 `item.targetSession`，点击源自冷子代理的条目时将裸子代理 ID 传给 `openSession` 触发 `sessions.retain: unknown session` 未捕获崩溃；去掉唯一 `id`/`callId` 后，同一会话同文案两条待办产生重复 React key（`attn:<duty>:<detail>`）；且 `approval`/`escalation` 写入 `seenDuty` 后压制了同 `dutySessionId` 的 `needs-owner` 行；
2. **`BUG-812` 浅修绕过**：当节点先收到 `duty-*` 咨询尚无 owner 会话时，`primaryWorkspaceId` 为 `undefined`，点击 HQ“发起会话/启动动议/去签核”调用 `uiWorkspace.startSession(undefined, ...)` 会按 `currentWorkspaceId ?? recent` 落进 `$DSH_HOME/duty-workspace` 创建普通 UUID 会话（不含 `.dsh-company/`），绕过 `isDutySessionId` 过滤并劫持 `primarySession`；同时 `hasActiveCompanySession` 漏排 `isDutySessionId(id)`，在仅含值班会话的节点上误报 `true`。

## 运行面
`client` + `host`（`company-hq.tsx`、`collaboration-inbox.ts`、`workspace-text.ts`、`register-s3-ux.ts`、`duty-agent.ts`）。

## 复现
动态验证 `deriveFourBuckets` 与 `hasActiveCompanySession`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { deriveFourBuckets, EMPTY_COLLABORATION_INBOX } from './packages/company-pack/src/lib/company/collaboration-inbox.ts'
import { hasActiveCompanySession } from './packages/company-pack/src/client/contract/workspace-text.ts'
const buckets = deriveFourBuckets({
  mode: 'multi-node',
  self: 'cfo',
  pendingAttention: [
    { kind: 'approval', jumpTo: 'duty-cfo-1', detail: 'Sign margin' },
    { kind: 'approval', jumpTo: 'duty-cfo-1', detail: 'Sign margin' },
  ],
  inbox: {
    ...EMPTY_COLLABORATION_INBOX,
    dutyAnswered: [{ dutySessionId: 'duty-cfo-1', questionId: 'q1', status: 'needs-owner', summary: 'Owner call', fromSeat: 'ceo', at: 1 }],
  },
})
console.log({ pendingQuestions: buckets.pendingQuestions })
console.log({ activeOnlyDuty: hasActiveCompanySession({ byId: { 'duty-cfo-ceo-1': { id: 'duty-cfo-ceo-1', projectionValues: { agentPreset: 'cfo' } } } }, new Set()) })
EOF
```
实跑结果：`deriveFourBuckets` 输出两条完全相同 key 的记录 `[ { key: 'attn:duty-cfo-1:Sign margin', source: 'attention' }, { key: 'attn:duty-cfo-1:Sign margin', source: 'attention' } ]` 且 `needs-owner` 行被吞；`hasActiveCompanySession` 仅含 `duty-cfo-ceo-1` 时返回 `true`。

## 根因与证据
- `packages/company-pack/src/client/ux/company-hq.tsx`（L1453-1461,1806-1816）：向 `deriveFourBuckets` 仅传 `{ kind, jumpTo, detail }`（丢失 `targetSession` 与唯一 key），点击时强转 `item.dutySessionId as SessionId`。
- `vendor/dsh/packages/api/session-controller/src/client/sessions/manager.ts:140-148`：对未知裸子代理 ID 调 `sessions.retain` 抛出 `unknown session`。
- `packages/company-pack/src/lib/company/collaboration-inbox.ts:930-954`：`key` 拼 `attn:${jumpTo}:${detail}`；非 `question` 的 `approval`/`escalation` 也执行 `seenDuty.add(item.jumpTo)` 并在 `needsOwnerPerDuty <= 1` 时丢弃 `needs-owner`。
- `packages/company-pack/src/client/ux/company-hq.tsx:396-411`、`packages/company-pack/src/client/ux/register-s3-ux.ts:206-219`、`packages/company-pack/src/host/company-node/duty-agent.ts:129-139`：`startSession(undefined, ...)` 回落到 `duty-workspace`（对照 `vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts:380-386`）。
- `packages/company-pack/src/client/contract/workspace-text.ts:571-592`：`hasActiveCompanySession` 未过滤 `!isDutySessionId(id)`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client UI / 路由目标与多节点投影）。
- 同类排查：`BUG-775`、`BUG-779`、`BUG-812` 与 `BUG-828` 均未覆盖冷子代理 `targetSession`、`key` 唯一性、`duty-workspace` 建会话劫持以及 `hasActiveCompanySession`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：Bucket 1 保留唯一 `eventKey`/`callId` 与完整 `targetSession` 并经 `resolveAttentionOpenTarget` 打开；`seenDuty` 仅对同类型/同问题去重而不压制 `needs-owner`；`hasActiveCompanySession` 与会话/工作区选择统一排除 `isDutySessionId(id)` 与 `duty-workspace` 目录，HQ 新建会话显式传 owner workspaceId 或提示先选择公司目录。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（点击即崩、丢 `needs-owner` 升级通知、新建会话落入无 `.dsh-company/` 的 `duty-workspace`）。

## 已修判定
- 多节点 Bucket 1 点击冷子代理行不再抛 `sessions.retain: unknown session`；同会话同文案两待办 React key 唯一且不吞 `needs-owner`；
- 仅含 `duty-*` 的节点上 `hasActiveCompanySession` 返回 `false`，且 HQ 新建会话绝不落入 `duty-workspace`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/collaboration-inbox.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/contract/workspace-text.ts`、`packages/company-pack/src/client/ux/register-s3-ux.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/lib/company/collaboration-inbox.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/lib/company/collaboration-inbox.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
