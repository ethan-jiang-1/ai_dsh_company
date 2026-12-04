---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-539：`checks/lanes/human-loop-e2e.entry.mjs` Phase 3 存在 `turn/end >= 3` 差一假绿、未清旧产物与缺失弹窗关闭

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（human-loop-e2e 补前置清理、弹窗关闭与第 4 轮精确断言）

## 症状

`human-loop-e2e.entry.mjs` Phase 3 存在典型的假绿与环境阻塞缺陷：
1. Phase 2 结束时已消费完 3 个 `turn/end`（第 118 行 `ends >= 3`），Phase 3 发送第 4 轮 prompt（`p4`）后第 192 行却仍只检查 `turn/end.length >= 3`，导致轮询第 0 次即把 `concluded` 置为 `true`；
2. 开跑前从未清理 `REHEARSAL/.dsh-company/kb/ceo/journal/gift-rule-gap.md`，任何重跑都会因旧文件存在在 Turn 4 尚未执行完时立即判绿退出；
3. 第 160-166 行只关闭 `onboardingOverlay`，漏掉了 `attention-e2e.entry.mjs:127-134` 处理的 `Internal Testing Notice` / `Preview Notice` 弹窗，在干净 home 上可能遮挡点击。

## 运行面

- `checks`：`checks/lanes/human-loop-e2e.entry.mjs`（第 49-53、117-118、160-166、192-199 行）

## 复现

```sh
npx vitest run tests/repo/structure/dev-entry-guards.spec.ts -t BUG-539
```

逐行核对：第 84 行消费 `p1`（`turn/end` #1），第 103 行消费 `p2`（`turn/end` #2），第 118 行等 `ends >= 3`（`p3`，`turn/end` #3），第 129 行发出 `p4`（应为第 4 个 `turn/end`），而第 192 行仍检查 `>= 3` 且开场从未 `rmSync(JOURNAL_GAP)`。

## 根因与证据

Phase 2 拆出 `p3` 后总轮数增至 4，但 Phase 3 收口阈值未同步从 `>= 3` 调至 `>= 4`，且排练盘共享产物未在测试启动前清除（RE-03 经典假绿陷阱）。

## 失败类与同类排查

- 失败类：**E2E 收口断言计数滞后导致零等待假绿 + 跨运行残留测试产物**。
- 同类排查：核对 Phase 1/2/3 各轮预期 `turn/end` 计数与隔离清理逻辑。

## 修复方案与范围

- 启动时清理（或隔离）`JOURNAL_GAP`，Phase 3 等待 `turn/end.length >= 4`，并补齐 Notice 弹窗关闭。
- 零改 `vendor/dsh/`。

## 已修判定

- Phase 3 真实等待第 4 轮 `turn/end` 完成并校验本次新写入的 `gift-rule-gap.md`，移除写回或提前中断时稳定报红。

## 修复证据

- 改动面：`checks/lanes/human-loop-e2e.entry.mjs`
- 红：旧版开跑未清旧产物、缺关闭 Notice 弹窗且 Phase 3 仅断言 `turn/end >= 3` 产生差一假绿；运行 `npx vitest run tests/repo/structure/dev-entry-guards.spec.ts -t BUG-539` 红
- 绿：开跑及 Phase 3 前清理 `JOURNAL_GAP`、关闭 Notice 弹窗并将 Phase 3 收紧为 `>= 4` 且增量切片含新 `turn/end`；同一命令 `npx vitest run tests/repo/structure/dev-entry-guards.spec.ts -t BUG-539` 全绿
- 提交：commit 46bc57a1
