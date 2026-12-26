---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1208：非 blank 但仍可选角色的会话，点 preset chip 会静默丢选择 → 显示 CFO 但实际仍是 CEO

> 严重级别：P1（判据分裂：chip 显示 CFO，session 实际还在跑 CEO；无 RPC、无报错）｜发现：2026-12-27｜状态：已修（689ce295）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 689ce295）— PASS（首轮 3 blocker 修复后复验 BLOCKER=0；2 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) preset chip 分支
>
> **留痕**：commit 689ce295fd6a6b15b0e2942aa464168e2867dfc9

## 症状

新会话 Hero 的角色 chip：`session.blank === false` 但 `agentPresetSelectable === true`（首条 prompt 接受后、turn 未开始的一段窗口）时，`CuratedPresetSeatController.select('cfo')` 先 `stage` 把 current 设成 clicked role，然后 `apply()` 因为 `session.blank !== true` → clear stage → `unchanged`，**没有发 agentPresets.select RPC，也不回滚 current**。chip 于是显示 CFO，而 session 仍用 CEO。直到下一次 list/load 才重同步。

## 运行面

client：`src/client/preset-picker/picker-store.ts` 的 `CuratedPresetSeatController`（`stage`/`apply`/`load`）→ 新会话 Hero 角色 chip。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-cultivation-vitest.config.ts runtime/tmp/hunt-cultivation-picker-gap.spec.ts --reporter=verbose
# OUTCOME {"kind":"unchanged"} RPC calls 0 STATE.current cfo
# AssertionError: expected 'cfo' to be 'ceo'
```

## 根因与证据

- `packages/company-pack/src/client/preset-picker/picker-store.ts:172-176` 无条件 `stage(id)`；`:224-227` 的 `!blank` 分支 clear stage 但**没有**回滚展示的 current。整段没有 `agentPresetSelectable` 分支。
- vendor 上游 `vendor/dsh/packages/client/ui-agent-preset/src/client/seat-store.ts:177-190` 的 select() 对这种 selectable session 会走 `agentPresets.select`。
- 触达：`ConversationMainPanel` 的 hero 看 conversation snapshot（不是 summary.blank），host list 的 blank=false 可能先于 client acceptPrompt 的 shellPhase，导致 hero chip 还挂着（vendor `ConversationMainPanel.tsx:30-35`, `session.ts:340-345`）。
- 现有 spec 第 4 步只断言 outcome==='unchanged'，从不看 state.current；也没模 agentPresetSelectable。

## 失败类与同类排查

失败类 9（client UI）/ 状态机缺 branch。同类：`CuratedPresetSeatController` 的 load/select/apply；上游 selectable 语义的 parity。去重：BUG-1104（roster rejection）不同。

## 最低层下沉

最低层 = 纯函数 store 单测（已有 hunt-cultivation-picker-gap.spec.ts）。gate 同 `tests/client/preset-picker/curated-preset-picker.spec.ts`。

## 修复方案与范围

按 upstream：`agentPresetSelectable === true` 且非 blank 时仍可 `agentPresets.select`（发 RPC + reload）；或者失败时不 stage（别先改 current）。补 selectable session 用例，断言 RPC 被调、current 跟随最终结果。

## 已修判定

`{blank:false, agentPresetSelectable:true, agentPreset:'ceo'}` 选 cfo → 调 select RPC 且 current 成为 cfo；不可选时 current 不得变。

## 修复证据

- 改动面：`packages/company-pack/src/client/preset-picker/picker-store.ts`、`packages/company-pack/src/client/preset-picker/types.ts`、`tests/client/preset-picker/curated-preset-picker.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1208 的回归测试）运行 `npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1208|BUG-1210|BUG-1209"` 实测 3 failed（BUG-1208：selectable 会话 select 返回 unchanged、无 RPC）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1208|BUG-1210|BUG-1209"` 实测 3 passed；同批 3 套 55 用例全绿，typecheck/lint 绿。
- 提交：commit 689ce295fd6a6b15b0e2942aa464168e2867dfc9
