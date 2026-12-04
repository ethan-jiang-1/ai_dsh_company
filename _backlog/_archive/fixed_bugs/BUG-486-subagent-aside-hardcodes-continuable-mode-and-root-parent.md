---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-486：`openSubagentAside` 与 `openMemberAside` 硬编码 `mode: 'continuable'` 和 `parent = leadOf`，破坏 `one-shot` 只读保护及嵌套子代理路由

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 8def1831

## 症状

从 `DelegationFlowPanel`（委派流程）或 `PresenceTab`（在场）点开任意子代理旁路预览窗时：
1. 若该子代理真实模式为 `one-shot`（只读一次性子代理），`openSubagentAside` 强制按默认 `mode = 'continuable'` 构造 `dsh-resource://subagentchat/session/...` 地址，导致 DSH 原生只读判定失效，在 `one-shot` 子代理旁路错误渲染出可输入发送的对话输入框并覆盖 `SessionManager` 地址映射；
2. 若该子代理是嵌套委派深度 `depth >= 2` 的孙代/深层子代理（如 CEO -> VP-Eng -> Worker），`openMemberAside` 硬编码传 `leadOf(sessionId)`（最顶层 CEO 根 ID）而非节点自身的直接父 ID（`node.parentId`），导致 `SessionManager` 覆盖并破坏直接父子地址。

## 运行面

`client`（`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/tabs/company-tabs.tsx`、`packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx`）。

## 复现

```sh
git grep -n -C 6 "buildSubagentChatAddress\|openSubagentAside" packages/company-pack/src/client/
```

1. 核对 `vendor/dsh/packages/client/ui-subagent/src/client/index.ts:37-49` 与 `sidebar-chat/index.tsx:71-85`：DSH 靠 `SubagentAddress.mode` 仅在 `mode === 'one-shot'` 或 `'unknown'` 时选择只读框 `SubagentReadOnlyComposer`，传 `'continuable'` 则激活可写编辑器；且 `SessionManager.resolveTarget`（`manager.ts:135-151`）会在接收显式地址对象时覆写登记表。
2. 核对 `packages/company-pack/src/client/ux/company-triggers-shortcuts.ts:35-65`：`openSubagentAside` 调 `buildSubagentChatAddress(parentSessionId, childSessionId)` 写死默认 `'continuable'`，没有接收节点真实的 `mode`。
3. 核对 `packages/company-pack/src/client/index.ts:354-361` 与 `company-tabs.tsx:191-196`：`DelegationFlowPanel` 明明持有一整棵 `node`（包含真实的 `node.parentId` 与 `node.mode`），传给 `openMemberAside` 时却全丢弃只传 `(props.sessionId, node.id)`，后者一律替换成 `leadOf(sessionId)`。

## 根因与证据

`openSubagentAside` 与 `openMemberAside` 为早期“单层 `continuable` 队友”假设设计，接上多模式（`one-shot`/`continuable`）与多层树形 `DelegationFlowPanel` 时未传入节点真实 `parentId` 与 `mode`。

## 失败类与同类排查

- 失败类：**UI 导航硬编码假元数据覆盖上游地址契约**。
- 同类排查：`member-navigation.ts:36` 对队友行同样写死 `'continuable'`，队友若恒为 continuable 尚可，而 `DelegationFlowPanel` 明确展示并包含 `one-shot` 与深度 `> 1` 子代理，中招最重。

## 修复方案与范围

- `openSubagentAside` 与 `openMemberAside` 支持接收可选的 `{ parentId, mode }` 参数，`DagTab`/`DelegationFlowPanel` 把真实的 `node.parentId ?? leadOf(sessionId)` 与 `node.mode` 传入，按规范地址打开只读或可续跑子会话。
- 零改 `vendor/dsh/`。

## 已修判定

- 在 `DelegationFlowPanel` 点击 `one-shot` 子代理行打开的旁路资源地址含 `mode=one-shot` 并正确显示只读态而非可写输入框；点击 L2 子代理行时地址 `parent` 为其直接父节点 `node.parentId`。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts`、`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/tabs/company-tabs.tsx`、`packages/company-pack/src/client/index.ts`
- 红：`openSubagentAside`/`openMemberAside` 硬编码 `continuable` 与 `leadOf` 破坏只读与嵌套子代理路由；运行 `npx vitest run tests/client/ux/company-triggers-shortcuts.spec.ts` 中 `BUG-486` 相关断言红
- 绿：显式透传节点真实 `parentId` 与 `mode` 到 `openSubagentAside`；同一命令 `npx vitest run tests/client/ux/company-triggers-shortcuts.spec.ts` 全绿
- 提交：commit 8def1831
