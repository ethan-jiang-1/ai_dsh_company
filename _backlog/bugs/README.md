# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（[章程](../README.md)「缺陷的通道」）。一文件一张 `BUG-<NNN+>-<slug>.md`（满 1000 自动升 4 位，`001–999` 保持 3 位），新卡与索引同次新增。多卡先聚类写批次计划再修；修复流程 = [bug-fix.md](../methods/bug-fix.md)。

**下一个缺陷号**：Next BUG ID = 1181；已分配 BUG-001..716、BUG-754..1180（717–753 历史预留）。本目录、[已修](../_archive/fixed_bugs/README.md)、[待修](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) 一起算，`backlog-liveness` 自动校对水位。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，挂起到 [suspended_bugs](../_archive/suspended_bugs/README.md)；改 `status` 为 `已修`/`待修`，补 `留痕：` 与 `## 修复证据`（缺一即 `fix-evidence` 红），修相对链接并更新两边清单。

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-1133-backlog-liveness-archive-cache-forgeable-skips-archive-pools](BUG-1133-backlog-liveness-archive-cache-forgeable-skips-archive-pools.md) | P0 | 调查中 | runtime/cache/verify/backlog-liveness.v4.jso… |
| [BUG-1134-fix-evidence-archive-cache-forgeable-passes-without-reading-cards](BUG-1134-fix-evidence-archive-cache-forgeable-passes-without-reading-cards.md) | P0 | 调查中 | runtime/cache/verify/fix-evidence.v2.json 可伪… |
| [BUG-1135-gate-wiring-checks-imports-not-call-table](BUG-1135-gate-wiring-checks-imports-not-call-table.md) | P0 | 调查中 | gate-wiring 只查 import 接线、不查 GATE_MODULES 调用表… |
| [BUG-1136-roster-consistency-first-match-regex-shadow-false-green](BUG-1136-roster-consistency-first-match-regex-shadow-false-green.md) | P1 | 调查中 | roster-consistency 用正则取首处匹配 → canonical 清单被注… |
| [BUG-1137-snapshots-contract-data-unlocked-and-refresh-flags-unbanned](BUG-1137-snapshots-contract-data-unlocked-and-refresh-flags-unbanned.md) | P1 | 调查中 | 契约数据面（UI 金样 / replay 夹具 / 评测语料）零写锁且刷新开关无封禁 →… |
| [BUG-1138-ui-golden-shape-check-only-non-empty](BUG-1138-ui-golden-shape-check-only-non-empty.md) | P0 | 调查中 | UI 金样形状判据只查「非空」→ 每页签文本改成 x 门禁仍绿 |
| [BUG-1139-dev-process-lease-holder-sigterm-without-liveness-check](BUG-1139-dev-process-lease-holder-sigterm-without-liveness-check.md) | P1 | 调查中 | dev-process 用过期 lease 文件合成 holder 并直接 SIGTER… |
| [BUG-1140-metaproblemsof-twin-diverges-on-impossible-dates](BUG-1140-metaproblemsof-twin-diverges-on-impossible-dates.md) | P1 | 调查中 | metaProblemsOf 双实现分裂——不可能日历日期上产品面板判红、仓库审计与索引判绿 |
| [BUG-1141-company-root-carriers-blind-to-createRequire-and-dynamic-import](BUG-1141-company-root-carriers-blind-to-createRequire-and-dynamic-import.md) | P0 | 调查中 | company-root-carriers 只认静态 import 的 fs 绑定 → … |
| [BUG-1142-parsemeta-twin-diverges-on-quotes-comments-frontmatter](BUG-1142-parsemeta-twin-diverges-on-quotes-comments-frontmatter.md) | P1 | 调查中 | parseMeta 双实现分裂——带引号值 / 行内 # 注释 / frontmatte… |
| [BUG-1143-prune-runtime-unregistered-days-zero-and-substring-protection](BUG-1143-prune-runtime-unregistered-days-zero-and-substring-protection.md) | P1 | 调查中 | prune-runtime --prune-unregistered 删除集无年龄门槛，… |
| [BUG-1144-release-stamp-writes-dirty-false-and-no-flag-allowlist](BUG-1144-release-stamp-writes-dirty-false-and-no-flag-allowlist.md) | P1 | 调查中 | release --stamp 无条件写 manifest.dirty = false … |
| [BUG-1145-attention-question-content-key-collides-after-summary-fold](BUG-1145-attention-question-content-key-collides-after-summary-fold.md) | P1 | 调查中 | attention 跨源去重用 160 字折叠后的 what 当键 → 两条不同挂起问询… |
| [BUG-1146-subagent-history-invalidation-key-omits-address](BUG-1146-subagent-history-invalidation-key-omits-address.md) | P1 | 调查中 | 子代理历史扫描的失效键只编 target.id ，漏 parentSessionId /… |
| [BUG-1147-live-pending-cwd-never-populated-cross-workspace-bleed](BUG-1147-live-pending-cwd-never-populated-cross-workspace-bleed.md) | P1 | 调查中 | LivePending.cwd 永不填充 → 工作区过滤对 byId 缺席会话 fail… |
| [BUG-1148-verifier-calibration-audit-budget-exhaustion-counts-unverified-as-tp](BUG-1148-verifier-calibration-audit-budget-exhaustion-counts-unverified-as-tp.md) | P1 | 调查中 | 校准审计墙钟预算耗尽把坏半集整体记 unverified → 计入 TP → quali… |
| [BUG-1149-feedback-trace-redaction-misses-cli-jwt-multword-userinfo](BUG-1149-feedback-trace-redaction-misses-cli-jwt-multword-userinfo.md) | P1 | 调查中 | feedback-trace 脱敏仍漏 4 类格式，且 findUnsanitizedL… |
| [BUG-1150-session-diagnose-child-edges-narrower-than-session-evidence](BUG-1150-session-diagnose-child-edges-narrower-than-session-evidence.md) | P1 | 调查中 | summarizeSessionTree 的子代来源比 session-evidence… |
| [BUG-1151-bootstrap-producttype-frontmatter-short-circuit-skips-seeds](BUG-1151-bootstrap-producttype-frontmatter-short-circuit-skips-seeds.md) | P1 | 调查中 | bootstrap parseProductTypeFromText 有 frontma… |
| [BUG-1152-two-frontmatter-detectors-disagree-in-one-module](BUG-1152-two-frontmatter-detectors-disagree-in-one-module.md) | P1 | 调查中 | markdown-shape-core 内 splitFrontmatter （宽松）与… |
| [BUG-1153-company-identity-column-anchor-and-colon-whitespace-drift](BUG-1153-company-identity-column-anchor-and-colon-whitespace-drift.md) | P1 | 调查中 | parseCompanyIdentity 换用严格原语后 company:Acme / … |
| [BUG-1154-client-strict-scalar-vs-host-lenient-two-conclusions](BUG-1154-client-strict-scalar-vs-host-lenient-two-conclusions.md) | P1 | 调查中 | 同一份 company.md ，client（ strictScalar ）与 host… |
| [BUG-1155-parseheader-parseprdheader-drift-hard-red-on-valid-yaml](BUG-1155-parseheader-parseprdheader-drift-hard-red-on-valid-yaml.md) | P1 | 调查中 | parseHeader / parsePrdHeader 换原语后 layer:PRD … |
| [BUG-1156-canonicaljson-deep-nesting-stack-overflow-drops-tool-result](BUG-1156-canonicaljson-deep-nesting-stack-overflow-drops-tool-result.md) | P1 | 调查中 | no-progress-gate 的 canonicalJson 深嵌套栈溢出 → po… |
| [BUG-1157-sanitizehostpath-lookbehind-leaks-ansi-and-prefixed-host-paths](BUG-1157-sanitizehostpath-lookbehind-leaks-ansi-and-prefixed-host-paths.md) | P1 | 调查中 | sanitizeHostPath 的前视断言让 ANSI 彩色 / - 前缀 / 词字符… |
| [BUG-1158-model-visible-tool-output-has-no-credential-redaction](BUG-1158-model-visible-tool-output-has-no-credential-redaction.md) | P1 | 调查中 | 模型可见的工具输出完全没有凭据脱敏（ URL_SHIELD 原样保留 URL useri… |
| [BUG-1159-parsemeta-bad-quote-keeps-raw-value-and-siblings-ignore-problems](BUG-1159-parsemeta-bad-quote-keeps-raw-value-and-siblings-ignore-problems.md) | P1 | 调查中 | parseMeta 坏引号改为「保留原文」→ slug 变带引号垃圾串，两个兄弟消费者不… |
| [BUG-1160-for-each-agent-pendingreconcile-dead-code-in-reconcile-path](BUG-1160-for-each-agent-pendingreconcile-dead-code-in-reconcile-path.md) | P1 | 调查中 | for-each-agent 的 pendingReconcile 兜底在 reconc… |
| [BUG-1161-rotating-log-backupsafe-disables-rotation-unbounded-growth](BUG-1161-rotating-log-backupsafe-disables-rotation-unbounded-growth.md) | P1 | 调查中 | rotating-log 的 backupSafe 把「 <log>.1 是软链」从安全… |
| [BUG-1162-cultivation-reject-reason-yaml-truncation-and-field-loss](BUG-1162-cultivation-reject-reason-yaml-truncation-and-field-loss.md) | P1 | 调查中 | /cultivation reject 的理由未经 YAML 标量校验写入 frontm… |
| [BUG-1163-verdict-preamble-not-covered-by-body-sha256](BUG-1163-verdict-preamble-not-covered-by-body-sha256.md) | P1 | 调查中 | 裁决头行之前的内容不计入 body-sha256 → 完整性缺口 |
| [BUG-1164-parsemotionledger-silently-drops-all-dash-data-rows](BUG-1164-parsemotionledger-silently-drops-all-dash-data-rows.md) | P1 | 调查中 | parseMotionLedger 把「全 - 单元格的数据行」当分隔行静默丢弃，不进 … |
| [BUG-1165-cultivation-actions-throw-at-unprotected-ui-call-sites](BUG-1165-cultivation-actions-throw-at-unprotected-ui-call-sites.md) | P1 | 调查中 | cultivation-actions 把拒绝实现成 throw，4 处 UI 调用点无… |
| [BUG-1166-blind-calibration-prompt-baseline-names-planted-defects](BUG-1166-blind-calibration-prompt-baseline-names-planted-defects.md) | P1 | 调查中 | 盲校准提示词的 baseline 行自带答案提示，泄漏守卫只拦标签词 → verifie… |
| [BUG-1167-calibration-gold-set-contradicts-its-own-rationale](BUG-1167-calibration-gold-set-contradicts-its-own-rationale.md) | P1 | 调查中 | 校准集 9 份坏稿里 2 份的缺陷在验证侧 checklist 无对应 check-id… |
| [BUG-1168-neutralartifactpathformethod-dead-mapping-in-production](BUG-1168-neutralartifactpathformethod-dead-mapping-in-production.md) | P1 | 调查中 | neutralArtifactPathForMethod 是死映射——生产永远传 nam… |
| [BUG-1169-coverage-ratchet-summary-flag-skips-tests-without-provenance](BUG-1169-coverage-ratchet-summary-flag-skips-tests-without-provenance.md) | P0 | 调查中 | coverage-ratchet --summary <任意 json> 零测试执行即 … |
| [BUG-1170-coverage-ratchet-bootstrap-bypasses-existing-baseline](BUG-1170-coverage-ratchet-bootstrap-bypasses-existing-baseline.md) | P1 | 调查中 | coverage-ratchet --bootstrap 无「基线已存在」守卫，把 59… |
| [BUG-1171-eleven-gates-false-green-on-empty-skeleton](BUG-1171-eleven-gates-false-green-on-empty-skeleton.md) | P1 | 调查中 | 11 道门禁在「目录骨架 + 零 tracked 文件」的树上假绿（含 tracked-… |
| [BUG-1172-tracked-secrets-max-bytes-padding-bypass](BUG-1172-tracked-secrets-max-bytes-padding-bypass.md) | P1 | 调查中 | tracked-secrets / tracked-token 的 MAX_BYTES … |
| [BUG-1173-tracked-portability-exempts-whole-snapshots-tree](BUG-1173-tracked-portability-exempts-whole-snapshots-tree.md) | P1 | 调查中 | tracked-portability 的 ALLOW_PREFIXES 整树豁免 sn… |
| [BUG-1174-replay-scene-liveness-empty-or-symlink-scenes-ok-zero](BUG-1174-replay-scene-liveness-empty-or-symlink-scenes-ok-zero.md) | P1 | 调查中 | replay-scene-liveness 在场景目录为空或全为软链时 ok(×0) ，… |
| [BUG-1175-static-audit-exemption-governance-covers-15-of-335](BUG-1175-static-audit-exemption-governance-covers-15-of-335.md) | P1 | 调查中 | static-audit 豁免治理只覆盖 15/335 条——7 张棘轮图与 no-un… |
| [BUG-1176-audits-without-execution-channel-and-no-op-circuit-breaker](BUG-1176-audits-without-execution-channel-and-no-op-circuit-breaker.md) | P1 | 调查中 | 8 个审计脚本没有任何执行通道， escape-rate-audit --max-cir… |
| [BUG-1177-hotspot-mutants-have-no-automatic-channel](BUG-1177-hotspot-mutants-have-no-automatic-channel.md) | P1 | 调查中 | 9 个 hotspot 历史回归变异体零自动通道—— MUTATION_FULL 从未被… |
| [BUG-1178-refactor-drift-hashes-fallback-only-stderr-exit-zero](BUG-1178-refactor-drift-hashes-fallback-only-stderr-exit-zero.md) | P1 | 调查中 | refactor-drift-audit --hashes 指纹退回标题只写 stder… |
| [BUG-1179-ci-flake-audit-or-true-swallows-verdict](BUG-1179-ci-flake-audit-or-true-swallows-verdict.md) | P1 | 调查中 | ci.yml 两处 flake-audit … true 丢弃审计判词——「全跳」vit… |
| [BUG-1180-script-triggers-ignores-ctx-root-module-level-snapshot](BUG-1180-script-triggers-ignores-ctx-root-module-level-snapshot.md) | P1 | 调查中 | script-triggers 忽略 ctx.root ——模块级 import.met… |

> 第八轮（2026-12-24，48 张 `BUG-1133..1180`：6 P0 + 42 P1，全部调查中，只报不修）：见 [bug-hunt-round8](../research/bug-hunt-round8/README.md) 与 [计划与聚类](../research/bug-hunt-round8/2026-12-24-round8-bug-hunt-plan.md)。
> 第七轮（2026-12-23，70 张 `BUG-1063..1132`：12 P0 + 58 P1，已修归档）：见 [bug-hunt-round7](../_archive/research/bug-hunt-round7/README.md) 与 [计划与聚类](../_archive/research/bug-hunt-round7/2026-12-23-round7-bug-hunt-plan.md)。
> 第六轮（2026-12-23，64/64 已修归档）：见 [bug-hunt-round6](../_archive/research/bug-hunt-round6/README.md)；历史见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md) / [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md) / `pnpm backlog:history -- BUG-NNN+`。

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序；活跃状态 = `调查中` / `修复就绪` / `修复已落地` / `等人拍板`，出口 = `已修` / `待修`；严重级 = `P0` / `P1` / `P2`。模板节：`## 症状` / `## 运行面` / `## 复现`（围栏或行内命令）/ `## 根因与证据` / `## 失败类与同类排查` / `## 修复方案与范围` / `## 已修判定` / `## 修复证据`（已修必填：改动面 / 红 / 绿 / 提交）。

## 修复批次模板

| 组 | 卡 | 共同根因 | 修法 | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… | … | … | 1 | commit … |
