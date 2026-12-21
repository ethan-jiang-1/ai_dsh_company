# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN+>-<slug>.md`（满 1000 自动升 4 位，历史 `001–999` 保持 3 位），新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 897；已分配 BUG-001..716、BUG-754..896（717–753 历史预留、尚未建卡）。历史 `BUG-001..999` 保持 3 位不重命名，满 1000 起自然升 4 位 `BUG-1000+`（全仓门禁与排序按数值兼容 3+ 位）。本目录、[已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) `watermark.maxPrunedBugId` 一起算，取最大号加一（单调不复用已剪枝旧号）；编号在本文件维护并由 `backlog-liveness` 自动校对水位，Agent 直接读本行即可，无需打开 `ledger.json`。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-868](BUG-868-posix-backslash-filename-symlink-bypasses-workspace-fence.md) | P0 | 调查中 | POSIX 反斜杠文件名被当路径分隔符——工作区内 `evil\link` 软链让围栏判 `allow` 并写穿盘外 |
| [BUG-869](BUG-869-hub-docs-two-root-local-delete-never-propagates-and-resurrects.md) | P1 | 调查中 | hub-docs 双根（owner + duty）下 owner 本地删除被另一根残留挡住——tombstone 不发、下一秒被拉回复活 |
| [BUG-870](BUG-870-hub-docs-stale-local-copy-overwrites-newer-hub-doc-without-conflict.md) | P1 | 调查中 | hub-docs 不认 baseline——未改动的本地旧副本被当「本地编辑」，拿刚列出的新版 If-Match 静默覆盖 Hub 新内容 |
| [BUG-871](BUG-871-hub-restore-keeps-instance-id-and-seq-rolls-back-cursors-skip-notices.md) | P1 | 调查中 | Hub 从备份恢复后 `instanceId` 不变而 `seq` 回退——活体 worker 的 cursor 与收件箱 `lastNoticeSeq` 永久跳过恢复后的新消息 |
| [BUG-872](BUG-872-signoff-inbox-read-path-global-cap-50-drops-per-seat-open-requests.md) | P1 | 调查中 | `parseSignoffList` 读回仍用全局 `capRecent(50)`——BUG-857 的按席位保留在重启读回时被撤销，别人的待签核请求被静默删掉 |
| [BUG-873](BUG-873-fix-evidence-accepts-inline-eval-as-reproducible-red-green-command.md) | P1 | 调查中 | `fix-evidence` 把 `pnpm exec tsx -e 'console.log(1)'` 这类内联求值当「可复跑红/绿证据」放行 |
| [BUG-874](BUG-874-tracked-secrets-misses-yaml-block-scalar-indent-blank-and-comment-forms.md) | P1 | 调查中 | `tracked-secrets` 的 YAML 块标量仍漏 `\|2` 显式缩进 / 空首行 / 行尾注释三种合法写法 |
| [BUG-876](BUG-876-dev-company-chmod-after-createwritestream-enoent-crashes-startup.md) | P1 | 调查中 | `pnpm company` 每次启动在 `chmodSync(logPath)` 处 ENOENT 崩溃——`createWriteStream` 是异步建文件，BUG-866 的 0600 修复引入的回归 |
| [BUG-877](BUG-877-team-ps-regex-whitespace-gap-breaks-orphan-node-and-launcher-ownership.md) | P1 | 调查中 | ps 身份正则 `(?:^\|[\\/])` 漏了空格——`dev:team --restart` 的孤儿节点清理与 launcher 归属双失效 |
| [BUG-878](BUG-878-g-b3-taint-window-anchors-only-first-untrusted-read.md) | P1 | 调查中 | `g-b3 --taint-window N` 只把窗口锚在**第一条**不可信读——后续不可信读之后的风险链漏判（假 PASS） |
| [BUG-879](BUG-879-g-b1-missing-manifest-unversioned-skips-version-consistency-check.md) | P1 | 调查中 | `g-b1` 在 manifest 缺失/损坏时折成 `unversioned` 并跳过版本一致性检查——未登记版本照样 PASS |
| [BUG-880](BUG-880-verify-docker-artifact-check-or-short-circuit-false-pass.md) | P1 | 调查中 | `verify-docker` 的 `artifactCheck` 里 `\|\| command -v bwrap` 短路掉前面所有 `test -s`——0 字节产物也 PASS |
| [BUG-881](BUG-881-prepare-env-malformed-credentials-yaml-leaks-api-key-line.md) | P1 | 调查中 | `prepare-env` 的 `parse(credentials)` 无 try/catch——malformed credentials 的 YAMLParseError 把含 API key 的源行原样打到 stderr |
| [BUG-882](BUG-882-outbound-consults-cap-50-drops-old-owner-answers-after-restart.md) | P1 | 调查中 | `outboundConsults` 持久只留最近 50 条——重启后旧 consult 的 owner-answer 被当「伪造通知」永久丢弃 |
| [BUG-883](BUG-883-lease-renew-failure-swallowed-worker-reclaims-and-reruns-consult.md) | P1 | 调查中 | 续约失败被吞——租约过期后同一 worker 重新 claim 并重跑整轮 consult（双执行、首答丢弃） |
| [BUG-884](BUG-884-macos-linkfile-dotdot-realpath-mismatch-bypasses-workspace-fence.md) | P0 | 调查中 | macOS 上「指向普通文件的软链 + `..`」被 `resolvePhysicalPath` 错算成目标父目录——围栏 allow 后内核写穿 anchor |
| [BUG-885](BUG-885-outer-corrupt-bundle-blocked-codes-gap-inner-v3-hijacks-root.md) | P1 | 调查中 | BUG-837 修复残留——`blockedCodes` 只认 5 个 code，外层 schema 损坏的 bundle 仍被内层合法 v3 抢锚 |
| [BUG-886](BUG-886-revoke-journal-id-grammar-mismatch-permanent-conflict.md) | P1 | 调查中 | revoke 日志的 record id 文法与记录读取面不一致——写进去的日志自己读不回来，revoke 永久卡在 conflict |
| [BUG-887](BUG-887-archive-audit-lights-live-presented-via-dirslugs.md) | P1 | 调查中 | `applyAuditToLedger` 对 archive 的 `presented=true` 仍写 `dirSlugs[完整目录名]`，把同名 live 交付物直接点成 presented |
| [BUG-888](BUG-888-cap-signoff-requests-slice-minus-zero-decided-never-evicted.md) | P1 | 调查中 | `capSignoffRequests` 的 `decided.slice(-room)` 在 `room === 0` 时退化成 `slice(0)`——50 条 open 后 decided 记录永不淘汰、每席上限被绕过 |
| [BUG-889](BUG-889-client-viewer-seats-remote-without-url-shown-as-local.md) | P1 | 调查中 | BUG-860 之后 Hub 席位可无 `url`，客户端 `viewerSeatsFromCollaboration` 仍把无 url 的 remote 当「本节点 local」——HQ 席位墙整面错位 |
| [BUG-890](BUG-890-preset-required-config-volatile-filter-drops-required-fields.md) | P1 | 调查中 | `preset-required-config` 的 Volatile 过滤把真正 `.required().volatile()` 的字段整行删掉——speech-to-text 的必填 `defaultProvider` 不再被要求 |
| [BUG-891](BUG-891-ci-security-gates-only-unknown-id-runs-zero-gates-exit-0.md) | P1 | 调查中 | `ci-security-gates/run-gates.ts` 的 `--only` 不校验取值——未知/空 id → 0 闸 → `exit 0` PASS |
| [BUG-892](BUG-892-hq-bucket3-self-session-cross-workspace-fallback.md) | P1 | 调查中 | HQ Bucket 3 的 `selfSessionId` 回退 `matches[0]` 会跨工作区投递采纳/拒绝命令——合法建议永远采纳不了 / 可能改错工作区 |
| [BUG-893](BUG-893-duty-failed-reply-recorded-as-tier1-answered.md) | P1 | 调查中 | duty 的失败回复（timeout / blocked / error / empty）仍写成 `tier1-answered`——HQ 显示成「分身代答」并掩盖 diagnostic |
| [BUG-894](BUG-894-hub-duty-epoch-switch-skips-recover-reruns-claimed-consult.md) | P1 | 调查中 | Hub 实例中途切换只重置 cursor、不再跑 `recover`——新 Hub 里 `claimed` 的 consult 租约到期后被重跑（重复执行） |
| [BUG-895](BUG-895-guard-scan-multiline-it-and-nested-each-missed.md) | P1 | 调查中 | `bugGuards` / `guard-red-record` 只按单行扫 `it\|test\|describe`——多行 `it(` 与嵌套 `.each(...)` 的守卫声明完全漏检 |
| [BUG-896](BUG-896-verifier-penalty-regex-cjk-word-boundary-dead.md) | P1 | 调查中 | verifier prompt 的「惩罚倍数」中文审计规则被 `\b` 废掉——`惩罚：扣 20 分` / `加权得分` / `扣 5 分` 全部 0 violations |

> 本页仅登记活跃缺陷卡、单调编号水位与建卡模板（受 `doc-budget` 活跃索引上限约束）；已修与撤回缺陷清单见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md)，挂起缺陷见 [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md)，历史批次记录与已剪枝 L2 原文按需运行 `pnpm backlog:history -- BUG-NNN+`。

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序。活跃状态 = `调查中`（原 `活跃`，2026-10-12 改名——与「活跃清单」撞词）/ `修复就绪` / `修复已落地` / `等人拍板`，出口值 `已修`/`待修`；翻转法与修复授权边界唯一家 = 章程「双轨状态生命周期」「缺陷的通道」。严重级为 `P0` 阻断 / `P1` 重要 / `P2` 次要——哪个级别走哪条通道见章程（severity 的消费者）。迁档时仅改 `status`，其余字段保留，状态行补 `审查：agent｜用户｜跳过 — 理由`。

```markdown
---
status: 调查中
severity: P1
opened: YYYY-MM-DD
---

# BUG-<NNN+>：<一句话标题>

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
