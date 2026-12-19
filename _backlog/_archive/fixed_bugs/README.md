# fixed_bugs/ · 已修复缺陷卡（L0 热池）

从 [`../../bugs/`](../../bugs/README.md) 迁入；迁卡边界见 [AGENTS.md](AGENTS.md)。本页独占本目录 L0 活卡索引（共 126 张）；L1 冷账见 [../ledger.json](../ledger.json)，L2 原文回溯运行 `pnpm backlog:history -- BUG-NNN`。归档总枢见 [`../README.md`](../README.md)，制度见 [`../../README.md`](../../README.md)。

## L0 热池清单（按编号倒序）

| BUG | 状态 | opened | 标题 |
|---|---|---|---|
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
| [BUG-716](BUG-716-playwright-run-code-fence-escape.md) | 已修 | 2026-12-16 | BUG-716：公司会话挂上的 Playwright `browser_run_code_unsafe` 不经围栏，能在宿主进程读写公司盘外文件 |
| [BUG-683](BUG-683-handbook-boot-workspace-override-cross-leak.md) | 已修 | 2026-12-14 | BUG-683：`handbook.ts` 在插件启动期单次锁定 `overrides/AGENTS.md`，跨工作区切盘时泄漏启动盘覆盖手册并忽略当前会话工作区覆盖 |
| [BUG-685](BUG-685-command-startup-subdir-bypasses-block.md) | 已修 | 2026-12-14 | BUG-685：`command-workspace` 与 `startup-workspace` 未上溯公司盘根，子目录会话绕过 `v99`/损坏工作区停写保护并污染子目录 |
| [BUG-686](BUG-686-cultivation-no-boot-workspace-write-bypass.md) | 已修 | 2026-12-14 | BUG-686：`cultivation.ts` 在宿主无启动工作区启动时跳过公司盘根校验，可在非公司目录、高版本 `v99` 子目录或危险根写入 `.dsh-company/cultivation/` |
| [BUG-687](BUG-687-secondary-catalog-watch-bypass-v99-write-block.md) | 已修 | 2026-12-14 | BUG-687：`ensureSecondaryWorkspaceCatalog` 与 `StartupOptionsWatch.sync` 未校验 `targetWorkspaceWriteBlockReason`，向 `v99`/损坏次工作区静默写入派生文件 |
| [BUG-689](BUG-689-workspace-fence-omits-present-and-widens-anchor.md) | 已修 | 2026-12-14 | BUG-689：`workspace-fence-rules` 遗漏 `present` 工具且子目录父级 `.dsh-company` 放宽锚点，允许越界呈递跨公司盘文件 |
| [BUG-694](BUG-694-fence-anchor-falls-back-to-arbitrary-session-cwd.md) | 已修 | 2026-12-14 | BUG-694：公司角色会话以 home / 仓库根等任意目录为 cwd 时，`workspace-fence` 把该目录当作“公司工作区”锚点：可读 `~/.dsh` 凭据与 `~/.ssh`，可改仓库源码（真模型实测） |
| [BUG-695](BUG-695-agents-md-user-instructions-are-model-writable-self-injection.md) | 已修 | 2026-12-14 | BUG-695：公司角色可写工作区根 `AGENTS.md` / `CLAUDE.md`，`agent-instructions` 会把它当作系统提示词注入并在后续会话持续生效（自注入/持久化指令） |
| [BUG-696](BUG-696-handbook-overrides-agents-md-model-writable-cross-role-injection.md) | 已修 | 2026-12-14 | BUG-696：公司角色可写 `.dsh-company/overrides/AGENTS.md`，`readHandbook` 在下一次宿主启动时把它注入全部公司角色的 system prompt（跨角色持久提示注入） |
| [BUG-697](BUG-697-startup-json-model-writable-widens-wiki-read-root.md) | 已修 | 2026-12-14 | BUG-697：公司角色可写 `.dsh-company/startup.json` 把外置 wiki 指针指向盘外目录或另一块公司盘根，围栏把它加入只读白名单并放行其 `.dsh-company/` 全树 |
| [BUG-698](BUG-698-forged-deliverables-index-accepted-as-presented-authority.md) | 已修 | 2026-12-14 | BUG-698：公司角色可写 `.dsh-company/kb/deliverables-index.json`，伪造 `presented: true` 条目即使 `final.md` 不存在也会被 `readCatalog`/UI 当作已呈递成品 |
| [BUG-699](BUG-699-roster-guard-fails-open-outside-company-root.md) | 已修 | 2026-12-14 | BUG-699：公司会话开在公司盘外（home/仓库/任意项目）时，`compliance-guards` 找不到 `org.md` 就回退默认 5 位直属高管，编制空缺守卫整体失效 |
| [BUG-706](BUG-706-presented-event-anchor-hijacked-by-self-made-dsh-company-in-subdir.md) | 已修 | 2026-12-14 | BUG-706：子目录会话里自造 `.dsh-company` 会劫持 `deliverables/presented` 事件锚点：真盘静默丢事件，宿主把派生索引写进自造目录 |
| [BUG-688](BUG-688-compliance-guard-path-param-shadowing-bypass.md) | 已修 | 2026-12-14 | BUG-688：`compliance-guards.ts` 取 `record.path ?? record.file_path`，在真实 DSH 开放参数根下传冗余 `path` 字段可完全绕过 `final.md` 独占、防代笔与先 MRD 后 PRD 三道硬守卫 |
| [BUG-682](BUG-682-verdict-hash-fix-eats-comment-close.md) | 已修 | 2026-12-14 | BUG-682：`quality_loop_verdict_hash`（`action="fix"`）遇到无尾随空格的合规头注释 `body-sha256=...-->` 时吞掉 `-->` 并破坏判决文件 |
| [BUG-705](BUG-705-verdict-hash-duplicate-body-sha256-tokens-disagree-with-audit.md) | 已修 | 2026-12-14 | BUG-705：`quality_loop_verdict_hash` 头行有两个 `body-sha256=` 时 fix/check 报 ok，审计仍判 `body-modified`（工具与审计消费不同 token） |
| [BUG-681](BUG-681-org-roster-paren-heading-table-regression.md) | 已修 | 2026-12-14 | BUG-681：`org.md` 编制解析器在处理列表括号空缺标注、标题派生语境及多列数值表时回归（`BUG-675` 后续） |
| [BUG-700](BUG-700-ceo-generic-delegation-tool-subagent-research-bypasses-impersonation-guard.md) | 已修 | 2026-12-14 | BUG-700：CEO 的真实通用委托工具是 `subagent_research`（不是 `subagent`），冒名守卫只认字面 `subagent`/`subagent_fork`；CEO 由此可拉起名为 `cfo`/`vp-sales` 的通用子代理（真 SubagentRuntime 实测） |
| [BUG-701](BUG-701-ghostwriting-owner-map-misses-ceo-cmo-and-review-drafts.md) | 已修 | 2026-12-14 | BUG-701：防代笔 owner 表漏 `drafts/ceo.md`、`drafts/cmo.md` 与文档化的 `drafts/<role>-review.md`：任意角色可代写 CEO 派活 brief 与他人审计意见（真 tool-fs 落盘） |
| [BUG-702](BUG-702-present-gate-skips-all-checks-when-drafts-dir-is-empty.md) | 已修 | 2026-12-14 | BUG-702：交付目录缺 `drafts/*.md` 时 `present` 前置闸门整道校验被跳过（allow），与同盘 `/prd check`、`/req check` 的 error 相反 |
| [BUG-703](BUG-703-present-gate-dedupes-multi-file-by-slug-only.md) | 已修 | 2026-12-14 | BUG-703：一次 `present` 多文件时闸门只用 slug 去重：同 slug 的第二份（红）交付物从不校验，clean 先/red 后即 allow |
| [BUG-704](BUG-704-manual-deliverables-audit-false-overridden-by-model-present.md) | 已修 | 2026-12-14 | BUG-704：人工 `/deliverables audit … false` 的否决会被模型一次 `present` 抹成 true，且账本同时保留互斥的 `paths=false` 与 `dirVeto=false` |
| [BUG-707](BUG-707-presented-slug-endorsement-leaks-across-directories.md) | 已修 | 2026-12-14 | BUG-707：`presentedOf` 的 slug 回退不绑目录：呈递一个同 slug 的新目录，会给从未呈递的真成品盖上 `presented=true` |
| [BUG-708](BUG-708-legacy-method-migration-follows-symlink-outside-method-root.md) | 已修 | 2026-12-14 | BUG-708：一次性旧方法层迁移跟随 symlink，把 `SKILL.md` 写到方法根之外（启动期 `migrateLegacyMethodLayers`） |
| [BUG-709](BUG-709-cultivation-slug-grammar-mismatch-produces-unloadable-method.md) | 已修 | 2026-12-14 | BUG-709：`SLUG_RE` 放行的 slug 产出角色 loader 拒收的 `SKILL.md`：adopt 回执成功、check「一致」，分身实际加载不到 |
| [BUG-710](BUG-710-cultivation-duplicate-status-frontmatter-reject-and-double-adopt.md) | 已修 | 2026-12-14 | BUG-710：frontmatter 重复 `status:` 键：`reject` 回执成功但记录仍 open（可再采纳），同一记录可采纳两次、check 反报孤儿 |
| [BUG-711](BUG-711-cultivation-archive-hides-adopted-method-from-check-revoke-verify.md) | 已修 | 2026-12-14 | BUG-711：`archive` 会把仍在生效的 adopted 记录移出读模型：check 报孤儿、revoke 拒撤并误导 `--orphan`、verify 失联、面板失去撤回入口、purge 永久删唯一引用 |
| [BUG-712](BUG-712-cultivation-check-only-current-role-and-silently-ignores-role-flag.md) | 已修 | 2026-12-14 | BUG-712：`/cultivation check` 只对当前角色对账并静默吞掉 `--role`：CEO 刚 enact 的 cfo/cmo 规矩从未核对却报「一致（0 条）」 |
| [BUG-691](BUG-691-subagent-selection-cultivate-fails-ownership.md) | 已修 | 2026-12-14 | BUG-691：在右栏子代理会话（`one-shot` / `continuable`）正文划选触发「培养 `<角色>`」时直传子 `sessionId` 给 `/cultivation`，提交通道必然被宿主 `session/subagent-ownership` 拦截失败 |
| [BUG-692](BUG-692-long-selection-cultivate-modal-unsubmittable.md) | 已修 | 2026-12-14 | BUG-692：在长回复中划选超过 2000 字符触发「培养 `<角色>`」时浮层必定无法提交，且引文区为只读无法裁剪或编辑 |
| [BUG-693](BUG-693-selection-cultivate-triggers-on-user-messages.md) | 已修 | 2026-12-14 | BUG-693：`company-cultivate-selection`（`BUG-669` 共存条目）未区分助手回复与人类用户气泡，划选人类自己的提问同样弹出「培养 `<角色>`」并预填用户原话为高管事故依据 |
| [BUG-713](BUG-713-language-policy-names-meta-fields-in-chinese-and-gates-skip.md) | 已修 | 2026-12-14 | BUG-713：语言 policy 把 `meta.md` 机器字段举例成中文（产品类型/交付模式/编号），照做的模型让 `/req`、`/delivery` 与 present 闸门静默跳过 |
| [BUG-714](BUG-714-present-gate-deny-language-mixing-and-host-path-leak.md) | 已修 | 2026-12-14 | BUG-714：`present` 闸门的 deny 回执中英混排且回显主机绝对路径（en 见中文、zh 见英文） |
| [BUG-715](BUG-715-tool-receipts-ignore-company-language.md) | 已修 | 2026-12-14 | BUG-715：工具回执不随公司语言：`cultivation_propose` 恒中文、`quality_loop_verdict_hash` 的 `language` 是死参数、`subagent-retry` 诊断恒中文 |
| [BUG-684](BUG-684-cultivation-context-forked-root-misclassified.md) | 已修 | 2026-12-14 | BUG-684：分叉根会话（forked root session）被客户端上下文选择器误归类为子代理，导致宿主 `readSessionContext` 一律拒读 |
| [BUG-690](BUG-690-archive-fallback-forked-exclude-and-unpin-loss.md) | 已修 | 2026-12-14 | BUG-690：`session-archive-fallback` 将分叉根会话误判为子代理排除出回落目标，且撤销非当前置顶会话归档时永久丢失置顶状态 |
| [BUG-675](BUG-675-org-roster-parser-fail-opens-vacant-and-solo-ceo.md) | 已修 | 2026-12-13 | BUG-675：`parseOrgRosterDirectReports` 对 `org.md` 的空缺/移除标注与单人 CEO 全员 fail-open 放行 |
| [BUG-674](BUG-674-compliance-guard-only-checks-vpeng-impersonation.md) | 已修 | 2026-12-13 | BUG-674：`compliance-guards` 仅拦 `vp-eng` 用职能名拉通用子代理，其余四席 VP 均可跨职能冒名拉人 |
| [BUG-679](BUG-679-subagent-chat-title-stale-snapshot-locale-and-double-inject-leak.md) | 已修 | 2026-12-13 | BUG-679：`registerSubagentChatTitle` 冷启标题永不随投影刷新，且双重嵌套 `slots.inject` 在重挂时抛错 |
| [BUG-673](BUG-673-en-self-role-defer-regex-mismatch.md) | 已修 | 2026-12-13 | BUG-673：英文版对当前角色点击 `Note it for later` 因 `/自己/` 正则失配必报错 |
| [BUG-671](BUG-671-tuning-a-role-stale-ui-and-missing-non-ceo.md) | 已修 | 2026-12-13 | BUG-671：`tuning-a-role` 滞后 Dec-10 专页且仅挂 CEO，非 CEO 答无设置页并泄路径 |
| [BUG-670](BUG-670-inline-coaching-defer-fails-without-scene.md) | 已修 | 2026-12-13 | BUG-670：无现场打开一句话立规矩浮层时，点「先记一笔」可点却报正文空 |
| [BUG-669](BUG-669-cultivation-selection-shadowed-by-message-quotes.md) | 已修 | 2026-12-13 | BUG-669：划选培养入口被官方 `message-quotes` 独占截断，真实 Web 完全不可达 |
| [BUG-680](BUG-680-verdict-hash-tool-breaks-after-cd-and-bypasses-secondary-write-gate.md) | 已修 | 2026-12-13 | BUG-680：`quality_loop_verdict_hash` 在 `working_directory` `cd` 后失效，且绕过次工作区停写闸门与文件名校验 |
| [BUG-678](BUG-678-workspace-fence-allows-writes-to-readonly-roots-and-omits-apply-patch.md) | 已修 | 2026-12-13 | BUG-678：工作区读围栏对只读白名单根同时放行 `write`/`edit` 且完全漏掉 `apply_patch` |
| [BUG-677](BUG-677-secondary-corrupt-v99-workspace-bypasses-write-gate.md) | 已修 | 2026-12-13 | BUG-677：次工作区 `bundle.json` 损坏或为更高版本（`v99`）时，`/deliverables audit` 与 `/company-settings set/reset` 绕过停写闸门直接落盘写入 |
| [BUG-676](BUG-676-cultivation-fails-after-working-directory-cd.md) | 已修 | 2026-12-13 | BUG-676：会话用 `working_directory` `cd` 进工作区子目录后，全部 `/cultivation` 与 `cultivation_propose` 失效 |
| [BUG-672](BUG-672-workspace-fence-allows-entire-pack-root.md) | 已修 | 2026-12-13 | BUG-672：工作区读围栏将整个 `packRoot` 放行而非仅 `content/` 与 `presets/`，导致角色可 `grep` 读取插件源码且 `explore-evidence` 判绿放行 |
| [BUG-668](BUG-668-subagent-chat-blank-body-after-title-takeover.md) | 已修 | 2026-12-10 | BUG-668：作战室「推门直聊 ↗」打开的子代理对话页签**正文空白**且页签不被选中 |
| [BUG-667](BUG-667-preset-lane-skills-rpc-fetch-failed.md) | 已修 | 2026-12-09 | BUG-667：preset-smoke 的角色 skills 冷读偶发 `fetch failed`——发布验收随机红在一条与环境耦合的断言上 |
| [BUG-666](BUG-666-coverage-regressions-from-retired-specs-and-new-branches.md) | 已修 | 2026-12-09 | BUG-666：退役 spec + 本轮新增分支留下的覆盖空洞，把 `coverage:ratchet` 从 7 处压到 2 处后仍未清零 |
| [BUG-665](BUG-665-coverage-ratchet-uses-parallel-workers-and-becomes-nondeterministic.md) | 已修 | 2026-12-09 | BUG-665：`coverage:ratchet` 并行 worker 下不可判定——同一树串行全绿、并行报「覆盖率运行本身失败」 |
| [BUG-664](BUG-664-safe-file-reasons-embed-absolute-path-and-raw-errno.md) | 已修 | 2026-12-09 | BUG-664：`readFileInsideState` 的不安全/不可读文案拼绝对路径与原始 errno，`/req`、`/prd`、`/delivery` 原样当回执 |
| [BUG-663](BUG-663-unsafe-path-typed-errors-render-host-prefix-in-receipts.md) | 已修 | 2026-12-09 | BUG-663：`UnsafeCultivationPathError` / `UnsafeCompanyPathError` 的 message 带主机绝对路径，命令边界原样渲染给用户 |
| [BUG-662](BUG-662-coverage-ratchet-regressed-because-new-branches-had-no-tests.md) | 已修 | 2026-12-09 | BUG-662：本轮新增分支没配测试，`coverage:ratchet` 出现 7 处回归（含旧 spec 退役后留下的空洞） |
| [BUG-661](BUG-661-req-check-missing-docs-receipt-leaks-absolute-drafts-path.md) | 已修 | 2026-12-09 | BUG-661：`/req check` 缺需求文档时回执拼 drafts 目录的绝对路径 |
| [BUG-660](BUG-660-delivery-and-deliverable-path-messages-leak-absolute-paths.md) | 已修 | 2026-12-09 | BUG-660：`/delivery check` 缺 meta.md 时回执带主机绝对路径；共用 resolver 的三条形状错误同形 |
| [BUG-659](BUG-659-revoke-success-receipt-embeds-absolute-method-dir.md) | 已修 | 2026-12-09 | BUG-659：撤回**成功**的回执把方法层绝对目录拼进去，与同族已去路径的失败文案不一致 |
| [BUG-658](BUG-658-boundary-errno-copy-says-write-when-read-failed.md) | 已修 | 2026-12-09 | BUG-658：命令边界的 errno 兜底说「写入培养数据失败…磁盘已满」，读失败时把人引错方向 |
| [BUG-657](BUG-657-cultivation-check-leaks-records-dir-and-method-read-paths.md) | 已修 | 2026-12-09 | BUG-657：`/cultivation check\|revoke` 的「记录目录不可达」把绝对路径写进回执；读方法失败还拼原始 errno |
| [BUG-656](BUG-656-audit-receipt-leaks-internal-ledger-store-kind.md) | 已修 | 2026-12-09 | BUG-656：审计成功回执把内部存法 `store.kind`（`domain`/`file`）直接当产品语言给用户 |
| [BUG-655](BUG-655-en-cleanliness-counts-the-same-hq-view-twice.md) | 已修 | 2026-12-09 | BUG-655：三档组合档的 EN 清洁度把同一个 HQ 空间算两次——日志声称「10 个页签/HQ 视图」，唯一视图只有 6 个 |
| [BUG-654](BUG-654-audit-receipt-counts-all-warnings-as-skipped-bad-shapes.md) | 已修 | 2026-12-09 | BUG-654：`/deliverables audit` 回执把"任意告警条数"说成「N 条坏形状被跳过」 |
| [BUG-653](BUG-653-writer-lease-failure-reason-leaks-absolute-lock-path.md) | 已修 | 2026-12-09 | BUG-653：writer lease 拿不到时的 reason 直接拼原始 errno（含主机绝对路径与锁文件名），而它会进用户可见的 blocked 文案 |
| [BUG-652](BUG-652-presented-domain-warnings-leak-ledger-absolute-path-and-raw-errno.md) | 已修 | 2026-12-09 | BUG-652：presented 账本的写入/损坏告警把主机绝对路径与原始 errno 拼进用户可见文案 |
| [BUG-651](BUG-651-presented-ledger-write-failure-warning-leaks-absolute-path.md) | 已修 | 2026-12-09 | BUG-651：presented 账本写失败的 warning 把 Node 原始 errno + 主机绝对路径 + 临时文件名拼进审计回执 |
| [BUG-650](BUG-650-deliverables-index-writeback-leaks-raw-errno-and-absolute-path.md) | 已修 | 2026-12-09 | BUG-650：`/deliverables audit` 在索引写回失败时把 Node 原始 errno + 主机绝对路径 + 临时文件名拼进回执 |
| [BUG-649](BUG-649-write-failure-message-names-record-when-method-layer-failed.md) | 已修 | 2026-12-09 | BUG-649：采纳/撤回失败时提示「写入培养记录失败」，实际失败的是方法层——用户会误判是哪一半没写成 |
| [BUG-648](BUG-648-revoke-failure-receipt-embeds-absolute-method-path.md) | 已修 | 2026-12-09 | BUG-648：撤回失败的回执把 Node 原始消息（含方法层主机绝对路径）拼进用户可见文案 |
| [BUG-647](BUG-647-write-errno-leaks-raw-node-error-and-absolute-path-into-receipt.md) | 已修 | 2026-12-09 | BUG-647：只读工作区下 `/cultivation correct` 把 Node 原始错误串 + 绝对路径 + 临时文件名渲染进用户回执 |
| [BUG-646](BUG-646-ci-en-lane-still-runs-two-tab-coverage-not-hq.md) | 已修 | 2026-12-09 | BUG-646：BUG-641 把 EN 清洁度扩到 HQ 四空间后，CI 的 EN 档仍跑不抓 HQ 文本的两视图档——覆盖修复没吃到门禁上 |
| [BUG-645](BUG-645-cdp-launch-fails-once-and-fails-the-whole-lane-without-retry.md) | 已修 | 2026-12-09 | BUG-645：CDP 驱动拉 Chrome 只有一次机会——偶发 `DevToolsActivePort never appeared` 会让整档真浏览器车道红在启动阶段，且错误里没有任何诊断信息 |
| [BUG-644](BUG-644-dead-page-shell-css-and-duplicated-noncompany-predicate-residue.md) | 已修 | 2026-12-09 | BUG-644：TS 迁移残留三件——整页壳死 CSS 规则、官方指南里复制第二份「非公司会话」判据、活面 `.mjs` 注释指针 |
| [BUG-643](BUG-643-seeded-subcheck-clicks-virtualized-session-card-by-text-and-times-out.md) | 已修 | 2026-12-09 | BUG-643：种盘子检查用「按标题找卡片再点」进会话——与 `--audit-layout` 合跑时列表变长/虚拟化，点击只能超时（该组合档永久红） |
| [BUG-642](BUG-642-audit-session-picker-lands-on-standard-session-and-misjudges-slash-seal.md) | 已修 | 2026-12-09 | BUG-642：布局审计"进哪个会话"不确定——落到 standard 会话后把 DSH 原生 `/goal` `/compact` 误判成「泄漏」，EN 审计全档不可绿 |
| [BUG-641](BUG-641-seeded-en-world-carries-chinese-company-data-so-en-parity-covers-only-two-tabs.md) | 已修 | 2026-12-09 | BUG-641：`--lang en` 种盘世界仍写中文公司底牌，且 EN 清洁度只抓 2 个页签 —— 同一实例的 HQ「底牌与规矩」实测 440 个汉字却全绿 |
| [BUG-640](BUG-640-dead-cultivation-view-and-tab-shells-never-shipped.md) | 已修 | 2026-12-09 | BUG-640：培养全页壳 `CultivationView` / `CultivationTab` 已无生产入口却留在源码与基线里——`CultivationView.module.css` 因此永远不进 bundle（28 vs 29） |
| [BUG-639](BUG-639-cultivation-journal-row-shows-hardcoded-chinese-empty-marker.md) | 已修 | 2026-12-09 | BUG-639：培养面板的 journal 行在非中文语言下会显示硬编码中文「（空）」 |
| [BUG-638](BUG-638-explore-session-onboarding-dismiss-one-shot-leaves-later-modal-blocking.md) | 已修 | 2026-12-08 | BUG-638：`openExplorationSession` 只在开页时关一次引导遮罩——新建会话后才弹出的 onboarding（「开始使用 / 添加 API Key / 登录」）会永久盖住页面，探索脚本的点击全部落在遮罩上 |
| [BUG-637](BUG-637-guide-entry-opentab-bypasses-session-surface-guard.md) | 已修 | 2026-12-08 | BUG-637：右栏指南入口（War Room / Archives 卡片）的 `openTab` 绕过 `openOnSessionSurface` 守卫 ⇒ 无会话面时点击抛未捕获错误、页签不打开 |
| [BUG-636](BUG-636-subagent-chat-tab-falls-back-to-raw-session-id.md) | 已修 | 2026-12-08 | BUG-636：子代理对话页签在标题投影缺失时把**裸 session id** 当标题，正文首行再重复一次 |
| [BUG-635](BUG-635-seeded-subagent-headers-miss-origin-so-history-never-loads.md) | 已修 | 2026-12-08 | BUG-635：种盘世界的子代理会话缺 `origin: 'subagent'` 与 `subagent/descriptor` ⇒ 历史读取永久失败（`subagent/unauthorized` → `descriptor is corrupt`），而 `--seeded` 车道全程绿灯 |
| [BUG-634](BUG-634-evidence-shots-skips-demo-seeding-and-fails-on-empty-shell.md) | 已修 | 2026-12-08 | BUG-634：`--evidence-shots` 隐式开启布局审计，但截图档在隔离盘上缺少审计所需的前置现场 ⇒ 文档化组合 `ui-scene --isolated --evidence-shots` 必红 |
| [BUG-633](BUG-633-session-menu-session-id-leak-and-unsatisfiable-layer0-assertion.md) | 已修 | 2026-12-08 | BUG-633：0.2.2 把 `session-id` 迁进 additive-only `contextMenus` 后无法遮蔽，而 `layer0-session-menu` 仍断言"零泄漏" ⇒ 车道恒红（不可满足断言） |
| [BUG-632](BUG-632-css-double-escape-leaks-literal-25b8-text.md) | 已修 | 2026-12-08 | BUG-632：`styles.ts` → 真实 `.css` 迁移时 CSS 转义未降档，作战室与规则弹窗的折叠头前露出字面量 `\25B8` |
| [BUG-631](BUG-631-contrast-audit-script-carries-transpiler-name-helper.md) | 已修 | 2026-12-08 | BUG-631：对比度审计脚本被转译器 helper 污染，页面里 `ReferenceError: __name is not defined` ⇒ WCAG 守卫退化为"永远零检查" |
| [BUG-630](BUG-630-ui-scene-lane-dies-on-vendor-cjs-require-under-tsx.md) | 已修 | 2026-12-08 | BUG-630：`ui-scene` 真浏览器车道在导入期崩溃——`createRequire` 载入的 vendor 构建产物被 tsx 按 `tsconfig` paths 换成 vendor TS 源并以 CJS 编译 |
| [BUG-629](BUG-629-cultivation-zh-receipt-regex-ime-enter-and-en-error-leaks.md) | 已修 | 2026-12-07 | BUG-629：培养链路 3 处中英/输入法/解析契约断裂（中文回执正则吞句致「刚记下」失效、`CultivationInbox` IME 选词回车误提交、英文模式下两条宿主错漏中文） |
| [BUG-628](BUG-628-strategy-productized-token-false-500line-banner-and-toast-race.md) | 已修 | 2026-12-07 | BUG-628：策略界面裸露英文 `productized`、`policy-lines` 超 24 条却误报「前 500 行被截断」、`CompanyToastSource.dismiss()` 缺序号守卫误杀新提示 |
| [BUG-627](BUG-627-motion-dossier-blank-preview-abort-loop-and-stale-keepmounted.md) | 已修 | 2026-12-07 | BUG-627：`MotionDossierTab` 无终稿仅草稿时正文白屏、`draftCache` 依赖导致取消重发死循环、`keepMounted: true` 无法刷新过期卷宗 |
| [BUG-626](BUG-626-signoff-reason-strips-parenthetical-summary-into-collapsed-detail.md) | 已修 | 2026-12-07 | BUG-626：`parseSignoffReason` 误将无 `detail` 摘要末尾括号剥入折叠 `<details>` 且首冒号劈裂含冒号签字线，导致审批面板漏掉关键红线数字 |
| [BUG-625](BUG-625-board-decision-card-focus-hold-draft-wipe-and-batch-ux.md) | 已修 | 2026-12-07 | BUG-625：`BoardDecisionCard` 挂载即无条件 `holdFocus()` 锁死 120s 倒计时并反转收起语义，且提交即早清草稿、允许提交中隐藏、多题批静默禁点 |
| [BUG-624](BUG-624-depth2-attention-missed-and-async-race-leaks-boundaries.md) | 已修 | 2026-12-07 | BUG-624：depth-2 子代理从跨会话待办历史扫描彻底漏掉、`AttentionTab` 切换工作区泄漏旧盘边界警告、两处轮询缺少请求序号防覆盖 |
| [BUG-623](BUG-623-synthesize-team-view-lets-inherited-ceo-override-catalog-role.md) | 已修 | 2026-12-07 | BUG-623：`synthesizeTeamViewFromCatalog` 让 DSH 0.2.2 继承的 `agentPreset: 'ceo'` 盖过 `subagentCatalog` 角色名/标签且忽略活体投影 |
| [BUG-622](BUG-622-subagent-mainview-breaks-pulse-hq-and-role-session-workspace.md) | 已修 | 2026-12-07 | BUG-622：主视图停留在子代理会话时 `LiveMatterDesk`、`DeliverablesTab`、`LedgerTab`、`CompanyGuideHub`、`CompanyHqPage` 与 `RoleProfileTab` 丢失 `leadOf` / 工作区锚定 |
| [BUG-621](BUG-621-ordinary-forks-misclassified-as-subagents-and-unknown-mode-coerced.md) | 已修 | 2026-12-07 | BUG-621：普通历史分叉会话（`origin !== 'subagent'`）被误判为子代理且未明模式默认强转为 `'continuable'`，触发 `subagent/unauthorized` 打不开 |
| [BUG-620](BUG-620-hidden-workshop-rows-trap-keyboard-and-archive-fallback.md) | 已修 | 2026-12-07 | BUG-620：被 CSS 隐藏的工坊会话行阻塞侧栏方向键/Tab 导航，且在归档可见会话时被 `session-archive-fallback` 自动带入主视图 |
| [BUG-619](BUG-619-hq-workshop-session-reference-lifecycle-defects.md) | 已修 | 2026-12-07 | BUG-619：`HqCultivationWorkshop` 未适配 DSH 0.2.2 `ClientSessionReference` 生命周期（挂载中释放抛错、静默吞掉 `openState === 'error'`、中途取消泄漏未命名工坊会话） |
| [BUG-618](BUG-618-shortcuts-guide-select-and-float-replace-break-isolation.md) | 已修 | 2026-12-07 | BUG-618：`Alt+Shift+1/2/3` 快捷键穿透 `standard`/工坊隔离、浮窗/分屏点「今日案头」近期终稿毁窗、`sidebar.right.tab.guide` 误困 `standard` 会话 |
| [BUG-617](BUG-617-team-tool-card-leaks-ceo-to-standard-and-mislabels-wait-timeout.md) | 已修 | 2026-12-07 | BUG-617：`TeamToolCard` 跨 `standard` 会话全局强行将 `lead` 译为 `CEO`，误把超时的 `wait_agent` 标成「已完成」，且展开裸吐原始 JSON |
| [BUG-616](BUG-616-delegation-card-misreports-async-activation-as-delivered.md) | 已修 | 2026-12-07 | BUG-616：`DelegationCard` 将 DSH 0.2.2 异步子代理激活回执误判为绿色「已交稿」并裸露英文 `started subagent <name>` |
| [BUG-615](BUG-615-ui-primitives-wrapper-and-narrow-container-geometry-mismatches.md) | 已修 | 2026-12-07 | BUG-615：4 处窄屏/矮视口控件未适配 DSH 0.2.2 `ui-primitives` 包裹与弹性契约（`Modal` 溢框裁切、`390px` 按钮换行溢高、HQ 校验输入框未匹配且溢出、`540px` 设置行竖条挤碎） |
| [BUG-614](BUG-614-sidebar-focus-within-leaks-row-actions-on-pointer-click.md) | 已修 | 2026-12-07 | BUG-614：`styles.ts` 无模态守卫强开侧栏 `.rowActions` 且未隐藏 `.rowResting`，鼠标点击会话行后出现按钮与时间戳重叠及双置顶图标 |
| [BUG-613](BUG-613-hq-workshop-justify-end-clips-upper-messages.md) | 已修 | 2026-12-07 | BUG-613：`.wk-hq-cultivation-chat [data-conversation-scroll]` 使用 `justify-content: flex-end` 在多轮溢出时将顶部消息永久截出可滚区域 |
| [BUG-612](BUG-612-upstream-document-title-clobbers-company-role-title.md) | 已修 | 2026-12-07 | BUG-612：DSH 0.2.2 `ui-layout` `DocumentTitle` 异步覆写 `【角色】标题` 并泄漏 `Local Build` 与清理残留 |
| [BUG-611](BUG-611-right-sidebar-tabbody-clips-dossier-role-and-guide-scroll.md) | 已修 | 2026-12-07 | BUG-611：DSH 0.2.2 右栏 `.tabBody { height: 100%; overflow: hidden }` 硬裁切并彻底锁死 `MotionDossierTab`、`RoleProfileTab` 与 `CompanyGuideHub` 滚动 |
| [BUG-610](BUG-610-ui-brand-official-collision-and-pixel-whale-leak.md) | 已修 | 2026-12-07 | BUG-610：未禁用 DSH 0.2.2 `ui-brand-official`，正式发布态 `sidebar.brand.mark`/`name` 同优先级碰撞致侧栏崩溃且全环境泄漏 DeepSeek `PixelWhale` |
| [BUG-609](BUG-609-light-theme-readable-text-and-dossier-preview-below-wcag-aa.md) | 已修 | 2026-12-07 | BUG-609：浅色主题下 `MotionDossierTab` 预览正文、`DeliverablesTab` 元信息、`DelegationCard` 状态与多处公司可读文本低于 WCAG AA 4.5:1 对比度 |

## L1 冷账摘要

- 已剪枝 607 张（区间：BUG-001..BUG-211、BUG-213..BUG-608）；通过 [../ledger.json](../ledger.json) + `pnpm backlog:history -- BUG-NNN` 按需还原 L2 原文。
