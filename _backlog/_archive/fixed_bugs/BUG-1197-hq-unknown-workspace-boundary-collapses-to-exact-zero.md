---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1197：HQ 把 historyCandidates=ok:false（工作区未就绪）压成 total=0 → 绝对「没有待办」+ 精确 0 角标

> 严重级别：P1（判据假绿：工作区还没解析出来时 HQ 断言「当前没有需要你拍板的事项」，还给出 0 角标；AttentionTab 对同一状态有边界提示）｜发现：2026-12-27｜状态：已修（5ae9de73）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 5ae9de73）— PASS（BLOCKER=0；首轮 3 blocker 修复后复验通过；2 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) 注意力一致性子分支
>
> **留痕**：commit 5ae9de7368b9c3dda3999efbcbd49f673037b62b

## 症状

primary session 的 `cwd` 未解析（byId[current] 没 cwd）时：`historyCandidates(...)` 返回 `{ok:false, reason:'workspace-unknown'}` → HQ 把它压成 `total:0, capped:0`，`hqPendingBounded=false` → 页面无边界提示，空态是绝对话术「当前没有需要你拍板的事项，团队都在按既定口径推进。」且无 `data-hq-pending-badge`（精确 0）。同一状态下 AttentionTab 会渲染「工作区还没就绪，暂不扫描其它会话——这里只覆盖本会话。」。HQ 仍对 primaryId 调了 pageHistory（扫描本身没失败）。

## 运行面

client UI：HQ 要务 → 待拍板空态 + 角标（`company-hq.tsx:872-909` historyScan / `:1105-1108` hqPendingBounded / `:1655-1657` 空态）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-attention-vitest.config.ts runtime/tmp/hunt-attention-hq-boundary.spec.tsx --reporter=verbose
# 1 failed（断言正确行为）：
# historyCandidates ok: false {"ok":false,"reason":"workspace-unknown"}
# HQ pageHistory calls: 1
# HQ has workspace-unknown boundary text: false
# HQ empty-state text present: true
# HQ badge element present: false
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-hq.tsx:872-909`：`historyScan` 的 `total: candidates.ok ? candidates.total : 0, capped: candidates.ok ? candidates.capped : 0`——把 `ok:false` 压成 0。
- `:1105-1108`：`hqPendingBounded` 只查 candidatesCapped/asksCapped/failed/window，无 workspace-unknown 项。
- `:1655-1657` 空态因此用 `hq.pendingEmpty`（绝对）而不是 bounded 话术；`SharedHistorySnapshot.boundary`（`attention-source.ts:68-74`）也无 workspace-unknown 字段。
- 对照 AttentionTab 有 `attention.historyWorkspaceUnknown` + `hasBoundary`（`lib/presence/attention.ts:614-622`、AttentionTab.tsx:321）。
- 不是 BUG-1186（in-flight 暂态）而是 scan 完成后稳态的 ok:false；不是 BUG-1184（lead not scanned）。

## 失败类与同类排查

失败类 9（client UI）/ 边界判据（与 AttentionTab 同源不一致）。同类：HQ 的 history boundary（`historyNotices`）与 shared snapshot boundary 都缺 unknown 项。去重：无。

## 最低层下沉

最低层 = client Slot 级组件测试（byId[current] 无 cwd）。载体：`hunt-attention-hq-boundary.spec.tsx` harness / `tests/client/ux/company-hq.spec.ts`。

## 修复方案与范围

让 `historyScan` 携带 `workspaceUnknown: !candidates.ok` 或复用 `SharedHistorySnapshot.boundary` 的该字段；`hqPendingBounded` / 空态 / 角标都按「边界」话术渲染，不得报绝对 0；补 workspace-unknown 组件 spec（正负 control）。

## 已修判定

同一 byId（无 cwd）：HQ 出现「工作区还没就绪…」边界文案，不再说「当前没有需要你拍板的事项」；有 cwd 的负控仍显示正常空态。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/ux/company-hq.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1197 的回归测试）运行 `npx vitest run tests/client/wiring/attention-source.spec.ts tests/client/ux/company-hq.spec.ts -t "BUG-1196|BUG-1197"` 实测 2 failed（BUG-1197：workspace-unknown 被压成绝对空态、无边界提示）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/wiring/attention-source.spec.ts tests/client/ux/company-hq.spec.ts -t "BUG-1196|BUG-1197"` 实测 2 passed；盲审后 4 套 124 用例全绿，typecheck/lint 绿。
- 提交：commit 5ae9de7368b9c3dda3999efbcbd49f673037b62b
