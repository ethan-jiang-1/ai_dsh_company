# fixed_bugs/ · 已修复缺陷卡（L0 热池）

从 [`../../bugs/`](../../bugs/README.md) 迁入；迁卡边界见 [AGENTS.md](AGENTS.md)。本页独占本目录 L0 活卡索引（共 212 张）；L1 冷账见 [../ledger.json](../ledger.json)，L2 原文回溯运行 `pnpm backlog:history -- BUG-NNN+`。归档总枢见 [`../README.md`](../README.md)，制度见 [`../../README.md`](../../README.md)。

## L0 热池清单（按编号倒序）

| BUG | 状态 | opened | 标题 |
|---|---|---|---|
| [BUG-913](BUG-913-project-context-sessions-grandchild-of-archived-subagent-remains-candidate.md) | 已修 | 2026-12-21 | BUG-913：projectContextSessions 只查直接 parentId——已归档子代理的孙代仍在候选 |
| [BUG-912](BUG-912-startup-options-watch-keeps-watchers-when-workspace-becomes-unsyncable.md) | 已修 | 2026-12-21 | BUG-912：StartupOptionsWatch 不可同步时 early return 不 forget watcher |
| [BUG-921](BUG-921-hub-consult-provider-default-timeout-cancels-30min-duty-turn.md) | 已修 | 2026-12-21 | BUG-921：Hub consult 的 provider 默认 120s 超时 cancel 掉 30 分钟预算的值班回合 |
| [BUG-917](BUG-917-hub-server-wait-for-message-does-not-treat-sent-as-terminal.md) | 已修 | 2026-12-21 | BUG-917：hub-server waitForMessage isTerminal 不含 sent——notice wait 等到超时 |
| [BUG-916](BUG-916-duty-shell-consult-ensures-session-after-abort.md) | 已修 | 2026-12-21 | BUG-916：DutyShell.consult 已 abort 仍先 ensure 值班会话 |
| [BUG-922](BUG-922-subagent-view-attention-tab-uses-leadid-duplicate-and-wrong-jump.md) | 已修 | 2026-12-21 | BUG-922：子代理主视图下 AttentionTab 用 leadId 重建本会话待办——两行重复、去处理跳 lead 根 |
| [BUG-906](BUG-906-blank-mainview-falls-back-to-other-workspace-company-session.md) | 已修 | 2026-12-21 | BUG-906：blank mainView 被过滤后回落到另一工作区的公司会话 |
| [BUG-905](BUG-905-pick-self-seat-session-returns-undefined-for-cwd-less-match.md) | 已修 | 2026-12-21 | BUG-905：pickSelfSeatSession 在 self 行 cwd 缺失时返回 undefined |
| [BUG-904](BUG-904-derive-four-buckets-needs-owner-duplicates-with-attention-question.md) | 已修 | 2026-12-21 | BUG-904：同 duty ≥2 needs-owner + question → 三行重复、actionableCount 多算 |
| [BUG-899](BUG-899-company-frames-drop-follow-snapshot-hasmore.md) | 已修 | 2026-12-21 | BUG-899：companyFrames 丢 follow 快照 hasMore——窗口外审批/问询静默消失 |
| [BUG-898](BUG-898-lead-session-pulse-live-projection-drops-summary-merge.md) | 已修 | 2026-12-21 | BUG-898：lead live 投影缺 companySessionPulse 时不回落 summary——present 后索引不重读 |
| [BUG-908](BUG-908-hub-notice-outbox-dedupkey-reuses-stale-hub-url-entry.md) | 已修 | 2026-12-21 | BUG-908：hub-notice-outbox 同 dedupKey 换 hubUrl 仍保留旧 URL 条目 |
| [BUG-903](BUG-903-bound-collaboration-inbox-excludes-seen-notice-ids-from-byte-budget.md) | 已修 | 2026-12-21 | BUG-903：boundCollaborationInbox 字节预算漏 seenNoticeIds/outboundConsults |
| [BUG-897](BUG-897-ledger-archive-audit-true-swallowed-by-dir-veto.md) | 已修 | 2026-12-21 | BUG-897：archive 审计 true 被遗留 dirVeto 吞掉——成功回执但 presentedOf 仍 false |
| [BUG-924](BUG-924-safe-company-workspace-id-preferred-branch-skips-duty-path-check.md) | 已修 | 2026-12-21 | BUG-924：safeCompanyWorkspaceId 的 preferred 分支不按 workspaceId 回查 path——duty-workspace 的 workspaceId 被放行 |
| [BUG-920](BUG-920-company-node-certification-malformed-credentials-leaks-api-key-line.md) | 已修 | 2026-12-21 | BUG-920：company-node-certification 的 parse(credentials) 无 try/catch——malformed YAML 把 API key 行打到 stderr |
| [BUG-919](BUG-919-restore-record-file-bypasses-company-write-gate-on-revoke-recovery.md) | 已修 | 2026-12-21 | BUG-919：restoreRecordFile 缺 assertCompanyWritesAllowed——写闸 block 时 recoverPendingRevoke 仍改记录 |
| [BUG-918](BUG-918-workspace-inside-dsh-home-allows-model-write-to-host-methods.md) | 已修 | 2026-12-21 | BUG-918：workspace 选在 DSH_HOME 之内时 validateCompanyHome 通过、围栏放行写 host 权威 methods/identity |
| [BUG-907](BUG-907-rotate-seats-credentials-lock-never-takes-over-dead-pid-stale-lock.md) | 已修 | 2026-12-21 | BUG-907：withCredentialsLockSync 不接管死 PID stale lock——rotate-seats 卡 5s 后失败 |
| [BUG-915](BUG-915-delivery-check-drafts-prefix-allows-traversal-relative-paths.md) | 已修 | 2026-12-21 | BUG-915：delivery-check 只查 drafts/ 前缀——drafts/../../ 穿越通过 |
| [BUG-914](BUG-914-validate-delivery-rules-typeerror-on-null-document-rule.md) | 已修 | 2026-12-21 | BUG-914：validateDeliveryRules 遇 documents:{sow:null} 抛 TypeError |
| [BUG-902](BUG-902-prd-check-accepts-legacy-verification-enum-on-headings-prd.md) | 已修 | 2026-12-21 | BUG-902：headings PRD 接受旧 verification 的 demo/review 枚举 |
| [BUG-901](BUG-901-prd-check-source-quoted-flow-list-diverges-from-requirements-check.md) | 已修 | 2026-12-21 | BUG-901：source 引号 flow 列表：/req check 过、/prd check 判红 |
| [BUG-900](BUG-900-requirements-check-layers-split-diverges-from-validate-product-type-layers.md) | 已修 | 2026-12-21 | BUG-900：layers 空白/分号：validateProductTypeLayers 过、checkRequirements 判未知层 |
| [BUG-925](BUG-925-fix-evidence-inline-eval-blacklist-misses-version-flag.md) | 已修 | 2026-12-21 | BUG-925：fix-evidence 的 INLINE_EVAL_FLAG 黑名单漏 --version——tsx --version 被当红/绿证据放行 |
| [BUG-923](BUG-923-dist-freshness-missing-manual-sha-skips-manual-check-and-prints-false-pass.md) | 已修 | 2026-12-21 | BUG-923：dist-freshness 缺 manualSha256 时跳过手册校验并印「manual sha 一致」假绿 |
| [BUG-911](BUG-911-classify-docker-impact-misses-container-entry-dependencies.md) | 已修 | 2026-12-21 | BUG-911：classifyDockerImpact 漏容器入口直接依赖（team.ts / repository-layout.ts） |
| [BUG-910](BUG-910-spec-duplicates-scans-only-spec-ts.md) | 已修 | 2026-12-21 | BUG-910：spec-duplicates 只扫 .spec.ts——.test.ts / .spec.tsx 复制不红 |
| [BUG-909](BUG-909-shipped-shape-scrub-dev-paths-fail-open-on-unclosed-comment.md) | 已修 | 2026-12-21 | BUG-909：scrubDevPaths 未闭合 /* + 后文 */ 判成注释内、静默改写 |
| [BUG-889](BUG-889-client-viewer-seats-remote-without-url-shown-as-local.md) | 已修 | 2026-12-21 | BUG-889：BUG-860 之后 Hub 席位可无 `url`，客户端 `viewerSeatsFromCollaboration` 仍把无 url 的 remote 当「本节点 local」——HQ 席位墙整面错位 |
| [BUG-885](BUG-885-outer-corrupt-bundle-blocked-codes-gap-inner-v3-hijacks-root.md) | 已修 | 2026-12-21 | BUG-885：BUG-837 修复残留——`blockedCodes` 只认 5 个 code，外层 schema 损坏的 bundle 仍被内层合法 v3 抢锚 |
| [BUG-877](BUG-877-team-ps-regex-whitespace-gap-breaks-orphan-node-and-launcher-ownership.md) | 已修 | 2026-12-21 | BUG-877：ps 身份正则 `(?:^|[\\/])` 漏了空格——`dev:team --restart` 的孤儿节点清理与 launcher 归属双失效 |
| [BUG-876](BUG-876-dev-company-chmod-after-createwritestream-enoent-crashes-startup.md) | 已修 | 2026-12-21 | BUG-876：`pnpm company` 每次启动在 `chmodSync(logPath)` 处 ENOENT 崩溃——`createWriteStream` 是异步建文件，BUG-866 的 0600 修复引入的回归 |
| [BUG-896](BUG-896-verifier-penalty-regex-cjk-word-boundary-dead.md) | 已修 | 2026-12-21 | BUG-896：verifier prompt 的「惩罚倍数」中文审计规则被 `\b` 废掉——`惩罚：扣 20 分` / `加权得分` / `扣 5 分` 全部 0 violations |
| [BUG-895](BUG-895-guard-scan-multiline-it-and-nested-each-missed.md) | 已修 | 2026-12-21 | BUG-895：`bugGuards` / `guard-red-record` 只按单行扫 `it|test|describe`——多行 `it(` 与嵌套 `.each(...)` 的守卫声明完全漏检 |
| [BUG-891](BUG-891-ci-security-gates-only-unknown-id-runs-zero-gates-exit-0.md) | 已修 | 2026-12-21 | BUG-891：`ci-security-gates/run-gates.ts` 的 `--only` 不校验取值——未知/空 id → 0 闸 → `exit 0` PASS |
| [BUG-890](BUG-890-preset-required-config-volatile-filter-drops-required-fields.md) | 已修 | 2026-12-21 | BUG-890：`preset-required-config` 的 Volatile 过滤把真正 `.required().volatile()` 的字段整行删掉——speech-to-text 的必填 `defaultProvider` 不再被要求 |
| [BUG-881](BUG-881-prepare-env-malformed-credentials-yaml-leaks-api-key-line.md) | 已修 | 2026-12-21 | BUG-881：`prepare-env` 的 `parse(credentials)` 无 try/catch——malformed credentials 的 YAMLParseError 把含 API key 的源行原样打到 stderr |
| [BUG-880](BUG-880-verify-docker-artifact-check-or-short-circuit-false-pass.md) | 已修 | 2026-12-21 | BUG-880：`verify-docker` 的 `artifactCheck` 里 `|| command -v bwrap` 短路掉前面所有 `test -s`——0 字节产物也 PASS |
| [BUG-879](BUG-879-g-b1-missing-manifest-unversioned-skips-version-consistency-check.md) | 已修 | 2026-12-21 | BUG-879：`g-b1` 在 manifest 缺失/损坏时折成 `unversioned` 并跳过版本一致性检查——未登记版本照样 PASS |
| [BUG-878](BUG-878-g-b3-taint-window-anchors-only-first-untrusted-read.md) | 已修 | 2026-12-21 | BUG-878：`g-b3 --taint-window N` 只把窗口锚在**第一条**不可信读——后续不可信读之后的风险链漏判（假 PASS） |
| [BUG-874](BUG-874-tracked-secrets-misses-yaml-block-scalar-indent-blank-and-comment-forms.md) | 已修 | 2026-12-21 | BUG-874：`tracked-secrets` 的 YAML 块标量仍漏 `|2` 显式缩进 / 空首行 / 行尾注释三种合法写法 |
| [BUG-873](BUG-873-fix-evidence-accepts-inline-eval-as-reproducible-red-green-command.md) | 已修 | 2026-12-21 | BUG-873：`fix-evidence` 把 `pnpm exec tsx -e 'console.log(1)'` 这类内联求值当「可复跑红/绿证据」放行 |
| [BUG-892](BUG-892-hq-bucket3-self-session-cross-workspace-fallback.md) | 已修 | 2026-12-21 | BUG-892：HQ Bucket 3 的 `selfSessionId` 回退 `matches[0]` 会跨工作区投递采纳/拒绝命令——合法建议永远采纳不了 / 可能改错工作区 |
| [BUG-886](BUG-886-revoke-journal-id-grammar-mismatch-permanent-conflict.md) | 已修 | 2026-12-21 | BUG-886：revoke 日志的 record id 文法与记录读取面不一致——写进去的日志自己读不回来，revoke 永久卡在 conflict |
| [BUG-893](BUG-893-duty-failed-reply-recorded-as-tier1-answered.md) | 已修 | 2026-12-21 | BUG-893：duty 的失败回复（timeout / blocked / error / empty）仍写成 `tier1-answered`——HQ 显示成「分身代答」并掩盖 diagnostic |
| [BUG-887](BUG-887-archive-audit-lights-live-presented-via-dirslugs.md) | 已修 | 2026-12-21 | BUG-887：`applyAuditToLedger` 对 archive 的 `presented=true` 仍写 `dirSlugs[完整目录名]`，把同名 live 交付物直接点成 presented |
| [BUG-882](BUG-882-outbound-consults-cap-50-drops-old-owner-answers-after-restart.md) | 已修 | 2026-12-21 | BUG-882：`outboundConsults` 持久只留最近 50 条——重启后旧 consult 的 owner-answer 被当「伪造通知」永久丢弃 |
| [BUG-888](BUG-888-cap-signoff-requests-slice-minus-zero-decided-never-evicted.md) | 已修 | 2026-12-21 | BUG-888：`capSignoffRequests` 的 `decided.slice(-room)` 在 `room === 0` 时退化成 `slice(0)`——50 条 open 后 decided 记录永不淘汰、每席上限被绕过 |
| [BUG-872](BUG-872-signoff-inbox-read-path-global-cap-50-drops-per-seat-open-requests.md) | 已修 | 2026-12-21 | BUG-872：`parseSignoffList` 读回仍用全局 `capRecent(50)`——BUG-857 的按席位保留在重启读回时被撤销，别人的待签核请求被静默删掉 |
| [BUG-870](BUG-870-hub-docs-stale-local-copy-overwrites-newer-hub-doc-without-conflict.md) | 已修 | 2026-12-21 | BUG-870：hub-docs 不认 baseline——未改动的本地旧副本被当「本地编辑」，拿刚列出的新版 If-Match 静默覆盖 Hub 新内容 |
| [BUG-869](BUG-869-hub-docs-two-root-local-delete-never-propagates-and-resurrects.md) | 已修 | 2026-12-21 | BUG-869：hub-docs 双根（owner + duty）下 owner 本地删除被另一根残留挡住——tombstone 不发、下一秒被拉回复活 |
| [BUG-883](BUG-883-lease-renew-failure-swallowed-worker-reclaims-and-reruns-consult.md) | 已修 | 2026-12-21 | BUG-883：续约失败被吞——租约过期后同一 worker 重新 claim 并重跑整轮 consult（双执行、首答丢弃） |
| [BUG-894](BUG-894-hub-duty-epoch-switch-skips-recover-reruns-claimed-consult.md) | 已修 | 2026-12-21 | BUG-894：Hub 实例中途切换只重置 cursor、不再跑 `recover`——新 Hub 里 `claimed` 的 consult 租约到期后被重跑（重复执行） |
| [BUG-871](BUG-871-hub-restore-keeps-instance-id-and-seq-rolls-back-cursors-skip-notices.md) | 已修 | 2026-12-21 | BUG-871：Hub 从备份恢复后 `instanceId` 不变而 `seq` 回退——活体 worker 的 cursor 与收件箱 `lastNoticeSeq` 永久跳过恢复后的新消息 |
| [BUG-884](BUG-884-macos-linkfile-dotdot-realpath-mismatch-bypasses-workspace-fence.md) | 已修 | 2026-12-21 | BUG-884：macOS 上「指向普通文件的软链 + `..`」被 `resolvePhysicalPath` 错算成目标父目录——围栏 allow 后内核写穿 anchor |
| [BUG-868](BUG-868-posix-backslash-filename-symlink-bypasses-workspace-fence.md) | 已修 | 2026-12-21 | BUG-868：POSIX 反斜杠文件名被当路径分隔符——工作区内 `evil\link` 软链让围栏判 `allow` 并写穿盘外 |
| [BUG-867](BUG-867-repo-gates-blindspots-vendor-gitlink-guard-red-replay-layering-prepush-diagnose.md) | 已修 | 2026-12-21 | BUG-867：仓级门禁与工具盲区——`vendor-pin`、负例留证、`replay`、分层、`fix-evidence`、`pre-push` 与探针 |
| [BUG-866](BUG-866-team-migration-yaml-parse-drops-records-and-shipped-shape-corrupts-runtime-js.md) | 已修 | 2026-12-21 | BUG-866：迁移 YAML 解析丢培养记录、`shipped-shape` 改写运行时 JS 串、发布与 pin 事务缺口及未缓冲日志漏令牌 |
| [BUG-865](BUG-865-deploy-scripts-non-atomic-restore-swallowed-restart-token-loss-and-pid-mis-kill.md) | 已修 | 2026-12-21 | BUG-865：部署/开发脚本缺陷——非原子恢复、吞重启失败、令牌轮换丢明文、悬空软链崩溃与 PID 误杀 |
| [BUG-864](BUG-864-multinode-hq-bucket3-role-mismatch-stale-buckets-picker-and-startup-lockup.md) | 已修 | 2026-12-21 | BUG-864：多节点 HQ Bucket 3 角色错配失败、四桶不自动刷新、preset 选择器漏 `{ force: true }` 与 `StrategyPanel` 永久锁死 |
| [BUG-863](BUG-863-client-side-fork-misroute-subagent-guide-drop-and-dated-draft-starvation.md) | 已修 | 2026-12-21 | BUG-863：客户端 `side`/fork 误投父会话、支援子代理丢 Guide/@/快捷键且 `live-matter-desk` 饿死日期草稿 |
| [BUG-862](BUG-862-hub-pulse-sync-optout-consent-leak-unserialized-clobber-and-inverted-500.md) | 已修 | 2026-12-21 | BUG-862：`hub-pulse-sync.ts` 退订静默泄漏同意、无锁竞态覆盖 `collaboration.json` 且开启失败返反转成功 |
| [BUG-861](BUG-861-hub-provider-timeout-misclassified-ack-drops-answer-and-cancel-ignored.md) | 已修 | 2026-12-21 | BUG-861：`provider.ts` Hub 咨询超时误标为 `aborted`、`ackHub` 失败丢已收答案且无瞬态重试与取消 |
| [BUG-860](BUG-860-hub-seat-sync-drops-empty-endpoint-seats-downgrades-to-spawn.md) | 已修 | 2026-12-21 | BUG-860：`collaborationWithHubSeats` 丢弃缺可选 `endpoint` 的 Hub 席位，将远端咨询静默降级为本地 `spawn` |
| [BUG-859](BUG-859-company-disk-independence-allows-equal-and-reversed-duty-nesting.md) | 已修 | 2026-12-21 | BUG-859：`companyDiskIndependenceProblem` 放行 `dutyWorkspace === ownerWorkspace` 与反向嵌套 `owner` 在 `duty` 内 |
| [BUG-858](BUG-858-hub-outbox-deletes-durable-notices-on-transient-408-401-404.md) | 已修 | 2026-12-21 | BUG-858：`BUG-821` 回归——`isPermanentHubNoticeError` 在瞬态 `408`/`401`/`404` 下永久删除 durable 通知 |
| [BUG-857](BUG-857-signoff-request-cross-seat-overwrite-receipt-diversion-and-fifo-eviction.md) | 已修 | 2026-12-21 | BUG-857：`upsertSignoffRequest` 允许跨席位覆盖打开中的签核请求、劫持回执并触发全局 FIFO 驱逐 DoS |
| [BUG-856](BUG-856-duty-agent-phantom-toolname-breaks-ask-user-question-filter.md) | 已修 | 2026-12-21 | BUG-856：`BUG-823` 幻影字段——`duty-agent.ts` 读取不存在的 `message.toolName` 致 `ask_user_question` 过滤成死代码 |
| [BUG-855](BUG-855-hub-messages-cursor-regression-longpoll-hotspin-and-notice-starvation.md) | 已修 | 2026-12-21 | BUG-855：`BUG-820` 回归——`GET /messages` 游标倒退、长轮询 40 req/s 空转且 `LIMIT 1000` 饿死通知 |
| [BUG-854](BUG-854-runtime-guard-lease-leak-unowned-unblock-and-frozen-duty-tier1-scope.md) | 已修 | 2026-12-21 | BUG-854：`dataBlocked` 启动泄漏写锁、无主 `unblockCompanyWrites()` 误清他 fiber 停写且 `tier1Scope` 启动冻结 |
| [BUG-853](BUG-853-playwright-mcp-network-response-and-download-bypass-readonly-fence.md) | 已修 | 2026-12-21 | BUG-853：Playwright MCP `browser_network_request` 响应体保存与自动下载绕过 `read-only` 围栏 |
| [BUG-852](BUG-852-cultivation-scope-fallthrough-live-cwd-and-readonly-mkdir.md) | 已修 | 2026-12-21 | BUG-852：`cultivation.ts` `companyScopeOf` 在 `headerCwd` 位于盘外时回落信任可变 `liveCwd`，且 `read-only` 下先行 `mkdirSync` |
| [BUG-851](BUG-851-compliance-guards-roster-reads-nearest-decoy-org-md.md) | 已修 | 2026-12-21 | BUG-851：`compliance-guards.ts` 编制校验读最近诱饵 `org.md` 且裸 `readFileSync` 跟软链 |
| [BUG-850](BUG-850-eval-verifiers-fail-open-calibration-exit-path-bypass-and-dataset-hash-gaps.md) | 已修 | 2026-12-21 | BUG-850：行为评测与校准裁判三重 fail-open——`--live` 拒绝却退 `0`、矛盾判决翻绿、轨迹与基线锁版旁路 |
| [BUG-849](BUG-849-preset-required-config-blind-to-type-alias-configs-and-patch-replacements.md) | 已修 | 2026-12-21 | BUG-849：`preset-required-config` 对全部 15 个 `export type Config` 包失明且漏扫顶层替换行与未登记 preset |
| [BUG-848](BUG-848-secret-scanning-gates-bypassed-by-typed-ts-camel-suffix-yaml-blocks-and-urls.md) | 已修 | 2026-12-21 | BUG-848：密钥门禁漏带类型 TS 常量、驼峰角色后缀、YAML 块标量、多 `Bearer` 行与 Basic/query URL |
| [BUG-847](BUG-847-restore-local-tar-nested-symlink-and-cross-volume-hardlink-bypass.md) | 已修 | 2026-12-21 | BUG-847：`restore-local.sh` 归档校验漏嵌套软链与跨卷硬链，致 `root` 任意文件覆写与跨卷窃取 Hub SQLite |
| [BUG-846](BUG-846-rotate-seat-tokens-misses-remote-connection-browser-session-cookie.md) | 已修 | 2026-12-21 | BUG-846：`rotate-seat-tokens --revoke-browser` 漏吊销 `client-remote-connection/browser-session`（30 天配对 Cookie 持续有效）且写凭据无锁 |
| [BUG-845](BUG-845-multinode-hq-bucket1-crash-key-collision-and-duty-workspace-hijack.md) | 已修 | 2026-12-21 | BUG-845：多节点 HQ Bucket 1 冷子代理崩溃、React key 碰撞与压制 `needs-owner`，且开新会话落入 `duty-workspace` 绕过 `BUG-812` |
| [BUG-844](BUG-844-viewer-seats-store-non-company-mainview-corruption-and-cold-boot-freeze.md) | 已修 | 2026-12-21 | BUG-844：`viewerSeatsStore` 遇非公司 `mainView` 被重置为单机 `ceo`，且瞬态读盘失败致冷启动永久冻结 |
| [BUG-843](BUG-843-signoff-tool-blocks-side-fork-sessions-precedence-hijack-and-early-return.md) | 已修 | 2026-12-21 | BUG-843：`request_signoff` 误封 `side`/fork 根会话、模型参数抢先用户轮劫持请求、早退丢回执且漏查写锁 |
| [BUG-842](BUG-842-hub-consult-lease-split-brain-unfenced-result-and-recover-rerun.md) | 已修 | 2026-12-21 | BUG-842：Hub consult 10m 租约与 30m 轮次脑裂、`postResult` 无 `claimToken` 围栏且 `recoverClaimed` 反向重跑 |
| [BUG-841](BUG-841-hub-docs-sync-overwrites-local-edits-destroys-recreated-docs-and-resurrects-deletes.md) | 已修 | 2026-12-21 | BUG-841：`hub-docs.ts` 同步状态机三重数据破坏——二次拉取窗口覆写编辑、重启删重建文档、本地删除复活 |
| [BUG-840](BUG-840-hub-docs-tombstone-delete-bypasses-host-and-shared-owner-guards.md) | 已修 | 2026-12-21 | BUG-840：`hub-docs.ts` 的 `doc.deleted` 分支置于 `ownerSeat`/`sharedDocOwner` 守卫之前，可删除工作区内任意文件 |
| [BUG-839](BUG-839-shared-doc-paths-omits-mrd-prd-strs-blocks-multinode-prd.md) | 已修 | 2026-12-21 | BUG-839：`sharedDocOwner` 漏白名单 `mrd.md`、`prd.md`、`strs.md`，多节点模式下 VP-Eng 永被阻断无法写 PRD |
| [BUG-838](BUG-838-duty-owner-answer-broken-by-dsh-time-context-user-messages.md) | 已修 | 2026-12-21 | BUG-838：`BUG-823` 回归——真 DSH `time-context`/`runtime-context` 消息使 `ownerAnswerOrigin` 与文本回退 100% 失效 |
| [BUG-837](BUG-837-session-company-root-skips-schema-corrupt-and-symlink-outer-bundle.md) | 已修 | 2026-12-21 | BUG-837：`session-company-root.ts` 跳过外层 Schema 损坏或软链/目录形态 `bundle.json`，绕过写锁锚定 |
| [BUG-836](BUG-836-safe-file-lexical-resolve-escape-and-root-symlink-walk.md) | 已修 | 2026-12-21 | BUG-836：`safe-file.ts` 词法 `resolve` 折叠 `symlink/..` 致盘外建档，且 `listPlainTextFilesInside` 漏根软链校验 |
| [BUG-835](BUG-835-decoy-path-alias-defeats-default-cwd-fence-for-glob-grep-playwright.md) | 已修 | 2026-12-21 | BUG-835：开放参数诱饵别名 `ParseGap` 击穿 `glob`/`grep` 与 Playwright MCP 默认 `cwd` 围栏 |
| [BUG-834](BUG-834-cultivation-records-and-signoffs-writable-by-models.md) | 已修 | 2026-12-21 | BUG-834：`cultivation/records`、`records-archive` 与 `signoffs` 目录未入写围栏，模型可伪造纠偏与签核 |
| [BUG-833](BUG-833-macos-case-insensitive-realpath-bypasses-fence-and-root-guards.md) | 已修 | 2026-12-21 | BUG-833：macOS 大小写不敏感路径下 `realpathSync` 保留入参大小写绕过跨盘围栏与危险根校验 |
| [BUG-832](BUG-832-docker-image-missing-bwrap-and-landlock-run-sandbox.md) | 已修 | 2026-12-21 | BUG-832：Linux S4 Docker 镜像缺少 `bwrap` 与 `landlock-run` 沙箱后端且 `verify-docker` 假绿 |
| [BUG-831](BUG-831-preset-required-config-and-pre-push-surface-blindspots.md) | 已修 | 2026-12-20 | BUG-831：`preset-required-config` 漏检 11 插件与 5 support preset，且 `pre-push` 跳过 `tools/`/`checks/` 的 `typecheck` 与属主单测 |
| [BUG-830](BUG-830-deploy-restore-data-loss-backup-perms-and-dev-team-restart-crash.md) | 已修 | 2026-12-20 | BUG-830：部署备份/恢复丢数与权限过宽，且 `dev:team --restart` 崩溃并孤立旧 Hub 数据 |
| [BUG-829](BUG-829-client-signoff-delimiter-injection-subagent-defer-misroute-and-archived-body-loss.md) | 已修 | 2026-12-20 | BUG-829：客户端 `request-signoff` 分隔符注入、子代理培养错投、归档正文截断与默认 preset 竞态 |
| [BUG-828](BUG-828-client-drops-duty-escalations-bleeds-viewer-seats-and-hq-abort-race.md) | 已修 | 2026-12-20 | BUG-828：客户端漏掉 `duty-*` 升级提问、`viewerSeatsStore` 跨工作区污染，且 HQ 异步竞态与缺重入锁 |
| [BUG-827](BUG-827-export-governance-follows-exports-symlink-materializes-outside-files.md) | 已修 | 2026-12-20 | BUG-827：`exportGovernance` 沿 `.dsh-company/exports` 软链拷入外部文件 |
| [BUG-826](BUG-826-host-root-anchor-and-write-gate-bypasses.md) | 已修 | 2026-12-20 | BUG-826：宿主根锚点倒置与多处停写闸绕过（含无 `header.cwd` fail-open） |
| [BUG-825](BUG-825-vp-eng-named-spawns-unguarded-and-tool-diet-misses-agent-tool-registry.md) | 已修 | 2026-12-20 | BUG-825：`vp-eng` 具名派生绕过编制与冒名校验，且 `tool-diet` 漏藏 `team_task_*` |
| [BUG-824](BUG-824-consult-http-destroys-socket-before-413-and-leaks-on-abort.md) | 已修 | 2026-12-20 | BUG-824：`consult-http` 丢 413 且断连挂死泄内存 |
| [BUG-823](BUG-823-duty-private-owner-turns-leak-and-cross-turn-question-misattribution.md) | 已修 | 2026-12-20 | BUG-823：值班会话私人轮次外泄与跨轮次问题串单 |
| [BUG-822](BUG-822-inbox-bound-cross-bucket-eviction-and-pending-answer-wakeup-loop.md) | 已修 | 2026-12-20 | BUG-822：收件箱跨桶连坐裁切与 3s 唤醒死循环 |
| [BUG-821](BUG-821-live-hub-duty-blind-after-db-reset-and-outbox-split-brain-4xx-loop.md) | 已修 | 2026-12-20 | BUG-821：换库后 worker 失明与 outbox 脑裂/4xx 循环 |
| [BUG-820](BUG-820-hub-duty-deadlocks-on-transient-claim-result-recover-and-drops-throwing-notice.md) | 已修 | 2026-12-20 | BUG-820：`hub-duty` 无重试/死租约卡死且吞抛错通知 |
| [BUG-819](BUG-819-update-collaboration-inbox-overwrites-corrupt-v2-defeats-bug793.md) | 已修 | 2026-12-20 | BUG-819：`updateCollaborationInbox` 覆写损坏收件箱 |
| [BUG-818](BUG-818-hub-docs-put-response-envelope-unwrapped-breaks-every-push.md) | 已修 | 2026-12-20 | BUG-818：`hub-docs` 未解包 `PUT /docs` 信封致必报错 |
| [BUG-817](BUG-817-signoff-tool-ignores-cwd-allows-subagent-overwrite-and-8turn-stale-id.md) | 已修 | 2026-12-20 | BUG-817：`request_signoff` 漏 `cwd`/允子代覆写/扫 8 轮 |
| [BUG-816](BUG-816-tracked-secrets-gate-blind-to-real-repo-credentials.md) | 已修 | 2026-12-20 | BUG-816：`tracked-secrets` 与 `security-scan` 对仓内真实凭据名、未加引号 `.env` 与非 `content/` 私钥完全失明 |
| [BUG-815](BUG-815-dockerfile-never-builds-vendor-dsh-artifacts-clean-clone-fails.md) | 已修 | 2026-12-20 | BUG-815：`Dockerfile` 从未构建 `vendor/dsh` 产物与前端静态包，干净 clone 构建必败 |
| [BUG-814](BUG-814-caddy-tls-omits-secure-cookie-rewrite-and-hsts.md) | 已修 | 2026-12-20 | BUG-814：S4-Cloud Caddy TLS 代理缺少 `Set-Cookie` `; Secure` 重写与 HSTS，30 天 Cookie 可明文泄露 |
| [BUG-813](BUG-813-four-executive-presets-omit-worker-agent-preset-bypass-tool-diet.md) | 已修 | 2026-12-20 | BUG-813：四个高管 preset（`vp-sales`/`coo`/`cfo`/`cmo`）遗漏 `agentPreset: worker`，子工继承全权高管面 |
| [BUG-812](BUG-812-duty-session-hijacks-primary-session-and-collapses-multinode-ui.md) | 已修 | 2026-12-20 | BUG-812：`duty-*` 会话劫持 `primarySession`、`viewerSeatsStore` 与 `pickBaseSessionId`，崩溃多节点 HQ 视图 |
| [BUG-811](BUG-811-hub-docs-unconditional-pull-overwrites-edits-and-tombstone-blackhole.md) | 已修 | 2026-12-20 | BUG-811：`hub-docs` pull 竞态覆盖且 tombstone 吞重建 |
| [BUG-810](BUG-810-notice-replay-cascade-after-2000-seen-window-on-restart.md) | 已修 | 2026-12-20 | BUG-810：超 2000 条通知后重启引发全量雪崩重放 |
| [BUG-808](BUG-808-duty-session-ui-resume-drops-consult-only-tool-guard.md) | 已修 | 2026-12-20 | BUG-808：Web UI 恢复 `duty-*` 丢失值班工具白名单 |
| [BUG-807](BUG-807-notice-router-cross-seat-signoff-forgery-and-unsolicited-wake.md) | 已修 | 2026-12-20 | BUG-807：通知缺 `fromSeat` 校验致伪造签核与无端唤醒 |
| [BUG-806](BUG-806-hub-entry-restart-skips-token-rotation-breaks-revocation-sop.md) | 已修 | 2026-12-20 | BUG-806：`hub-entry` 重启跳过已有席位 token 轮换，导致新节点 401 且旧 token / 30 天 Cookie 持续有效 |
| [BUG-805](BUG-805-hub-inflight-longpoll-slow-write-bypass-seat-epoch-revocation.md) | 已修 | 2026-12-20 | BUG-805：在途长轮询与慢写绕过 `seatEpoch` 吊销 |
| [BUG-804](BUG-804-hub-post-notice-dedupkey-cross-seat-leak-and-suppression.md) | 已修 | 2026-12-20 | BUG-804：Hub `dedupKey` 跨席位泄密、压制与空串碰撞 |
| [BUG-809](BUG-809-data-blocked-runtime-still-starts-hub-duty-and-docs-bridge.md) | 已修 | 2026-12-20 | BUG-809：`dataBlocked` 下仍启 duty worker 与 docs bridge 且绕写闸 |
| [BUG-803](BUG-803-company-root-symlink-bypasses-safe-file-exfiltrates-hub-token.md) | 已修 | 2026-12-20 | BUG-803：`.dsh-company` 根软链绕过 `safe-file` 且启动外泄 Hub token |
| [BUG-802](BUG-802-mkdir-directory-squatting-bypasses-mrd-and-host-locks.md) | 已修 | 2026-12-20 | BUG-802：`mkdir -p` 目录占位绕过 MRD 门禁与 `hostOwnedWorkspaceWrite` |
| [BUG-801](BUG-801-prd-gate-archive-bypass-and-dirslugs-live-stamp.md) | 已修 | 2026-12-20 | BUG-801：`prd-gate` 漏拦 `deliverables-archive` 且 `dirSlugs` 误标活交付物 |
| [BUG-800](BUG-800-records-archive-symlink-revoke-journal-skill-injection.md) | 已修 | 2026-12-20 | BUG-800：`records-archive` 软链逃逸 + `revokedAt` 换行注入覆写外部 `SKILL.md` |
| [BUG-799](BUG-799-host-owned-authority-files-writable-by-models.md) | 已修 | 2026-12-20 | BUG-799：5 个 host 权威状态文件未纳入 `HOST_OWNED_WRITE_FILES` |
| [BUG-798](BUG-798-tool-schedule-cross-workspace-role-shell-escape.md) | 已修 | 2026-12-20 | BUG-798：`tool-schedule` 无鉴权致跨区/跨角色注入与 shell 逃逸 |
| [BUG-797](BUG-797-playwright-mcp-core-tools-bypass-fence.md) | 已修 | 2026-12-20 | BUG-797：Playwright MCP core 工具绕过围栏与写权限 |
| [BUG-796](BUG-796-hub-docs-pull-ignores-writeTextInside-false.md) | 已修 | 2026-12-20 | BUG-796：hub-docs 拉取忽略 writeTextInside 的 false，静默不落盘 |
| [BUG-795](BUG-795-outbound-suggestions-by-seat-only-keeps-latest.md) | 已修 | 2026-12-20 | BUG-795：outboundBySeat 每席只保留最后一条建议，早先状态消失 |
| [BUG-794](BUG-794-request-signoff-slug-whitespace-truncates-line.md) | 已修 | 2026-12-20 | BUG-794：request-signoff 的 slug 含空格被静默截断、line 被吞 |
| [BUG-793](BUG-793-corrupt-inbox-resets-notice-seq-and-replays-owner-answers.md) | 已修 | 2026-12-20 | BUG-793：inbox 损坏/未知版本把 lastNoticeSeq 归零并重放旧 owner-answer |
| [BUG-792](BUG-792-interface-card-not-backfilled-for-pre-existing-adopted-rules.md) | 已修 | 2026-12-20 | BUG-792：已有 adopted 规矩不回填 interface.md |
| [BUG-791](BUG-791-critical-hub-notices-lost-on-transient-failure-no-retry-outbox.md) | 已修 | 2026-12-20 | BUG-791：关键异步通知 5xx 后无 outbox/重试，永久丢失 |
| [BUG-790](BUG-790-pulse-snapshot-stays-enabled-after-hub-403-404.md) | 已修 | 2026-12-20 | BUG-790：/pulse 403/404 后旧快照仍 enabled 且 UI 展示 |
| [BUG-789](BUG-789-one-oversized-shared-doc-blocks-all-hub-docs-sync.md) | 已修 | 2026-12-20 | BUG-789：一个超限文档阻塞全部 Hub docs 同步 |
| [BUG-788](BUG-788-relay-owner-answer-never-updates-needs-owner-inbox.md) | 已修 | 2026-12-20 | BUG-788：owner-answer-relay 迟答不清 needs-owner inbox |
| [BUG-787](BUG-787-pulse-optout-hub-failure-leaves-hub-optin-enabled.md) | 已修 | 2026-12-20 | BUG-787：pulse off Hub 失败后 Hub 仍 opt-in、仍可读 |
| [BUG-786](BUG-786-pulse-opt-in-result-contradicts-written-config.md) | 已修 | 2026-12-20 | BUG-786：opt-in pull 失败：返回 false 但 config 已 true |
| [BUG-785](BUG-785-node-entry-seed-merge-drops-pulse-opt-in.md) | 已修 | 2026-12-20 | BUG-785：容器重启 seed merge 丢弃 pulseOptIn |
| [BUG-784](BUG-784-pulse-inflight-refresh-reenables-after-optout.md) | 已修 | 2026-12-20 | BUG-784：opt-out 后旧 refresh 写回 enabled:true 快照 |
| [BUG-783](BUG-783-pulse-refresh-timeout-overridden-unbounded-stacked-fetches.md) | 已修 | 2026-12-20 | BUG-783：脉搏刷新 5s 超时被长期 signal 覆盖，请求堆积 |
| [BUG-782](BUG-782-request-signoff-bypasses-corrupt-seat-table-gate.md) | 已修 | 2026-12-20 | BUG-782：request-signoff 绕过损坏 collaboration.json 席位闸 |
| [BUG-781](BUG-781-outbound-signoff-request-not-tracked-receipt-discarded.md) | 已修 | 2026-12-20 | BUG-781：请求方无 outbound 签字记录，signoff-receipt 被丢弃 |
| [BUG-780](BUG-780-signoff-request-matching-takes-first-same-slug.md) | 已修 | 2026-12-20 | BUG-780：同交付多条签字请求只匹配第一条 |
| [BUG-779](BUG-779-duty-session-id-shared-collapses-consult-rows.md) | 已修 | 2026-12-20 | BUG-779：共享 dutySessionId 折叠待答并把 duty-correct 发错 consult |
| [BUG-778](BUG-778-owner-answer-lost-when-requester-session-offline.md) | 已修 | 2026-12-20 | BUG-778：owner-answer 会话离线仍推进水位，回答永久丢失 |
| [BUG-777](BUG-777-last-notice-seq-stale-after-hub-seq-epoch-change.md) | 已修 | 2026-12-20 | BUG-777：Hub 序号回退后 lastNoticeSeq 跳过所有新通知 |
| [BUG-776](BUG-776-collaboration-inbox-over-2mib-clears-all-four-buckets.md) | 已修 | 2026-12-20 | BUG-776：inbox 超 2 MiB 读上限后四桶整面清空 |
| [BUG-775](BUG-775-multi-node-four-buckets-drop-escalation-attention.md) | 已修 | 2026-12-20 | BUG-775：多节点四桶丢掉 escalation 待办与角标 |
| [BUG-774](BUG-774-hub-docs-409-silently-overwrites-local-edit.md) | 已修 | 2026-12-20 | BUG-774：Hub docs 409 冲突后静默覆盖本地 owner 编辑 |
| [BUG-773](BUG-773-hub-docs-deleted-doc-resurrected-by-owner-bridge.md) | 已修 | 2026-12-20 | BUG-773：Hub 共享文档删除后被 owner bridge 推回复活 |
| [BUG-772](BUG-772-hub-long-poll-ignores-client-disconnect.md) | 已修 | 2026-12-19 | BUG-772：Hub 长轮询忽略客户端断连，连接中止后仍每 25ms 持续轮询 SQLite 直至 wait 超时 |
| [BUG-771](BUG-771-hub-listdocs-unescaped-sql-like-wildcards.md) | 已修 | 2026-12-19 | BUG-771：Hub listDocs 将 prefix 未转义拼入 SQL LIKE，导致 _ 和 % 通配符越界匹配 |
| [BUG-770](BUG-770-hub-missing-seat-and-target-validation.md) | 已修 | 2026-12-19 | BUG-770：Hub 缺失席位角色与投递目标校验，允许注册假角色、自问及向不存在席位投递 |
| [BUG-769](BUG-769-hub-malformed-uri-500-and-lenient-parseint.md) | 已修 | 2026-12-19 | BUG-769：Hub 畸形 percent 编码触发未捕获 500 且 If-Match/query 用宽松 parseInt 放行非法值 |
| [BUG-768](BUG-768-hub-put-doc-rejects-empty-text-and-delete.md) | 已修 | 2026-12-19 | BUG-768：Hub PUT /docs 拒绝空文本 "" 导致空文件与 deleted: true 删除均返回 HTTP 400 |
| [BUG-767](BUG-767-hub-readjson-chunk-utf8-corruption-and-limit-bypass.md) | 已修 | 2026-12-19 | BUG-767：Hub readJson 逐块 String(chunk) 损坏跨 TCP 分片中文并绕过 2MB 字节上限 |
| [BUG-766](BUG-766-hub-pulse-unvalidated-seats-and-open-caller.md) | 已修 | 2026-12-19 | BUG-766：Hub /pulse 未校验 pulseSeats 角色且非白名单席位仍可读取全局 finalDocs 计数 |
| [BUG-765](BUG-765-hub-server-url-hardcoded-loopback.md) | 已修 | 2026-12-19 | BUG-765：startHubServer 绑定非 loopback 地址时返回的 server.url 仍硬编码为 127.0.0.1 |
| [BUG-764](BUG-764-hub-entry-resets-seat-epoch-to-1-on-restart.md) | 已修 | 2026-12-19 | BUG-764：hub-entry 启动硬编码 seatEpoch: 1 导致重启后回退轮换纪元并复活旧 token |
| [BUG-763](BUG-763-compose-no-healthcheck-and-hub-duty-tight-retry.md) | 已修 | 2026-12-19 | BUG-763：compose 缺少 Hub healthcheck 且 hub-duty 以 100ms 固定间隔紧循环报错 |
| [BUG-762](BUG-762-node-entry-overwrites-collaboration-json-on-boot.md) | 已修 | 2026-12-19 | BUG-762：node-entry 每次启动无条件覆盖 collaboration.json 抹除已同步的 Hub 席位快照 |
| [BUG-761](BUG-761-docker-image-missing-linux-system-node.md) | 已修 | 2026-12-19 | BUG-761：S4-local Linux 镜像缺失 linux-arm64 原生 system.node 导致全员 team-mode 自动启用跳过 |
| [BUG-760](BUG-760-container-recreate-writer-lease-pid-collision.md) | 已修 | 2026-12-19 | BUG-760：容器重建后 writer lease 残留与 PID 复用导致 5/6 席位永久 dataBlocked |
| [BUG-759](BUG-759-startup-trigger-not-first-injectable-surface.md) | 已修 | 2026-12-19 | BUG-759：启动口令不在首个可注入面：「启动一下这个插件」先弹三张技术授权卡 |
| [BUG-758](BUG-758-e2e-clean-deletes-running-team-sim.md) | 已修 | 2026-12-18 | BUG-758：`pnpm e2e:clean --apply` 删除整个 runtime/e2e，运行中的 team-sim 会被一并删除 |
| [BUG-757](BUG-757-company-disk-independence-gate-missing.md) | 已修 | 2026-12-18 | BUG-757：公司盘独立性无启动门禁：节点/值班投影盘可嵌在 boot 或已初始化祖先盘下而被错锚 |
| [BUG-756](BUG-756-duty-scope-read-roots-timeout-no-progress.md) | 已修 | 2026-12-18 | BUG-756：duty 作用域缺边界：读根继承 owner 的 methods/attachments/wiki，`ask_user_question` 可用 `timeout:-1`，5 个 deny 触发 no-progress 硬停 |
| [BUG-755](BUG-755-workspace-fence-tilde-and-missing-path-fail-open.md) | 已修 | 2026-12-18 | BUG-755：工作区围栏对 `~` 与 glob/grep 缺 `path` fail-open：可读真实 HOME 或绕过 cwd 边界 |
| [BUG-716](BUG-716-playwright-run-code-fence-escape.md) | 已修 | 2026-12-16 | BUG-716：公司会话的 Playwright `browser_run_code_unsafe` 绕过工作区围栏，能在宿主进程读写公司盘外文件 |
| [BUG-715](BUG-715-tool-receipts-ignore-company-language.md) | 已修 | 2026-12-14 | BUG-715：工具回执不随公司语言：`cultivation_propose` 恒中文、`quality_loop_verdict_hash` 的 `language` 是死参数、`subagent-retry` 诊断恒中文 |
| [BUG-714](BUG-714-present-gate-deny-language-mixing-and-host-path-leak.md) | 已修 | 2026-12-14 | BUG-714：`present` 闸门的 deny 回执中英混排且回显主机绝对路径（en 见中文、zh 见英文） |
| [BUG-713](BUG-713-language-policy-names-meta-fields-in-chinese-and-gates-skip.md) | 已修 | 2026-12-14 | BUG-713：语言 policy 把 `meta.md` 机器字段举例成中文（产品类型/交付模式/编号），照做的模型让 `/req`、`/delivery` 与 present 闸门静默跳过 |
| [BUG-712](BUG-712-cultivation-check-only-current-role-and-silently-ignores-role-flag.md) | 已修 | 2026-12-14 | BUG-712：`/cultivation check` 只对当前角色对账并静默吞掉 `--role`：CEO 刚 enact 的 cfo/cmo 规矩从未核对却报「一致（0 条）」 |
| [BUG-711](BUG-711-cultivation-archive-hides-adopted-method-from-check-revoke-verify.md) | 已修 | 2026-12-14 | BUG-711：`archive` 会把仍在生效的 adopted 记录移出读模型：check 报孤儿、revoke 拒撤并误导 `--orphan`、verify 失联、面板失去撤回入口、purge 永久删唯一引用 |
| [BUG-710](BUG-710-cultivation-duplicate-status-frontmatter-reject-and-double-adopt.md) | 已修 | 2026-12-14 | BUG-710：frontmatter 重复 `status:` 键：`reject` 回执成功但记录仍 open（可再采纳），同一记录可采纳两次、check 反报孤儿 |
| [BUG-709](BUG-709-cultivation-slug-grammar-mismatch-produces-unloadable-method.md) | 已修 | 2026-12-14 | BUG-709：`SLUG_RE` 放行的 slug 产出角色 loader 拒收的 `SKILL.md`：adopt 回执成功、check「一致」，分身实际加载不到 |
| [BUG-708](BUG-708-legacy-method-migration-follows-symlink-outside-method-root.md) | 已修 | 2026-12-14 | BUG-708：一次性旧方法层迁移跟随 symlink，把 `SKILL.md` 写到方法根之外（启动期 `migrateLegacyMethodLayers`） |
| [BUG-707](BUG-707-presented-slug-endorsement-leaks-across-directories.md) | 已修 | 2026-12-14 | BUG-707：`presentedOf` 的 slug 回退不绑目录：呈递一个同 slug 的新目录，会给从未呈递的真成品盖上 `presented=true` |
| [BUG-706](BUG-706-presented-event-anchor-hijacked-by-self-made-dsh-company-in-subdir.md) | 已修 | 2026-12-14 | BUG-706：子目录会话里自造 `.dsh-company` 会劫持 `deliverables/presented` 事件锚点：真盘静默丢事件，宿主把派生索引写进自造目录 |
| [BUG-705](BUG-705-verdict-hash-duplicate-body-sha256-tokens-disagree-with-audit.md) | 已修 | 2026-12-14 | BUG-705：`quality_loop_verdict_hash` 头行有两个 `body-sha256=` 时 fix/check 报 ok，审计仍判 `body-modified`（工具与审计消费不同 token） |
| [BUG-704](BUG-704-manual-deliverables-audit-false-overridden-by-model-present.md) | 已修 | 2026-12-14 | BUG-704：人工 `/deliverables audit … false` 的否决会被模型一次 `present` 抹成 true，且账本同时保留互斥的 `paths=false` 与 `dirVeto=false` |
| [BUG-703](BUG-703-present-gate-dedupes-multi-file-by-slug-only.md) | 已修 | 2026-12-14 | BUG-703：一次 `present` 多文件时闸门只用 slug 去重：同 slug 的第二份（红）交付物从不校验，clean 先/red 后即 allow |
| [BUG-702](BUG-702-present-gate-skips-all-checks-when-drafts-dir-is-empty.md) | 已修 | 2026-12-14 | BUG-702：交付目录缺 `drafts/*.md` 时 `present` 前置闸门整道校验被跳过（allow），与同盘 `/prd check`、`/req check` 的 error 相反 |
| [BUG-701](BUG-701-ghostwriting-owner-map-misses-ceo-cmo-and-review-drafts.md) | 已修 | 2026-12-14 | BUG-701：防代笔 owner 表漏 `drafts/ceo.md`、`drafts/cmo.md` 与文档化的 `drafts/<role>-review.md`：任意角色可代写 CEO 派活 brief 与他人审计意见（真 tool-fs 落盘） |
| [BUG-700](BUG-700-ceo-generic-delegation-tool-subagent-research-bypasses-impersonation-guard.md) | 已修 | 2026-12-14 | BUG-700：CEO 的真实通用委托工具是 `subagent_research`（不是 `subagent`），冒名守卫只认字面 `subagent`/`subagent_fork`；CEO 由此可拉起名为 `cfo`/`vp-sales` 的通用子代理（真 SubagentRuntime 实测） |
| [BUG-699](BUG-699-roster-guard-fails-open-outside-company-root.md) | 已修 | 2026-12-14 | BUG-699：公司会话开在公司盘外（home/仓库/任意项目）时，`compliance-guards` 找不到 `org.md` 就回退默认 5 位直属高管，编制空缺守卫整体失效 |
| [BUG-698](BUG-698-forged-deliverables-index-accepted-as-presented-authority.md) | 已修 | 2026-12-14 | BUG-698：公司角色可写 `.dsh-company/kb/deliverables-index.json`，伪造 `presented: true` 条目即使 `final.md` 不存在也会被 `readCatalog`/UI 当作已呈递成品 |
| [BUG-697](BUG-697-startup-json-model-writable-widens-wiki-read-root.md) | 已修 | 2026-12-14 | BUG-697：公司角色可写 `.dsh-company/startup.json` 把外置 wiki 指针指向盘外目录或另一块公司盘根，围栏把它加入只读白名单并放行其 `.dsh-company/` 全树 |
| [BUG-696](BUG-696-handbook-overrides-agents-md-model-writable-cross-role-injection.md) | 已修 | 2026-12-14 | BUG-696：公司角色可写 `.dsh-company/overrides/AGENTS.md`，`readHandbook` 在下一次宿主启动时把它注入全部公司角色的 system prompt（跨角色持久提示注入） |
| [BUG-695](BUG-695-agents-md-user-instructions-are-model-writable-self-injection.md) | 已修 | 2026-12-14 | BUG-695：公司角色可写工作区根 `AGENTS.md` / `CLAUDE.md`，`agent-instructions` 会把它当作系统提示词注入并在后续会话持续生效（自注入/持久化指令） |
| [BUG-694](BUG-694-fence-anchor-falls-back-to-arbitrary-session-cwd.md) | 已修 | 2026-12-14 | BUG-694：公司角色会话以 home / 仓库根等任意目录为 cwd 时，`workspace-fence` 把该目录当作“公司工作区”锚点：可读 `~/.dsh` 凭据与 `~/.ssh`，可改仓库源码（真模型实测） |
| [BUG-693](BUG-693-selection-cultivate-triggers-on-user-messages.md) | 已修 | 2026-12-14 | BUG-693：`company-cultivate-selection`（`BUG-669` 共存条目）未区分助手回复与人类用户气泡，划选人类自己的提问同样弹出「培养 `<角色>`」并预填用户原话为高管事故依据 |
| [BUG-692](BUG-692-long-selection-cultivate-modal-unsubmittable.md) | 已修 | 2026-12-14 | BUG-692：在长回复中划选超过 2000 字符触发「培养 `<角色>`」时浮层必定无法提交，且引文区为只读无法裁剪或编辑 |
| [BUG-691](BUG-691-subagent-selection-cultivate-fails-ownership.md) | 已修 | 2026-12-14 | BUG-691：在右栏子代理会话（`one-shot` / `continuable`）正文划选触发「培养 `<角色>`」时直传子 `sessionId` 给 `/cultivation`，提交通道必然被宿主 `session/subagent-ownership` 拦截失败 |
| [BUG-690](BUG-690-archive-fallback-forked-exclude-and-unpin-loss.md) | 已修 | 2026-12-14 | BUG-690：`session-archive-fallback` 将分叉根会话误判为子代理排除出回落目标，且撤销非当前置顶会话归档时永久丢失置顶状态 |
| [BUG-689](BUG-689-workspace-fence-omits-present-and-widens-anchor.md) | 已修 | 2026-12-14 | BUG-689：`workspace-fence-rules` 遗漏 `present` 工具且子目录父级 `.dsh-company` 放宽锚点，允许越界呈递跨公司盘文件 |
| [BUG-688](BUG-688-compliance-guard-path-param-shadowing-bypass.md) | 已修 | 2026-12-14 | BUG-688：`compliance-guards.ts` 取 `record.path ?? record.file_path`，在真实 DSH 开放参数根下传冗余 `path` 字段可完全绕过 `final.md` 独占、防代笔与先 MRD 后 PRD 三道硬守卫 |
| [BUG-687](BUG-687-secondary-catalog-watch-bypass-v99-write-block.md) | 已修 | 2026-12-14 | BUG-687：`ensureSecondaryWorkspaceCatalog` 与 `StartupOptionsWatch.sync` 未校验 `targetWorkspaceWriteBlockReason`，向 `v99`/损坏次工作区静默写入派生文件 |
| [BUG-686](BUG-686-cultivation-no-boot-workspace-write-bypass.md) | 已修 | 2026-12-14 | BUG-686：`cultivation.ts` 在宿主无启动工作区启动时跳过公司盘根校验，可在非公司目录、高版本 `v99` 子目录或危险根写入 `.dsh-company/cultivation/` |
| [BUG-685](BUG-685-command-startup-subdir-bypasses-block.md) | 已修 | 2026-12-14 | BUG-685：`command-workspace` 与 `startup-workspace` 未上溯公司盘根，子目录会话绕过 `v99`/损坏工作区停写保护并污染子目录 |
| [BUG-684](BUG-684-cultivation-context-forked-root-misclassified.md) | 已修 | 2026-12-14 | BUG-684：分叉根会话（forked root session）被客户端上下文选择器误归类为子代理，导致宿主 `readSessionContext` 一律拒读 |
| [BUG-683](BUG-683-handbook-boot-workspace-override-cross-leak.md) | 已修 | 2026-12-14 | BUG-683：`handbook.ts` 在插件启动期单次锁定 `overrides/AGENTS.md`，跨工作区切盘时泄漏启动盘覆盖手册并忽略当前会话工作区覆盖 |
| [BUG-682](BUG-682-verdict-hash-fix-eats-comment-close.md) | 已修 | 2026-12-14 | BUG-682：`quality_loop_verdict_hash`（`action="fix"`）遇到无尾随空格的合规头注释 `body-sha256=...-->` 时吞掉 `-->` 并破坏判决文件 |
| [BUG-681](BUG-681-org-roster-paren-heading-table-regression.md) | 已修 | 2026-12-14 | BUG-681：`org.md` 编制解析器在处理列表括号空缺标注、标题派生语境及多列数值表时回归（`BUG-675` 后续） |
| [BUG-680](BUG-680-verdict-hash-tool-breaks-after-cd-and-bypasses-secondary-write-gate.md) | 已修 | 2026-12-13 | BUG-680：`quality_loop_verdict_hash` 在 `working_directory` `cd` 后失效，且绕过次工作区停写闸门与文件名校验 |
| [BUG-679](BUG-679-subagent-chat-title-stale-snapshot-locale-and-double-inject-leak.md) | 已修 | 2026-12-13 | BUG-679：`registerSubagentChatTitle` 冷启标题永不随投影刷新，且双重嵌套 `slots.inject` 在槽位重挂时抛未捕获异常 |
| [BUG-678](BUG-678-workspace-fence-allows-writes-to-readonly-roots-and-omits-apply-patch.md) | 已修 | 2026-12-13 | BUG-678：工作区读围栏对只读白名单根同时放行 `write`/`edit` 且完全漏掉 `apply_patch` |
| [BUG-677](BUG-677-secondary-corrupt-v99-workspace-bypasses-write-gate.md) | 已修 | 2026-12-13 | BUG-677：次工作区 `bundle.json` 损坏或为更高版本（`v99`）时，`/deliverables audit` 与 `/company-settings set/reset` 绕过停写闸门直接落盘写入 |
| [BUG-676](BUG-676-cultivation-fails-after-working-directory-cd.md) | 已修 | 2026-12-13 | BUG-676：会话用 `working_directory` `cd` 进工作区子目录后，全部 `/cultivation` 与 `cultivation_propose` 失效 |
| [BUG-675](BUG-675-org-roster-parser-fail-opens-vacant-and-solo-ceo.md) | 已修 | 2026-12-13 | BUG-675：`parseOrgRosterDirectReports` 对 `org.md` 的空缺/移除标注与单人 CEO 全员 fail-open 放行 |

## L1 冷账摘要

- 已剪枝 673 张（区间：BUG-001..BUG-211、BUG-213..BUG-674）；通过 [../ledger.json](../ledger.json) + `pnpm backlog:history -- BUG-NNN` 按需还原 L2 原文。
