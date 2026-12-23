# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（[章程](../README.md)「缺陷的通道」）。一文件一张 `BUG-<NNN+>-<slug>.md`（满 1000 自动升 4 位，`001–999` 保持 3 位），新卡与索引同次新增。多卡先聚类写批次计划再修；修复流程 = [bug-fix.md](../methods/bug-fix.md)。

**下一个缺陷号**：Next BUG ID = 1133；已分配 BUG-001..716、BUG-754..1132（717–753 历史预留）。本目录、[已修](../_archive/fixed_bugs/README.md)、[待修](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) 一起算，`backlog-liveness` 自动校对水位。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，挂起到 [suspended_bugs](../_archive/suspended_bugs/README.md)；改 `status` 为 `已修`/`待修`，补 `留痕：` 与 `## 修复证据`（缺一即 `fix-evidence` 红），修相对链接并更新两边清单。

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-1063](BUG-1063-bundle-manifest-copyfilesync-symlink-overwrite.md) | P0 | 调查中 | writeBundleManifest 升级备份改用 copyFileSync… |
| [BUG-1064](BUG-1064-compliance-guards-constructor-prototype-bypass.md) | P0 | 调查中 | compliance-guards.ts 原型链查表使名为 construct… |
| [BUG-1065](BUG-1065-presented-ledger-proto-zod-strip-and-merge-drop.md) | P1 | 调查中 | Zod z.record 静默剥离 __proto__ 否决键且 mergeP… |
| [BUG-1066](BUG-1066-prd-check-level4-heading-swallows-sibling-section.md) | P1 | 调查中 | prd-check.ts 放宽 REQ-### 为 #{2,4} 后未同步放宽… |
| [BUG-1067](BUG-1067-pending-sources-drops-frontmatter-status.md) | P1 | 调查中 | pending-sources.ts 迁至 scanDocumentDetai… |
| [BUG-1068](BUG-1068-parse-meta-yaml-scalar-truncates-hash-and-blanks-quoted.md) | P1 | 调查中 | deliverables-catalog.ts parseMeta 改用有损 … |
| [BUG-1069](BUG-1069-duty-needs-owner-text-comma-negation-false-negative.md) | P1 | 调查中 | dutyNeedsOwnerText 仍将同句逗号分隔的「否定 + 需要本人批… |
| [BUG-1070](BUG-1070-cultivation-board-scope-key-aba-race-and-colon-collision.md) | P1 | 调查中 | useCultivationBoard 防连击锁使用可复用字符串 scopeK… |
| [BUG-1071](BUG-1071-tracked-secrets-skips-single-nul-and-odd-utf16be.md) | P1 | 调查中 | tracked-secrets 仍静默跳过含单字节 NUL 的 UTF-8 与… |
| [BUG-1072](BUG-1072-bootstrap-replace-write-before-check-and-symlink-unlink.md) | P1 | 调查中 | bootstrap.ts applyBootstrap replace 模式先… |
| [BUG-1073](BUG-1073-markdown-shape-core-frontmatter-accepts-arbitrary-prose.md) | P1 | 调查中 | markdown-shape-core.ts frontmatterEndOf… |
| [BUG-1074](BUG-1074-yaml-scalar-unescape-corrupts-unicode-hex-nul.md) | P1 | 调查中 | yaml-scalar.ts unescapeQuotedScalar 静默将… |
| [BUG-1075](BUG-1075-text-clip-infinity-returns-empty-string.md) | P1 | 调查中 | shared/text.ts clip(text, Infinity) 回归返… |
| [BUG-1076](BUG-1076-hub-store-leaks-claim-token-on-read-endpoints.md) | P0 | 调查中 | HubStore.messageView 在 GET /messages 与 … |
| [BUG-1077](BUG-1077-rotating-log-symlink-follow-toctou-and-indexof.md) | P0 | 调查中 | rotating-log.ts 跟随叶/父软链追加任意文件、轮转存在 ENOE… |
| [BUG-1078](BUG-1078-hub-docs-blocked-pull-ignored-in-filter-split-brain.md) | P1 | 调查中 | hub-docs.ts needsPullRoots 在 .filter() … |
| [BUG-1079](BUG-1079-hub-docs-get-with-text-drops-deleted-flag.md) | P1 | 调查中 | hub-docs.ts getHubDocWithText 丢弃 doc.de… |
| [BUG-1080](BUG-1080-resolve-physical-path-ignores-dangling-symlink.md) | P1 | 调查中 | resolvePhysicalPath 吞掉悬空软链 ENOENT 回退词法路… |
| [BUG-1081](BUG-1081-consult-http-missing-disconnect-abort-propagation.md) | P1 | 调查中 | consult-http.ts 与 duty-host.ts 未传递请求断开 … |
| [BUG-1082](BUG-1082-duty-shell-no-cancel-dispose-bypass-and-listener-leak.md) | P1 | 调查中 | duty-shell.ts 超时/中止不取消底层 turn 致同线程并发、忽视… |
| [BUG-1083](BUG-1083-host-observability-redact-gaps-and-recent-nan.md) | P1 | 调查中 | host-observability.ts redactLogText 漏脱敏… |
| [BUG-1084](BUG-1084-hub-pulse-sync-skips-envelope-ok-validation.md) | P1 | 调查中 | hub-pulse-sync.ts 未校验 JSON 信封对象与 ok ===… |
| [BUG-1085](BUG-1085-hub-seat-sync-skips-ok-wipes-remote-seats.md) | P1 | 调查中 | hub-seat-sync.ts 未校验 payload.ok === tru… |
| [BUG-1086](BUG-1086-startup-watch-nested-wiki-never-recovers-and-omits-template.md) | P1 | 调查中 | startup-watch.ts 监控多层缺失 wiki 目录时永远失明且 s… |
| [BUG-1087](BUG-1087-hub-server-poll-write-amp-timing-and-url-crash.md) | P1 | 调查中 | hub-server.ts 长轮询每 25ms 执行 SQLite 写事务、s… |
| [BUG-1088](BUG-1088-write-gate-ownerless-lease-block-wiped-by-guard-owner.md) | P0 | 调查中 | lease.ts 无 owner 写闸封锁被 unblockCompanyWr… |
| [BUG-1089](BUG-1089-prd-gate-findindex-ancestor-dsh-company-bypass.md) | P0 | 调查中 | prd-gate.ts 用 findIndex 定位 .dsh-company… |
| [BUG-1090](BUG-1090-duty-draft-write-relative-cwd-split.md) | P1 | 调查中 | dutyDraftWriteProblem 按 dutyWorkspace 而… |
| [BUG-1091](BUG-1091-cultivation-migrate-profile-symlink-and-write-gate-bypass.md) | P1 | 调查中 | migrateLegacyMethodLayers 漏检 <profile> … |
| [BUG-1092](BUG-1092-governance-export-mkdir-before-gate-and-methods-symlink.md) | P1 | 调查中 | governance-export.ts 写闸前创建 .dsh-company… |
| [BUG-1093](BUG-1093-presented-of-unanchored-regex-and-prototype-reads.md) | P1 | 调查中 | presented-ledger.ts presentedOf 使用未锚定正则… |
| [BUG-1094](BUG-1094-company-team-mode-async-inject-overwrites-explicit-false.md) | P1 | 调查中 | company-team-mode.ts 与异步 sessionProject… |
| [BUG-1095](BUG-1095-for-each-agent-reentrant-leak-and-guard-teardown.md) | P1 | 调查中 | for-each-agent.ts 重入 attach 泄漏 fiber 且 … |
| [BUG-1096](BUG-1096-signoff-tool-post-hitl-gate-and-inbox-race.md) | P1 | 调查中 | signoff-tool.ts 等待 HITL 审批后未复检写闸且并发调用互相… |
| [BUG-1097](BUG-1097-verdict-hash-tool-check-unscoped-and-sync-dos.md) | P1 | 调查中 | verdict-hash-tool.ts check 分支漏 VERDICT_… |
| [BUG-1098](BUG-1098-tool-output-sanitizer-proto-key-leak-and-cycle-crash.md) | P1 | 调查中 | tool-output-sanitizer.ts sanitizeJsonVa… |
| [BUG-1099](BUG-1099-workspace-fence-guard-skips-duty-without-preset.md) | P1 | 调查中 | workspace-fence.ts evaluateFenceGuard 在… |
| [BUG-1100](BUG-1100-company-stream-drops-history-hasmore.md) | P1 | 调查中 | company-stream.ts 丢弃 history 帧 hasMore … |
| [BUG-1101](BUG-1101-cultivation-context-picker-cross-workspace-stale-error.md) | P1 | 调查中 | CultivationContextPicker 切盘失败时残留上一工作区成品… |
| [BUG-1102](BUG-1102-cultivation-actions-double-colon-and-arg-smuggling.md) | P1 | 调查中 | cultivation-actions.ts validateContextT… |
| [BUG-1103](BUG-1103-cultivation-compose-picksession-unhandled-rejection-deadlock.md) | P1 | 调查中 | CultivationCompose pickSession 漏 try/ca… |
| [BUG-1104](BUG-1104-picker-store-seat-controller-load-unhandled-rejection.md) | P1 | 调查中 | CuratedPresetSeatController.load 未捕获 re… |
| [BUG-1105](BUG-1105-client-index-identity-viewer-seats-cross-workspace-bleed.md) | P1 | 调查中 | registerSidebarIdentity 切盘在途期间未重置 ident… |
| [BUG-1106](BUG-1106-company-guide-drops-corrupt-catalog-error.md) | P1 | 调查中 | CompanyGuideHub 静默吞掉损坏 deliverables-ind… |
| [BUG-1107](BUG-1107-client-four-cold-prototype-chain-misses.md) | P1 | 调查中 | 客户端 4 处冷路径原型链漏网（context-wiring / roles … |
| [BUG-1108](BUG-1108-client-tasks-and-contextual-actions-null-payload-crash.md) | P1 | 调查中 | TasksAction 与 AssistantCultivateAction … |
| [BUG-1109](BUG-1109-subagent-chat-title-ignores-parent-and-cold-catalog.md) | P1 | 调查中 | subagentChatTitleFromSnapshot 忽略 ?paren… |
| [BUG-1110](BUG-1110-company-identity-unanchored-frontmatter-closing-fence.md) | P1 | 调查中 | parseCompanyIdentity frontmatter 闭合 ---… |
| [BUG-1111](BUG-1111-repo-closed-git-errors-fail-open-four-gates-green.md) | P0 | 调查中 | repo-closed.ts safeGitlinks 与 runCheckI… |
| [BUG-1112](BUG-1112-security-scan-ignores-exit-code-and-loose-manifest.md) | P0 | 调查中 | security-scan.ts 无视 realRest 退出码且 MANIF… |
| [BUG-1113](BUG-1113-company-root-carriers-strip-comments-erases-live-code.md) | P0 | 调查中 | company-root-carriers.ts 字符串内 /*…*/ 经正则… |
| [BUG-1114](BUG-1114-company-static-audit-unknown-flags-exit-zero.md) | P0 | 调查中 | company-static-audit.ts 静默忽略拼错或未知 CLI f… |
| [BUG-1115](BUG-1115-pack-shape-trailing-slash-bypasses-closure.md) | P1 | 调查中 | pack-shape.ts findPackClosureProblems 被… |
| [BUG-1116](BUG-1116-cordis-health-timeout-infinity-nan-and-var-bypass.md) | P1 | 调查中 | cordis-health.ts cordis-tool-timeout 被 … |
| [BUG-1117](BUG-1117-company-static-audit-r4-r5-trivial-bypasses.md) | P1 | 调查中 | company-static-audit.ts R4/R5 存在多处等价语法绕… |
| [BUG-1118](BUG-1118-preset-row-deps-misses-dynamic-import-and-experimental.md) | P1 | 调查中 | preset-row-deps.ts src-dep-mirror 漏检动态/… |
| [BUG-1119](BUG-1119-replay-scene-liveness-missing-dir-emits-ok.md) | P1 | 调查中 | replay-scene-liveness.ts 在 snapshots/re… |
| [BUG-1120](BUG-1120-seed-integrity-rule4-missing-and-substring-rule3.md) | P1 | 调查中 | seed-integrity.ts 规则④从未实现且规则③仅做 basenam… |
| [BUG-1121](BUG-1121-retired-path-misses-untracked-and-fail-substring.md) | P1 | 调查中 | retired-path.ts 漏扫未跟踪配置文件且任何含 'FAIL ' 的… |
| [BUG-1122](BUG-1122-audits-fail-open-on-corrupt-zstd-and-contradictory-ok.md) | P1 | 调查中 | authorship/quality-loop 审计在损坏 .jsonl.zs… |
| [BUG-1123](BUG-1123-s4-backup-restore-rejects-every-real-backup-symlink.md) | P0 | 调查中 | backup-local.sh + restore-local.sh 100%… |
| [BUG-1124](BUG-1124-session-store-key-drifts-from-vendor-project-key.md) | P0 | 调查中 | sessionStoreKey() 与 vendor/dsh projectK… |
| [BUG-1125](BUG-1125-restore-local-empties-volumes-before-rollback-trap.md) | P1 | 调查中 | restore-local.sh 在注册 ERR 回滚 trap 前清空活卷且… |
| [BUG-1126](BUG-1126-team-launcher-owns-base-lsof-pid-reuse-kill.md) | P1 | 调查中 | tools/dev/team.ts launcherOwnsBase 回退 l… |
| [BUG-1127](BUG-1127-team-stop-registers-close-after-await-hub-close.md) | P1 | 调查中 | tools/dev/team.ts stop() 在 await hubSer… |
| [BUG-1128](BUG-1128-team-ensure-profiles-link-dangling-symlink-eexist.md) | P1 | 调查中 | tools/dev/team.ts ensureProfilesLink() … |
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
