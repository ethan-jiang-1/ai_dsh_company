# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（[章程](../README.md)「缺陷的通道」）。一文件一张 `BUG-<NNN+>-<slug>.md`（满 1000 自动升 4 位，`001–999` 保持 3 位），新卡与索引同次新增。多卡先聚类写批次计划再修；修复流程 = [bug-fix.md](../methods/bug-fix.md)。

**下一个缺陷号**：Next BUG ID = 1133；已分配 BUG-001..716、BUG-754..1132（717–753 历史预留）。本目录、[已修](../_archive/fixed_bugs/README.md)、[待修](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) 一起算，`backlog-liveness` 自动校对水位。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，挂起到 [suspended_bugs](../_archive/suspended_bugs/README.md)；改 `status` 为 `已修`/`待修`，补 `留痕：` 与 `## 修复证据`（缺一即 `fix-evidence` 红），修相对链接并更新两边清单。

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-1083](BUG-1083-host-observability-redact-gaps-and-recent-nan.md) | P1 | 调查中 | host-observability.ts redactLogText 漏脱敏… |
| [BUG-1123](BUG-1123-s4-backup-restore-rejects-every-real-backup-symlink.md) | P0 | 调查中 | backup-local.sh + restore-local.sh 100%… |
| [BUG-1124](BUG-1124-session-store-key-drifts-from-vendor-project-key.md) | P0 | 调查中 | sessionStoreKey() 与 vendor/dsh projectK… |
| [BUG-1125](BUG-1125-restore-local-empties-volumes-before-rollback-trap.md) | P1 | 调查中 | restore-local.sh 在注册 ERR 回滚 trap 前清空活卷且… |
| [BUG-1126](BUG-1126-team-launcher-owns-base-lsof-pid-reuse-kill.md) | P1 | 调查中 | tools/dev/team.ts launcherOwnsBase 回退 l… |
| [BUG-1127](BUG-1127-team-stop-registers-close-after-await-hub-close.md) | P1 | 调查中 | tools/dev/team.ts stop() 在 await hubSer… |
| [BUG-1129](BUG-1129-team-and-node-entry-env-token-export-stale-left.md) | P1 | 调查中 | team.ts writeTokenEnvFile 与 node-entry.… |
| [BUG-1130](BUG-1130-redact-diag-text-leaks-env-and-json-tokens.md) | P1 | 调查中 | redactDiagText 与 dev-tab-diag/client.js… |
| [BUG-1131](BUG-1131-feedback-trace-export-misses-pem-basic-cookie.md) | P1 | 调查中 | feedback-trace.ts 导出 fail-closed 门漏检 PE… |
| [BUG-1132](BUG-1132-converge-rewrite-refs-skips-nested-notes-implemented.md) | P1 | 调查中 | tools/repo/converge.ts rewriteRefs 非递归扫… |

> 第七轮（2026-12-23，RE-51/RE-31 只报不修，70 张 `BUG-1063..1132`：12 P0 + 58 P1）：见 [bug-hunt-round7](../research/bug-hunt-round7/README.md) 与 [计划与聚类](../research/bug-hunt-round7/2026-12-23-round7-bug-hunt-plan.md)。
> 第六轮（2026-12-23，64/64 已修归档）：见 [bug-hunt-round6](../research/bug-hunt-round6/README.md)；历史见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md) / [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md) / `pnpm backlog:history -- BUG-NNN+`。

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序；活跃状态 = `调查中` / `修复就绪` / `修复已落地` / `等人拍板`，出口 = `已修` / `待修`；严重级 = `P0` / `P1` / `P2`。模板节：`## 症状` / `## 运行面` / `## 复现`（围栏或行内命令）/ `## 根因与证据` / `## 失败类与同类排查` / `## 修复方案与范围` / `## 已修判定` / `## 修复证据`（已修必填：改动面 / 红 / 绿 / 提交）。

## 修复批次模板

| 组 | 卡 | 共同根因 | 修法 | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… | … | … | 1 | commit … |
