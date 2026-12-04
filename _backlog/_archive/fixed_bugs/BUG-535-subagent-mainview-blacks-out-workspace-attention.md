---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-535：主视图切入任意 subagent 会话时，工作区全局待办全灭（`cwd: undefined` 与非法子会话地址请求）

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（subagent 主视图沿 parentId 归一根会话保留工作区待办）

## 症状

用户在主视图切入任意 teammate / subagent 会话后：
1. 顶栏待办角标（`HeaderAttentionUtility`）与底栏胶囊（`ComposerStatusPill`）中全工作区（含父 Lead、其他根会话及兄弟子会话）历史待办全部归 `0` 消失；
2. 右栏 `AttentionTab`（「待办」）失去全部跨会话待办，并误报「工作区还没就绪，暂不扫描其它会话——这里只覆盖本会话」。

## 运行面

- `client`：
  - `packages/company-pack/src/client/wiring/attention-source.ts`（第 86-94、110-120 行）
  - `packages/company-pack/src/client/tabs/AttentionTab.tsx`（第 158、201-215 行）
  - `packages/company-pack/src/client/presence/attention-history.ts:180-203`
- 上游权威：`vendor/dsh/packages/api/session-controller/src/client/sessions/service.ts:654-689`、`vendor/dsh/packages/api/session-controller/src/history.ts:347-354`。

## 复现

```sh
npx vitest run tests/client/wiring/attention-source.spec.ts tests/client/tabs/attention-tab.spec.ts -t BUG-535
```

对接真实 `vendor/dsh` `SessionHistoryController` 实测：`Viewing Lead -> items: 3`；切入 subagent `sub-1` 后 `items: 0`，`pageCalls` 返回 `{ address: { kind: "session", sessionId: "sub-1" }, ok: false, error: "subagent Sessions require their durable parent address" }`，且 `AttentionTab` 渲染 `scanTargets = []`。

## 根因与证据

真实 DSH 中 subagent 在 `sessions.list` 投影里 `cwd` 为 `undefined`（仅有 `parentId`），且 `SessionHistoryController.validateAddress` 拒绝不带父级持久化地址的 `{ kind: 'session', sessionId: childId }`。`attention-source.ts`（`pickBaseSessionId`）与 `AttentionTab.tsx:202` 未沿 `parentId` 归一化到根会话（`leadId`）就将子会话 ID 传给 `historyCandidates` 与 `remote.session.page`，导致 `cwd === undefined` 触发 `workspace-unknown` 且历史查询必败。

## 失败类与同类排查

- 失败类：**在 subagent 视角直接把无 `cwd` 子会话 ID 当工作区锚点与历史查询目标**。
- 同类排查：`AttentionTab.tsx:158` 已算出 `leadId`，但第 202 行仍传了 `sessionId`。

## 修复方案与范围

- `pickBaseSessionId` 与 `AttentionTab.tsx:202` 沿 `parentId`（或 `leadOf(sessionId)`）归一到拥有 `cwd` 的根会话后再调用 `historyCandidates` 与 `remote.session.page`。
- 零改 `vendor/dsh/`。

## 已修判定

- 切入任意 subagent 主视图时，Header 待办角标、Composer 胶囊与 `AttentionTab` 均完整保留并显示所在工作区的全量待办项。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/attention-source.ts`、`packages/company-pack/src/client/tabs/AttentionTab.tsx`
- 红：主视图切入 subagent（`cwd: undefined`）时 `pickBaseSessionId` 直接将子会话当基准导致全工作区待办全灭；运行 `npx vitest run tests/client/wiring/attention-source.spec.ts tests/client/tabs/attention-tab.spec.ts -t BUG-535` 红
- 绿：引入 `normalizeRootSessionId` 沿 `parentId` 归一到根会话后查询工作区待办；同一命令 `npx vitest run tests/client/wiring/attention-source.spec.ts tests/client/tabs/attention-tab.spec.ts -t BUG-535` 全绿
- 提交：commit 46bc57a1
