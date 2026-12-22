# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（[章程](../README.md)「缺陷的通道」）。一文件一张 `BUG-<NNN+>-<slug>.md`（满 1000 自动升 4 位，`001–999` 保持 3 位），新卡与索引同次新增。多卡先聚类写批次计划再修；修复流程 = [bug-fix.md](../methods/bug-fix.md)。

**下一个缺陷号**：Next BUG ID = 1063；已分配 BUG-001..716、BUG-754..1062（717–753 历史预留）。本目录、[已修](../_archive/fixed_bugs/README.md)、[待修](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) 一起算，`backlog-liveness` 自动校对水位。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，挂起到 [suspended_bugs](../_archive/suspended_bugs/README.md)；改 `status` 为 `已修`/`待修`，补 `留痕：` 与 `## 修复证据`（缺一即 `fix-evidence` 红），修相对链接并更新两边清单。

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-999](BUG-999-workspace-fence-lastindexof-signoffs-bypass.md) | P0 | 调查中 | BUG-997 回归：`lastIndexOf` 被嵌套 `deliverables/` 诱饵绕过 `signoffs/` 保护 |
| [BUG-1000](BUG-1000-writer-lease-takeover-toctou-dual-writers.md) | P0 | 调查中 | writer lease 接管 TOCTOU/0 字节竞态：双写者可共存 30s |
| [BUG-1001](BUG-1001-bound-inbox-evicts-pending-owner-answers.md) | P0 | 调查中 | BUG-975 不完整：1MB 时其他写入仍永久丢弃未投递 `pendingOwnerAnswers` |
| [BUG-1002](BUG-1002-tracked-secrets-misses-backticks-fallbacks-yaml-pgp.md) | P0 | 调查中 | 主秘密扫描门禁漏检反引号、`env.x ||`、三元、YAML 块注释与 PGP 私钥 |
| [BUG-1003](BUG-1003-pulse-concurrent-bg-workflows-dropped-on-turn-end.md) | P1 | 调查中 | BUG-981 回归：`run-start` 无 `callId`，多工作流 `turn/end` 全被清 |
| [BUG-1004](BUG-1004-signoff-roundtrip-line0-markers-and-parens.md) | P1 | 调查中 | signoff 首行 `[stance]/[line]/[detail]` 伪造立场，不平衡括号截断 `detail` |
| [BUG-1005](BUG-1005-request-signoff-model-controlled-request-id.md) | P1 | 调查中 | 模型可在 `args.detail` 走私 `[signoff-request: <id>]` 误关他人审批 |
| [BUG-1006](BUG-1006-request-signoff-returns-allowed-on-write-error.md) | P1 | 调查中 | 签字记录写盘失败仍返回 `allowed-once` 且不关 Hub 请求 |
| [BUG-1007](BUG-1007-cultivation-read-session-context-self-attested-parent.md) | P1 | 调查中 | BUG-949 不完整：`readSessionContext` 未校验真实调用会话 ID |
| [BUG-1008](BUG-1008-compliance-guards-vp-eng-dot-and-slash-bypass.md) | P1 | 调查中 | BUG-978 漏网：`vp-eng.lead` / `ceo/helper` / `cfo(1)` 绕过防冒充 |
| [BUG-1009](BUG-1009-compliance-guards-match-deliverable-indexof.md) | P1 | 调查中 | BUG-997 同类：`matchNormalizedDeliverable` 仍用 `indexOf` 绕过 `final.md` 锁 |
| [BUG-1010](BUG-1010-compliance-guards-ceo-child-effective-role-fallback.md) | P1 | 调查中 | 非角色名 `ceo` 子会话回退 `effectiveRole='ceo'` 绕过 `final.md` 锁 |
| [BUG-1011](BUG-1011-motion-address-unvalidated-session-id-and-trim.md) | P1 | 调查中 | BUG-987 不完整：解码后 `sessionId` 未校验、`slug` 放行 `%20..%20` |
| [BUG-1012](BUG-1012-cultivation-board-run-clears-new-scope-lock.md) | P1 | 调查中 | BUG-959 不完整：`run()` 在 `finally` 误删新作用域 `inFlight` 锁 |
| [BUG-1013](BUG-1013-cultivation-feedback-reachable-true-without-stream.md) | P1 | 调查中 | BUG-962 不完整：`followEvents` 为空时反馈卡永久显示可达加载中 |
| [BUG-1014](BUG-1014-hub-store-seq-watermark-poisons-fresh-db.md) | P1 | 调查中 | 旧 `.seq-watermark.json` 污染新 DB，致第 2 次重启误轮换 `instanceId` |
| [BUG-1015](BUG-1015-hub-duty-stale-inflight-on-epoch-change.md) | P1 | 调查中 | Hub epoch 变更后旧 `inFlightConsults` 导致新请求静默丢弃与串写 |
| [BUG-1016](BUG-1016-notice-router-wakes-agent-before-watermark-commit.md) | P1 | 调查中 | 先 `agent.followup` 后写收件箱水位，写盘失败致重复唤醒循环 |
| [BUG-1017](BUG-1017-no-progress-gate-canonical-json-throw-and-collision.md) | P1 | 调查中 | `canonicalJson` 遇 `BigInt`/循环崩溃，多种对象碰撞误杀健康会话 |
| [BUG-1018](BUG-1018-pulse-drops-standalone-catalog-and-turn-end-id.md) | P1 | 调查中 | 后台工作流活跃时漏记独立子会话，`turn/end` 未查 `childSessionId` |
| [BUG-1019](BUG-1019-cultivation-uncaught-inbox-throw-after-commit.md) | P1 | 调查中 | 技能/记录/Hub 通知已提交后 `updateCollaborationInbox` 裸抛崩溃 |
| [BUG-1020](BUG-1020-subagent-retry-orphans-child-on-start-abort.md) | P1 | 调查中 | `startActivation` 竞态 abort 泄漏孤儿 child 持续烧 token |
| [BUG-1021](BUG-1021-workflow-runs-callid-fallback-and-terminal-enum.md) | P1 | 调查中 | 显式 `callId` 未命中串用 `eligible[0]`，非枚举 `run-end` 误报 `lost` |
| [BUG-1022](BUG-1022-workspace-doors-cold-hydrate-resurrection.md) | P1 | 调查中 | 冷水合 TOCTOU 复活已删会话并把 `running:true` 覆写成 `false` |
| [BUG-1023](BUG-1023-safe-file-resolve-mutable-ignores-alias-and-case.md) | P1 | 调查中 | `isInside` 为真而 `writeTextInside`/`removeTextInside` 别名路径静默失败 |
| [BUG-1024](BUG-1024-safe-file-list-plain-text-accepts-symlink-dir.md) | P1 | 调查中 | `listPlainTextFilesInside` 允许枚举盘内软链目录 |
| [BUG-1025](BUG-1025-bundle-manifest-rename-before-write-no-rollback.md) | P1 | 调查中 | manifest 升级先 `rename` 后写，失败即丢失权威 `bundle.json` |
| [BUG-1026](BUG-1026-bundle-manifest-append-upgrade-log-bypasses-gate.md) | P1 | 调查中 | `appendUpgradeLog` 在冻结/v99/损坏盘上仍建 `logs/` 并写入 |
| [BUG-1027](BUG-1027-runtime-guard-saves-unvalidated-workspace.md) | P1 | 调查中 | 未校验/损坏/v99 工作区先被写入默认 `settings.json` 污染后续启动 |
| [BUG-1028](BUG-1028-bootstrap-mkdir-before-gate-and-windows-symlink.md) | P1 | 调查中 | `applyBootstrap` 写闸前建目录、Win 跳软链检查、`replace` 缺复检 |
| [BUG-1029](BUG-1029-governance-export-child-symlink-escape.md) | P1 | 调查中 | `exports/methods` 与 `exports/ledger.json` 软链逃逸并跨次保留 |
| [BUG-1030](BUG-1030-catalog-regenerate-bypasses-write-gates.md) | P1 | 调查中 | `regenerateCatalog` 在冻结/v99/损坏盘上仍执行备份拷贝或重命名 |
| [BUG-1031](BUG-1031-catalog-state-accepts-arbitrary-presented-file.md) | P1 | 调查中 | `readCatalogState` 与 `catalog.ts` 分裂：任意盘内文件可伪造 `presented:true` |
| [BUG-1032](BUG-1032-presented-ledger-proto-and-domain-handle-cache.md) | P1 | 调查中 | `__proto__` `dirVeto` 静默丢失；`auditRelPath` 用 `indexOf`；dispose 后缓存死 handle |
| [BUG-1033](BUG-1033-shared-doc-owner-prototype-lookup.md) | P1 | 调查中 | `sharedDocOwner('.../drafts/constructor')` 返回 `Function Object()` |
| [BUG-1034](BUG-1034-normalize-seat-role-id-prototype-function.md) | P1 | 调查中 | `normalizeSeatRoleId('constructor')` 返回 `Function`，崩溃委派树等 |
| [BUG-1035](BUG-1035-validate-delivery-rules-prototype-crash.md) | P1 | 调查中 | `documents.constructor` 致 `for..of Object` 抛 `TypeError` |
| [BUG-1036](BUG-1036-team-with-event-tasks-status-order-nan.md) | P1 | 调查中 | `status: 'toString'` 命中函数变 `NaN`，覆盖 `completed` 且 `revisionGap:false` |
| [BUG-1037](BUG-1037-deliverables-catalog-proto-quotes-and-date.md) | P1 | 调查中 | `meta.md` 原型键混淆、不走 `yamlScalar` 且放行非法日历日期 |
| [BUG-1038](BUG-1038-charter-and-pending-sources-proto-and-fence.md) | P1 | 调查中 | `toString:` 污染章程 Map 并拒合法身份；自写 fence 剥离分裂 |
| [BUG-1039](BUG-1039-delegation-tree-eager-filter-duplicate-nodes.md) | P1 | 调查中 | 委派树提前 `.filter` 导致同一子会话同时挂在 depth 1 与 depth 2 |
| [BUG-1040](BUG-1040-shared-text-firsttext-null-and-clip-surrogate.md) | P1 | 调查中 | `firstText([null])` 崩溃；`clip` 劈裂 emoji 代理对与负 `max` 尾切 |
| [BUG-1041](BUG-1041-yaml-scalar-no-unescape-and-comment-drift.md) | P1 | 调查中 | `yamlScalarOrProblem` 保留 `''`/`\"`, 漏 `\t#` 与行首 `#` |
| [BUG-1042](BUG-1042-prd-req-frontmatter-three-way-divergence.md) | P1 | 调查中 | `#### REQ-001` 与 frontmatter 空行在三检查器间结果矛盾 |
| [BUG-1043](BUG-1043-retry-policy-nan-and-duty-global-negation.md) | P1 | 调查中 | `subagentRetryDecision(NaN)` 放行重试；前句“无需本人”吞掉后句“需要本人” |
| [BUG-1044](BUG-1044-motion-check-injection-and-catalog-traversal.md) | P1 | 调查中 | 卷宗检查命令可注入 `--flag`/控制字符；`parseCatalog` 放行 `..`/绝对路径 |
| [BUG-1045](BUG-1045-attention-tab-reconnect-false-truncation.md) | P1 | 调查中 | `history` 快照替换 `events` 却累加 `eventsSeen`，重连永久误报截断 |
| [BUG-1046](BUG-1046-attention-source-cross-workspace-bleed.md) | P1 | 调查中 | 切盘（`excludedSig` 不变）或他盘 `cwd` 迟到时角标泄漏旧盘条目 |
| [BUG-1047](BUG-1047-company-hq-bucket-actions-drop-rejections.md) | P1 | 调查中 | HQ 5 个治理动作吞掉 RPC 拒绝，零 UI 反馈且抛未处理 Promise |
| [BUG-1048](BUG-1048-hq-workshop-ref-leak-and-toast-undo-stuck.md) | P1 | 调查中 | 工坊错误路径泄漏会话引用；一句话立规矩撤销失败永久锁死 |
| [BUG-1049](BUG-1049-client-projection-clobber-and-subagent-lineage.md) | P1 | 调查中 | HQ/快捷动作复现 `BUG-898` 覆盖；两函数违 `BUG-621` 漏认子会话 |
| [BUG-1050](BUG-1050-client-ui-five-prototype-chain-misses.md) | P1 | 调查中 | 5 处 UI 组件漏用 `Object.hasOwn`，LLM/wire 字符串可崩溃 `t()` |
| [BUG-1051](BUG-1051-client-host-command-control-char-injection.md) | P1 | 调查中 | `wiki` 与远程请签 `line`/`summary` 放行控制字符穿透命令与 notice |
| [BUG-1052](BUG-1052-strategy-panel-skip-blur-ref-stuck.md) | P1 | 调查中 | 按下清除/重置后拖出取消，`skipBlurRef` 卡死静默丢弃下次 wiki 保存 |
| [BUG-1053](BUG-1053-tracked-token-utf16-and-unguarded-read.md) | P1 | 调查中 | `runTokenUrls` 漏检 UTF-16 token URL；`runSecretAssignments` 无 `try/catch` |
| [BUG-1054](BUG-1054-src-layering-dotdot-regex-backtick-bypass.md) | P1 | 调查中 | `../../client/` 绕过跨域与成环；正则 `/*` 吞后文；漏反引号与 `.mts/.js` |
| [BUG-1055](BUG-1055-fix-evidence-sh-flags-help-surface-opened.md) | P1 | 调查中 | BUG-995 不完整：`sh -ec`、`pnpm test --help`、越面 `vitest` 与缺 `opened` 绕过 |
| [BUG-1056](BUG-1056-preset-required-config-nested-object-truncation.md) | P1 | 调查中 | 非平衡正则截断嵌套 `z.object`，漏查后续必填字段 |
| [BUG-1057](BUG-1057-g-b1-artifact-userinfo-ipv6-512k-bypass.md) | P1 | 调查中 | `https://trusted.com@evil.com` 骗过白名单；漏 IPv6 与 >512KB 尾部 |
| [BUG-1058](BUG-1058-g-b2-preexec-write-boundary-regex-bypass.md) | P1 | 调查中 | `> '/etc/cron.d/pwn'`、`tee -a`、`../`、`node --eval=` 均判 `ALLOW` |
| [BUG-1059](BUG-1059-ci-security-istext-and-gb3-trace-fail-open.md) | P1 | 调查中 | 首字节 `\x00` 或 UTF-16 跳过整文件扫描；`g-b3-trace` 放行 `null`/`42`/`[]` |
| [BUG-1060](BUG-1060-rotate-seats-export-parser-and-lock-toctou.md) | P1 | 调查中 | 轮换残留旧 `export` token 且未拒换行；凭据锁存在 TOCTOU 竞态 |
| [BUG-1061](BUG-1061-team-migration-symlink-and-tool-audit-drift.md) | P1 | 调查中 | 迁移漏查嵌套软链/悬空计 `copied`；审计双计多代日志且漏 `group:true` |
| [BUG-1062](BUG-1062-zstd-maxbuffer-boundary-stale-flag-vendor-pin.md) | P1 | 调查中 | `zstd` 边界抛错；`staleFlagProblem` fail-open；`.gitmodules` 重复仅查首段 |

> 第六轮（2026-12-23，RE-51/RE-31 驱动只报不修）新立 64 张 BUG-999..1062（4 P0 + 60 P1）：见 [bug-hunt-round6](../research/bug-hunt-round6/README.md) 与 [修复计划](../research/bug-hunt-round6/2026-12-23-round6-fix-plan.md)。
> 已修与撤回见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md)，挂起见 [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md)，历史见 `pnpm backlog:history -- BUG-NNN+`。

## 第六轮修复交接（待授权，2026-12-23）

| 序 | 组 | 卡 | 留痕 | 状态 |
|---:|---|---|---|---|
| 1 | B1 秘密/分层/证据/配置门禁 | 1002(P0),1053..1056 | Note | 待授权 |
| 2 | B2 安全/发布门禁 | 1057..1059,1062 | Note | 待授权 |
| 3 | B3 围栏与 FS 原语 | 999(P0),1009,1023,1024,1029 | Note | 待授权 |
| 4 | B4 Lease 与跨进程锁 | 1000(P0),1060 | Note | 待授权 |
| 5 | B5 收件箱/水位/路由 | 1001(P0),1014..1016 | Note | 待授权 |
| 6 | B6 审批与授权绑定 | 1004..1007 | commit | 待授权 |
| 7 | B7 委派/Workflow/培养 | 1003,1008,1010,1017..1022 | Note | 待授权 |
| 8 | B8 Run-Bundle/写闸 | 1025..1028,1030,1031 | commit | 待授权 |
| 9 | B9 原型链收口 | 1032..1038,1050 | commit | 待授权 |
| 10 | B10 Lib 解析/边界 | 1039..1043 | commit | 待授权 |
| 11 | B11 Client 安全/地址 | 1011..1013,1044,1051 | commit | 待授权 |
| 12 | B12 Client 状态/迁移 | 1045..1049,1052,1061 | commit | 待授权 |

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序；活跃状态 = `调查中` / `修复就绪` / `修复已落地` / `等人拍板`，出口 = `已修` / `待修`；严重级 = `P0` / `P1` / `P2`。模板节：`## 症状` / `## 运行面` / `## 复现`（围栏或行内命令）/ `## 根因与证据` / `## 失败类与同类排查` / `## 修复方案与范围` / `## 已修判定` / `## 修复证据`（已修必填：改动面 / 红 / 绿 / 提交）。

## 修复批次模板

| 组 | 卡 | 共同根因 | 修法 | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… | … | … | 1 | commit … |
