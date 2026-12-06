---
topic: 仓库卫生
intent: "DSH 0.2.2 升级后 notes/ 全树复核与四分处置：66 篇 notes:drift 核验、3 篇已吸收/多卡横扫 Note 归档封存，以及零消费者 harvest-probe.mjs 退役。"
---

# notes 处置 · 2026-12-07 · DSH 0.2.2 升级后体检清扫

命令：`pnpm notes:audit --strict` / `pnpm notes:drift` / `node tools/repo/notes-seal.mjs --write` / `pnpm verify`
现行真值：
- `cordis.patch.yml` Layer 0 净化（22 项前端/命令禁用 + `ui-chat` compact）→ [V6.5 Slice 1 Note](../../../../notes/implemented/feature/2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md) + [DSH 0.2.2 Slice 3 Note](../../../../notes/implemented/feature/2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui.md)
- 安全文件读与工作区读围栏 → [workspace-read-fence Note](../../../../notes/implemented/architecture/2026-12-01-workspace-read-fence.md) + `tests/host/fs/safe-file.spec.ts`
- 跨会话待办与边界对象 → [cross-session-pending-approvals Note](../../../../notes/implemented/feature/2026-11-21-cross-session-pending-approvals.md) + `tests/client/wiring/attention.spec.ts`

## 四分处置表（本次归档 + 漂移分诊）

| Note | Owns | 结论 | 证据 | 吸收者 / 动作 |
|---|---|---|---|---|
| `notes/implemented/simplification/2026-11-02-remove-trajectory-terminal-ui.md` | `packages/company-pack/cordis.patch.yml` | **archive** | 原 2 项禁用清单与 `developerTools` 备选已被 V6.5 Slice 1 21+ 项 Layer 0 净化完整吸收 | 移至 `notes/archived/simplification/`，插 `Archived: 2026-12-07`，封存并更新 6 处入链 |
| `notes/implemented/bug-fix/2026-11-13-followup-bug-sweep.md` | `packages/company-pack/src/host/fs/safe-file.ts` | **archive** | 6 项互不相关的 BUG-104..113 回归横扫（与已归档的 C1–C7 `2026-11-13-deep-surface-bug-sweep.md` 同类）；S1 旧任务板已在 V6.5/0.2.2 替换，S2–S6 已有 spec 钉死 | 移至 `notes/archived/bug-fix/`，插 `Archived: 2026-12-07`，封存并更新 1 处入链 |
| `notes/implemented/bug-fix/2026-11-23-e2e-round6-one-boundary-object.md` | `packages/company-pack/src/lib/presence/attention.ts` | **archive** | 第六轮 BUG-325..332 批修收口（零 `docs/` 与零活跃 `notes/` 入链）；边界对象已由 `attention.spec.ts` 与 `client-ui.md` 承接 | 移至 `notes/archived/bug-fix/`，插 `Archived: 2026-12-07`，封存并更新 `tests/README.md` 入链 |
| 其余 63 篇 `notes:drift` 活跃 Note（1–6 天滞后） | 各核心合同 / `src/` / `presets/` | **keep** | 滞后源于 2026-12-06 DSH 0.2.2 升级波及既有代码与文档；其备选方案、所有权边界或安全护栏仍为现行合同直接依赖（守「硬留活红线」） | 保留在活跃树，待后续大版本或机制改口时再复诊 |

## 待用户点头

- 无（本轮不执行整篇删除，仅按 `notes-consistency-audit` 规程归档 3 篇已吸收/多卡横扫 Note 并封存）。

## 已执行 / 残余

- 已执行：3 篇 `git mv` 归档 + `Archived: 2026-12-07` + `node tools/repo/notes-seal.mjs --write` 封存（`implemented 142 → 139`，`archived 253 → 256`）+ 同步退役零消费者的 `tools/archive/harvest-probe.mjs`（2026-09-25 一次性不复用探针）；`pnpm notes:audit --strict` 硬项 0；`pnpm verify` 全绿。
- 残余：`tools/archive/candidate-scan-eval.mjs` 依活跃决定 [surface-ownership-cleanup Note](../../../../notes/implemented/process/2026-11-17-surface-ownership-cleanup.md) 保留为「恢复语料时可复跑」的已耗仪器。
