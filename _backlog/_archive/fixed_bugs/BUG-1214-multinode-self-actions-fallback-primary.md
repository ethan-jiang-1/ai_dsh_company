---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1214：multi-node 无 self 席位会话时 self 动作静默回落到 primaryId（同 BUG-1194 族）

> 严重级别：P1（席位归属错：self=cfo 的动作发到 ceo 的 primary 会话）｜发现：2026-12-27｜状态：已修（09b64109）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 09b64109 / delta 3440e8cc）— PASS（BLOCKER=0；首轮 6 条非阻断、首帧 loading 已补修并复验）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 09b641099b1d4da050e4a6012151a3931b89d95b

## 症状

multi-node（viewerSeats enabled、self=cfo）但 byId 里没有 cfo 会话时，`pulse` / `duty-correct` / `request-signoff` / `triggerInlineEnact` 等 self 席位动作把 `/company-settings pulse on` 发到 `primaryId`（ceo 会话）。同文件的 adopt/reject 却明确「selfSessionId 为 undefined → toast 拒绝」。BUG-1194 只修了 primary→self 的默认值，没有处理 self 缺席。

## 运行面

client HQ：multi-node self 席位动作默认 target（`runBucketAction` 默认参数 / `triggerInlineEnact`）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-hq/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-hq/pulse-seat.spec.tsx --reporter=verbose
# [E] cultivationActions factory calls: ["lead-a"]
# [E] action run command: [["/company-settings pulse on"]]
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-hq.tsx:1015-1020`：`targetSessionId = viewerSeats.mode === 'multi-node' ? (selfSessionId ?? primaryId) : primaryId`；`:1065-1068` / `:1082-1085` 的 adopt/reject 则在 selfSessionId 缺席时 toast 拒绝。`triggerInlineEnact` 同款 fallback（约 :797）。
- `viewerSeats.self` 只是角色 id；找不到对应会话时不存在「self 席位会话」。

## 失败类与同类排查

失败类 9；同族 BUG-1194（已修）。去重：1194 是 primary→self 的默认值；本卡是 self 缺席时的 silent fallback。

## 最低层下沉

client Slot 级（viewerSeats multi-node + byId 只有 primary）。载体：`_backlog/research/user-story-e2e-round3/probes/hunt-hq/pulse-seat.spec.tsx`，可入 `tests/client/ux/company-hq.spec.ts`。

## 修复方案与范围

multi-node 缺 self 会话时与 adopt/reject 同口径：不 invoke，toast 说明「找不到你的席位会话」；不得落到 primary。

## 已修判定

render 后点 pulse toggle：cultivationActions 调用次数 0 且出现拒绝提示；无 self 会话时任何 self 动作都不打 primary 会话。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/ux/company-hq-round3.spec.tsx`
- 红：修复前（未改产品代码、只加入带 BUG-1214 的回归测试）运行 `npx vitest run tests/client/ux/company-hq-round3.spec.tsx -t "BUG-1214"` 实测 1 failed | 3 skipped (4)（self 会话缺席仍把 pulse 打到 primary）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hq-round3.spec.tsx -t "BUG-1214"` 实测 1 passed | 3 skipped (4)；同批受影响 spec 与 typecheck/lint/dup 绿，`pnpm test` 全量 5096 passed。
- 提交：commit 09b641099b1d4da050e4a6012151a3931b89d95b
