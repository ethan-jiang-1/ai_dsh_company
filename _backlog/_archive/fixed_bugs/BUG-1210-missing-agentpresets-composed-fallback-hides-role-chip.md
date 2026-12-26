---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1210：没有 agentPresets.composed fallback → 无记录 preset 的 blank session 完全看不到角色 chip

> 严重级别：P1（功能阻断：imported/SDK-created session 没记 agentPreset ⇒ 角色 chip 不渲染，用户选不了角色）｜发现：2026-12-27｜状态：已修（689ce295）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 689ce295）— PASS（首轮 3 blocker 修复后复验 BLOCKER=0；2 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) preset chip 分支
>
> **留痕**：commit 689ce295fd6a6b15b0e2942aa464168e2867dfc9

## 症状

upstream 对「session 无 `agentPreset` 记录」（importer / SDK-created，agent-preset-registry 有专门文档）要用 `remote.agentPresets.composed(sessionId)` 解析当前 composition。company 的 `CuratedPresetSeatController.load()` 只算 `presetOfSession(session) ?? ''` → `current:''` → `CuratedPresetSeat` 的 `ready = options.length>0 && current !== ''` 为 false → **角色 chip 根本不渲染**。company remote contract 里也没有 `composed`（`preset-picker/types.ts:41-44`）。

## 运行面

client：`preset-picker/picker-store.ts` 的 load（:161-166）与 `types.ts:41-44`；新会话 Hero 角色 chip。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-cultivation-vitest.config.ts runtime/tmp/hunt-cultivation-picker-gap.spec.ts --reporter=verbose
# STATE {..., "current":"", ...} composed calls 0
# AssertionError: expected '' to be 'ceo'
```

## 根因与证据

- `picker-store.ts:161-166`：`current = presetOfSession(session) ?? ''`，没有 composed lookup。
- `types.ts:41-44`：remote 接口无 `agentPresets.composed`。
- upstream：`vendor/dsh/packages/client/ui-agent-preset/src/client/seat-store.ts:128, 154-159` 有 `readComposed`。
- 现有 controller fixture 全部给 projectionValues.agentPreset → 没覆盖。

## 失败类与同类排查

失败类 9（client UI）/ upstream parity 缺。同类：`readComposed` 相关（其它 preset 消费）。去重：无。

## 最低层下沉

最低层 = store 单测（mock 带 composed 的 remote）。同 hunt-cultivation-picker-gap.spec.ts。

## 修复方案与范围

补 remote.agentPresets.composed（if available）；load 时无 preset 则调用它取 current；chip 能显示/可选。补无 preset 的 fixture 用例。

## 已修判定

`projectionValues:{}` 的 session + composed→'ceo'：current 为 ceo，chip 渲染；composed 被调用 1 次。

## 修复证据

- 改动面：`packages/company-pack/src/client/preset-picker/picker-store.ts`、`packages/company-pack/src/client/preset-picker/types.ts`、`tests/client/preset-picker/curated-preset-picker.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1210 的回归测试）运行 `npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1208|BUG-1210|BUG-1209"` 实测 3 failed（BUG-1210：无 agentPreset 记录时 composed 未调用、current 为空）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1208|BUG-1210|BUG-1209"` 实测 3 passed；同批 3 套 55 用例全绿，typecheck/lint 绿。
- 提交：commit 689ce295fd6a6b15b0e2942aa464168e2867dfc9
