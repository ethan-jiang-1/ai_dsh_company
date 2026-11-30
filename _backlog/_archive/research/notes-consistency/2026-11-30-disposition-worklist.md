---
topic: notes 四分处置
intent: "2026-11-30 迁移到 DSH 双轴后，按 delete/merge/archive/keep 判据对 157 篇 implemented 的逐篇工作表：候选 owner、批次稿清单与 safe-first-wave。是下一轮清理的输入，不是决定，也不是收据。"
---

# notes 四分处置工作表 — 157 篇 implemented（2026-11-30，迁移前坐标）

> 位置：2026-11-30 全量对齐前生成，文件名为**迁移前**（现住 `notes/implemented/<class>/`，slug 不变）。
> 用途：下一轮 delete/merge 的输入，不是决定、不是收据；判据与执行次序 =
> [notes-consistency-audit](../../../../.agents/skills/notes-consistency-audit/SKILL.md)。
> 结论：keep 117 / merge 36 / delete 3 / split 1；批次稿 16 篇单列。

Read-only audit. Nothing under `notes/`, `docs/`, `vendor/` was modified.

**Method.** Criteria = `vendor/dsh/.agents/notes/README.md` §Archiving and deletion + `.agents/skills/dsh-archive-agent-notes/SKILL.md`
(delete only small-UI / purely mechanical records; keep anything carrying alternatives, negative guarantees, ownership
boundaries, durability semantics, security rules or reintroduction conditions; never delete toward a quota). For every
note I read the title, the heading set and the `## 决定` body; for every `delete`/`merge` I also read `## 输掉的方案`.
Before calling a note deletable I ran one repo-wide ripgrep pass over `**/*.{md,mjs,ts,yml,json}` (minus `node_modules`,
`runtime`, `vendor`, `notes/archived`) for the filename slug and classified the hits as *live router* (`docs/**`, `AGENTS.md`,
`checks/`, `tests/`, `tools/`, `packages/`) vs *frozen* (`_backlog/_archive/**`) vs *note-to-note*.
A note with a live inbound link is never `delete` below — it is `keep`, because it is the router for an in-force rule.

Legend for the reason column: quoted fragments are verbatim from the note.

| lifecycle/file | verdict | reason | owner or split-count |
|---|---|---|---|
| 2026-10-09-implemented-note-currency | keep | "不再当冻结档案" earnings-date rule; `docs/decisions.md` routes it | — |
| 2026-10-09-replay-scene-liveness | keep | "资格是判断，判断会过期"; gate module reverse-proves it | — |
| 2026-10-30-backlog-research-topics | keep | research-topic unit + naming; D-numbered | — |
| 2026-10-30-converge-evidence-home | keep | "证据家 = 归档件自己的 journal/"; ownership boundary | — |
| 2026-10-30-notes-consistency-governance | keep | mechanical-audit vs semantic-triage split; D-numbered | — |
| 2026-11-01-plugin-as-product-v2-manifest | keep | "产品入口 = 独立 company profile" | — |
| 2026-11-01-plugin-as-product-v3-native-entry | keep | "产品单位 = bundle，不是 launcher" | — |
| 2026-11-01-plugin-lifecycle-publish | keep | live-apply patch rule; "CLI 绿不算" | — |
| 2026-11-02-backlog-five-gates | keep | "状态即位置"; gate vocabulary owner | — |
| 2026-11-02-dev-product-path-parity | keep | "dev 里看着对推不出用户装上对" boundary | — |
| 2026-11-02-distribution-alignment | keep | reader-face terminology decision; D-numbered | — |
| 2026-11-02-remove-trajectory-terminal-ui | keep | two live `cordis.patch.yml` lines cite it | — |
| 2026-11-08-delegation-contract-repair | keep | three repair principles ("根因在 vendor 的不造平行实现") | — |
| 2026-11-08-workflow-subagent-exploration-fixes | merge | round-1 log; each finding now an archived bug card | `_backlog/_archive/fixed_bugs/BUG-036..041` |
| 2026-11-09-delegation-residuals-closeout | merge | three residuals closed by spec + projection code | `tests/host/delegation/subagent-retry.spec.ts`; `docs/contracts/delegation.md` |
| 2026-11-09-delegation-surface-single-source | keep | carrier status vocabulary `delivered/merged/planned` | — |
| 2026-11-09-generic-specific-separation | keep | three-layer lifetime split; D-numbered | — |
| 2026-11-09-handbook-worker-family | keep | "按是否公司角色派生" ownership rule; presets contract cites | — |
| 2026-11-09-presets-delegation-model | keep | "模型是唯一期望源" single-source rule | — |
| 2026-11-09-retire-sa-sqa | keep | retirement + what was given up; D-numbered | — |
| 2026-11-09-subagent-identity-observable | keep | `unavailable` identity semantics; delegation contract cites | — |
| 2026-11-10-architecture-rationale | keep | repo-form/role=preset authority; 7 docs cite | — |
| 2026-11-10-blocking-tool-cancellation | keep | cancellable-await seam rule; delegation contract cites | — |
| 2026-11-10-business-software-product-type | keep | id rename + "不保留 alias" decision | — |
| 2026-11-10-capability-surface-enforcement | keep | per-agent control install boundary | — |
| 2026-11-10-command-blocked-reason | keep | "reason, not 无 workspace" text single-source | — |
| 2026-11-10-command-slug-boundary | keep | slug traversal + `relative()` defense-in-depth; security | — |
| 2026-11-10-content-charter | keep | four-slot placement doctrine; contract owns prose, note owns why | — |
| 2026-11-10-coo-cfo-delegation | keep | named-channel vs team boundary; delegation contract cites | — |
| 2026-11-10-docs-dsh-alignment | merge | docs round; taxonomy + budget rules now in docs/gates | `docs/AGENTS.md`; `checks/gates/doc-taxonomy.mjs` |
| 2026-11-10-docs-layer-restructure | delete | "顶层留 8 个门/宪法"+`design/` inventory fully superseded twice over | — |
| 2026-11-10-exploration-asset-strategy | keep | asset ROI six rules ("先有红证") | — |
| 2026-11-10-materiality-and-trace-decision | keep | "一个判据，两个消费者"; remaining rationale not in policy §P1-B | — |
| 2026-11-10-motion-product-type | keep | meta-first resolution order; product-definition cites | — |
| 2026-11-10-producer-verifier-quality-loop | keep | capability-gap boundary ("能力边界用缺行表达"); D-numbered | — |
| 2026-11-10-quality-loop-verdict-hash | merge | tool + diagnostic wording landed with the script | `presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs` |
| 2026-11-10-readonly-command-session-workspace | keep | read-command vs write-command boundary ("写命令不动") | — |
| 2026-11-10-role-content-rationale | keep | persona/skills/KB division; architecture cites | — |
| 2026-11-10-roles-isolation-rationale | keep | six independent faces + composition watershed; D-numbered | — |
| 2026-11-10-sa-sqa-method-packs | keep | "fail-closed, 不套 3-4-3" method rule | — |
| 2026-11-10-team-role-packet-taskbook | keep | "盘上没有这份文件就不 spawn" ownership rule | — |
| 2026-11-10-ui-demo-rationale | keep | layer-0 native UI + skin boundary; D-numbered | — |
| 2026-11-11-capability-seat-single-source | keep | "安装 ≠ 座位 ≠ 文案 ≠ 文档" four carriers | — |
| 2026-11-11-declaration-carrier-gates | keep | declaration↔carrier gate doctrine | — |
| 2026-11-11-delegation-contract-truth | keep | `maxDepth` semantics + "vendor-parity 钉子" | — |
| 2026-11-11-delegation-policy-capability-scoped | keep | capability-scoped injection ownership | — |
| 2026-11-11-delivery-check-v2 | keep | new command contract, boundaries vs `/req check` | — |
| 2026-11-11-delivery-mode-axis | keep | two orthogonal axes; "不是 product-types 第三类" | — |
| 2026-11-11-handoff-gap-closure-round2 | merge | round-2 gap log; each fix owned by code/docs | `docs/guides/bootstrap.md`; `packages/company-pack/scripts/prepack-check.mjs` |
| 2026-11-11-handoff-gap-closure-round3 | merge | round-3 gap log (pnpm pin, first-run order, READY, version) | `docs/guides/bootstrap.md`; `docs/contracts/release.md` |
| 2026-11-11-handoff-gap-closure | delete | release receipt: version 0.11.3, manual pointer, CI pin | — |
| 2026-11-11-handoff-hygiene | delete | receipt round: 0.11.0 bump + port default now stated in demo-scenes | — |
| 2026-11-11-inject-reentrancy-false-positive | keep | negative guarantee: "WeakSet 不是 re-run guard" | — |
| 2026-11-11-method-contract-type-facts | keep | method-contract header fields + "不冒充" rule | — |
| 2026-11-11-product-type-single-source | keep | allowed-value single source + gate | — |
| 2026-11-11-seat-matrix-team-collaboration | keep | one seat predicate; guard covers vendor nine tools | — |
| 2026-11-11-seat-spawn-depth | keep | `childDepth`/`canStartChild` semantics | — |
| 2026-11-11-second-layer-gates | split | three independent rules, no single owner (working-tree scan, hosted guard, config fail-loud) | 3 |
| 2026-11-11-third-layer-publish-scope | merge | READY/staged rule now fully written in release contract | `docs/contracts/release.md` |
| 2026-11-12-bilingual-company | keep | locale single source + default-zh decision | — |
| 2026-11-12-i18n-expression-role-pilot | keep | role names as expression layer; client-ui contract cites | — |
| 2026-11-12-internal-english-canonical | keep | internal-English boundary + explicit I2/I3 exclusion | — |
| 2026-11-12-startup-settings | keep | composer entry + right-rail panel decision | — |
| 2026-11-12-startup-strategy-wiki-bug-sweep | merge | sweep: workspace authority + freshness rules now in code | `docs/contracts/client-ui.md`; `2026-11-12-startup-settings` |
| 2026-11-12-wiki-knowledge-map-landing | keep | "模板而非运行时" + frontmatter-minimal rule | — |
| 2026-11-13-adversarial-shape-matrix | keep | 15 registered carriers + gate; one mechanism, not a dossier | — |
| 2026-11-13-clean-clone-rehearsal | merge | "证据落本 Note" rehearsal receipt | `docs/guides/bootstrap.md` |
| 2026-11-13-client-error-ring-benign-notices | keep | filter policy is routed from client-ui contract | — |
| 2026-11-13-deep-surface-bug-sweep | merge | G1–G5 sweep; per-defect rationale lives in cards | `_backlog/_archive/fixed_bugs/BUG-090..151` |
| 2026-11-13-followup-bug-sweep | merge | S1/S2 sweep; primitives landed as code | `packages/company-pack/src/host/fs/safe-file.ts`; cards |
| 2026-11-13-landing-semantics | keep | "落地只有一个意思" definition owner | — |
| 2026-11-13-last-direct-writers | merge | 147/148/149 closeout; carrier gate now enforces it | `checks/gates/company-root-carriers.mjs` |
| 2026-11-13-prd-headings-definition | keep | PRD definition point + legacy read-only compat; D-numbered | — |
| 2026-11-13-release-0.11.6-refresh | keep | release contract routes the tsx-loader/staged rule here | — |
| 2026-11-13-state-root-write-gate-sweep | merge | read/write gate sweep absorbed by the read-state contract | `2026-11-20-company-file-read-state` |
| 2026-11-13-suffix-lane-alignment | keep | "后缀是证据类型的唯一声明" naming rule | — |
| 2026-11-13-test-asset-fence | keep | "负例 mutation 必须证明改了字节" durable test rule | — |
| 2026-11-13-test-asset-loop | keep | lane-registry location + layering constraint | — |
| 2026-11-13-test-asset-naming | keep | "先树后名" + `harness` name-collision rationale | — |
| 2026-11-14-decision-ledger-unification | keep | ledger three-way split + anchors; D-numbered | — |
| 2026-11-14-eight-bug-second-sources | merge | 152..159 batch; "修类不修卡" absorbed by later shape notes | `2026-11-14-shape-state-machine-and-gate-edges` |
| 2026-11-14-fix-evidence-gate | keep | gate owner (改动面/红/绿/可对账) | — |
| 2026-11-14-institutional-test-ratchet | keep | charter × process × meta-gate ratchet | — |
| 2026-11-14-notes-tree-and-carrier-gates | keep | gate owner for notes shape + per-layer AGENTS | — |
| 2026-11-14-shape-fences-and-gate-parsing | merge | third closure of the same shape layer | `2026-11-14-shape-state-machine-and-gate-edges` |
| 2026-11-14-shape-layer-and-structure-semantics | keep | "两个命令不允许两种结论" ownership rule | — |
| 2026-11-14-shape-state-machine-and-gate-edges | keep | closed container set = current shape contract | — |
| 2026-11-14-test-asset-leverage | keep | "退役优先于新增"; single-primitive law | — |
| 2026-11-15-defect-fix-method | keep | bug-fix method + batch model; D-numbered | — |
| 2026-11-15-src-tests-dir-alignment | keep | "shared 的准入是判据不是习惯" + mirror exceptions | — |
| 2026-11-15-tests-tree-axis | keep | mirror-as-invariant + owner axis naming | — |
| 2026-11-15-tools-purpose-groups | keep | "为什么不叫 scripts/" naming rule for four groups | — |
| 2026-11-16-guard-surfaces-not-samples | keep | "从上次出事的样本到载体全集" criterion rule | — |
| 2026-11-16-maintenance-surface-declaration-and-migration | keep | surface contract + exceptions-table home; D-numbered | — |
| 2026-11-16-move-side-effects-and-live-pointers | keep | four silent consumers of a move; durable checklist | — |
| 2026-11-16-nav-count-doc-class | keep | docs/AGENTS routes the count-phrase rule here | — |
| 2026-11-16-retire-claude-md-symlink | merge | earlier retirement absorbed by the broader 11-29 removal | `2026-11-29-retire-claude-compat-symlinks` |
| 2026-11-16-surface-root-unification-direction | keep | cross-repo commitment direction; D-numbered | — |
| 2026-11-17-c12-ownership-wave-repairs | merge | oracle/floor wave; fingerprint logic lives in code | `checks/lib/refactor-drift.mjs`; cards |
| 2026-11-17-ci-fresh-tree-vendor-install-and-heap | keep | cold-tree CI environment rule ("本地不红只因暖树") | — |
| 2026-11-17-fresh-checkout-pointer-and-init-stderr | keep | bootstrap routes the pointer/stderr rule here | — |
| 2026-11-17-lib-ownership-split | keep | cross-face/judge/show/test lib placement; D-numbered | — |
| 2026-11-17-shipped-package-boundary | keep | "tarball 是被构造出来的" runtime/release separation | — |
| 2026-11-17-surface-ownership-cleanup | keep | six-move ownership cleanup; D-numbered | — |
| 2026-11-18-pipeline-fingerprint-and-runtime-closure | merge | C16 batch; fingerprint + inventory owned by pipeline code | `tools/lib/release/shipped-shape.mjs`; `checks/gates/content-manifest.mjs` |
| 2026-11-18-release-docs-only-and-pre-push-budget | merge | docs-only fast path now a release-contract rule | `docs/contracts/release.md` |
| 2026-11-18-shipped-key-closure-and-unreadable-inputs | merge | C15 batch; REQUIRED_SHIPPED list is code | `tools/lib/release/shipped-shape.mjs` |
| 2026-11-18-shipped-shape-closure-and-low-confidence-runtime | merge | C15 second closure; checker face is code | `tools/lib/release/shipped-shape.mjs` |
| 2026-11-19-guard-residuals-closure | keep | "输入集从手写清单改成派生量" durable criterion law | — |
| 2026-11-20-bootstrap-plan-payload-contract | keep | payload union type; host-and-lib contract cites | — |
| 2026-11-20-company-file-read-state | keep | `CompanyFileRead` three-state contract + its non-goals | — |
| 2026-11-20-quality-prevention-contract-pilot | keep | prevention-asset contract family decision | — |
| 2026-11-21-cross-session-pending-approvals | keep | cross-session approvals channel; D-numbered | — |
| 2026-11-21-diagnosable-failure-and-scope | keep | result-typed read failures + scope wording; D-numbered | — |
| 2026-11-22-e2e-round-byte-freshness-state-matrix-summary | merge | round-1 log; fingerprint rule lives in the builder | `tools/lib/core/client-bundle.mjs` |
| 2026-11-22-e2e-round2-read-state-identity | merge | round-2 log; read-state rule superseded by later rounds | `2026-11-23-e2e-round6-one-boundary-object` |
| 2026-11-22-e2e-round3-boundary-language-declaration | merge | round-3 log; boundary-declaration rule folded forward | `2026-11-23-e2e-round6-one-boundary-object` |
| 2026-11-22-e2e-round4-parse-boundary-declaration-identity | merge | round-4 log; "修类不修卡" folded forward | `2026-11-23-e2e-round6-one-boundary-object` |
| 2026-11-22-retracted-bugs-in-fixed-bugs | keep | `已结` vs `已修` status vocabulary (anti-evidence-bypass) | — |
| 2026-11-23-client-static-guards-and-contract-sweep | keep | static hunter + full-slot mount asset decision | — |
| 2026-11-23-e2e-round5-boundary-pipeline-asks | merge | round-5 log; six-cap finding folded into round 6 | `2026-11-23-e2e-round6-one-boundary-object` |
| 2026-11-23-e2e-round6-one-boundary-object | keep | "一条管线只有一个边界对象" — final boundary owner | — |
| 2026-11-23-fuzz-bounded-differential-guards | keep | `Bounded<T>` primitive + live↔history differential | — |
| 2026-11-23-quality-defenses-bugfix-batch | merge | BUG-333..350 batch; per-bug rationale in cards | `_backlog/_archive/fixed_bugs/BUG-333..359` |
| 2026-11-24-boundary-window-and-bad-shape-batch | merge | BUG-360..369 batch; boundary rules owned by round 6 | `2026-11-23-e2e-round6-one-boundary-object`; cards |
| 2026-11-24-degrade-and-structure-batch | merge | BUG-377..383 batch; degrade rule in host contract/cards | `docs/contracts/host-and-lib.md`; cards |
| 2026-11-24-identity-single-source-batch | merge | BUG-351..359 batch; dual-root resolver is code | `tools/lib/company/workspace-roots.mjs`; cards |
| 2026-11-24-meta-single-source-and-presence-parity | merge | BUG-370..376 batch; meta scalar parser is code | `packages/company-pack/src/lib/docs/requirements-check.ts`; cards |
| 2026-11-25-handoff-repo-closed-gates | keep | repo-closed link criterion; D-numbered | — |
| 2026-11-26-dsh-native-ux-upgrade | keep | S1–S4 native-slot migration baseline; D + contract | — |
| 2026-11-27-docs-16-file-standard-alignment | keep | 16-file skeleton + byte budget; D-numbered | — |
| 2026-11-27-docs-architecture-and-dependency-alignment | keep | docs one-way dependency rule; D-numbered | — |
| 2026-11-27-prepush-decouple-live-lanes-and-single-vitest | keep | "100% 免浏览器" pre-push scope rule | — |
| 2026-11-27-prepush-fast-path-and-test-budget | keep | concurrency ceiling + per-surface dispatch rule | — |
| 2026-11-27-ux-ui-audit-batch-fixes | merge | BUG-384..391 batch; contract + cards own the fixes | `docs/contracts/client-ui.md`; cards |
| 2026-11-27-ux-ui-round2-batch-fixes | merge | BUG-392..398 batch; four-batch log | `docs/contracts/client-ui.md`; cards |
| 2026-11-27-ux-ui-round3-batch-fixes | merge | BUG-399..405 batch; five-batch log | `docs/contracts/client-ui.md`; cards |
| 2026-11-28-all-green-13d-readiness-closure | keep | D72 readiness primitives (dual-owner inject, tsc union) | — |
| 2026-11-28-flagship-ux-ui-dsh-showcase | keep | W1 information-architecture decision; client-ui cites | — |
| 2026-11-28-native-runtime-observability-and-diagnostics | keep | "继承 DSH 原生可观测载体，不建第二事实源" | — |
| 2026-11-28-round4-ux-and-runtime-bugfixes | merge | BUG-412..423 batch; six-batch log | `docs/contracts/client-ui.md`; cards |
| 2026-11-29-agent-eval-constitution-and-dsh-native-roadmap | keep | eval constitution + rule-metabolism policy (§P2) | — |
| 2026-11-29-eval-wave1-diet-and-minefield-oracle | keep | Wave 1 offline oracle; D-numbered | — |
| 2026-11-29-eval-wave2-dsh-sdk-eval-harness | keep | `Rc/Mb` + pass^k statistics; D-numbered | — |
| 2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration | keep | 18-case corpus + feedback-trace loop; D-numbered | — |
| 2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger | keep | tool diet + escape-rate loop; D-numbered | — |
| 2026-11-29-exploratory-mining-dsh-native-sinking | keep | "端到端发现 ≠ 留在端到端" testing rule; testing.md cites | — |
| 2026-11-29-retire-claude-compat-symlinks | keep | reintroduction condition + user-project boundary (`instructionFileCandidates`) | — |
| 2026-11-29-test-assets-wave1-probe-diet-and-speedup | merge | 55-probe retirement wave; registry is the live source | `tools/lib/core/asset-lanes.mjs`; `probes/README.md` |
| 2026-11-29-test-assets-wave2-client-slot-runtime | keep | "清零手写假 slots" + HMR dispose rule | — |
| 2026-11-29-test-assets-wave3-host-testkit-and-lanes | keep | host testkit接通 + `MAX_SMOKES` ceiling | — |
| 2026-11-29-test-assets-wave4-dsh-replay-snapshot | keep | `.v4.jsonl` generation naming + replay primitives | — |
| 2026-11-30-12-dim-health-remediation | keep | D77 decisions (setup single source, no singletons, 74 gates) | — |
| 2026-11-30-dsh-five-step-ladder-gap-closure | keep | five-step ladder table home; D-numbered | — |
| 2026-11-30-run-surface-into-tools | keep | mechanical move, but repo-hygiene routes the取舍 here | — |
| 2026-11-30-snapshots-annex-renaming | keep | "冻结附件区，不搬树" + vendor fork list; testing.md cites | — |
| 2026-11-30-window-one-command-start | keep | one-command window delivery contract; demo-scenes cites | — |

## 1. Counts by verdict

| verdict | count |
|---|---|
| keep | 117 |
| merge | 36 |
| delete | 3 |
| split | 1 |
| **total** | **157** |

`merge` owners collapse to four families: archived bug cards (18 notes), contract docs (9), gate/tool code (7), notes (2).

## 2. Round / wave / batch dossiers (flagged regardless of verdict)

Criterion: title or body carries round/wave/batch/批次/收口 **and** `## 决定` is a numbered list of ≥5 unrelated items.
16 notes qualify; the number in parentheses is the top-level numbered-item count in `## 决定`.

| note | items | verdict | why it still is (or is not) a dossier |
|---|---|---|---|
| 2026-11-08-delegation-contract-repair | 8 | keep | per-card dispositions, but the three repair principles live only here |
| 2026-11-11-handoff-gap-closure-round2 | 11 | merge | round-2 gap log (prepack, hooks, uninstall, clean clone) |
| 2026-11-11-handoff-gap-closure-round3 | 6 | merge | round-3 gap log (pnpm pin, order, READY, count, version) |
| 2026-11-11-handoff-hygiene | 6 | delete | 0.11.0 receipt + port default + doc recheck |
| 2026-11-11-second-layer-gates | 5 | split | three unrelated verify-layer rules, no owner |
| 2026-11-11-third-layer-publish-scope | 5 | merge | READY/staged argument now contract text |
| 2026-11-13-followup-bug-sweep | 6 | merge | S1..S6 regression sweep; primitives are code |
| 2026-11-17-c12-ownership-wave-repairs | 9 | merge | "wave" of ten defects, one owner file |
| 2026-11-23-quality-defenses-bugfix-batch | 7 | merge | six-顺位 batch over BUG-333..350 |
| 2026-11-24-boundary-window-and-bad-shape-batch | 7 | merge | BUG-360..369 batch |
| 2026-11-24-identity-single-source-batch | 6 | merge | BUG-351..359 batch |
| 2026-11-27-ux-ui-audit-batch-fixes | 6 | merge | BUG-384..391 batch |
| 2026-11-27-ux-ui-round3-batch-fixes | 5 | merge | BUG-399..405 five-batch log |
| 2026-11-28-round4-ux-and-runtime-bugfixes | 6 | merge | BUG-412..423 six-batch log |
| 2026-11-28-all-green-13d-readiness-closure | 6 | keep | Wave 1–5, but each wave is a D72 primitive |
| 2026-11-30-12-dim-health-remediation | 6 | keep | M1–M5, six D77 structural decisions |

Near-misses that do **not** meet the mechanical criterion (kept out of the list, judged individually): `2026-11-13-adversarial-shape-matrix`
(12 items = one registry+gate mechanism), `2026-11-18-pipeline-fingerprint-and-runtime-closure` (9 items, title says 闭包 not 收口),
`2026-11-19-guard-residuals-closure` (0 numbered items), `2026-11-28-flagship-ux-ui-dsh-showcase` (W0–W5 = one redesign),
`2026-11-27-ux-ui-round2-batch-fixes` (4 items).

## 3. The ten most borderline calls

1. `2026-11-30-run-surface-into-tools` — pure relocation table, but `repo-hygiene.md` names it as the取舍 home → keep.
2. `2026-11-29-retire-claude-compat-symlinks` — mechanical deletion; kept for its reintroduction condition and the user-project `instructionFileCandidates` boundary.
3. `2026-11-16-retire-claude-md-symlink` — delete vs merge; the later note continues the same policy, so merge rather than drop the first rationale.
4. `2026-11-13-adversarial-shape-matrix` — reads like a 12-item dossier; every item is a component of one registry + gate → keep.
5. `2026-11-19-guard-residuals-closure` — 20-bug C17 batch with no numbered list; kept only for "输入集改成派生量".
6. `2026-11-11-second-layer-gates` — merge vs split; the working-tree-scan rationale exists in no doc → split(3).
7. `2026-11-28-flagship-ux-ui-dsh-showcase` — wave log, but W1 is the live right-rail IA decision the contract cites.
8. `2026-11-09-delegation-residuals-closeout` — three residuals; its "真实 LLM 失败不作门禁" line exists nowhere else.
9. `2026-11-13-test-asset-fence` — five disparate items; only the mutation-must-prove-bytes rule is durable → keep for that.
10. `2026-11-10-docs-layer-restructure` — delete vs merge; two later docs restructures falsified every fact, so delete beats merge.

## 4. Safe first wave (≥90% confidence)

Delete in pass 1 — all three are receipts whose surviving rule is already stated in an in-force doc, and none has a live inbound link:

- `2026-11-10-docs-layer-restructure.md` — 8-gate/7-contract/design-tier inventory is stale; `docs/README.md` + `docs/AGENTS.md` own the current tree.
- `2026-11-11-handoff-gap-closure.md` — 0.11.3 release receipt; `docs/guides/bootstrap.md` owns setup, `docs/contracts/release.md` owns vendor identity.
- `2026-11-11-handoff-hygiene.md` — 0.11.0 receipt; port-default rule is now `docs/guides/demo-scenes.md` line 36, role counts are derived from code.

Do these in pass 2, only after their inbound link is repaired or retargeted (currently linked from a live doc, so they are `keep` for now):
`2026-11-27-ux-ui-{audit,round2,round3}-batch-fixes`, `2026-11-28-round4-ux-and-runtime-bugfixes` (all cited from `docs/contracts/client-ui.md`).

## 5. Caveats for the executing change

- Every `merge` needs a **supersession check** first: fold the surviving unique rationale into the owner, then delete the triplet — do not leave a dangling `_backlog` card reference.
- `2026-11-11-second-layer-gates` is `split`: the three decisions must each get an owner before deletion (working-tree scanning, hosted-market guard, config unknown-key fail-loud).
- Deletion here is blocked in-tree by our current `notes/` rules (`notes/README.md` §五 "删除现行 rationale owner 需点头"); the DSH model replaces that gate, so the worklist assumes the user's go-ahead.
- `_backlog/_archive/**` contains ~40 frozen cards linking these notes. Frozen-layer links are historical and are not a reason to keep a note alive.
- Same-diff ordering for pass 1: the only inbound links to the three delete candidates come from notes that are themselves pruning
  in this wave — `docs-layer-restructure` ← `2026-11-10-docs-dsh-alignment` (merge), `handoff-gap-closure` ← its round2/round3
  (merge), `handoff-hygiene` ← `2026-11-11-second-layer-gates` (split) plus one frozen `notes/archived/receipts/` page. Delete the
  pair together or repair the pointer in the same commit; the frozen receipt needs no repair.
