---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-462：`workspace_doors` 漏扫冷持久化会话与复用会话预设切换，且 `cwd` 未归一化导致漏报重复门

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit a99be0ca

## 症状

工具 `workspace_doors` 旨在提醒开发者或模型「同一工作区同时存在多个同角色主窗口（如两个 CEO 会话）」并给出 `duplicateWarning`。但在以下真实场景中均漏报：
1. 宿主重启后，磁盘上已有的历史 CEO 会话 A 尚未在当前进程被点开/激活（未触发 `api-session/added`），此时新建第二个 CEO 会话 B，调用 `workspace_doors` 只看得到 B，误报 `hasDuplicate: false`；
2. 用户重用一条空白会话（`reuseLive`）通过预设选择把它切为 `ceo`，vendor 仅发射 `agent-preset/selected` 而不发射 `api-session/added`，`doorFacts` 保留旧或空预设导致漏判；
3. `cwd` 使用严格全等比较 `fact.cwd === cwd`，若工作区路径经符号链接（例如 macOS `/tmp` 与 `/private/tmp`）打开不同会话，亦相互漏认。

## 运行面

`host`（`packages/company-pack/src/host/workspace/workspace-doors.ts`）。

## 复现

```sh
git grep -n -C 8 "api-session/added\|fact.cwd" packages/company-pack/src/host/workspace/workspace-doors.ts
```

1. 核对 `packages/company-pack/src/host/workspace/workspace-doors.ts:20-36, 72-76`：`registerWorkspaceDoors` 仅订阅 `api-session/added`、`api-session/removed`、`api-session/status`；第 74 行使用 `fact.cwd === cwd`。
2. 核对上游契约 `vendor/dsh/packages/api/session-controller/src/index.ts:191-203`（`api-session/added` 仅在热加载/创建/销毁时发）、`list.ts:132-165`（磁盘冷会话由 list 枚举）及 `agent.ts:519-527, 536-538`（`reuseLive` 通过 `agent-preset/selected` 切换 preset 而不重发 `api-session/added`）。

## 根因与证据

`workspace-doors` 把内存瞬时生命周期事件当成了工作区所有会话的唯一事实源，既未冷启回扫持久会话列表，也未订阅 `session/event` 中的 `agent-preset/selected` 更新，且路径对比缺少 `canonicalPath` 归一化。

## 失败类与同类排查

- 失败类：**只听增量进程事件忽略磁盘冷态与变更事件 + 非规范路径比较**。
- 同类排查：`presentedFromSessions`（`presented-ledger.ts:348`）与 `workspace-fence.ts` 已采用 `canonicalPath` 与全量 `listSessions`，仅 `workspace-doors.ts` 缺失。

## 修复方案与范围

- `registerWorkspaceDoors` 初始化或查询时合并持久化会话摘要（通过 `sessionController` / `sessionQuery` 列举或回填），订阅 `agent-preset/selected` 更新 `agentPreset`，并在比较 `cwd` 前统一经过 `canonicalPath`。
- 零改 `vendor/dsh/`。

## 已修判定

- Host 重启后未重新激活旧 CEO 会话或重用空白会话切到 CEO 时，`workspace_doors` 仍能准确发现同工作区重复门并输出 `duplicateWarning`；symlink 工作区路径与真实路径一致识别。

## 修复证据

- 改动面：`packages/company-pack/src/host/workspace/workspace-doors.ts`
- 红：`workspace_doors` 既未用 `canonicalPath` 归一 `cwd`，也漏扫 `sessionQuery` 冷会话与 `agent-preset/selected` 事件，运行 `npx vitest run tests/host/workspace/workspace-doors.spec.ts` 中 `BUG-462` 用例红
- 绿：归一化 `cwd`、订阅 `agent-preset/selected`、合并 `sessionQuery.listSessions()` 冷态并去重并发水合（`a99be0ca`，基础实现于 `96a1a2b1`），同一命令 `npx vitest run tests/host/workspace/workspace-doors.spec.ts` 全绿
- 提交：commit a99be0ca
