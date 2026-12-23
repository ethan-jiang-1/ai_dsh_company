# fixed_bugs/ · 已修复缺陷卡（L0 热池）

从 [`../../bugs/`](../../bugs/README.md) 迁入；迁卡边界见 [AGENTS.md](AGENTS.md)。本页独占本目录 L0 活卡索引（共 267 张）；L1 冷账见 [../ledger.json](../ledger.json)，L2 原文回溯运行 `pnpm backlog:history -- BUG-NNN+`。归档总枢见 [`../README.md`](../README.md)，制度见 [`../../README.md`](../../README.md)。

## L0 热池清单（按编号倒序）

| BUG | 状态 | opened | 标题 |
|---|---|---|---|
| [BUG-1132](BUG-1132-converge-rewrite-refs-skips-nested-notes-implemented.md) | 已修 | 2026-12-23 | BUG-1132：tools/repo/converge.ts rewriteRefs 非递归扫描 notes/implemented/，漏改全部子目录 Note |
| [BUG-1131](BUG-1131-feedback-trace-export-misses-pem-basic-cookie.md) | 已修 | 2026-12-23 | BUG-1131：feedback-trace.ts 导出 fail-closed 门漏检 PEM 私钥、Authorization Basic 与 Cookie/Set-Cookie |
| [BUG-1130](BUG-1130-redact-diag-text-leaks-env-and-json-tokens.md) | 已修 | 2026-12-23 | BUG-1130：redactDiagText 与 dev-tab-diag/client.js 漏脱敏 *_TOKEN=、access_token= 与 JSON token 键 |
| [BUG-1129](BUG-1129-team-and-node-entry-env-token-export-stale-left.md) | 已修 | 2026-12-23 | BUG-1129：team.ts writeTokenEnvFile 与 node-entry.ts 残留 export/空白/制表符前缀旧 token（BUG-1060 同类） |
| [BUG-1127](BUG-1127-team-stop-registers-close-after-await-hub-close.md) | 已修 | 2026-12-23 | BUG-1127：tools/dev/team.ts stop() 在 await hubServer.close() 后才挂 close 监听，致 10s 挂起与 SIGKILL |
| [BUG-1126](BUG-1126-team-launcher-owns-base-lsof-pid-reuse-kill.md) | 已修 | 2026-12-23 | BUG-1126：tools/dev/team.ts launcherOwnsBase 回退 lsof 判定过宽，PID 复用时可误杀无关进程 |
| [BUG-1125](BUG-1125-restore-local-empties-volumes-before-rollback-trap.md) | 已修 | 2026-12-23 | BUG-1125：restore-local.sh 在注册 ERR 回滚 trap 前清空活卷且 rollback() 在 set -e 下中途中断 |
| [BUG-1124](BUG-1124-session-store-key-drifts-from-vendor-project-key.md) | 已修 | 2026-12-23 | BUG-1124：sessionStoreKey() 与 vendor/dsh projectKey() 严重漂移，导致 6 处评测/审计静默丢失会话 |
| [BUG-1123](BUG-1123-s4-backup-restore-rejects-every-real-backup-symlink.md) | 已修 | 2026-12-23 | BUG-1123：backup-local.sh + restore-local.sh 100% 拒绝每一份真实 S4 备份（node-entry.ts 建软链） |
| [BUG-1083](BUG-1083-host-observability-redact-gaps-and-recent-nan.md) | 已修 | 2026-12-23 | BUG-1083：host-observability.ts redactLogText 漏脱敏多种凭证且 recent(NaN) 倾倒全部日志环 |
| [BUG-1122](BUG-1122-audits-fail-open-on-corrupt-zstd-and-contradictory-ok.md) | 已修 | 2026-12-23 | BUG-1122：authorship/quality-loop 审计在损坏 .jsonl.zstd/空目标下 fail-open 退出 0，且 3 门禁 fail 后仍打 ok |
| [BUG-1121](BUG-1121-retired-path-misses-untracked-and-fail-substring.md) | 已修 | 2026-12-23 | BUG-1121：retired-path.ts 漏扫未跟踪配置文件且任何含 'FAIL ' 的行整行跳过规则 A |
| [BUG-1120](BUG-1120-seed-integrity-rule4-missing-and-substring-rule3.md) | 已修 | 2026-12-23 | BUG-1120：seed-integrity.ts 规则④从未实现且规则③仅做 basename 子串匹配 |
| [BUG-1119](BUG-1119-replay-scene-liveness-missing-dir-emits-ok.md) | 已修 | 2026-12-23 | BUG-1119：replay-scene-liveness.ts 在 snapshots/replay/ 缺失时输出 ok() 而非 skip()/fail() |
| [BUG-1118](BUG-1118-preset-row-deps-misses-dynamic-import-and-experimental.md) | 已修 | 2026-12-23 | BUG-1118：preset-row-deps.ts src-dep-mirror 漏检动态/副作用 import、require 且未扫 src 实验包 |
| [BUG-1117](BUG-1117-company-static-audit-r4-r5-trivial-bypasses.md) | 已修 | 2026-12-23 | BUG-1117：company-static-audit.ts R4/R5 存在多处等价语法绕过（catch return/export fs/带参 Map） |
| [BUG-1116](BUG-1116-cordis-health-timeout-infinity-nan-and-var-bypass.md) | 已修 | 2026-12-23 | BUG-1116：cordis-health.ts cordis-tool-timeout 被 Infinity/NaN、简写 { timeoutMs } 与变量描述符绕过 |
| [BUG-1115](BUG-1115-pack-shape-trailing-slash-bypasses-closure.md) | 已修 | 2026-12-23 | BUG-1115：pack-shape.ts findPackClosureProblems 被尾斜杠 lib/types/ 与 lib/types/. 绕过 |
| [BUG-1114](BUG-1114-company-static-audit-unknown-flags-exit-zero.md) | 已修 | 2026-12-23 | BUG-1114：company-static-audit.ts 静默忽略拼错或未知 CLI flag，带违规仍退出 0 |
| [BUG-1113](BUG-1113-company-root-carriers-strip-comments-erases-live-code.md) | 已修 | 2026-12-23 | BUG-1113：company-root-carriers.ts 字符串内 /*…*/ 经正则 stripComments 抹除整段活代码致盲 3 项写闸 |
| [BUG-1112](BUG-1112-security-scan-ignores-exit-code-and-loose-manifest.md) | 已修 | 2026-12-23 | BUG-1112：security-scan.ts 无视 realRest 退出码且 MANIFEST 允许空对象与未登记额外文件 |
| [BUG-1111](BUG-1111-repo-closed-git-errors-fail-open-four-gates-green.md) | 已修 | 2026-12-23 | BUG-1111：repo-closed.ts safeGitlinks 与 runCheckIgnore 吞掉 git 错误返回空集，致 4 道门禁假绿 |
| [BUG-1071](BUG-1071-tracked-secrets-skips-single-nul-and-odd-utf16be.md) | 已修 | 2026-12-23 | BUG-1071：tracked-secrets 仍静默跳过含单字节 NUL 的 UTF-8 与奇长 UTF-16BE（与 ci-security-gates 分裂） |
| [BUG-1106](BUG-1106-company-guide-drops-corrupt-catalog-error.md) | 已修 | 2026-12-23 | BUG-1106：CompanyGuideHub 静默吞掉损坏 deliverables-index.json 解析失败 |
| [BUG-1105](BUG-1105-client-index-identity-viewer-seats-cross-workspace-bleed.md) | 已修 | 2026-12-23 | BUG-1105：registerSidebarIdentity 切盘在途期间未重置 identityStore 与 viewerSeatsStore 造成跨盘路由串扰 |
| [BUG-1104](BUG-1104-picker-store-seat-controller-load-unhandled-rejection.md) | 已修 | 2026-12-23 | BUG-1104：CuratedPresetSeatController.load 未捕获 remote.list() 拒绝（与同文件 settings controller 不一致） |
| [BUG-1103](BUG-1103-cultivation-compose-picksession-unhandled-rejection-deadlock.md) | 已修 | 2026-12-23 | BUG-1103：CultivationCompose pickSession 漏 try/catch/finally 致 readPreview 拒绝后提交按钮永久锁死 |
| [BUG-1101](BUG-1101-cultivation-context-picker-cross-workspace-stale-error.md) | 已修 | 2026-12-23 | BUG-1101：CultivationContextPicker 切盘失败时残留上一工作区成品列表仍可点击关联 |
| [BUG-1100](BUG-1100-company-stream-drops-history-hasmore.md) | 已修 | 2026-12-23 | BUG-1100：company-stream.ts 丢弃 history 帧 hasMore 标志导致全站页签静默虚报完整历史 |
| [BUG-1070](BUG-1070-cultivation-board-scope-key-aba-race-and-colon-collision.md) | 已修 | 2026-12-23 | BUG-1070：useCultivationBoard 防连击锁使用可复用字符串 scopeKey，存在 A→B→A ABA 竞态与冒号碰撞 |
| [BUG-1110](BUG-1110-company-identity-unanchored-frontmatter-closing-fence.md) | 已修 | 2026-12-23 | BUG-1110：parseCompanyIdentity frontmatter 闭合 --- 未锚定行尾，放行损坏围栏 ---corrupt |
| [BUG-1102](BUG-1102-cultivation-actions-double-colon-and-arg-smuggling.md) | 已修 | 2026-12-23 | BUG-1102：cultivation-actions.ts validateContextToken 未禁 :: 且 verify/revoke/dutyCorrect 漏校参数 |
| [BUG-1075](BUG-1075-text-clip-infinity-returns-empty-string.md) | 已修 | 2026-12-23 | BUG-1075：shared/text.ts clip(text, Infinity) 回归返回空字符串而非原串 |
| [BUG-1074](BUG-1074-yaml-scalar-unescape-corrupts-unicode-hex-nul.md) | 已修 | 2026-12-23 | BUG-1074：yaml-scalar.ts unescapeQuotedScalar 静默将 \uXXXX / \xXX / \0 剥除反斜杠且 problem 为 null |
| [BUG-1073](BUG-1073-markdown-shape-core-frontmatter-accepts-arbitrary-prose.md) | 已修 | 2026-12-23 | BUG-1073：markdown-shape-core.ts frontmatterEndOffset 放宽后将 --- 之间任意多段散文判为 frontmatter |
| [BUG-1069](BUG-1069-duty-needs-owner-text-comma-negation-false-negative.md) | 已修 | 2026-12-23 | BUG-1069：dutyNeedsOwnerText 仍将同句逗号分隔的「否定 + 需要本人批准」整句跳过导致漏报 |
| [BUG-1068](BUG-1068-parse-meta-yaml-scalar-truncates-hash-and-blanks-quoted.md) | 已修 | 2026-12-23 | BUG-1068：deliverables-catalog.ts parseMeta 改用有损 yamlScalar 导致截断 # 与清空带尾随文本的引号值 |
| [BUG-1067](BUG-1067-pending-sources-drops-frontmatter-status.md) | 已修 | 2026-12-23 | BUG-1067：pending-sources.ts 迁至 scanDocumentDetailed(...).structural 后静默丢弃 frontmatter 中的 pending-sources |
| [BUG-1066](BUG-1066-prd-check-level4-heading-swallows-sibling-section.md) | 已修 | 2026-12-23 | BUG-1066：prd-check.ts 放宽 REQ-### 为 #{2,4} 后未同步放宽块终止正则 #{1,3} 导致吞节 |
| [BUG-1109](BUG-1109-subagent-chat-title-ignores-parent-and-cold-catalog.md) | 已修 | 2026-12-23 | BUG-1109：subagentChatTitleFromSnapshot 忽略 ?parent= 参数、跨父遍历且跳过冷父会话 catalog |
| [BUG-1108](BUG-1108-client-tasks-and-contextual-actions-null-payload-crash.md) | 已修 | 2026-12-23 | BUG-1108：TasksAction 与 AssistantCultivateAction 对远程载荷缺 isRecord/数组守卫导致 TypeError 崩溃 |
| [BUG-1107](BUG-1107-client-four-cold-prototype-chain-misses.md) | 已修 | 2026-12-23 | BUG-1107：客户端 4 处冷路径原型链漏网（context-wiring / roles / DelegationCard / title-state） |
| [BUG-1098](BUG-1098-tool-output-sanitizer-proto-key-leak-and-cycle-crash.md) | 已修 | 2026-12-23 | BUG-1098：tool-output-sanitizer.ts sanitizeJsonValue 丢失 __proto__、漏脱敏对象键路径且遇环崩溃 |
| [BUG-1093](BUG-1093-presented-of-unanchored-regex-and-prototype-reads.md) | 已修 | 2026-12-23 | BUG-1093：presented-ledger.ts presentedOf 使用未锚定正则致跨路径别名并无 Object.hasOwn 读 JSON 对象 |
| [BUG-1065](BUG-1065-presented-ledger-proto-zod-strip-and-merge-drop.md) | 已修 | 2026-12-23 | BUG-1065：Zod z.record 静默剥离 __proto__ 否决键且 mergePresented 仍用普通对象写入丢失 __proto__ |
| [BUG-1087](BUG-1087-hub-server-poll-write-amp-timing-and-url-crash.md) | 已修 | 2026-12-23 | BUG-1087：hub-server.ts 长轮询每 25ms 执行 SQLite 写事务、sameSecret 泄露 token 长度且 new URL 未捕获 |
| [BUG-1086](BUG-1086-startup-watch-nested-wiki-never-recovers-and-omits-template.md) | 已修 | 2026-12-23 | BUG-1086：startup-watch.ts 监控多层缺失 wiki 目录时永远失明且 sameOptions 漏比 wikiTemplate |
| [BUG-1085](BUG-1085-hub-seat-sync-skips-ok-wipes-remote-seats.md) | 已修 | 2026-12-23 | BUG-1085：hub-seat-sync.ts 未校验 payload.ok === true，{ ok: false, seats: [] } 清空全部远程席位 |
| [BUG-1084](BUG-1084-hub-pulse-sync-skips-envelope-ok-validation.md) | 已修 | 2026-12-23 | BUG-1084：hub-pulse-sync.ts 未校验 JSON 信封对象与 ok === true，null 崩溃且 { ok: false } 清零脉冲 |
| [BUG-1082](BUG-1082-duty-shell-no-cancel-dispose-bypass-and-listener-leak.md) | 已修 | 2026-12-23 | BUG-1082：duty-shell.ts 超时/中止不取消底层 turn 致同线程并发、忽视 dispose 且泄漏 watchOwnerAnswer 监听 |
| [BUG-1081](BUG-1081-consult-http-missing-disconnect-abort-propagation.md) | 已修 | 2026-12-23 | BUG-1081：consult-http.ts 与 duty-host.ts 未传递请求断开 AbortSignal，3 次断连即可占满并发槽 |
| [BUG-1079](BUG-1079-hub-docs-get-with-text-drops-deleted-flag.md) | 已修 | 2026-12-23 | BUG-1079：hub-docs.ts getHubDocWithText 丢弃 doc.deleted 并硬编码 deleted: false（BUG-967 遗漏） |
| [BUG-1078](BUG-1078-hub-docs-blocked-pull-ignored-in-filter-split-brain.md) | 已修 | 2026-12-23 | BUG-1078：hub-docs.ts needsPullRoots 在 .filter() 内置位 blockedPull 后仍拉取到 dutyRoot 造成双盘脑裂 |
| [BUG-1076](BUG-1076-hub-store-leaks-claim-token-on-read-endpoints.md) | 已修 | 2026-12-23 | BUG-1076：HubStore.messageView 在 GET /messages 与 GET /messages/:id 明文泄露 claimToken 击穿 fencing |
| [BUG-1099](BUG-1099-workspace-fence-guard-skips-duty-without-preset.md) | 已修 | 2026-12-23 | BUG-1099：workspace-fence.ts evaluateFenceGuard 在缺失 preset 时跳过 duty-* 会话（与同文件异步分支不对称） |
| [BUG-1097](BUG-1097-verdict-hash-tool-check-unscoped-and-sync-dos.md) | 已修 | 2026-12-23 | BUG-1097：verdict-hash-tool.ts check 分支漏 VERDICT_REL_RE 范围校验且无大小上限同步读盘 |
| [BUG-1095](BUG-1095-for-each-agent-reentrant-leak-and-guard-teardown.md) | 已修 | 2026-12-23 | BUG-1095：for-each-agent.ts 重入 attach 泄漏 fiber 且 readAgentPreset 瞬时抛错会卸载安全守卫 |
| [BUG-1094](BUG-1094-company-team-mode-async-inject-overwrites-explicit-false.md) | 已修 | 2026-12-23 | BUG-1094：company-team-mode.ts 与异步 sessionProjections 注入竞态，覆写用户显式 team/mode=false |
| [BUG-1090](BUG-1090-duty-draft-write-relative-cwd-split.md) | 已修 | 2026-12-23 | BUG-1090：dutyDraftWriteProblem 按 dutyWorkspace 而非会话实时 cwd 解析相对 file_path 导致越界写 |
| [BUG-1089](BUG-1089-prd-gate-findindex-ancestor-dsh-company-bypass.md) | 已修 | 2026-12-23 | BUG-1089：prd-gate.ts 用 findIndex 定位 .dsh-company，祖先目录同名时完全绕过 present 质量门禁 |
| [BUG-1088](BUG-1088-write-gate-ownerless-lease-block-wiped-by-guard-owner.md) | 已修 | 2026-12-23 | BUG-1088：lease.ts 无 owner 写闸封锁被 unblockCompanyWrites(guardOwner) 静默清空引发脑裂写 |
| [BUG-1064](BUG-1064-compliance-guards-constructor-prototype-bypass.md) | 已修 | 2026-12-23 | BUG-1064：compliance-guards.ts 原型链查表使名为 constructor 的 ceo 子会话绕过全部代笔与冒充守卫 |
| [BUG-1128](BUG-1128-team-ensure-profiles-link-dangling-symlink-eexist.md) | 已修 | 2026-12-23 | BUG-1128：tools/dev/team.ts ensureProfilesLink() 对悬空软链永远报 EEXIST 无法启动 |
| [BUG-1096](BUG-1096-signoff-tool-post-hitl-gate-and-inbox-race.md) | 已修 | 2026-12-23 | BUG-1096：signoff-tool.ts 等待 HITL 审批后未复检写闸且并发调用互相覆写收件箱与签字记录 |
| [BUG-1092](BUG-1092-governance-export-mkdir-before-gate-and-methods-symlink.md) | 已修 | 2026-12-23 | BUG-1092：governance-export.ts 写闸前创建 .dsh-company 且拷贝 methodsSource 未做软链与特殊文件检查 |
| [BUG-1091](BUG-1091-cultivation-migrate-profile-symlink-and-write-gate-bypass.md) | 已修 | 2026-12-23 | BUG-1091：migrateLegacyMethodLayers 漏检 <profile> 隔离软链子目录且绕过 assertCompanyWritesAllowed |
| [BUG-1080](BUG-1080-resolve-physical-path-ignores-dangling-symlink.md) | 已修 | 2026-12-23 | BUG-1080：resolvePhysicalPath 吞掉悬空软链 ENOENT 回退词法路径，绕过 dutyDraftWriteProblem |
| [BUG-1077](BUG-1077-rotating-log-symlink-follow-toctou-and-indexof.md) | 已修 | 2026-12-23 | BUG-1077：rotating-log.ts 跟随叶/父软链追加任意文件、轮转存在 ENOENT 竞态且 indexOf 截错工作区 |
| [BUG-1072](BUG-1072-bootstrap-replace-write-before-check-and-symlink-unlink.md) | 已修 | 2026-12-23 | BUG-1072：bootstrap.ts applyBootstrap replace 模式先写临时文件后验 containment 且 TOCTOU 失败经软链 unlink |
| [BUG-1063](BUG-1063-bundle-manifest-copyfilesync-symlink-overwrite.md) | 已修 | 2026-12-23 | BUG-1063：writeBundleManifest 升级备份改用 copyFileSync 后跟随软链覆写任意宿主文件 |
| [BUG-1061](BUG-1061-team-migration-symlink-and-tool-audit-drift.md) | 已修 | 2026-12-23 | BUG-1061：team-migration 仅查动作根软链且悬空计 copied；tool-usage-audit 双计多代且漏 group:true |
| [BUG-1052](BUG-1052-strategy-panel-skip-blur-ref-stuck.md) | 已修 | 2026-12-23 | BUG-1052：StrategyPanel skipBlurRef 在点击取消后永久停 true 丢弃下次 wiki 保存 |
| [BUG-1049](BUG-1049-client-projection-clobber-and-subagent-lineage.md) | 已修 | 2026-12-23 | BUG-1049：手写对象展开复现 BUG-898；collectNonCompanySessionIds 等漏看 subagentCatalog |
| [BUG-1048](BUG-1048-hq-workshop-ref-leak-and-toast-undo-stuck.md) | 已修 | 2026-12-23 | BUG-1048：HqCultivationWorkshop 泄漏 SessionReference；Toast 撤销吞拒绝并锁死 undoing |
| [BUG-1047](BUG-1047-company-hq-bucket-actions-drop-rejections.md) | 已修 | 2026-12-23 | BUG-1047：CompanyHqPage runBucketAction 与 5 个调用方全无 catch 吞掉 RPC 拒绝 |
| [BUG-1046](BUG-1046-attention-source-cross-workspace-bleed.md) | 已修 | 2026-12-23 | BUG-1046：attention-source 切工作区或晚到 cwd 属于他盘时保留跨工作区条目 |
| [BUG-1045](BUG-1045-attention-tab-reconnect-false-truncation.md) | 已修 | 2026-12-23 | BUG-1045：AttentionTab 单次 session/follow 重连后永久误报截断 |
| [BUG-1051](BUG-1051-client-host-command-control-char-injection.md) | 已修 | 2026-12-23 | BUG-1051：saveStartup 与 handleRequestSignoff 未拒 \r/\n/\u0000 穿透命令边界 |
| [BUG-1044](BUG-1044-motion-check-injection-and-catalog-traversal.md) | 已修 | 2026-12-23 | BUG-1044：makeMotionCheckRunner 拼入未净化 dir；parseCatalog/resolveCatalogDir 接受穿越路径 |
| [BUG-1013](BUG-1013-cultivation-feedback-reachable-true-without-stream.md) | 已修 | 2026-12-23 | BUG-1013：BUG-962 不完整修复：followEvents 缺失时 useCultivationFeedbackState 永久停在 reachable:true |
| [BUG-1012](BUG-1012-cultivation-board-run-clears-new-scope-lock.md) | 已修 | 2026-12-23 | BUG-1012：BUG-959 不完整修复：useCultivationBoard.run() finally 跨作用域清锁 |
| [BUG-1011](BUG-1011-motion-address-unvalidated-session-id-and-trim.md) | 已修 | 2026-12-23 | BUG-1011：BUG-987 不完整修复：parseCompanyMotionAddress 未校验解码后 sessionId 且放行 %20..%20 |
| [BUG-1043](BUG-1043-retry-policy-nan-and-duty-global-negation.md) | 已修 | 2026-12-23 | BUG-1043：subagentRetryDecision 遇 NaN/-1 fail-open；dutyNeedsOwnerText 全局否定吞待签条款 |
| [BUG-1042](BUG-1042-prd-req-frontmatter-three-way-divergence.md) | 已修 | 2026-12-23 | BUG-1042：prd-check、requirements-check 与 frontmatterEndOffset 三方解析分裂 |
| [BUG-1041](BUG-1041-yaml-scalar-no-unescape-and-comment-drift.md) | 已修 | 2026-12-23 | BUG-1041：yamlScalarOrProblem 从不反转义引号串且漏处理 Tab #、行首 # 与 "foo"#bar |
| [BUG-1040](BUG-1040-shared-text-firsttext-null-and-clip-surrogate.md) | 已修 | 2026-12-23 | BUG-1040：firstText 遇 null 块抛 TypeError；clip 劈裂 UTF-16 代理对且负 max 反向切片 |
| [BUG-1039](BUG-1039-delegation-tree-eager-filter-duplicate-nodes.md) | 已修 | 2026-12-23 | BUG-1039：buildDelegationTree 先 .filter(!seen.has) 再递归 visit() 产出重复节点 |
| [BUG-1050](BUG-1050-client-ui-five-prototype-chain-misses.md) | 已修 | 2026-12-23 | BUG-1050：BUG-985/986 漏网 5 处 UI 原型链查找可将 Function 传入 t() 崩溃 |
| [BUG-1038](BUG-1038-charter-and-pending-sources-proto-and-fence.md) | 已修 | 2026-12-23 | BUG-1038：parseLegacyCharterFields 原型键污染；两处自写 fence 剥离与 scanDocumentDetailed 分裂 |
| [BUG-1037](BUG-1037-deliverables-catalog-proto-quotes-and-date.md) | 已修 | 2026-12-23 | BUG-1037：normalizeMetaType/Result 返回原型函数；parseMeta 拒引号/注释且放行 2026-02-31 |
| [BUG-1036](BUG-1036-team-with-event-tasks-status-order-nan.md) | 已修 | 2026-12-23 | BUG-1036：teamWithEventTasks STATUS_ORDER 原型查找致 NaN 绕过回退与 gap 守卫 |
| [BUG-1035](BUG-1035-validate-delivery-rules-prototype-crash.md) | 已修 | 2026-12-23 | BUG-1035：validateDeliveryRules 原型键崩溃且允许字符串逐字符迭代 |
| [BUG-1034](BUG-1034-normalize-seat-role-id-prototype-function.md) | 已修 | 2026-12-23 | BUG-1034：normalizeSeatRoleId 返回原型函数导致多处下游 TypeError |
| [BUG-1033](BUG-1033-shared-doc-owner-prototype-lookup.md) | 已修 | 2026-12-23 | BUG-1033：sharedDocOwner 命中 Object.prototype 绕过非共享文档拒绝 |
| [BUG-1032](BUG-1032-presented-ledger-proto-and-domain-handle-cache.md) | 已修 | 2026-12-23 | BUG-1032：applyAuditToLedger 用 Object.assign 丢弃 __proto__ 否决并保留 indexOf；opener 永久缓存已关 handle |
| [BUG-1031](BUG-1031-catalog-state-accepts-arbitrary-presented-file.md) | 已修 | 2026-12-23 | BUG-1031：readCatalogState 接受任意盘内文件与空白 final.md 作为 presented:true |
| [BUG-1030](BUG-1030-catalog-regenerate-bypasses-write-gates.md) | 已修 | 2026-12-23 | BUG-1030：regenerateCatalog 备份损坏索引前未检查全局与目标盘写闸 |
| [BUG-1028](BUG-1028-bootstrap-mkdir-before-gate-and-windows-symlink.md) | 已修 | 2026-12-23 | BUG-1028：applyBootstrap 写闸前先 mkdir，Windows 跳过父目录 symlink 检查，replace 缺复检 |
| [BUG-1027](BUG-1027-runtime-guard-saves-unvalidated-workspace.md) | 已修 | 2026-12-23 | BUG-1027：runtime-guard 在安全与版本校验前就持久化写入 company/settings.json |
| [BUG-1026](BUG-1026-bundle-manifest-append-upgrade-log-bypasses-gate.md) | 已修 | 2026-12-23 | BUG-1026：appendUpgradeLog 绕过全局写闸与 targetWorkspaceWriteBlockReason |
| [BUG-1025](BUG-1025-bundle-manifest-rename-before-write-no-rollback.md) | 已修 | 2026-12-23 | BUG-1025：writeBundleManifest 升级时先 renameSync 移走 bundle.json 且写失败无回滚 |
| [BUG-1022](BUG-1022-workspace-doors-cold-hydrate-resurrection.md) | 已修 | 2026-12-23 | BUG-1022：workspace_doors 冷水合 await 后未复检 removedIds/doorFacts 复活已删会话 |
| [BUG-1021](BUG-1021-workflow-runs-callid-fallback-and-terminal-enum.md) | 已修 | 2026-12-23 | BUG-1021：workflow-runs 在显式 start.callId 未命中时回退 eligible[0] 且未知终态塌缩为 lost |
| [BUG-1020](BUG-1020-subagent-retry-orphans-child-on-start-abort.md) | 已修 | 2026-12-23 | BUG-1020：subagent-retry 在 startActivation 在途时 abort 会泄漏孤儿 child 会话 |
| [BUG-1019](BUG-1019-cultivation-uncaught-inbox-throw-after-commit.md) | 已修 | 2026-12-23 | BUG-1019：commandAdopt/Reject/DutyCorrect 提交副作用后裸调 updateCollaborationInbox |
| [BUG-1018](BUG-1018-pulse-drops-standalone-catalog-and-turn-end-id.md) | 已修 | 2026-12-23 | BUG-1018：company-session-pulse 在后台工作流活跃时吞独立 subagent/catalog 且 turn/end 忽略 childSessionId |
| [BUG-1017](BUG-1017-no-progress-gate-canonical-json-throw-and-collision.md) | 已修 | 2026-12-23 | BUG-1017：no-progress-gate 的 canonicalJson 遇 BigInt/循环抛错且碰撞 Date/Error/Map/Set/NaN |
| [BUG-1010](BUG-1010-compliance-guards-ceo-child-effective-role-fallback.md) | 已修 | 2026-12-23 | BUG-1010：非角色名 ceo preset 子会话回退 effectiveRole=ceo，绕过 final.md 锁 |
| [BUG-1008](BUG-1008-compliance-guards-vp-eng-dot-and-slash-bypass.md) | 已修 | 2026-12-23 | BUG-1008：BUG-978 不完整同类：vp-eng.lead 与 ceo/helper、ceo.assistant、cfo(1) 绕过防冒充守卫 |
| [BUG-1003](BUG-1003-pulse-concurrent-bg-workflows-dropped-on-turn-end.md) | 已修 | 2026-12-23 | BUG-1003：BUG-981 回归 × DSH seam 不匹配：≥2 并发工作流在 turn/end 被全量清除 |
| [BUG-1007](BUG-1007-cultivation-read-session-context-self-attested-parent.md) | 已修 | 2026-12-23 | BUG-1007：BUG-949 不完整修复：readSessionContext 信任调用方自报的 ref.parentSessionId |
| [BUG-1006](BUG-1006-request-signoff-returns-allowed-on-write-error.md) | 已修 | 2026-12-23 | BUG-1006：request_signoff 落盘签字记录失败后仍向模型返回 allowed-once |
| [BUG-1005](BUG-1005-request-signoff-model-controlled-request-id.md) | 已修 | 2026-12-23 | BUG-1005：request_signoff 允许模型在 args 中自带 [signoff-request: <id>] 越权关闭无关审批 |
| [BUG-1004](BUG-1004-signoff-roundtrip-line0-markers-and-parens.md) | 已修 | 2026-12-23 | BUG-1004：BUG-998 不完整修复：parseSignoffReason 首行 [stance]/[line]/[detail] 吞标题且不平衡括号截断 |
| [BUG-1016](BUG-1016-notice-router-wakes-agent-before-watermark-commit.md) | 已修 | 2026-12-23 | BUG-1016：routeIncomingHubNotice 先调 deliverOwnerAnswer 唤醒 agent，再落盘收件箱水位 |
| [BUG-1015](BUG-1015-hub-duty-stale-inflight-on-epoch-change.md) | 已修 | 2026-12-23 | BUG-1015：hub-duty 在 Hub epoch 变更时未中断或清理 inFlightConsults/inFlightControllers |
| [BUG-1014](BUG-1014-hub-store-seq-watermark-poisons-fresh-db.md) | 已修 | 2026-12-23 | BUG-1014：新 Hub DB 被旧 .seq-watermark.json 污染，导致第二次重启误轮换 instanceId |
| [BUG-1001](BUG-1001-bound-inbox-evicts-pending-owner-answers.md) | 已修 | 2026-12-23 | BUG-1001：BUG-975 不完整修复：非 !delivered 写入路径仍静默驱逐未投递 pendingOwnerAnswers |
| [BUG-1060](BUG-1060-rotate-seats-export-parser-and-lock-toctou.md) | 已修 | 2026-12-23 | BUG-1060：rotate-seats 双解析漏 export KEY=... 且锁抢占存在 TOCTOU 与无归属删锁 |
| [BUG-1000](BUG-1000-writer-lease-takeover-toctou-dual-writers.md) | 已修 | 2026-12-23 | BUG-1000：acquireCompanyLease 接管 stale/空锁无 token 校验，存在 TOCTOU 双写竞态 |
| [BUG-1029](BUG-1029-governance-export-child-symlink-escape.md) | 已修 | 2026-12-23 | BUG-1029：governance-export.ts 未检查 exports/methods 与 exports/ledger.json 子路径 symlink |
| [BUG-1024](BUG-1024-safe-file-list-plain-text-accepts-symlink-dir.md) | 已修 | 2026-12-23 | BUG-1024：listPlainTextFilesInside 不拒绝指向盘内的 symlink 目录 dir 自身 |
| [BUG-1023](BUG-1023-safe-file-resolve-mutable-ignores-alias-and-case.md) | 已修 | 2026-12-23 | BUG-1023：resolveMutableTargetInside 忽略大小写折叠与 macOS /var -> /private/var 别名 |
| [BUG-1009](BUG-1009-compliance-guards-match-deliverable-indexof.md) | 已修 | 2026-12-23 | BUG-1009：BUG-997 同类：matchNormalizedDeliverable 仍用 indexOf 被祖先目录遮蔽 |
| [BUG-999](BUG-999-workspace-fence-lastindexof-signoffs-bypass.md) | 已修 | 2026-12-23 | BUG-999：hostOwnedWorkspaceWrite 用 lastIndexOf 回归绕过 signoffs/ 与 final.md 占位保护 |
| [BUG-1062](BUG-1062-zstd-maxbuffer-boundary-stale-flag-vendor-pin.md) | 已修 | 2026-12-23 | BUG-1062：zstd-frames 恰好 maxBuffer 抛 ERR_OUT_OF_RANGE；staleFlagProblem 空 known 放行；vendor-pin 仅查首段 |
| [BUG-1059](BUG-1059-ci-security-istext-and-gb3-trace-fail-open.md) | 已修 | 2026-12-23 | BUG-1059：isText 遇 UTF-16/首字节 NUL 整文件跳过；g-b3-trace 放行非对象 JSONL 行 |
| [BUG-1058](BUG-1058-g-b2-preexec-write-boundary-regex-bypass.md) | 已修 | 2026-12-23 | BUG-1058：g-b2-preexec 写边界正则被单引号、tee -a、相对 ../、--eval= 与 --recursive 绕过 |
| [BUG-1057](BUG-1057-g-b1-artifact-userinfo-ipv6-512k-bypass.md) | 已修 | 2026-12-23 | BUG-1057：g-b1-artifact 允许 URL userinfo 欺骗、漏 IPv6 且只扫前 512KB |
| [BUG-1056](BUG-1056-preset-required-config-nested-object-truncation.md) | 已修 | 2026-12-23 | BUG-1056：preset-required-config 非平衡正则在嵌套 z.object 处截断并误标父字段 defaulted |
| [BUG-1055](BUG-1055-fix-evidence-sh-flags-help-surface-opened.md) | 已修 | 2026-12-23 | BUG-1055：BUG-995 不完整：fix-evidence 放行 sh -ec/--command=、--help、越面 vitest 与缺 opened 卡 |
| [BUG-1054](BUG-1054-src-layering-dotdot-regex-backtick-bypass.md) | 已修 | 2026-12-23 | BUG-1054：src-layering 被 ../../client/<sibling>/、正则内 /*、反引号 import 与多扩展绕过 |
| [BUG-1053](BUG-1053-tracked-token-utf16-and-unguarded-read.md) | 已修 | 2026-12-23 | BUG-1053：tracked-token 按 UTF-8 读 UTF-16 文件漏检；runSecretAssignments 裸读盘崩溃 |
| [BUG-1002](BUG-1002-tracked-secrets-misses-backticks-fallbacks-yaml-pgp.md) | 已修 | 2026-12-23 | BUG-1002：tracked-secrets 漏检反引号模板串、env 回退/三元、YAML 块标量注释与 PGP 私钥 |
| [BUG-996](BUG-996-presented-ledger-legacy-slug-wipe-and-bug887-regression.md) | 已修 | 2026-12-22 | BUG-996：presented-ledger 清空旧 slugs 延续且归档审计删除共享 dirVeto 反转 BUG-887 |
| [BUG-998](BUG-998-release-ready-unguarded-json-and-accounting-parse-bugs.md) | 已修 | 2026-12-22 | BUG-998：release-ready 裸 JSON.parse 崩；board-decision/signoff/rotate-seats 解析误判 |
| [BUG-988](BUG-988-client-error-relay-null-send-drops-entry.md) | 已修 | 2026-12-22 | BUG-988：createErrorRelay 在 options.send 返回 null 时先 shift 丢条再抛 TypeError |
| [BUG-989](BUG-989-client-instance-guard-crashes-on-json-null.md) | 已修 | 2026-12-22 | BUG-989：instance-guard shouldWarn 对合法 JSON "null" 抛 TypeError 阻断启动 |
| [BUG-990](BUG-990-client-startup-store-leak-and-truncated-eof-misdiag.md) | 已修 | 2026-12-22 | BUG-990：startupStore reset(scope) 泄漏 lastFace；startupFaceFrom 将截断误诊为 corrupt |
| [BUG-978](BUG-978-compliance-guard-vp-eng-self-impersonation-alias-bypass.md) | 已修 | 2026-12-22 | BUG-978：vp-eng 防冒充守卫仅比对 vp-eng/vpeng，可通过别名/标点/前缀绕过 |
| [BUG-979](BUG-979-org-roster-three-col-table-drops-vacancy-and-kills-healthy-seat.md) | 已修 | 2026-12-22 | BUG-979：parseOrgRosterDirectReports 漏识别 3+ 列标准表头保留空缺，且第 2 列误杀健康席位 |
| [BUG-980](BUG-980-pulse-marks-failed-subagent-retry-as-done.md) | 已修 | 2026-12-22 | BUG-980：companySessionPulse 将 attempts>=1 的失败 subagent_retry 记为 status: done |
| [BUG-981](BUG-981-pulse-promotes-fg-workflow-to-immortal-bgwf.md) | 已修 | 2026-12-22 | BUG-981：并发后台工作流时前台 workflow 被误升为永不清理的 bgwf:* 并阻塞后续注册 |
| [BUG-982](BUG-982-pulse-approval-signoff-count-and-orphan-workflow-children.md) | 已修 | 2026-12-22 | BUG-982：pulse approval/asked 重复与拒绝仍计 signoffCount，且 turn/end 遗留孤儿 workflowChildren |
| [BUG-983](BUG-983-workflow-runs-missing-tool-name-and-aborted-as-lost.md) | 已修 | 2026-12-22 | BUG-983：workflowRunRows 未校验 name===workflow、回退失败调用且将 aborted 报 lost |
| [BUG-984](BUG-984-duty-tool-guard-disposer-leak-and-delegation-tree-drift.md) | 已修 | 2026-12-22 | BUG-984：registerDutyToolGuard 丢弃 disposer 且空工作区退回 cwd；delegation-tree 漏 parentSessionId |
| [BUG-969](BUG-969-hub-store-recover-claimed-kills-live-worker-swallows-answer.md) | 已修 | 2026-12-22 | BUG-969：HubStore.recoverClaimed 无 fencing 误杀活 worker 租约，且 postResult 以 HTTP 200 吞掉真答复 |
| [BUG-970](BUG-970-hub-notice-outbox-negative-attempts-zero-backoff.md) | 已修 | 2026-12-22 | BUG-970：hub-notice-outbox 放行负 attempts 致退避归零与绕过上限，且满 100 静默丢最旧通知 |
| [BUG-971](BUG-971-collaboration-inbox-failed-not-settled-and-corrupt-seq-zero.md) | 已修 | 2026-12-22 | BUG-971：collaboration-inbox 驱逐逻辑漏判 failed 为终态，且坏 lastNoticeSeq 静默折 0 |
| [BUG-972](BUG-972-duty-owner-answer-stale-lasttext-misroutes-reply.md) | 已修 | 2026-12-22 | BUG-972：ownerTextFallbackOrigin 切换新 company-consult 未清旧 lastText，致本人答复错路由 |
| [BUG-973](BUG-973-duty-shell-abort-races-deadlock-and-mutates-generation.md) | 已修 | 2026-12-22 | BUG-973：duty-shell 存在唤醒后 abort 死锁、threadTails 排队 abort 挂起及误调 plan() |
| [BUG-974](BUG-974-notice-router-suggestion-writes-before-dedup-and-consultid-mismatch.md) | 已修 | 2026-12-22 | BUG-974：notice-router 先写培养记录再写去重水位，且空白 consultId 不回退 parentId 丢答复 |
| [BUG-975](BUG-975-collaboration-inbox-pending-owner-answers-evicted-past-watermark.md) | 已修 | 2026-12-22 | BUG-975：pendingOwnerAnswers 满 50 被静默驱逐，而 lastNoticeSeq 已越过造成答复永久丢失 |
| [BUG-976](BUG-976-provider-consult-hub-ignores-acked-ok-false-and-long-poll-timeout.md) | 已修 | 2026-12-22 | BUG-976：provider.consultHub 忽略 acked 下的 ok:false 误判 completed，且长轮询缺单次超时 |
| [BUG-977](BUG-977-hub-duty-handle-consult-dangles-on-throw-and-gen-book-step-one.md) | 已修 | 2026-12-22 | BUG-977：hub-duty handleConsult 抛错/回传失败后悬空 10m 循环重跑；DutyGenerationBook 仅 +1 |
| [BUG-963](BUG-963-hub-docs-persist-baselines-swallows-write-false.md) | 已修 | 2026-12-22 | BUG-963：hub-docs persistSyncedBaselines 吞掉 writeTextInside===false 并永久锁死 lastSerialized |
| [BUG-964](BUG-964-hub-docs-local-delete-treats-unsafe-as-deleted.md) | 已修 | 2026-12-22 | BUG-964：hub-docs 本地删除将 unsafe（symlink / EACCES）误判为已删，向 Hub 推送墓碑抹除共享文档 |
| [BUG-965](BUG-965-hub-docs-dual-root-concurrent-edit-lost-update.md) | 已修 | 2026-12-22 | BUG-965：hub-docs 双根并发修改静默覆盖较旧根的未同步改动且无冲突告警 |
| [BUG-966](BUG-966-hub-docs-tombstone-clock-skew-resurrection.md) | 已修 | 2026-12-22 | BUG-966：hub-docs 无基线墓碑判定混用本机 mtimeMs 与 Hub updatedAt+5s，时钟偏移致墓碑复活或误删 |
| [BUG-967](BUG-967-hub-docs-get-text-discards-version-sha.md) | 已修 | 2026-12-22 | BUG-967：hub-docs getHubDocText 丢弃拉取到的 version 与 sha256，写出与文件内容失配的基线 |
| [BUG-968](BUG-968-hub-docs-local-delete-sets-baseline-before-remove.md) | 已修 | 2026-12-22 | BUG-968：hub-docs 本地删除在 removeProjection 前写入 deleted:true 且忽略失败，致墓碑复活 |
| [BUG-956](BUG-956-cultivation-clip-coaching-scene-splits-surrogate-urierror.md) | 已修 | 2026-12-22 | BUG-956：clipCoachingScene 劈裂 UTF-16 代理对，致 enact/correct/suggest 抛 URIError |
| [BUG-957](BUG-957-cultivation-context-builders-violate-token-limits.md) | 已修 | 2026-12-22 | BUG-957：培养上下文引用构建器未裁剪/清洗 label 与 role，触发 encodeContextToken 拒收 |
| [BUG-958](BUG-958-cultivation-compose-submit-freezes-pending-on-throw.md) | 已修 | 2026-12-22 | BUG-958：CultivationCompose.submit 将 setPending(false) 放在 finally 外且无 catch，异常后永久冻结 |
| [BUG-959](BUG-959-cultivation-open-context-no-catch-race-and-scope-leak.md) | 已修 | 2026-12-22 | BUG-959：useCultivationBoard.openContextOf 缺 try/catch、缺作用域守卫且单槽状态互覆 |
| [BUG-960](BUG-960-cultivation-client-missing-16k-body-limit-check.md) | 已修 | 2026-12-22 | BUG-960：客户端命令构建器漏校验 Host 的 16000 字 body 上限且本/远端拼接不对称 |
| [BUG-961](BUG-961-cultivation-command-roundtrip-id-cr-and-context-smuggling.md) | 已修 | 2026-12-22 | BUG-961：isSafeRecordId 允许空格与 --、rejectLine 保留裸 \r、--context= 可参数走私 |
| [BUG-962](BUG-962-cultivation-feedback-stuck-null-and-dup-history.md) | 已修 | 2026-12-22 | BUG-962：useCultivationFeedback 首流失败永久卡死 loading 且重连 history 重复追加 |
| [BUG-947](BUG-947-cultivation-read-records-swallows-eacces.md) | 已修 | 2026-12-22 | BUG-947：readRecordsFrom 吞掉 readdirSync 的 EACCES，击穿 BUG-090 孤儿撤销保护 |
| [BUG-948](BUG-948-cultivation-recover-pending-revoke-clears-journal-on-missing-record.md) | 已修 | 2026-12-22 | BUG-948：recoverPendingRevoke 在记录缺失时静默清掉恢复日志并报告 completed |
| [BUG-949](BUG-949-cultivation-read-session-context-skips-parent-check-without-parent-id.md) | 已修 | 2026-12-22 | BUG-949：readSessionContext 省略 parentSessionId 时跳过子会话归属与 origin 校验 |
| [BUG-950](BUG-950-cultivation-read-deliverable-context-symlink-bypass.md) | 已修 | 2026-12-22 | BUG-950：readDeliverableContext 裸用 readFileSync 读 catalog.json，symlink 可读仓外 JSON |
| [BUG-951](BUG-951-cultivation-assert-residency-indexof-and-mkdir-side-effect.md) | 已修 | 2026-12-22 | BUG-951：assertCompanyResidency 用 indexOf 误截根且在空盘 purgeArchive 等无操作路径建目录 |
| [BUG-952](BUG-952-cultivation-context-roundtrip-negative-turn-self-corrupt.md) | 已修 | 2026-12-22 | BUG-952：培养 contexts 写读往返自相矛盾：pickSessionTurn 放行负 turn，落盘后被判损坏 |
| [BUG-953](BUG-953-cultivation-enact-catch-deletes-record-without-cas.md) | 已修 | 2026-12-22 | BUG-953：commandEnact 外层 catch 无 CAS 校验即删除新建记录 |
| [BUG-954](BUG-954-cultivation-duty-correct-hub-dedupkey-truncates-64.md) | 已修 | 2026-12-22 | BUG-954：commandDutyCorrect 的 Hub dedupKey 截断 text.slice(0, 64)，同前缀纠偏被静默丢弃 |
| [BUG-955](BUG-955-cultivation-timelabel-and-feedback-nan-unguarded.md) | 已修 | 2026-12-22 | BUG-955：timeLabel(NaN) 输出 NaN 时间串，feedbackItems 接收 NaN/Infinity 破坏排序 |
| [BUG-985](BUG-985-client-prototype-in-lookup-role-and-signoff-guards.md) | 已修 | 2026-12-22 | BUG-985：SignoffToolView 与 6 处角色白名单用 in 查普通对象，原型链键绕过守卫 |
| [BUG-986](BUG-986-client-prototype-bracket-lookup-catalog-and-ledger.md) | 已修 | 2026-12-22 | BUG-986：deliverables-index 与 LedgerTab 对不可信字段直接用普通对象下标查找命中原型函数 |
| [BUG-987](BUG-987-client-motion-address-accepts-dotdot-and-backslash.md) | 已修 | 2026-12-22 | BUG-987：parseCompanyMotionAddress 放行 ..、. 与反斜杠，致 loadMotionFrame 越界探测 .dsh-company/ |
| [BUG-997](BUG-997-fs-case-folding-mismatch-and-sanitize-host-path-leak.md) | 已修 | 2026-12-22 | BUG-997：isInside/hostOwnedWorkspaceWrite 大小写策略分裂及 sanitizeHostPath 漏小写 /users/ |
| [BUG-991](BUG-991-validate-company-home-omits-authority-subdirs.md) | 已修 | 2026-12-22 | BUG-991：validateCompanyHome 遗漏 profiles/skills/attachments/duty-workspace 等权威子目录 |
| [BUG-992](BUG-992-ci-security-gates-runner-fail-open-on-exit-1.md) | 已修 | 2026-12-22 | BUG-992：ci-security-gates/run-gates.ts 在子门禁异常退出（如 exit 1）时静默 exit 0 PASS |
| [BUG-993](BUG-993-g-b1-artifact-manifest-overrides-register-net-and-ignores-malformed.md) | 已修 | 2026-12-22 | BUG-993：g-b1-artifact 允许不可信 manifest.net 覆盖 register.jsonl 且忽略损坏行 PASS |
| [BUG-994](BUG-994-g-a2-secret-scan-empty-tracked-list-vacuum-pass.md) | 已修 | 2026-12-22 | BUG-994：g-a2-secret-scan 空 --tracked-list 配合 --tracked-only 真空 PASS |
| [BUG-995](BUG-995-fix-evidence-node-eval-flag-and-rel-path-bypass.md) | 已修 | 2026-12-22 | BUG-995：fix-evidence 未拦截 node --eval="..." 与 ./ 未归一化路径 |
| [BUG-945](BUG-945-filesystem-isinside-treats-dotdot-prefixed-names-as-outside.md) | 已修 | 2026-12-22 | BUG-945：`isInside` 用 `rel.startsWith('..')` 判界外，把工作区内合法 `..notes.md` / `..data/` 判成越界，读、写、删、围栏全拒 |
| [BUG-944](BUG-944-migrate-team-apply-reports-copied-when-destination-exists.md) | 已修 | 2026-12-22 | BUG-944：`migrate-team --apply` 在目标已存在（未给 --force）时仍报「applied N actions」/返回 `copied=N`，实际 0 个文件被拷 |
| [BUG-933](BUG-933-duty-shell-queued-consult-abort-not-observed.md) | 已修 | 2026-12-22 | BUG-933：`DutyShell` 排队中的 consult 被 abort 后仍排到队头才返回——最长等一整个 30min 值班回合 |
| [BUG-932](BUG-932-hub-notice-outbox-remove-and-attempt-still-dedupkey-only.md) | 已修 | 2026-12-22 | BUG-932：outbox 的 `removeHubNotice`/`recordHubNoticeAttempt` 只按 dedupKey：BUG-908 后同 key 可多 hubUrl 共存，给 hub B 投递成功会静默删掉 hub A 的待投条目 |
| [BUG-937](BUG-937-org-roster-short-responsibility-cell-misread-as-vacancy.md) | 已修 | 2026-12-22 | BUG-937：org.md 无 Status 列时，≤24 字的短职责格被当状态格——`Hiring and finance` 让在编 CFO 判空缺、具名委派被误拒 |
| [BUG-936](BUG-936-pulse-counts-subagent-retry-depth-exceeded-as-delegation.md) | 已修 | 2026-12-22 | BUG-936：`subagent_retry` 的 depth-exceeded（attempts:0，未起任何 child）被 companySessionPulse 记为一次成功委派，并造出以 callId 为 id 的假席位 |
| [BUG-935](BUG-935-cultivation-verify-overwrites-corrupt-verification-history.md) | 已修 | 2026-12-22 | BUG-935：`/cultivation verify` 在 `verificationHistory` 判 corrupt（解析成空数组）后照常回填——旧历史静默覆盖、损坏告警消失 |
| [BUG-934](BUG-934-cultivation-correct-suggest-missing-length-limits.md) | 已修 | 2026-12-22 | BUG-934：`/cultivation correct` / `suggest` 缺 500/16000 长度上限——超长期望可一路 adopt 成 `SKILL.md`（与 enact / propose / 客户端三处不对称） |
| [BUG-940](BUG-940-requirements-check-layers-do-not-scope-indexed-documents.md) | 已结（非缺陷·撤回） | 2026-12-22 | BUG-940：`layers:` 声明不约束被索引文档——复核为非缺陷（layers 是要求层不是过滤器） |
| [BUG-942](BUG-942-requirements-parse-header-closing-delimiter-not-anchored.md) | 已修 | 2026-12-22 | BUG-942：`parseHeader` 的闭合 `---` 不锚行尾：`---junk` 被 `/req check` 当合法头，`/prd check` 判缺头 |
| [BUG-941](BUG-941-deliverables-catalog-counts-never-validated-or-recomputed.md) | 已修 | 2026-12-22 | BUG-941：catalog 的 `counts` 从不校验/重算：篡改后 entries 未变就永久保留假数 |
| [BUG-939](BUG-939-requirements-check-ac-number-parent-section-mismatch-undetected.md) | 已修 | 2026-12-22 | BUG-939：`/req check` 不校验 AC 编号与所在 REQ 小节一致，`/prd check` 判红——同一个 AC 两套判据分裂 |
| [BUG-930](BUG-930-delivery-mode-bad-quote-silently-falls-back-to-productized.md) | 已修 | 2026-12-22 | BUG-930：meta 标量坏引号被折成「未声明」：`deliveryMode` 静默回落 `productized` 跳过整道交付闸门；`productType` 同根回落 company 默认 |
| [BUG-946](BUG-946-attention-empty-state-still-claims-all-clear-when-follow-stream-errored.md) | 已修 | 2026-12-22 | BUG-946：AttentionTab 流断时仍同时显示空态「暂无待你拍板的事项」——`hasBoundary` 没有 streamError 维度 |
| [BUG-943](BUG-943-pick-self-seat-session-prefers-cwd-less-row-over-exact-cwd-match.md) | 已修 | 2026-12-22 | BUG-943：`pickSelfSeatSession` 把 cwd 缺失的 self 行与精确匹配行同权、按 `find` 顺序——较新的无 cwd self 会话赢过同 cwd 正确席位，采纳/拒绝重新跨工作区错投 |
| [BUG-938](BUG-938-attention-source-cwd-arrival-same-key-keeps-stale-cross-workspace.md) | 已修 | 2026-12-22 | BUG-938：`createMergedAttentionObservable`：cwd 从 undefined 变已知但候选集不变时 `syncFromSessions` 提前 return → 跨工作区 live attention 留在角标快照里（最长 15s；refreshMs:0 时永久） |
| [BUG-931](BUG-931-attention-subagent-view-ownasks-jumpto-wrong-session-after-bug-922.md) | 已修 | 2026-12-22 | BUG-931：子代理主视图：follow 实际跟的是 lead，AttentionTab 却把 ownAsks 的 jumpTo 写成子代理——lead 的挂起审批/问询被错标、点「去处理」跳错会话 |
| [BUG-929](BUG-929-r5-credentials-gate-read-callee-list-too-narrow.md) | 已修 | 2026-12-22 | BUG-929：R5 凭据门禁只认 5 个 fs 读函数名——`createReadStream` / `fs.promises.open` 读 `.credentials.yaml` 零违规 |
| [BUG-928](BUG-928-r5-credentials-gate-file-level-literal-early-return.md) | 已修 | 2026-12-22 | BUG-928：R5 凭据门禁的文件级早退：源码里没有完整 `.credentials.yaml` 字面量就整文件 `return []`——拼接/helper 绕过 |
| [BUG-927](BUG-927-r5-credentials-taint-lost-inside-any-block-with-local-decl.md) | 已修 | 2026-12-22 | BUG-927：R5 凭据 taint 在「含任意局部声明的 block」内整段失效——`shadowed.size === 0` 的全局闸 |
| [BUG-926](BUG-926-r5-credentials-gate-blind-to-fs-read-aliases.md) | 已修 | 2026-12-22 | BUG-926：R5 凭据门禁只按源码标识符名识别 fs 读调用——`readFileSync as rf` 别名零违规 |
| [BUG-925](BUG-925-fix-evidence-inline-eval-blacklist-misses-version-flag.md) | 已修 | 2026-12-21 | BUG-925：fix-evidence 的 INLINE_EVAL_FLAG 黑名单漏 --version——pnpm exec tsx --version 被当「红/绿证据命令」放行 |
| [BUG-924](BUG-924-safe-company-workspace-id-preferred-branch-skips-duty-path-check.md) | 已修 | 2026-12-21 | BUG-924：safeCompanyWorkspaceId 的 preferred 分支不按 workspaceId 回查 path——duty-workspace 的 workspaceId 被守卫放行，startSession 可落回 duty-workspace |
| [BUG-923](BUG-923-dist-freshness-missing-manual-sha-skips-manual-check-and-prints-false-pass.md) | 已修 | 2026-12-21 | BUG-923：dist-freshness 缺 manualSha256 时整段跳过手册校验并印「manual sha 一致」的假绿——手册不在盘上也 PASS |
| [BUG-922](BUG-922-subagent-view-attention-tab-uses-leadid-duplicate-and-wrong-jump.md) | 已修 | 2026-12-21 | BUG-922：子代理主视图下 AttentionTab 用 leadId 重建本会话待办——同一条待办两行，且「去处理」跳到 lead 根会话 |
| [BUG-921](BUG-921-hub-consult-provider-default-timeout-cancels-30min-duty-turn.md) | 已修 | 2026-12-21 | BUG-921：Hub consult 的 provider 默认 120s 超时会 cancel 掉 30 分钟预算的值班回合——长 consult 一律 timed out 并被 abort |
| [BUG-920](BUG-920-company-node-certification-malformed-credentials-leaks-api-key-line.md) | 已修 | 2026-12-21 | BUG-920：company-node-certification 的 readApiKey 直接 parse(credentials) 无 try/catch——malformed YAML 把含 API key 的源行打到 stderr（BUG-881 同类） |
| [BUG-919](BUG-919-restore-record-file-bypasses-company-write-gate-on-revoke-recovery.md) | 已修 | 2026-12-21 | BUG-919：restoreRecordFile 是唯一不带 assertCompanyWritesAllowed 的 cultivation 写入口——写闸 block 时 recoverPendingRevoke 仍把记录改回旧全文 |
| [BUG-918](BUG-918-workspace-inside-dsh-home-allows-model-write-to-host-methods.md) | 已修 | 2026-12-21 | BUG-918：validateCompanyHome 未拒 workspace 位于 DSH_HOME 之内——选在 DSH_HOME/company 时围栏放行模型写 host 权威 methods/identity |
| [BUG-917](BUG-917-hub-server-wait-for-message-does-not-treat-sent-as-terminal.md) | 已修 | 2026-12-21 | BUG-917：waitForMessage 的 isTerminal 不含 sent——对 notice 的 ?wait= 长轮询要等到超时才返回（实测 511ms） |
| [BUG-916](BUG-916-duty-shell-consult-ensures-session-after-abort.md) | 已修 | 2026-12-21 | BUG-916：DutyShell.consult 在已 abort 的 signal 下仍先 ensure（打开/恢复值班会话）才检查 abort——取消后仍产生副作用 |
| [BUG-915](BUG-915-delivery-check-drafts-prefix-allows-traversal-relative-paths.md) | 已修 | 2026-12-21 | BUG-915：validateDeliveryRules 只查 file.startsWith('drafts/')——drafts/../../kb/company.md 这样的穿越能通过前缀检查 |
| [BUG-914](BUG-914-validate-delivery-rules-typeerror-on-null-document-rule.md) | 已修 | 2026-12-21 | BUG-914：validateDeliveryRules 遇到 documents:{sow:null} 抛 TypeError——坏形状规则不是结构化 problem，/delivery check 直接崩 |
| [BUG-913](BUG-913-project-context-sessions-grandchild-of-archived-subagent-remains-candidate.md) | 已修 | 2026-12-21 | BUG-913：projectContextSessions 只查直接 parentId 是否归档——已归档子代理的孙代仍进培养背景候选 |
| [BUG-912](BUG-912-startup-options-watch-keeps-watchers-when-workspace-becomes-unsyncable.md) | 已修 | 2026-12-21 | BUG-912：StartupOptionsWatch.sync 在 workspace 变得不可同步时直接 return null，不 forget 已布的 watcher（dispose 前泄漏） |
| [BUG-911](BUG-911-classify-docker-impact-misses-container-entry-dependencies.md) | 已修 | 2026-12-21 | BUG-911：classifyDockerImpact 的 full globs 漏掉容器入口的直接依赖（team.ts / repository-layout.ts）——改它们不触发 docker 验证 |
| [BUG-910](BUG-910-spec-duplicates-scans-only-spec-ts.md) | 已修 | 2026-12-21 | BUG-910：spec-duplicates 只扫 .spec.ts——同内容的 .test.ts / .spec.tsx 复制不红（扫描全集只剩 1 个文件） |
| [BUG-909](BUG-909-shipped-shape-scrub-dev-paths-fail-open-on-unclosed-comment.md) | 已修 | 2026-12-21 | BUG-909：scrubDevPaths 的「在 CSS 注释内」判据 fail-open——未闭合 /* 与后文 */ 之间会被静默改写 |
| [BUG-908](BUG-908-hub-notice-outbox-dedupkey-reuses-stale-hub-url-entry.md) | 已修 | 2026-12-21 | BUG-908：enqueueHubNotice 同 dedupKey 换 hubUrl 仍返回 true 却保留旧 URL 的旧条目——新通知被静默丢弃 |
| [BUG-907](BUG-907-rotate-seats-credentials-lock-never-takes-over-dead-pid-stale-lock.md) | 已修 | 2026-12-21 | BUG-907：withCredentialsLockSync 不接管死 PID 的 stale lock——rotate-seats 卡 5s 后报 credentials file is locked，只能手工删锁 |
| [BUG-906](BUG-906-blank-mainview-falls-back-to-other-workspace-company-session.md) | 已修 | 2026-12-21 | BUG-906：blank mainView 被候选过滤后 pickCompanySessionTarget 回落到另一工作区的公司会话——当前工作区锚点被丢掉 |
| [BUG-905](BUG-905-pick-self-seat-session-returns-undefined-for-cwd-less-match.md) | 已修 | 2026-12-21 | BUG-905：pickSelfSeatSession 在 primaryCwd 已知而 self 会话行 cwd 缺失时返回 undefined——BUG-892 的收紧把可用的 self 会话也挡掉 |
| [BUG-904](BUG-904-derive-four-buckets-needs-owner-duplicates-with-attention-question.md) | 已修 | 2026-12-21 | BUG-904：同 dutySessionId 两条 needs-owner + 一条 attention question 时三行同时入桶，actionableCount 多算 2 |
| [BUG-903](BUG-903-bound-collaboration-inbox-excludes-seen-notice-ids-from-byte-budget.md) | 已修 | 2026-12-21 | BUG-903：boundCollaborationInbox 的字节预算漏了 seenNoticeIds/outboundConsults——bound 后仍 >1MB，越过 2MiB 读上限时四桶整页消失 |
| [BUG-902](BUG-902-prd-check-accepts-legacy-verification-enum-on-headings-prd.md) | 已修 | 2026-12-21 | BUG-902：headings PRD 接受旧 json-ledger 专属 verification: demo\|review——判据宽于模板合同 |
| [BUG-901](BUG-901-prd-check-source-quoted-flow-list-diverges-from-requirements-check.md) | 已修 | 2026-12-21 | BUG-901：source: ["MR-001"] 在 /req check 通过、/prd check 判红——列表引号解析双投影 |
| [BUG-900](BUG-900-requirements-check-layers-split-diverges-from-validate-product-type-layers.md) | 已修 | 2026-12-21 | BUG-900：layers: 的空白/分号写法被 validateProductTypeLayers 接受、却被 checkRequirements 判未知层——同一 meta 两套分隔符解析 |
| [BUG-899](BUG-899-company-frames-drop-follow-snapshot-hasmore.md) | 已修 | 2026-12-21 | BUG-899：companyFrames 丢掉 follow 快照的 hasMore——窗口外审批/问询静默消失，AttentionTab 空态仍称「暂无待你拍板」 |
| [BUG-898](BUG-898-lead-session-pulse-live-projection-drops-summary-merge.md) | 已修 | 2026-12-21 | BUG-898：lead 会话 live 投影缺 companySessionPulse 键时不回落 summary——DeliverablesTab 的失效键恒 undefined，present 后索引不重读 |
| [BUG-897](BUG-897-ledger-archive-audit-true-swallowed-by-dir-veto.md) | 已修 | 2026-12-21 | BUG-897：archive 审计 true 被遗留 dirVeto 永久吞掉——成功回执、presentedOf 仍 false，命令面无法翻案 |
| [BUG-896](BUG-896-verifier-penalty-regex-cjk-word-boundary-dead.md) | 已修 | 2026-12-21 | BUG-896：verifier prompt 的「惩罚倍数」中文审计规则被 `\b` 废掉——`惩罚：扣 20 分` / `加权得分` / `扣 5 分` 全部 0 violations |
| [BUG-895](BUG-895-guard-scan-multiline-it-and-nested-each-missed.md) | 已修 | 2026-12-21 | BUG-895：`bugGuards` / `guard-red-record` 只按单行扫 `it\|test\|describe`——多行 `it(` 与嵌套 `.each(...)` 的守卫声明完全漏检 |
| [BUG-894](BUG-894-hub-duty-epoch-switch-skips-recover-reruns-claimed-consult.md) | 已修 | 2026-12-21 | BUG-894：Hub 实例中途切换只重置 cursor、不再跑 `recover`——新 Hub 里 `claimed` 的 consult 租约到期后被重跑（重复执行） |
| [BUG-893](BUG-893-duty-failed-reply-recorded-as-tier1-answered.md) | 已修 | 2026-12-21 | BUG-893：duty 的失败回复（timeout / blocked / error / empty）仍写成 `tier1-answered`——HQ 显示成「分身代答」并掩盖 diagnostic |
| [BUG-892](BUG-892-hq-bucket3-self-session-cross-workspace-fallback.md) | 已修 | 2026-12-21 | BUG-892：HQ Bucket 3 的 `selfSessionId` 回退 `matches[0]` 会跨工作区投递采纳/拒绝命令——合法建议永远采纳不了 / 可能改错工作区 |
| [BUG-891](BUG-891-ci-security-gates-only-unknown-id-runs-zero-gates-exit-0.md) | 已修 | 2026-12-21 | BUG-891：`ci-security-gates/run-gates.ts` 的 `--only` 不校验取值——未知/空 id → 0 闸 → `exit 0` PASS |
| [BUG-890](BUG-890-preset-required-config-volatile-filter-drops-required-fields.md) | 已修 | 2026-12-21 | BUG-890：`preset-required-config` 的 Volatile 过滤把真正 `.required().volatile()` 的字段整行删掉——speech-to-text 的必填 `defaultProvider` 不再被要求 |
| [BUG-889](BUG-889-client-viewer-seats-remote-without-url-shown-as-local.md) | 已修 | 2026-12-21 | BUG-889：BUG-860 之后 Hub 席位可无 `url`，客户端 `viewerSeatsFromCollaboration` 仍把无 url 的 remote 当「本节点 local」——HQ 席位墙整面错位 |
| [BUG-888](BUG-888-cap-signoff-requests-slice-minus-zero-decided-never-evicted.md) | 已修 | 2026-12-21 | BUG-888：`capSignoffRequests` 的 `decided.slice(-room)` 在 `room === 0` 时退化成 `slice(0)`——50 条 open 后 decided 记录永不淘汰、每席上限被绕过 |
| [BUG-887](BUG-887-archive-audit-lights-live-presented-via-dirslugs.md) | 已修 | 2026-12-21 | BUG-887：`applyAuditToLedger` 对 archive 的 `presented=true` 仍写 `dirSlugs[完整目录名]`，把同名 live 交付物直接点成 presented |
| [BUG-886](BUG-886-revoke-journal-id-grammar-mismatch-permanent-conflict.md) | 已修 | 2026-12-21 | BUG-886：revoke 日志的 record id 文法与记录读取面不一致——写进去的日志自己读不回来，revoke 永久卡在 conflict |
| [BUG-885](BUG-885-outer-corrupt-bundle-blocked-codes-gap-inner-v3-hijacks-root.md) | 已修 | 2026-12-21 | BUG-885：BUG-837 修复残留——`blockedCodes` 只认 5 个 code，外层 schema 损坏的 bundle 仍被内层合法 v3 抢锚 |
| [BUG-884](BUG-884-macos-linkfile-dotdot-realpath-mismatch-bypasses-workspace-fence.md) | 已修 | 2026-12-21 | BUG-884：macOS 上「指向普通文件的软链 + `..`」被 `resolvePhysicalPath` 错算成目标父目录——围栏 allow 后内核写穿 anchor |
| [BUG-883](BUG-883-lease-renew-failure-swallowed-worker-reclaims-and-reruns-consult.md) | 已修 | 2026-12-21 | BUG-883：续约失败被吞——租约过期后同一 worker 重新 claim 并重跑整轮 consult（双执行、首答丢弃） |
| [BUG-882](BUG-882-outbound-consults-cap-50-drops-old-owner-answers-after-restart.md) | 已修 | 2026-12-21 | BUG-882：`outboundConsults` 持久只留最近 50 条——重启后旧 consult 的 owner-answer 被当「伪造通知」永久丢弃 |
| [BUG-881](BUG-881-prepare-env-malformed-credentials-yaml-leaks-api-key-line.md) | 已修 | 2026-12-21 | BUG-881：`prepare-env` 的 `parse(credentials)` 无 try/catch——malformed credentials 的 YAMLParseError 把含 API key 的源行原样打到 stderr |
| [BUG-880](BUG-880-verify-docker-artifact-check-or-short-circuit-false-pass.md) | 已修 | 2026-12-21 | BUG-880：`verify-docker` 的 `artifactCheck` 里 `\|\| command -v bwrap` 短路掉前面所有 `test -s`——0 字节产物也 PASS |
| [BUG-879](BUG-879-g-b1-missing-manifest-unversioned-skips-version-consistency-check.md) | 已修 | 2026-12-21 | BUG-879：`g-b1` 在 manifest 缺失/损坏时折成 `unversioned` 并跳过版本一致性检查——未登记版本照样 PASS |
| [BUG-878](BUG-878-g-b3-taint-window-anchors-only-first-untrusted-read.md) | 已修 | 2026-12-21 | BUG-878：`g-b3 --taint-window N` 只把窗口锚在**第一条**不可信读——后续不可信读之后的风险链漏判（假 PASS） |
| [BUG-877](BUG-877-team-ps-regex-whitespace-gap-breaks-orphan-node-and-launcher-ownership.md) | 已修 | 2026-12-21 | BUG-877：ps 身份正则 `(?:^\|[\\/])` 漏了空格——`dev:team --restart` 的孤儿节点清理与 launcher 归属双失效 |
| [BUG-876](BUG-876-dev-company-chmod-after-createwritestream-enoent-crashes-startup.md) | 已修 | 2026-12-21 | BUG-876：`pnpm company` 每次启动在 `chmodSync(logPath)` 处 ENOENT 崩溃——`createWriteStream` 是异步建文件，BUG-866 的 0600 修复引入的回归 |
| [BUG-874](BUG-874-tracked-secrets-misses-yaml-block-scalar-indent-blank-and-comment-forms.md) | 已修 | 2026-12-21 | BUG-874：`tracked-secrets` 的 YAML 块标量仍漏 `\|2` 显式缩进 / 空首行 / 行尾注释三种合法写法 |
| [BUG-873](BUG-873-fix-evidence-accepts-inline-eval-as-reproducible-red-green-command.md) | 已修 | 2026-12-21 | BUG-873：`fix-evidence` 把 `pnpm exec tsx -e 'console.log(1)'` 这类内联求值当「可复跑红/绿证据」放行 |
| [BUG-872](BUG-872-signoff-inbox-read-path-global-cap-50-drops-per-seat-open-requests.md) | 已修 | 2026-12-21 | BUG-872：`parseSignoffList` 读回仍用全局 `capRecent(50)`——BUG-857 的按席位保留在重启读回时被撤销，别人的待签核请求被静默删掉 |
| [BUG-871](BUG-871-hub-restore-keeps-instance-id-and-seq-rolls-back-cursors-skip-notices.md) | 已修 | 2026-12-21 | BUG-871：Hub 从备份恢复后 `instanceId` 不变而 `seq` 回退——活体 worker 的 cursor 与收件箱 `lastNoticeSeq` 永久跳过恢复后的新消息 |
| [BUG-870](BUG-870-hub-docs-stale-local-copy-overwrites-newer-hub-doc-without-conflict.md) | 已修 | 2026-12-21 | BUG-870：hub-docs 不认 baseline——未改动的本地旧副本被当「本地编辑」，拿刚列出的新版 If-Match 静默覆盖 Hub 新内容 |
| [BUG-869](BUG-869-hub-docs-two-root-local-delete-never-propagates-and-resurrects.md) | 已修 | 2026-12-21 | BUG-869：hub-docs 双根（owner + duty）下 owner 本地删除被另一根残留挡住——tombstone 不发、下一秒被拉回复活 |
| [BUG-868](BUG-868-posix-backslash-filename-symlink-bypasses-workspace-fence.md) | 已修 | 2026-12-21 | BUG-868：POSIX 反斜杠文件名被当路径分隔符——工作区内 `evil\link` 软链让围栏判 `allow` 并写穿盘外 |
| [BUG-867](BUG-867-repo-gates-blindspots-vendor-gitlink-guard-red-replay-layering-prepush-diagnose.md) | 已修 | 2026-12-21 | BUG-867：仓级门禁与工具盲区——`vendor-pin`、负例留证、`replay`、分层、`fix-evidence`、`pre-push` 与探针 |
| [BUG-866](BUG-866-team-migration-yaml-parse-drops-records-and-shipped-shape-corrupts-runtime-js.md) | 已修 | 2026-12-21 | BUG-866：迁移 YAML 解析丢培养记录、`shipped-shape` 改写运行时 JS 串、发布与 pin 事务缺口及未缓冲日志漏令牌 |
| [BUG-865](BUG-865-deploy-scripts-non-atomic-restore-swallowed-restart-token-loss-and-pid-mis-kill.md) | 已修 | 2026-12-21 | BUG-865：部署/开发脚本缺陷——非原子恢复、吞重启失败、令牌轮换丢明文、悬空软链崩溃与 PID 误杀 |

## L1 冷账摘要

- 已剪枝 825 张（区间：BUG-001..BUG-211、BUG-213..BUG-716、BUG-755..BUG-864）；通过 [../ledger.json](../ledger.json) + `pnpm backlog:history -- BUG-NNN+` 按需还原 L2 原文。
