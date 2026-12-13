---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-684：分叉根会话（forked root session）被客户端上下文选择器误归类为子代理，导致宿主 `readSessionContext` 一律拒读

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：commit 90b580ee

## 症状

在培养工坊表单（`CultivationCompose`）中为当前规则挑选「引用对话背景（Session context）」时，只要同工作区存在任何用户经由 **分叉（fork）** 产生的非子代理普通根会话（`parentId` 非空、但 `origin !== 'subagent'`）：

1. 选择器列表将该分叉根会话标记为 `member: true`（子会话），并在提交的 `CultivationContextRef` 上附带 `parentSessionId: row.parentId` 与 `mode: 'unknown'`；
2. 用户点击提交后，宿主 `readContext` 读取该会话背景时**必定失败**，报错：`背景会话不是子会话（origin 不是 subagent）。` / `This context session is not a subagent session (origin is not subagent).`。

## 运行面

client + host（`packages/company-pack/src/client/contract/cultivation-context-data.ts` 中 `projectContextSessions` 与 `packages/company-pack/src/host/cultivation/cultivation-context-read.ts` 中 `readSessionContext`）。

## 复现

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
npx tsx -e "
import { projectContextSessions } from './packages/company-pack/src/client/contract/cultivation-context-data.ts'
import { readContext } from './packages/company-pack/src/host/cultivation/cultivation-context-read.ts'
import { Context } from '@deepseek-ai/cordis'
const proj = projectContextSessions([
  { sessionId: 'root-1', cwd: '/tmp/ws', title: 'CEO', displayTitle: 'CEO', updatedAt: 100, blank: false, projectionValues: { agentPreset: 'ceo' } },
  { sessionId: 'fork-1', parentId: 'root-1', cwd: '/tmp/ws', title: 'Forked CEO', displayTitle: 'Forked CEO', updatedAt: 200, blank: false, projectionValues: { agentPreset: 'ceo' } },
] as any, 'root-1', 'ceo', 'en')
const forkItem = proj.items.find(i => i.sessionId === 'fork-1')!
console.log('projected:', forkItem)
const ctx = new Context()
ctx.provide('sessionQuery', {
  async observeSession(id: string) {
    return { header: { id, parentSession: 'root-1', origin: undefined, agentPreset: 'ceo' }, events: [{ seq: 1, type: 'message/assistant', content: [{ type: 'text', text: 'analysis' }] }], [Symbol.dispose]() {} }
  },
} as any)
console.log('readContext:', await readContext(ctx, '/tmp/ws/.dsh-company', forkItem.ref, r => r, r => r, (_z, e) => e))
"
```

实测关键输出：

```text
1F projected fork-1: member=true, ref.parentSessionId="root-1", ref.mode="unknown"
1F host readContext result for forked root: {
  problem: 'This context session is not a subagent session (origin is not subagent).'
}
```

## 根因与证据

1. `packages/company-pack/src/client/contract/cultivation-context-data.ts:230` 使用 `const isChild = row.origin === 'subagent' || row.parentId !== undefined` 判定是否子代理；并在 `:241-243` 将 `parentSessionId: row.parentId, mode: info.mode ?? 'unknown'` 写入上下文引用 `ref`。
2. 在 DSH 会话模型中，用户手动分叉产生的新根会话同样带 `parentId`（且 `origin` 并非 `'subagent'`）。宿主 `packages/company-pack/src/host/cultivation/cultivation-context-read.ts:87-94` 收到带 `ref.parentSessionId` 的引用时，在 `:91-93` 严格要求 `observation.header.origin === 'subagent'`，否则直接返回错误 `This context session is not a subagent session (origin is not subagent).`。

## 失败类与同类排查

- **失败类**：#10 / #9 客户端状态建模误用（`parentId !== undefined` 等价于 subagent，历史同类见 `attention-source.ts` 已按 `BUG-621` 收敛）。
- **同类排查**：同步检视 `packages/company-pack/src/client/` 中其余出现 `origin === 'subagent'` 的文件：
  - `packages/company-pack/src/client/wiring/session-archive-fallback.ts:156` 存在同源逻辑（另行验证建卡）。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/client/contract/cultivation-context-data.ts`（及 `tests/client/contract/` 或现有上下文选择单测）。
  - 与 `attention-source.ts` 口径对齐，判断子代理只认 `row.origin === 'subagent'`，不再把带 `parentId` 的分叉普通根会话当成子代理写入 `parentSessionId` / `mode`。
- **不改面**：`vendor/dsh/` 零字节不碰；宿主 `cultivation-context-read.ts` 的 subagent origin 强校验保留不变。
- **材料性判断**：属于修复核心引用流程回归/失配，待分诊置入 `修复就绪`。

## 已修判定

- 工作区中的分叉根会话（`parentId` 非空且 `origin !== 'subagent'`）在 `projectContextSessions` 中映射为 `member: false` 且无 `parentSessionId`，传入 `readContext` 后成功提取会话文本背景，不再报错 `origin is not subagent`。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/cultivation-context-data.ts`
- 红：把 isChild 退回 parentId !== undefined → 分叉根 member=true 断言红 → `pnpm test tests/client/cultivation/cultivation-context-data.spec.ts`
- 绿：接回修复 → `pnpm test tests/client/cultivation/cultivation-context-data.spec.ts` 全绿
- 提交：commit 90b580ee
