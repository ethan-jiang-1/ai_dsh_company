---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-785：节点容器重启时 `seedOrMergeNodeCollaboration` 丢弃 `pulseOptIn`，脉搏自愿开启在重启后静默失效

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
用户 `/company-settings pulse on` 后，节点把 `pulseOptIn: true` 写进 `.dsh-company/collaboration.json`，Hub 上该 seat 的 `pulse_opt_in=1`。但 `tools/deploy/node-entry.ts` 每次容器启动都会调用 `seedOrMergeNodeCollaboration(existing, seed)`；该函数的合并白名单只重建 `enabled/self/seats/hub/tier1Scope`，**不保留 `pulseOptIn`**。一次重启后本地 config 的开关被删；`refreshCompanyPulseIfEnabled` 因 `pulseOptIn !== true` 不再刷新，但既有 `collaboration-pulse.json`（`enabled:true` + 旧计数）仍留在盘上，UI 继续显示“已开启 + 旧计数”；Hub 端的 `pulse_opt_in=1` 也还在，`GET /pulse` 仍然可见。重启让用户同意状态失真且不可自愈。

## 运行面
`tooling`/`deploy`（`tools/lib/dev/team.ts:154-192` 被 `tools/deploy/node-entry.ts:128-139` 每个容器入口调用）。

## 复现
```sh
node --import tsx/esm -e "
import { seedOrMergeNodeCollaboration } from './tools/lib/dev/team.ts'
const existing = JSON.stringify({ enabled: true, self: 'cfo', seats: {}, hub: { url: 'http://h', companyId: 'co' }, pulseOptIn: true })
const out = seedOrMergeNodeCollaboration(existing, { enabled: true, self: 'cfo', seats: {}, hub: { url: 'http://h', companyId: 'co' } })
console.log(out)
console.log('kept pulseOptIn?', out.includes('pulseOptIn'))
"
```
实跑输出：
```json
{
  "enabled": true,
  "self": "cfo",
  "seats": {},
  "hub": { "url": "http://h", "companyId": "co" }
}
kept pulseOptIn? false
```

## 根因与证据
- `tools/lib/dev/team.ts:174-184`：`preservedSeats !== undefined` 时 return 的新对象只写 `enabled/self/seats/hub/tier1Scope`；没有 `pulseOptIn`（也没有通用字段保留）。
- `tools/deploy/node-entry.ts:128-139`：每次入口 `seedOrMergeNodeCollaboration(existingCollaboration, {...})`，只要 existing 与 next 文本不同就写回 → 时间点每次容器启动都触发（`pulseOptIn` 被删必然不等）。
- Part 2 新增的 `pulseOptIn` 已在 `parseCollaborationSeats`/`company-seats.ts` 成为合法字段，也在 `hub-pulse-sync.ts` 被读写，却没进入该合并白名单。
- 证据：实跑输出确认 `pulseOptIn` 丢失；`hub-pulse-sync.ts:137-141` 的 `parsed.value.pulseOptIn !== true` 会让后续刷新全部早退。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（持久化 / 迁移）＋ `#10`（配置）。
- 同类排查：`collaborationWithHubSeats`（`hub-seat-sync.ts`）用 spread 保留 `pulseOptIn`；`hub-pulse-sync` 的 write 也保留；只有 `seedOrMergeNodeCollaboration` 手写白名单。同类新增字段（未来）都可能被同一过滤器静默丢弃，应改通用 merge。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：`seedOrMergeNodeCollaboration` 保留 existing 的 `pulseOptIn`（并在 sameCompany/兼容时保留未知字段）；容器重启回归要断言 pulseOptIn 仍在；同时检查 `dev:team --restart` 是否也走同一 helper（同修）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（容器种子合并修复型）。

## 已修判定
- 带 `pulseOptIn:true` 的 collaboration.json 经 `seedOrMergeNodeCollaboration` / node-entry 重启路径后仍保留 `pulseOptIn:true`；
- 已有回归覆盖“重启不改 pulse 选择”红→绿。

## 修复证据

- 改动面：`tools/lib/dev/team.ts`
- 红：修复前同一 `pnpm test tests/tools/deploy-assets.spec.ts` 中 BUG-785 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/tools/deploy-assets.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
