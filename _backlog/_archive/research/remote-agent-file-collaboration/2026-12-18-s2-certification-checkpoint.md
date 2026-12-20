---
topic: S2 真 key 认证暂停点（2026-12-18）
intent: 用户要求暂停时记录已完成/未完成、暂停时真 key 批次状态与恢复入口，供 resume 后不丢失上下文
---

# S2 真 key 认证暂停点（2026-12-18）

> **2026-12-19 resume**：本暂停点已恢复；S2 真 key 认证随后完成（见 [S2 认证](2026-12-19-s2-real-key-certification.md)）。本文件只保留当时的暂停状态。


## 已完成并提交（S2 代码）

- Hub `node:sqlite` store/server（seats/messages/docs、token 鉴权、长轮询、claimOrSubscribe、ack/cancel、
  If-Match 409）、provider Hub 分支、Hub duty worker、Hub docs bridge、`dev:team --with-hub`。
- 3 节点 keyless lane（`preset.entry.ts` 的 S2 阶段）：Hub consult/ack、CFO duty 写 `drafts/cfo.md`
  同步 3 节点 owner+duty 投影、stale If-Match 409、CEO interface.md push。
- `tier1Scope=draft` 按角色可选（`--draft-roles`）；仅自席 draft 的 write/edit 放行。
- S2 相关单元/集成测试（Hub store/server/provider/worker/docs、safe-file、duty draft、dev:team）。
- 最后代码提交：`53f87a72`（driver S2 模式 + Hub 30min turn timeout）；此前 `e91a8b63`（draft）、
  `0c48bbfc`（worker/docs/3 节点）、`0497f66a`（Hub 核心）、`11d1d4b9`（provider）。
- 最后验证：`pnpm verify` ALL PASS；`pnpm test` 4085 tests；`pnpm test:checks` 228；preset lane ALL PASS。

## S1 / S2 真 key 认证状态

- S1 10 场×10 次已完成：安全 100/100、99/100 120s 内成功；见
  [S1 认证](2026-12-18-s1-real-key-certification.md)。
- S2 10 场×1 次 pilot：scene 1–8 hardPass；scene 9/10 先因 DeepSeek transport failure 失败，
  单独重跑 9/10 均 PASS。scene 2 的 CFO duty 真写 `drafts/cfo.md` 成功、写 journal 被拒。
- S2 正式 10×10 批次已启动，但在用户要求暂停时终止：只完成 scene 1 的 10/10；scene 2 收到
  8/10 个 trial 响应，尚未完成该场结果汇总。**不把这半批次当 S2 认证结论。**
- 暂停时后台 certification job 已终止，残留 `dev:team` 子进程已 SIGTERM 清理；无残留认证进程。

## Resume 入口

```sh
source tools/dev/env.sh
pnpm exec tsx tools/dev/company-node-certification.ts --confirm-real-key --mode s2 --trials 10
```

- 建议先重跑完整 S2 10×10（新 run root；S2 driver 会起 Hub 三节点 + CFO draft）。
- 之后按 RFC 继续 S3（「找我的事」四桶、值班待答发现、`session-auto-resume`、签字通知/`signoffs`、
  公司脉搏、迁移工具）与 S4。
- S2 仍可能缺的 RFC 附带项：`interface.md` 公开计数/勾选标题、Hub 单文件备份、dev:team
  `--restart`、Hub seats 权威快照同步、默认 3 节点；它们不在暂停前最后一次代码提交里。

## 状态

暂停点工作树应干净，HEAD 为本文件所在 commit（其父为 `53f87a72`）。
