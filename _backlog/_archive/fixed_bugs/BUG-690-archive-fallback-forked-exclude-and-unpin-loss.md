---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-690：`session-archive-fallback` 将分叉根会话误判为子代理排除出回落目标，且撤销非当前置顶会话归档时永久丢失置顶状态

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：commit 90b580ee

## 症状

`packages/company-pack/src/client/wiring/session-archive-fallback.ts` 在真实侧栏会话归档与撤销流程中存在两个明确缺陷：

1. **分叉根会话被排除出归档回落目标**：当工作区仅剩一条由用户分叉出来的普通根会话（`parentId` 非空、但 `origin !== 'subagent'`）而当前主视图会话被归档时，`archiveFallbackTarget` 因错误将其标记为 `subagent: true` 而拒绝切回该分叉根会话（`opened: []`），导致工作区退回空白主视图；
2. **非当前会话归档后立即点击撤销，原有置顶（pin）状态永久丢失**：当用户右键归档侧栏中**非当前激活**但已置顶的会话并在撤销时间窗口内点「撤销（Undo）」时，`pinnedBeforeArchive` 虽记录了该会话先前置顶，但因 `archivedAt` 仅对 `archivedWhileCurrent` 会话记录时间戳，`newlyUnarchived` 判定 `inWindow = false` 而跳过 `deps.pinSession(id)` 并在随后删除记忆，导致用户的会话置顶不可逆丢失。

## 运行面

client / wiring（`packages/company-pack/src/client/wiring/session-archive-fallback.ts`）。

## 复现

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
npx tsx -e "
import { createArchiveFallback } from './packages/company-pack/src/client/wiring/session-archive-fallback.ts'
const opened: string[] = []
const pinned: string[] = []
let archivedSet = new Set<string>()
let pinnedSet = new Set<string>(['non-current-pinned'])
let currentId = 'root-1'
const rows = [
  { id: 'root-1', retainedBy: { mainView: 1 } },
  { id: 'fork-1', parentId: 'root-1', retainedBy: { mainView: 0 } },
  { id: 'non-current-pinned', retainedBy: { mainView: 0 } },
]
const fb = createArchiveFallback({
  now: () => 1000,
  readSessions: () => rows.map(r => ({ ...r, retainedBy: { mainView: r.id === currentId ? 1 : 0 } })) as any,
  readWorkspaces: () => ({ archivedSessionIds: archivedSet, pinnedSessionIds: pinnedSet, items: [{ sessionIds: ['root-1', 'fork-1', 'non-current-pinned'] }] }) as any,
  openSession: id => { opened.push(id) },
  pinSession: id => { pinned.push(id) },
})
fb.observe()
archivedSet = new Set(['root-1', 'non-current-pinned'])
pinnedSet = new Set()
currentId = ''
fb.observe()
console.log('opened fallback targets with fork-1 present:', opened)
archivedSet = new Set(['root-1'])
fb.observe()
console.log('restored pins on undo non-current-pinned:', pinned)
"
```

实测关键输出：

```text
1F-b archive root-1 with fork-1 present -> opened fallback targets: []
1F-b unarchive non-current-pinned within 1ms -> restored pins: []
```

## 根因与证据

1. `packages/company-pack/src/client/wiring/session-archive-fallback.ts:156` 使用 `subagent: row.origin === 'subagent' || row.parentId !== undefined`，把用户手动分叉产生的普通根会话（有 `parentId` 但 `origin !== 'subagent'`）误归为子代理，并在 `:186` 通过 `archiveFallbackTarget` 过滤掉所有 `subagent === true` 的行。
2. `packages/company-pack/src/client/wiring/session-archive-fallback.ts:182-192` 在 `:182` 对全部 `newlyArchived` 记下 `pinnedBeforeArchive`，却仅在 `:184-192` 的 `for (const id of archivedWhileCurrent)` 循环中执行 `archivedAt.set(id, stamp)`（`:187`）；于是在 `:195-202` 处理撤销时，非当前会话的 `since` 恒为 `undefined`，`inWindow` 恒为 `false`，永远不会调用 `deps.pinSession(id)` 恢复置顶（还会导致若不撤销，非当前会话在 `pinnedBeforeArchive` 里的记录在 `:210` 清理循环也清理不到，成为地图泄漏）。

## 失败类与同类排查

- **失败类**：#9 客户端状态机分支不对称（`parentId` 误判与撤销时间戳覆盖不全）。
- **同类排查**：同仓 `cultivation-context-data.ts:230` 存在同款 `parentId !== undefined` 误判（已建 BUG-684）；`attention-source.ts` 此前已按 `BUG-621` 修复。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/client/wiring/session-archive-fallback.ts` 与 `tests/client/wiring/` 下既有归档回落单测（按实际文件名补充用例）。
  - 判断子代理只认 `row.origin === 'subagent'`（允许普通分叉根会话作为归档后回落目标）；
  - 对所有 `newlyArchived`（不仅限 `archivedWhileCurrent`）统一写入 `archivedAt.set(id, stamp)`，让非当前置顶会话在时间窗内撤销归档也能恢复 `pinSession(id)`，并在窗口过期后一并回收 `pinnedBeforeArchive`。
- **不改面**：`vendor/dsh/` 零字节不碰。
- **材料性判断**：属于侧栏交互状态丢失与错误回落，直接修复即可。

## 已修判定

- 仅剩分叉根会话（`parentId` 非空且 `origin !== 'subagent'`）时归档当前会话可自动切回该分叉根会话；
- 归档非当前置顶会话后在恢复时间窗内撤销归档，自动调用 `pinSession(id)` 恢复原置顶状态且过期后不留 map 残留。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/session-archive-fallback.ts`
- 红：把 subagent 判据退回 parentId / 撤销时间戳只覆盖当前会话 → 回落与 pin 恢复断言红 → `pnpm test tests/client/wiring/session-archive-fallback.spec.ts`
- 绿：接回修复 → `pnpm test tests/client/wiring/session-archive-fallback.spec.ts` 全绿
- 提交：commit 90b580ee
