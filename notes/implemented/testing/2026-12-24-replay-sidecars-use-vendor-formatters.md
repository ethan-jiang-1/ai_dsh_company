# Agent Note: replay sidecar 直接复用 vendor 的 sidecar 渲染函数

Status: implemented

> Owns: `checks/lanes/replay.e2e.ts#sidecarsOf`
> Pin: `tests/session/replay-logic.spec.ts`
> Supersedes: 部分 notes/implemented/testing/2026-11-29-test-assets-wave4-dsh-replay-snapshot.md

## 问题

`checks/lanes/replay.e2e.ts` 的 `sidecarsOf()` 自己拼 `<!-- system/message change N -->`
分隔符和 `{ initial, changes }` JSON，注释说这是“照 vendor suite.ts 的源码自算”。vendor 改变
sidecar 的分隔符、字段或格式化后，本地逻辑仍可能自洽地绿，却与 DSH 的
`parseSnapshotManifest` / `defineXxxSnapshotSuite` 的格式不一致；这是手抄影子契约。

## 决定

sidecar 的渲染改由 `@deepseek-ai/dsh-session-snapshot/src/suite.ts` 的
`formatSystemPromptSnapshot` 与 `formatToolSchemasSnapshot` 直接提供。manifest 读入仍保留本仓
`js-yaml` 的本地形状（它额外认识 `replayEligible` / `agentPreset` 等字段），不冒用 vendor 的
`parseSnapshotManifest`，也不引 `defineXxxSnapshotSuite`。

## 备选方案

- **继续照 vendor 源码手写。** 否：vendor 格式变化后本地测试仍能自洽，影子契约会被钉进仓库。
- **把 `defineXxxSnapshotSuite` 也接进来。** 否：它 import vitest，当前纯 Node/tsx 的第三档 replay
  车道没有 Vitest 运行时；而且本仓 snapshot.yml 有扩展字段，vendor 的封闭 schema 不认。
- **为了对齐而砍掉本地扩展字段。** 否：会删除 `replayEligible` 等已被 replay-scene-liveness 使用的
  场景资格元数据，改变回放契约。

## 后果

- 买到的：sidecar 的格式只由 vendor 的 formatter 决定，pin 变更时若格式变了，现有 sidecar 对照会红；
  “照源码抄”这一处影子契约消失。
- 付出：`replay.e2e.ts` 多 import 一个 vendor 模块（它含 vitest import）；纯 Node/tsx 车道仍可 import，
  因为 devDependencies 里有 Vitest。`defineXxxSnapshotSuite` 仍不使用。
- 边界：manifest 的 `js-yaml` 读入仍是本仓自己的形状；它与 vendor schema 的字段集差异没有全自动对照。

## 验证

`checks/lanes/replay.e2e.ts` 的现有 sidecar 比对与 `snapshots/replay/*/replay/system-prompt.expected.md`
在改动前后应为零 diff；`tests/session/replay-logic.spec.ts` 钉住 raw fixture 的本地绝对路径清洁。
