# fixed_bugs/ · 已修复缺陷卡（L0 热池）

从 [`../../bugs/`](../../bugs/README.md) 迁入；迁卡边界见 [AGENTS.md](AGENTS.md)。本页独占本目录 L0 活卡索引（共 81 张）；L1 冷账见 [../ledger.json](../ledger.json)，L2 原文回溯运行 `pnpm backlog:history -- BUG-NNN+`。归档总枢见 [`../README.md`](../README.md)，制度见 [`../../README.md`](../../README.md)。

## L0 热池清单（按编号倒序）

| BUG | 状态 | opened | 标题 |
|---|---|---|---|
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
