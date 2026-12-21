---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-892：HQ Bucket 3 的 `selfSessionId` 回退 `matches[0]` 会跨工作区投递采纳/拒绝命令——合法建议永远采纳不了 / 可能改错工作区

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit eae089d9aefe289bfc23b5128c752d202b0e3f84

## 症状
多节点 HQ 的收件箱读自 `primaryId`（工作区 A），但 `selfSessionId` 先按 `cwd === primaryCwd` 找，找不到就取**任意工作区**的 `matches[0]`。若 self 席位会话只在工作区 B（例如 HQ 主会话是 A 里的 vp-eng 会话），点击「采纳」会把 `/cultivation adopt <recordId>` 发到 B 的 ceo 会话；host 按执行会话解析 company root，A 的 recordId 在 B 查不到 → 合法建议永远无法采纳（若 id 碰巧相同则操作了别的工作区的记录）。

## 运行面
`client`（`packages/company-pack/src/client/ux/company-hq.tsx:1057-1067` 的 `selfSessionId`；调用链 `handleSuggestionAdopt` / `handleSuggestionReject` :1522-1555 → `runBucketAction` :1485-1506）。

## 复现
一次性 vitest 夹具（`runtime/tmp/wave2-client/self-session-cross-workspace.spec.tsx`，gitignored）：primary `s-vp-eng`（cwd `/ws-a`，mainView，inbox 从它读），self ceo 会话 `s-ceo` 在 `/ws-b`；点 Bucket 3 的「采纳」按钮：
```sh
pnpm exec vitest run --config runtime/tmp/wave2-client/vitest.temp.config.ts runtime/tmp/wave2-client/self-session-cross-workspace.spec.tsx
cat runtime/tmp/wave2-client/self-session-cross-workspace.out.json
```
实跑输出：
```text
Test Files  1 passed (1)
Tests  1 passed (1)
```
```json
[{ "sid": "s-ceo", "line": "/cultivation adopt rec-1" }]
```
即调用被投到了 `/ws-b` 的 `s-ceo`（不是 `primaryId` 所在 `/ws-a`）。等价最小表达式（`company-hq.tsx:1066`）：
`(matches.find(row => row.cwd === primaryCwd) ?? matches[0])?.id` —— `primaryCwd` 已知但 `matches` 里没有同 cwd 的 self 会话时回退 `matches[0]`。

## 根因与证据
- `packages/company-pack/src/client/ux/company-hq.tsx:1057-1067`：`return (matches.find(row => row.cwd === primaryCwd) ?? matches[0])?.id`。
- `handleSuggestionAdopt` / `handleSuggestionReject`（:1522-1555）用 `viewerSeats.mode === 'multi-node' ? selfSessionId : primaryId` 作为 `targetSessionId` → `runBucketAction`（:1485-1506）发命令。
- 只有 Bucket 3 的采纳/拒绝改走 self 会话；duty-correct/signoff/pulse 仍走 primaryId（同工作区，正确）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#9`（client 双投影 / 跨工作区）。
- 同类排查：`primaryCwd` 已知时只接受 `cwd === primaryCwd` 的 self 会话，找不到就提示「本工作区没有 self 席位会话」，不要 `matches[0]` 兜底。`BUG-864` 修的是同 cwd 下 primary 为异席会话的情况；这个跨 cwd 回退是它留下的洞。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：去掉 `?? matches[0]`；`primaryCwd` 已知时严格限定同 cwd，未知时才允许 fallback；补跨 cwd 负例。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（跨工作区投命令、合法建议无法采纳）。

## 已修判定
- 上述夹具中 `calls` 为空（或只允许同 cwd 的 self 会话）；同 cwd 有 self 会话时采纳仍正常；
- 单机模式既有行为不回归。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/workspace-text.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/contract/workspace-text.spec.ts`
- 红：修复前 `pnpm test tests/client/contract/workspace-text.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/client/contract/workspace-text.spec.ts` 通过（绿）。
- 提交：commit eae089d9aefe289bfc23b5128c752d202b0e3f84
