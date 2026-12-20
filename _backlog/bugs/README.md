# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN>-<slug>.md`，新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 832；已分配 BUG-001..716、BUG-754..831（717–753 历史预留、尚未建卡）。本目录、[已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) `watermark.maxPrunedBugId` 一起算，取最大号加一（单调不复用已剪枝旧号）；编号在本文件维护并由 `backlog-liveness` 自动校对水位，Agent 直接读本行即可，无需打开 `ledger.json`。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-797](BUG-797-playwright-mcp-core-tools-bypass-fence.md) | P0 | 调查中 | Playwright MCP core 工具绕过围栏与写权限 |
| [BUG-798](BUG-798-tool-schedule-cross-workspace-role-shell-escape.md) | P0 | 调查中 | `tool-schedule` 无鉴权致跨区注入与 shell 逃逸 |
| [BUG-799](BUG-799-host-owned-authority-files-writable-by-models.md) | P0 | 调查中 | 5 个 host 权威 JSON 文件可被模型直写 |
| [BUG-800](BUG-800-records-archive-symlink-revoke-journal-skill-injection.md) | P0 | 调查中 | `records-archive` 软链+换行注入覆写外部 SKILL.md |
| [BUG-801](BUG-801-prd-gate-archive-bypass-and-dirslugs-live-stamp.md) | P0 | 调查中 | `prd-gate` 漏 archive 且 `dirSlugs` 误标活交付物 |
| [BUG-802](BUG-802-mkdir-directory-squatting-bypasses-mrd-and-host-locks.md) | P0 | 调查中 | `mkdir -p` 目录占位绕过 MRD 门禁与 host 锁 |
| [BUG-803](BUG-803-company-root-symlink-bypasses-safe-file-exfiltrates-hub-token.md) | P0 | 调查中 | `.dsh-company` 根软链致启动外泄 Hub token |
| [BUG-804](BUG-804-hub-post-notice-dedupkey-cross-seat-leak-and-suppression.md) | P0 | 调查中 | Hub `dedupKey` 跨席位泄密、压制与空串碰撞 |
| [BUG-805](BUG-805-hub-inflight-longpoll-slow-write-bypass-seat-epoch-revocation.md) | P0 | 调查中 | 在途长轮询与慢写绕过 `seatEpoch` 吊销 |
| [BUG-806](BUG-806-hub-entry-restart-skips-token-rotation-breaks-revocation-sop.md) | P0 | 调查中 | `hub-entry` 跳过轮换致节点 401 且旧凭据有效 |
| [BUG-807](BUG-807-notice-router-cross-seat-signoff-forgery-and-unsolicited-wake.md) | P0 | 调查中 | 通知缺 `fromSeat` 校验致伪造签核与无端唤醒 |
| [BUG-808](BUG-808-duty-session-ui-resume-drops-consult-only-tool-guard.md) | P0 | 调查中 | Web UI 恢复 `duty-*` 丢失值班工具白名单 |
| [BUG-809](BUG-809-data-blocked-runtime-still-starts-hub-duty-and-docs-bridge.md) | P0 | 调查中 | `dataBlocked` 下仍启 duty worker 与 docs bridge |
| [BUG-810](BUG-810-notice-replay-cascade-after-2000-seen-window-on-restart.md) | P0 | 调查中 | 超 2000 条通知后重启引发全量雪崩重放 |
| [BUG-811](BUG-811-hub-docs-unconditional-pull-overwrites-edits-and-tombstone-blackhole.md) | P0 | 调查中 | `hub-docs` pull 竞态覆盖且 tombstone 吞重建 |
| [BUG-812](BUG-812-duty-session-hijacks-primary-session-and-collapses-multinode-ui.md) | P0 | 调查中 | `duty-*` 劫持主会话并崩溃多节点 HQ |
| [BUG-813](BUG-813-four-executive-presets-omit-worker-agent-preset-bypass-tool-diet.md) | P0 | 调查中 | 4 高管 preset 漏 `agentPreset: worker` 绕裁剪 |
| [BUG-814](BUG-814-caddy-tls-omits-secure-cookie-rewrite-and-hsts.md) | P0 | 调查中 | Caddy 缺 `Set-Cookie` `; Secure` 与 HSTS |
| [BUG-815](BUG-815-dockerfile-never-builds-vendor-dsh-artifacts-clean-clone-fails.md) | P0 | 调查中 | `Dockerfile` 未构建 `vendor/dsh`，干净构建必败 |
| [BUG-816](BUG-816-tracked-secrets-gate-blind-to-real-repo-credentials.md) | P0 | 调查中 | 密钥门禁对仓内真实凭据名与非 `content/` 失明 |
| [BUG-817](BUG-817-signoff-tool-ignores-cwd-allows-subagent-overwrite-and-8turn-stale-id.md) | P1 | 调查中 | `request_signoff` 漏 `cwd`/允子代覆写/扫 8 轮 |
| [BUG-818](BUG-818-hub-docs-put-response-envelope-unwrapped-breaks-every-push.md) | P1 | 调查中 | `hub-docs` 未解包 `PUT /docs` 信封致必报错 |
| [BUG-819](BUG-819-update-collaboration-inbox-overwrites-corrupt-v2-defeats-bug793.md) | P1 | 调查中 | `updateCollaborationInbox` 覆写损坏收件箱 |
| [BUG-820](BUG-820-hub-duty-deadlocks-on-transient-claim-result-recover-and-drops-throwing-notice.md) | P1 | 调查中 | `hub-duty` 无重试/死租约卡死且吞抛错通知 |
| [BUG-821](BUG-821-live-hub-duty-blind-after-db-reset-and-outbox-split-brain-4xx-loop.md) | P1 | 调查中 | 换库后 worker 失明与 outbox 脑裂/4xx 循环 |
| [BUG-822](BUG-822-inbox-bound-cross-bucket-eviction-and-pending-answer-wakeup-loop.md) | P1 | 调查中 | 收件箱跨桶连坐裁切与 3s 唤醒死循环 |
| [BUG-823](BUG-823-duty-private-owner-turns-leak-and-cross-turn-question-misattribution.md) | P1 | 调查中 | 值班会话私人轮次外泄与跨轮次问题串单 |
| [BUG-824](BUG-824-consult-http-destroys-socket-before-413-and-leaks-on-abort.md) | P1 | 调查中 | `consult-http` 丢 413 且断连挂死泄内存 |
| [BUG-825](BUG-825-vp-eng-named-spawns-unguarded-and-tool-diet-misses-agent-tool-registry.md) | P1 | 调查中 | `vp-eng` 具名派生绕校验且 `tool-diet` 漏藏工具 |
| [BUG-826](BUG-826-host-root-anchor-and-write-gate-bypasses.md) | P1 | 调查中 | 宿主根锚点倒置与多处停写闸绕过 |
| [BUG-827](BUG-827-export-governance-follows-exports-symlink-materializes-outside-files.md) | P1 | 调查中 | `exportGovernance` 沿软链拷入外部文件 |
| [BUG-828](BUG-828-client-drops-duty-escalations-bleeds-viewer-seats-and-hq-abort-race.md) | P1 | 调查中 | 客户端漏 `duty-*` 提问/串席位/HQ 竞态与重入 |
| [BUG-829](BUG-829-client-signoff-delimiter-injection-subagent-defer-misroute-and-archived-body-loss.md) | P1 | 调查中 | 客户端注入/子代错投/归档截断/默认 preset 竞态 |
| [BUG-830](BUG-830-deploy-restore-data-loss-backup-perms-and-dev-team-restart-crash.md) | P1 | 调查中 | 恢复丢 13 卷/备份权限过宽/`team --restart` 崩 |
| [BUG-831](BUG-831-preset-required-config-and-pre-push-surface-blindspots.md) | P1 | 调查中 | `preset-required-config` 与 `pre-push` 盲区 |

### 修复交接（2026-12-20 A–E 批次）

| 组 | 卡 | 共同根因 | 修法 | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-797..803, 809, 825..827 | 物理驻留/根锚点/写闸多头实现；围栏与 `tool-diet` 漏新面 | 逐段 `lstat`+最外层根锚点+写闸+`RUN_BUNDLE_PATHS`+围栏/MCP/`schedule_*`/具名派生/`prd-gate` | 1 | 待提交 |
| B | BUG-804, 805, 807, 808, 810, 811, 817..824 | Hub 鉴权/纪元/租约/outbox/值班守卫与 `hub-docs` 边界缺口 | `dedupKey` 绑定/长轮询复核/`lease_until`/顶层 `hubInstanceId`/fail-closed/Host 值班守卫/`payload.doc` | 2 | 待提交 |
| C | BUG-812, 828, 829 | 客户端 `duty-*` 投影反向、异步竞态与参数拼接 | `isDutySessionId` 统一分流/`viewerSeatsStore` reset/ref 锁/分隔符校验/`leadOf`/归档 `path` | 3 | 待提交 |
| D | BUG-813, 816, 831 | 4 高管漏 `agentPreset: worker`；门禁正则与 `pre-push` 盲区 | 补 `worker`/`tracked-secrets` 扩面/`js-yaml` 配置门禁/`asset-lanes` 补 `typecheck` 与 spec | 4 | 待提交 |
| E | BUG-806, 814, 815, 830 | 容器依赖暖机产物、TLS 缺 `Secure`/HSTS、轮换与备份非原子 | `Dockerfile`+`.dockerignore`/`Caddyfile`/轮换递增 `seatEpoch`/原子恢复备份/`team.ts` 存活检查 | 5 | 待提交 |

> 本页仅登记活跃缺陷卡、单调编号水位与建卡模板（受 `doc-budget` 活跃索引上限约束）；已修与撤回缺陷清单见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md)，挂起缺陷见 [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md)，历史批次记录与已剪枝 L2 原文按需运行 `pnpm backlog:history -- BUG-NNN`。

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序。活跃状态 = `调查中`（原 `活跃`，2026-10-12 改名——与「活跃清单」撞词）/ `修复就绪` / `修复已落地` / `等人拍板`，出口值 `已修`/`待修`；翻转法与修复授权边界唯一家 = 章程「双轨状态生命周期」「缺陷的通道」。严重级为 `P0` 阻断 / `P1` 重要 / `P2` 次要——哪个级别走哪条通道见章程（severity 的消费者）。迁档时仅改 `status`，其余字段保留，状态行补 `审查：agent｜用户｜跳过 — 理由`。

```markdown
---
status: 调查中
severity: P1
opened: YYYY-MM-DD
---

# BUG-<NNN>：<一句话标题>

> 严重级别：P1（重要）｜发现：YYYY-MM-DD｜状态：调查中
>
> **留痕**：（归档时写三选一：`Note <notes/ 下真实路径>` ｜ `commit <sha>` ｜ `none — 理由`；判据 = 章程「缺陷的通道」的材料性）

## 症状
可观察的偏差、触发条件与影响面（host / client / preset / content / composition / tooling / release / vendor / environment）。

## 运行面
本缺陷落在哪个 DSH 面；这决定复现命令与证据档。面不明 = 还没到 `修复就绪`。

## 复现
最小、确定、可复跑的一条命令（**放进围栏或行内 code**；裸行不算）；修复前必须真红。贴命令与关键输出（脱敏）。

## 根因与证据
假设（可多条）→ 确认证据（会话日志 / `--dump-config` / bundle / git 历史 / 对照实验 / 真挂载）。未确认的假设留在卡上，不写成事实；翻 `修复就绪` 前必须已确认。

## 失败类与同类排查
本缺陷代表哪类失败（见 [failure classes](../../tests/failure-classes.md)）；同类调用点/载体扫了什么、结论是什么；不扫写理由。

## 修复方案与范围
根因修法（不是症状补丁）、改动面、明确不改的面、vendor 边界、材料性判断与留痕建议。

## 已修判定
修成什么算修好；可点名验证搭载的工作（其验证随那次运行给出真实答案才动）。翻转到 `修复就绪` 前必须写好——该翻转即门票且授权（限 P1/P2 修复型；排除项见[章程](../README.md)「缺陷的通道」，此处不列）。`修复就绪`/`修复已落地` 缺这一节 = `pnpm verify` 红（门禁查形状，不查判据写得对不对）。

## 修复证据
（`status: 已修` 且 `opened` ≥ 2026-11-14 必填；缺一即 `pnpm verify` 红——判据唯一家 = [章程](../README.md)「缺陷的通道」）

- 改动面：`path/to/changed`（存在，或在证据提交里被删除/重命名；不落在 `_backlog/`、`notes/`、`vendor/`）
- 红：还原什么 → 哪条断言红（实跑过的命令与结果；命令须可解析且非空操作：pnpm 脚本在 package.json、npx bin 在本地、路径存在；`sh -c`/`git` 不算）
- 绿：接回什么 → 哪条断言绿（同一命令）
- 提交：commit <sha>（红→绿所在提交；门禁对账：该提交必须真改到改动面）
```

`2026-11-15` 前的卡沿用旧节名（`根因（假设）` / `暴露的失败类` / `修复关联`），不追改；新卡按本模板。旧卡若要从 `调查中` 翻 `修复就绪`，先按新节名补齐——旧节名只在归档历史里保留。

## 修复批次模板（多卡同轮）

批次 = 本轮选择一起修的子集，不是所有活跃卡。先写这张表，再逐卡修；修复进行中可在本页「活跃清单」下暂记本轮交接，全批结案迁入归档池后随卡移出本页（不长期累积历史流水），本表只是模板，卡仍是每 bug 的合同。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… / BUG-… | … | … | 1 | 同一命令 / commit … |

一个组一个根因；一张卡只进一个组；组内一提交可服务多卡，但每卡的 `## 已修判定` 与 `## 修复证据` 必须各自成立。**一个共享机制决定一篇批次 Note（多机制可伞 Note 分节）；独立机械修复用 commit。**
