# settled_issues/ · 已有结论的问题（L0 热池）

从 [`../../issues/`](../../issues/README.md) 迁入；结论与下游去向写在卡片顶部的 `> **结论/去向**` 块。本页独占本目录 L0 活卡索引（共 199 张）；L1 冷账见 `../ledger.json`，L2 原文回溯运行 `pnpm backlog:history -- <stem>`。归档总枢见 [`../README.md`](../README.md)。

## L0 热池清单（按日期倒序）

| 日期 | 结论卡 | 状态 | 标题 |
|---|---|---|---|
| 2026-12-13 | [2026-12-13-verify-archive-rescan-and-serial-closing-cost](2026-12-13-verify-archive-rescan-and-serial-closing-cost.md) | 已结 | 治理：本地收尾链路提速与冻结区重扫治理（verify 16.5s / typecheck 18–81s / 72 门全串行与重复扫描） |
| 2026-12-13 | [2026-12-13-shallow-clone-silently-drops-gate-faces](2026-12-13-shallow-clone-silently-drops-gate-faces.md) | 已结 | 推敲：浅克隆下两道门禁静默丢掉判定面却仍打印 PASS——同一棵树在两条 CI 通道上的覆盖面不等价 |
| 2026-12-13 | [2026-12-13-retire-ubuntu-ci-macos-only](2026-12-13-retire-ubuntu-ci-macos-only.md) | 已结 | 推敲：正式摘除 Ubuntu CI，收敛至 macOS-only 单一认证平台 |
| 2026-12-13 | [2026-12-13-generated-test-ledger-line-churn](2026-12-13-generated-test-ledger-line-churn.md) | 已结 | 治理：生成式测试台账行号耦合导致 40.7% 提交被迫同步（BUG-COVERAGE / CENSUS 尾税治理） |
| 2026-12-13 | [2026-12-13-gates-verdict-depends-on-local-gitignored-residue](2026-12-13-gates-verdict-depends-on-local-gitignored-residue.md) | 已结 | 推敲：结构门禁的判定依赖本机 gitignored 残留——本地全绿、干净 clone 全红，CI 与 pre-push 双通道同时失效 |
| 2026-12-13 | [2026-12-13-coverage-ratchet-parallel-localhost-3000-flake](2026-12-13-coverage-ratchet-parallel-localhost-3000-flake.md) | 已结 | 治理：coverage:ratchet 并行 ECONNREFUSED localhost:3000 偶发崩溃根治（消除 BUG-665 单 worker 兜底） |
| 2026-12-13 | [2026-12-13-ci-vendor-cache-silent-miss-and-precheck](2026-12-13-ci-vendor-cache-silent-miss-and-precheck.md) | 已结 | 治理：CI vendor 产物缓存因符号链接循环 ENAMETOOLONG 静默零命中，且 --check 漏检 native 与全量导出 |
| 2026-12-13 | [2026-12-13-ci-preamble-cost-and-path-scope](2026-12-13-ci-preamble-cost-and-path-scope.md) | 已结 | 推敲：CI 前导占单 job 93%、verify 只占 10.6s；六个 job 各自重装重构建，无路径过滤 |
| 2026-12-11 | [2026-12-11-dev-experimental-isolation-hardening](2026-12-11-dev-experimental-isolation-hardening.md) | 已结 | 推敲：开发态实验插件隔离加固、实例账本防串用与发布边界收口 |
| 2026-12-09 | [2026-12-09-quality-gate-debt-ceiling-and-fingerprint](2026-12-09-quality-gate-debt-ceiling-and-fingerprint.md) | 已结 | 推敲：质量门禁债务天花板与入口指纹加固（FAQ 32 借鉴 · A1–A4） |
| 2026-12-09 | [2026-12-09-hq-tabs-promise-vs-content](2026-12-09-hq-tabs-promise-vs-content.md) | 已结 | 推敲：总部 HQ 页签名实对齐与页签外观（要务 · 班子卡归位 · 原生页签控件） |
| 2026-12-09 | [2026-12-09-cultivation-drilldown-and-scene-bubble](2026-12-09-cultivation-drilldown-and-scene-bubble.md) | 已结 | 推敲：培养区改「班子卡下钻专页」+ 事故现场气泡（让老板一眼知道在培养谁） |
| 2026-12-07 | [2026-12-07-ts-align-03-maintenance-scripts-to-ts](2026-12-07-ts-align-03-maintenance-scripts-to-ts.md) | 已结 | 推敲：[3/3 · Phase 3] 249 份维护脚本全迁 TS + tsx、清零脚本克隆与核销临时 .mjs 例外（Tier A 终局闭环） |
| 2026-12-07 | [2026-12-07-ts-align-02-client-css-modules-and-domain-graph](2026-12-07-ts-align-02-client-css-modules-and-domain-graph.md) | 已结 | 推敲：[2/3 · Phase 2] Client 反膨胀架构收敛：styles.ts（3,374L）迁 CSS Modules（lightningcss）与清零 151 条跨域依赖及 10 对环 |
| 2026-12-07 | [2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest](2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md) | 已结 | 推敲：[1/3 · Phase 1] 对齐 vendor/dsh 工程基座：Oxlint 全家桶、类型感知清债、既有门禁合入停血线与测试跑器统一 |
| 2026-12-07 | [2026-12-07-dsh-022-testing-harvest-round2](2026-12-07-dsh-022-testing-harvest-round2.md) | 已结 | 推敲：DSH 0.2.2 二轮测试、探针、诊断与防逃逸底座深化 |
| 2026-12-07 | [2026-12-07-dsh-022-testing-and-probe-ergonomics](2026-12-07-dsh-022-testing-and-probe-ergonomics.md) | 已结 | 推敲：DSH 0.2.2 测试与探索探针工具的顺滑度、满载世界覆盖与真实装配保真度提升 |
| 2026-12-07 | [2026-12-07-dsh-022-native-testing-and-observability-harvest](2026-12-07-dsh-022-native-testing-and-observability-harvest.md) | 已结 | 推敲：借鉴 DSH 0.2.2 原生测试、探针与观测能力补齐本仓防线缺口 |
| 2026-12-06 | [2026-12-06-v65-slice4-chairman-hq-charter-and-inline-coaching](2026-12-06-v65-slice4-chairman-hq-charter-and-inline-coaching.md) | 已结 | 推敲：V6.5 Slice 4 — 董事长早报总部 HQ、Day 0 底牌与真实红线口径、一句话立规矩（`/cultivation enact`） |
| 2026-12-06 | [2026-12-06-v65-slice3-dual-gate-decision-desk-resilience-and-dossier](2026-12-06-v65-slice3-dual-gate-decision-desk-resilience-and-dossier.md) | 已结 | 推敲：V6.5 Slice 3 — 董事会双闸决策桌、缺料与异常恢复、阅卷溯源改稿闭环 |
| 2026-12-06 | [2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk](2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk.md) | 已结 | 推敲：V6.5 Slice 2 — 空间正交重构、互斥 32px 会审丝带、一页式本案现场与原生右栏推门 |
| 2026-12-06 | [2026-12-06-v65-slice1-layer0-purification-and-role-grouping](2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md) | 已结 | 推敲：V6.5 Slice 1 — Layer 0 静默净化底座、V6.1 精选 6 高管设置解锁与 Hero 统筹/专项分组 |
| 2026-12-06 | [2026-12-06-dsh-022-slice4-replay-pin-review-and-release-cutover](2026-12-06-dsh-022-slice4-replay-pin-review-and-release-cutover.md) | 已结 | 推敲：DSH 0.2.2 迁移 Slice 4 — Replay 快照重录、升 Pin 人审证据、0.12.0 发布验收与合流收口 |
| 2026-12-06 | [2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui-shelf](2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui-shelf.md) | 已结 | 推敲：DSH 0.2.2 迁移 Slice 3 — Client 数据面切 `subagentCatalog` v3、工具卡适配与 UI 货架过账 |
| 2026-12-06 | [2026-12-06-dsh-022-slice2-delegation-unification-and-host-semantics](2026-12-06-dsh-022-slice2-delegation-unification-and-host-semantics.md) | 已结 | 推敲：DSH 0.2.2 迁移 Slice 2 — 委派脊柱合流、Host 精准 Team 模式与安全/态势重构 |
| 2026-12-06 | [2026-12-06-dsh-022-slice1-toolchain-build-and-green-baseline](2026-12-06-dsh-022-slice1-toolchain-build-and-green-baseline.md) | 已结 | 推敲：DSH 0.2.2 迁移 Slice 1 — 工具链、底座编译与 330/330 单测基线恢复 |
| 2026-12-06 | [2026-12-06-curated-role-preset-picker](2026-12-06-curated-role-preset-picker.md) | 已结 | 推敲：零改 `vendor/dsh/` 通过 `ui-slots priority: -1` 遮蔽实现公司精选角色选择器 |
| 2026-12-05 | [2026-12-05-live-dev-tab-incident-probe](2026-12-05-live-dev-tab-incident-probe.md) | 已结 | 推敲：借鉴跨仓「开发对话 ↔ 运行态插件 Tab」现场定位与 dev-only 黑匣子机制 |
| 2026-12-05 | [2026-12-05-dev-single-instance-and-lock-contention](2026-12-05-dev-single-instance-and-lock-contention.md) | 已结 | 推敲：借鉴开发态单实例沙箱判活与同 Home session.lock 幽灵持有者清理机制 |
| 2026-12-05 | [2026-12-05-defense-wave3-six-dim-world-matrix-and-dual-engine-loop](2026-12-05-defense-wave3-six-dim-world-matrix-and-dual-engine-loop.md) | 已结 | 推敲：防线重构 Wave 3 — 六维正交世界矩阵、客户端单一作用域缝、双引擎探索纪律与诚实北极星度量 |
| 2026-12-05 | [2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness](2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md) | 已结 | 推敲：防线重构 Wave 2 — 消灭「自洽幻觉替身」：真实 DSH 契约工厂、R3/R4/R5 架构适应度函数与热点 Spec 迁真 |
| 2026-12-05 | [2026-12-05-defense-wave1-true-renderer-browser-ci-and-doc-as-test](2026-12-05-defense-wave1-true-renderer-browser-ci-and-doc-as-test.md) | 已结 | 推敲：防线重构 Wave 1 — 真 `SlotRenderer` 生成器、真浏览器视觉/斜杠热路径进 CI 与 Doc-as-Test |
| 2026-12-04 | [2026-12-04-manager-friendly-session-ux](2026-12-04-manager-friendly-session-ux.md) | 已结 | 推敲：管理者友好对话体验与 DSH 原生减重（零选择起手 · 信号显形 · 总部正序 · CEO 轻重自适应） |
| 2026-12-04 | [2026-12-04-adr-lineage-dsh-native-ssot](2026-12-04-adr-lineage-dsh-native-ssot.md) | 已结 | 推敲：ADR 脉络、全仓统一找法与防漂移闭环（兼容 `vendor/dsh` 原生 SSOT 与本仓三边体系） |
| 2026-12-03 | [2026-12-03-twelve-dim-green-recovery-and-drift-guard](2026-12-03-twelve-dim-green-recovery-and-drift-guard.md) | 已结 | 12 维健康度全绿恢复与防绿转黄红劳动纪律收口 |
| 2026-12-03 | [2026-12-03-preventive-drift-rail-hardening](2026-12-03-preventive-drift-rail-hardening.md) | 已结 | 防绿转黄红三道前置护栏落地（孤儿 Note 门禁化 / 发布链自动联动 / 禁偷读温床产物） |
| 2026-12-03 | [2026-12-03-hero-headline-brand-customization](2026-12-03-hero-headline-brand-customization.md) | 已结 | 推敲：零改 `vendor/dsh/` 定制空白新会话 Hero 标题（绕过「探索未至之境 预览版」） |
| 2026-11-30 | [2026-11-30-prompt-surface-note-contract](2026-11-30-prompt-surface-note-contract.md) | 已结 | 提示词面的 Note 契约：写不变量、不写文案；维护指针不进模型 |
| 2026-11-30 | [2026-11-30-notes-steady-state](2026-11-30-notes-steady-state.md) | 已结 | notes 体检后的三个口径裁决——三边切片、锚点 slug、`## 验证` 的身份 |
| 2026-11-30 | [2026-11-30-notes-owner-anchored-edges](2026-11-30-notes-owner-anchored-edges.md) | 已结 | notes 三边机制：Owns / Pin / Supersedes + 派生视图 |
| 2026-11-30 | [2026-11-30-notes-dsh-agent-note-alignment](2026-11-30-notes-dsh-agent-note-alignment.md) | 已结 | notes/ 全量对齐 vendor/dsh Agent Note 制度（双轴路径 + 统一格式 + 归档封存 + 删除判据） |
| 2026-11-30 | [2026-11-30-notes-corpus-disposition](2026-11-30-notes-corpus-disposition.md) | 已结 | notes 存量四分处置：159 篇 implemented 的删 / 合并 / 归档 / 留 + 锚点回填 |
| 2026-11-30 | [2026-11-30-dsh-five-step-ladder-gap-closure](2026-11-30-dsh-five-step-ladder-gap-closure.md) | 已结 | 推敲：DSH 插件五台阶 gap 收口 — 真 Loader boot / Config 两脸 / HMR 两半 / coverage 进 CI / 回放 workspace 未变化 |
| 2026-11-30 | [2026-11-30-backlog-note-handoff-boundary](2026-11-30-backlog-note-handoff-boundary.md) | 已结 | issue/bug → Note 的转化边界：把「什么进 Note」固化成流程 |
| 2026-11-29 | [2026-11-29-test-assets-wave4-dsh-replay-snapshot](2026-11-29-test-assets-wave4-dsh-replay-snapshot.md) | 已结 | 推敲：测试资产整备 Wave 4 — 基于 DSH `session-snapshot` / `llm-replay` 彻底关闭失败类 #5（模型可见文本） |
| 2026-11-29 | [2026-11-29-test-assets-wave3-host-testkit-and-lanes](2026-11-29-test-assets-wave3-host-testkit-and-lanes.md) | 已结 | 推敲：测试资产整备 Wave 3 — Host 接入 DSH 原生 Testkit 与重车道瘦身合并 |
| 2026-11-29 | [2026-11-29-test-assets-wave2-client-slot-runtime](2026-11-29-test-assets-wave2-client-slot-runtime.md) | 已结 | 推敲：测试资产整备 Wave 2 — `tests/client/` 全面迁移 `SlotTestRuntime`、清零类名断言与补齐 HMR 守卫 |
| 2026-11-29 | [2026-11-29-test-assets-wave1-probe-diet-and-speedup](2026-11-29-test-assets-wave1-probe-diet-and-speedup.md) | 已结 | 推敲：测试资产整备 Wave 1 — 僵尸探针瘦身、`pnpm test` 提速与车道活 Bug 修复 |
| 2026-11-29 | [2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger](2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md) | 已结 | 推敲：Agent 评估与演化 Eval Wave 4 — 50+ 工具面保依赖瘦身、规则代谢与逃逸率闭环 |
| 2026-11-29 | [2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration](2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md) | 已结 | 推敲：Agent 评估与演化 Eval Wave 3 — DSH Feedback Trace 回流、真实失败行为集与 `quality-loop-verifier` 校准 |
| 2026-11-29 | [2026-11-29-eval-wave2-dsh-sdk-eval-harness](2026-11-29-eval-wave2-dsh-sdk-eval-harness.md) | 已结 | 推敲：Agent 评估与演化 Eval Wave 2 — 基于 DSH-SDK 与只读快照的薄多跑行为评估底座（`Rc/Mb` + `pass^k` + 条件 NFR） |
| 2026-11-29 | [2026-11-29-eval-wave1-diet-and-minefield-oracle](2026-11-29-eval-wave1-diet-and-minefield-oracle.md) | 已结 | 推敲：Agent 评估与演化 Eval Wave 1 — 坏 Eval 减法清零与 DSH 原生离线 Minefield 判分器 |
| 2026-11-28 | [2026-11-28-ux-prototype-gap-closure](2026-11-28-ux-prototype-gap-closure.md) | 已结 | 梦之队旗舰 UX/UI 原型差距收口精修（P1–P2） |
| 2026-11-28 | [2026-11-28-runtime-logging-and-diagnostic-probes](2026-11-28-runtime-logging-and-diagnostic-probes.md) | 已结 | 推敲：运行态结构化留痕补齐与多角色动议诊断探针体系（DSH 原生优先） |
| 2026-11-28 | [2026-11-28-flagship-ux-ui-dsh-showcase](2026-11-28-flagship-ux-ui-dsh-showcase.md) | 已结 | 梦之队旗舰 UX/UI 重塑与 DSH 客户端高阶能力标杆示范（W0–W5） |
| 2026-11-27 | [2026-11-27-ux-ui-round3-deep-audit-and-e2e](2026-11-27-ux-ui-round3-deep-audit-and-e2e.md) | 已结 | 推敲：梦之队 UX/UI Round 3 · 修复回归核验、隐藏深层缝隙、可访问性与真实交互闭环全扫计划 |
| 2026-11-27 | [2026-11-27-ux-ui-round2-deep-audit-and-e2e](2026-11-27-ux-ui-round2-deep-audit-and-e2e.md) | 已结 | 推敲：梦之队 UX/UI Round 2 · 历史遗漏盲区、交互深水区与契约边界全扫查计划 |
| 2026-11-27 | [2026-11-27-ux-ui-full-verification-and-e2e](2026-11-27-ux-ui-full-verification-and-e2e.md) | 已结 | 推敲：梦之队 UX/UI 全表面深度走查与端到端实测计划（全面覆盖 + 发现即报 Bug） |
| 2026-11-26 | [2026-11-26-dsh-native-ux-upgrade](2026-11-26-dsh-native-ux-upgrade.md) | 已结 | 利用 DSH 原生扩展能力升级梦之队 UX/UI 并清退脆弱 CSS/DOM 债（S1–S4） |
| 2026-11-23 | [2026-11-23-fuzz-bounded-differential-guards](2026-11-23-fuzz-bounded-differential-guards.md) | 已结 | 落地：六大解析器畸形 Fuzz、Bounded<T> 边界原语与 Live↔History 同源差分（质量预防二期） |
| 2026-11-23 | [2026-11-23-client-static-guards-and-contract-sweep](2026-11-23-client-static-guards-and-contract-sweep.md) | 已结 | 落地：客户端静态猎手、满态双语扫面与全 Slot 真挂载（质量预防首批） |
| 2026-11-21 | [2026-11-21-company-e2e-test-design](2026-11-21-company-e2e-test-design.md) | 已结 | 推敲：从 exploratory 转向公司页端到端（E2E）——设计、首批场景与 2026-11-21 实跑结果 |
| 2026-11-20 | [2026-11-20-quality-prevention-contract-pilot](2026-11-20-quality-prevention-contract-pilot.md) | 已结 | 把 content 的跨轮补洞收成随成员增长的合同回归 |
| 2026-11-20 | [2026-11-20-company-file-read-state](2026-11-20-company-file-read-state.md) | 已结 | 推敲：公司盘状态读取能否一次保留文本与失败类别 |
| 2026-11-19 | [2026-11-19-guard-residuals-and-runtime-edges](2026-11-19-guard-residuals-and-runtime-edges.md) | 已结 | 推敲：新门禁的残余面 + 运行态边界（C17） |
| 2026-11-18 | [2026-11-18-pipeline-fingerprint-and-runtime-exploratory](2026-11-18-pipeline-fingerprint-and-runtime-exploratory.md) | 已结 | 推敲：门禁管线的指纹边界 + 更低置信运行态（C16） |
| 2026-11-18 | [2026-11-18-low-confidence-runtime-exploratory](2026-11-18-low-confidence-runtime-exploratory.md) | 已结 | 推敲：修复后的新守卫面 + 低置信运行态（C14） |
| 2026-11-18 | [2026-11-18-guard-closure-and-unreadable-inputs](2026-11-18-guard-closure-and-unreadable-inputs.md) | 已结 | 推敲：修复后门禁的新面 + 不可读/部分输入（C15） |
| 2026-11-17 | [2026-11-17-runtime-shipped-boundary-exploratory](2026-11-17-runtime-shipped-boundary-exploratory.md) | 已结 | 推敲：运行时 / 发布面与开发时刻的分离（C13） |
| 2026-11-17 | [2026-11-17-ownership-wave-exploratory](2026-11-17-ownership-wave-exploratory.md) | 已结 | 推敲：归属波次（挪目录 + 打扫卫生）的 exploratory test |
| 2026-11-15 | [2026-11-15-tests-tree-axis](2026-11-15-tests-tree-axis.md) | 已结 | 推敲：测试树分轴——让「镜像」成为不变量，让「owner 轴」有名有姓 |
| 2026-11-15 | [2026-11-15-src-tests-dir-alignment](2026-11-15-src-tests-dir-alignment.md) | 已结 | 推敲：src 与 tests 的目录名对齐——把 lib 也变成可镜像的组 |
| 2026-11-14 | [2026-11-14-test-asset-leverage](2026-11-14-test-asset-leverage.md) | 已结 | 推敲：测试资产杠杆——上一轮改善为什么没降低 bug 率，下一轮凭什么会 |
| 2026-11-14 | [2026-11-14-notes-tree-and-carrier-gates](2026-11-14-notes-tree-and-carrier-gates.md) | 已结 | 推敲：notes/ 的树形与载体执行面（形状门 + 每层 AGENTS.md） |
| 2026-11-14 | [2026-11-14-institutional-test-ratchet](2026-11-14-institutional-test-ratchet.md) | 已结 | 推敲：测试治理制度棘轮——从“加脚本贴膏药”升级为宪章 × 流程 × 元门禁 |
| 2026-11-14 | [2026-11-14-decision-ledger-unification](2026-11-14-decision-ledger-unification.md) | 已结 | 推敲：决策台账跨仓对齐——现行/退役双表分离、行锚点、入口显眼化与按格控长 |
| 2026-11-13 | [2026-11-13-workflow-entry-and-fact-checkpoint](2026-11-13-workflow-entry-and-fact-checkpoint.md) | 已结 | 推敲：加工环路的入口与事实检查点（fresh agent 走查 + 门禁对账） |
| 2026-11-13 | [2026-11-13-test-asset-naming-contract](2026-11-13-test-asset-naming-contract.md) | 已结 | 推敲：测试资产命名契约与目标树（文件名即类型声明） |
| 2026-11-13 | [2026-11-13-test-asset-loop](2026-11-13-test-asset-loop.md) | 已结 | 推敲：测试资产从「堆」变成「自校正系统」（B → C → A 落地） |
| 2026-11-13 | [2026-11-13-test-asset-fence-p0](2026-11-13-test-asset-fence-p0.md) | 已结 | 推敲：测试资产围栏 P0——修两条红资产、退役惰性审计、加快档 lane |
| 2026-11-13 | [2026-11-13-suffix-lane-alignment](2026-11-13-suffix-lane-alignment.md) | 已结 | 推敲：后缀 = lane 的四层对齐（spec / e2e / entry / checks） |
| 2026-11-13 | [2026-11-13-landing-semantics-agents-md](2026-11-13-landing-semantics-agents-md.md) | 已结 | 推敲：AGENTS.md 把“落地/走流程”定义错了，agent 用文档搬运冒充落地 |
| 2026-11-13 | [2026-11-13-adversarial-shape-matrix-p0](2026-11-13-adversarial-shape-matrix-p0.md) | 已结 | 推敲：对抗性边界矩阵 + 跨载体一致性 spec（测试资产 P0） |
| 2026-11-12 | [2026-11-12-wiki-knowledge-map-landing](2026-11-12-wiki-knowledge-map-landing.md) | 已结 | Wiki 知识地图落地（M1）：可浏览的外部知识目录 + 维护协议 + 指针校验 |
| 2026-11-12 | [2026-11-12-startup-strategy-wiki-regression-exploration](2026-11-12-startup-strategy-wiki-regression-exploration.md) | 已结 | 推敲：启动策略（界面批）与 wiki 知识地图（配置批）落地后的回归 + 探索性验证 |
| 2026-11-12 | [2026-11-12-startup-settings-landing](2026-11-12-startup-settings-landing.md) | 已结 | 启动设置：composer 入口 + 右侧「项目策略」栏（项目覆盖公司默认） |
| 2026-11-12 | [2026-11-12-internal-english-canonical](2026-11-12-internal-english-canonical.md) | 已结 | 推敲：内部全英文 canonical + 表达层双语（角色名 / preset picker 统一） |
| 2026-11-12 | [2026-11-12-deep-surface-continuous-bug-hunt](2026-11-12-deep-surface-continuous-bug-hunt.md) | 已结 | 推敲：高复杂度面的持续探索（培养 / 委派 / run-bundle / 账本 / 客户端流 / PRD 闸门 / 验证元面 / 搬移副作用） |
| 2026-11-12 | [2026-11-12-bilingual-landing](2026-11-12-bilingual-landing.md) | 已结 | 界面呈现层 zh/en：Tab / Label / Button（默认 zh） |
| 2026-11-12 | [2026-11-12-bilingual-company](2026-11-12-bilingual-company.md) | 已结 | 推敲：插件中英文双语（默认中文启动） |
| 2026-11-11 | [2026-11-11-delivery-mode-v2](2026-11-11-delivery-mode-v2.md) | 已结 | 推敲：两轴交付模式 v2——逐动议交付检查 + productized 方法 + 能力前置 |
| 2026-11-11 | [2026-11-11-delivery-mode-axis](2026-11-11-delivery-mode-axis.md) | 已结 | 推敲：两轴交付模式——`project-services` + `managed-service` |
| 2026-11-11 | [2026-11-11-delegation-policy-capability-scoped](2026-11-11-delegation-policy-capability-scoped.md) | 已结 | 推敲：委派政策能力域化——按工具面/权限注入，收掉共享泛化 skill |
| 2026-11-11 | [2026-11-11-delegation-contract-truth](2026-11-11-delegation-contract-truth.md) | 已结 | 推敲：委派合同事实纠偏——maxDepth 行上限、team 上下文、通道分类与 vendor parity |
| 2026-11-11 | [2026-11-11-delegation-capability-scoping-regression-exploration](2026-11-11-delegation-capability-scoping-regression-exploration.md) | 已结 | 推敲：委派能力域化后的回归 + 探索性验证（最近两次改动） |
| 2026-11-10 | [2026-11-10-sa-sqa-method-packs](2026-11-10-sa-sqa-method-packs.md) | 已结 | 推敲：SA/SQA 方法包——系统架构 + V&V 的两侧方法与升级 |
| 2026-11-10 | [2026-11-10-product-type-semantics](2026-11-10-product-type-semantics.md) | 已结 | 推敲：产品类型语义——`b2b-saas` 太窄，`business-software` 怎么定 |
| 2026-11-10 | [2026-11-10-producer-verifier-quality-loop](2026-11-10-producer-verifier-quality-loop.md) | 已结 | 落地：producer/verifier 质量环——独立上下文 + 外部方法层 |
| 2026-11-10 | [2026-11-10-motion-product-type](2026-11-10-motion-product-type.md) | 已结 | 推敲：动议级产品类型——`meta.md` 声明 + `/req check` 解析 |
| 2026-11-10 | [2026-11-10-materiality-and-trace-decision](2026-11-10-materiality-and-trace-decision.md) | 已结 | 落地：问题与缺陷的留痕决定点——材料性共用判据 + 缺陷轨留痕裁决 |
| 2026-11-10 | [2026-11-10-docs-layer-restructure](2026-11-10-docs-layer-restructure.md) | 已结 | 落地：docs/ 分层重整——顶层门与宪法 + contracts/ + reference/ |
| 2026-11-10 | [2026-11-10-docs-dsh-alignment](2026-11-10-docs-dsh-alignment.md) | 已结 | docs/ DSH 对齐：四个实质偏离怎么收 |
| 2026-11-10 | [2026-11-10-coo-cfo-delegation](2026-11-10-coo-cfo-delegation.md) | 已结 | 推敲：COO/CFO 通道——命名行还是 team 角色包 |
| 2026-11-10 | [2026-11-10-content-charter](2026-11-10-content-charter.md) | 已结 | 落地：内容宪章——按寿命分层，按成本抽象 |
| 2026-11-09 | [2026-11-09-specialist-worker-taxonomy](2026-11-09-specialist-worker-taxonomy.md) | 已结 | 推敲：worker family 与 specialist 的边界（researcher / SA / SQA） |
| 2026-11-09 | [2026-11-09-retire-sa-sqa](2026-11-09-retire-sa-sqa.md) | 已结 | 推敲：退役 system-architect / system-qa presets |
| 2026-11-09 | [2026-11-09-presets-delegation-architecture](2026-11-09-presets-delegation-architecture.md) | 已结 | 推敲：presets 委派面的模型化重构（worker family + 链合同 + 图观测） |
| 2026-11-09 | [2026-11-09-delegation-residuals-closeout](2026-11-09-delegation-residuals-closeout.md) | 已结 | 推敲：委派面三条残差收口 |
| 2026-11-09 | [2026-11-09-company-specificity-externalization](2026-11-09-company-specificity-externalization.md) | 已结 | 推敲：三层分工——通用能力 / 领域包 / 公司配置 |
| 2026-11-08 | [2026-11-08-workflow-subagent-exploratory-bug-hunt](2026-11-08-workflow-subagent-exploratory-bug-hunt.md) | 已结 | 推敲：用探索性测试系统寻找委派面（workflow + subagent + worker family）缺陷 |
| 2026-11-08 | [2026-11-08-vpeng-workflow-channel](2026-11-08-vpeng-workflow-channel.md) | 已结 | 推敲：VP-Eng 接入 workflow 并行扇出（单角色试点） |
| 2026-11-08 | [2026-11-08-user-facing-readme-and-first-use](2026-11-08-user-facing-readme-and-first-use.md) | 已结 | 推敲：README 与安装手册改为使用者面向，补「第一次经营一家公司」，开发面归位 |
| 2026-11-07 | [2026-11-07-vpeng-teaming](2026-11-07-vpeng-teaming.md) | 已结 | 落地：VP-Eng 组队能力与机制合同修正 |
| 2026-11-07 | [2026-11-07-vpeng-evidence-closeout](2026-11-07-vpeng-evidence-closeout.md) | 已结 | 落地：VP-Eng E2E、CEO 回归与程序收口 |
| 2026-11-07 | [2026-11-07-sa-sqa-capability-organization](2026-11-07-sa-sqa-capability-organization.md) | 已结 | 落地：SA/SQA 的全方位能力怎么组织——按场景取用学科域，别让检查表退化成硬件清单 |
| 2026-11-07 | [2026-11-07-requirements-templates](2026-11-07-requirements-templates.md) | 已结 | 落地：五层模板与定义形态（MRD/PRD/StRS/SyRS/IRS + allocation） |
| 2026-11-07 | [2026-11-07-requirements-teaming-landing](2026-11-07-requirements-teaming-landing.md) | 已结 | 落地：需求识别/编号与 VP-Eng 组队的程序伞卡 |
| 2026-11-07 | [2026-11-07-requirements-sqa](2026-11-07-requirements-sqa.md) | 已结 | 落地：SQA 产出与交接（TC + V&V + 独立结论） |
| 2026-11-07 | [2026-11-07-requirements-sa](2026-11-07-requirements-sa.md) | 已结 | 落地：SA 产出与交接（SyRS + IRS + 架构 + 验证点） |
| 2026-11-07 | [2026-11-07-requirements-migration](2026-11-07-requirements-migration.md) | 已结 | 落地：旧盘迁移、豁免与升级面 |
| 2026-11-07 | [2026-11-07-requirements-e2e](2026-11-07-requirements-e2e.md) | 已结 | 落地：五层真跑 E2E（MRD→StRS→PRD→SyRS→IRS→TC） |
| 2026-11-07 | [2026-11-07-requirements-contract](2026-11-07-requirements-contract.md) | 已结 | 落地：编号合同与范围标记（process-docs / meta / 门禁） |
| 2026-11-07 | [2026-11-07-requirements-command](2026-11-07-requirements-command.md) | 已结 | 落地：`/req check` 命令与强制点 |
| 2026-11-07 | [2026-11-07-requirements-cmo-vpeng](2026-11-07-requirements-cmo-vpeng.md) | 已结 | 落地：CMO / VP-Eng 产出与交接（MRD+StRS / PRD only） |
| 2026-11-07 | [2026-11-07-requirements-checker](2026-11-07-requirements-checker.md) | 已结 | 落地：编号校验器纯逻辑（R1–R9 + 索引 + 夹具） |
| 2026-11-06 | [2026-11-06-system-architect-sqa](2026-11-06-system-architect-sqa.md) | 已结 | 推敲：给 VP-Eng 加两个专职子人格——系统架构师（SA）与系统质量保证（SQA·V&V） |
| 2026-11-03 | [2026-11-03-repo-hygiene-round6](2026-11-03-repo-hygiene-round6.md) | 已结 | 推敲：第六轮七维打扫（fresh agent 复评与层次化） |
| 2026-11-03 | [2026-11-03-repo-hygiene-round5](2026-11-03-repo-hygiene-round5.md) | 已结 | 推敲：第五轮七维打扫（v3 迁移与发行版收口之后） |
| 2026-11-02 | [2026-11-02-remove-trajectory-terminal-ui](2026-11-02-remove-trajectory-terminal-ui.md) | 已结 | 推敲：主界面去掉 Trajectory 页签与右侧栏 New Terminal 入口 |
| 2026-11-02 | [2026-11-02-harness-release-alignment](2026-11-02-harness-release-alignment.md) | 已结 | 推敲：FAQ 26 Harness 发行版对齐——术语、发布证据链与 current docs 清理 |
| 2026-11-02 | [2026-11-02-dev-product-path-parity](2026-11-02-dev-product-path-parity.md) | 已结 | 推敲：dev 通道与产品安装路径对齐——`link:` 安装 vs tarball/registry，差异有界且显性 |
| 2026-11-01 | [2026-11-01-workspace-and-data-safety](2026-11-01-workspace-and-data-safety.md) | 已结 | 推敲：workspace 生命周期与数据安全——选、切、搬、备、删、信任边界 |
| 2026-11-01 | [2026-11-01-release-and-docs](2026-11-01-release-and-docs.md) | 已结 | 推敲：发布与文档真相——`_dist` 手册、README、docs 合同、CI 与验证矩阵 |
| 2026-11-01 | [2026-11-01-product-lifecycle](2026-11-01-product-lifecycle.md) | 已结 | 推敲：产品生命周期——安装、首启、升级、回滚、迁移、卸载、修复 |
| 2026-11-01 | [2026-11-01-plugin-lifecycle-publish](2026-11-01-plugin-lifecycle-publish.md) | 已结 | 推敲：插件生命周期与发布——把 0.6.0 做成能经社区市场交付的插件 |
| 2026-11-01 | [2026-11-01-plugin-as-product-v3](2026-11-01-plugin-as-product-v3.md) | 已结 | 推敲：插件即产品 v3——拆掉 launcher，把 workspace 与 run bundle 放回产品位置 |
| 2026-11-01 | [2026-11-01-plugin-as-product](2026-11-01-plugin-as-product.md) | 已结 | 推敲：插件即产品——独立 company profile 与 workspace 自有的 run bundle |
| 2026-11-01 | [2026-11-01-landing-plan](2026-11-01-landing-plan.md) | 已结 | 推敲：落地顺序——把 research 与 issues 串成一条可执行的产品化路线 |
| 2026-10-30 | [2026-10-30-cultivation-entry-followup](2026-10-30-cultivation-entry-followup.md) | 已结 | 推敲：培养主任务入口与证据可读性收口 |
| 2026-10-30 | [2026-10-30-cultivation-case-entry](2026-10-30-cultivation-case-entry.md) | 已结 | 推敲：培养主任务的工作/目标优先单入口 |
| 2026-10-29 | [2026-10-29-cultivation-experience](2026-10-29-cultivation-experience.md) | 已结 | 推敲：让角色今后的工作更好 |
| 2026-10-28 | [2026-10-28-repo-hygiene-round4](2026-10-28-repo-hygiene-round4.md) | 已结 | 推敲：第四轮六维打扫——金样假绿、授权门牌截断与延后的结构债 |
| 2026-10-28 | [2026-10-28-data-design-round2](2026-10-28-data-design-round2.md) | 已结 | 推敲：FAQ 24 二轮审计的残余数据边界 |
| 2026-10-28 | [2026-10-28-data-design-hardening](2026-10-28-data-design-hardening.md) | 已结 | 推敲：数据设计的硬软边界、权威归位与写通道 |
| 2026-10-27 | [2026-10-27-six-dim-raise](2026-10-27-six-dim-raise.md) | 已结 | 推敲：六维提分——把 D1 / D4 / D5 从 B+ 推到 A- |
| 2026-10-27 | [2026-10-27-repo-hygiene-round3](2026-10-27-repo-hygiene-round3.md) | 已结 | 推敲：第三轮 fresh-agent 六维度打扫——真空绿、反馈断点与流程双权威 |
| 2026-10-27 | [2026-10-27-data-model-review-followup](2026-10-27-data-model-review-followup.md) | 已结 | 推敲：数据模型落地复盘后的剩余证据与运维缺口 |
| 2026-10-27 | [2026-10-27-data-model-gaps](2026-10-27-data-model-gaps.md) | 已结 | 推敲：DSH 数据模型（FAQ 26）审计出的部署 Gap |
| 2026-10-27 | [2026-10-27-data-model-closeout](2026-10-27-data-model-closeout.md) | 已结 | 推敲：数据模型 12 个 Gap 之后的收尾（R1–R6） |
| 2026-10-25 | [2026-10-25-standalone-deployment-shape](2026-10-25-standalone-deployment-shape.md) | 已结 | 推敲：独立启动形状（目录即部署） |
| 2026-10-25 | [2026-10-25-shipped-content-self-contained](2026-10-25-shipped-content-self-contained.md) | 已结 | 推敲：出厂内容自足（注入给角色的文字不再假设仓库） |
| 2026-10-25 | [2026-10-25-install-lifecycle-evidence](2026-10-25-install-lifecycle-evidence.md) | 已结 | 推敲：安装生命周期证据（升级 / 卸载 / 迁移） |
| 2026-10-25 | [2026-10-25-distribution-contract](2026-10-25-distribution-contract.md) | 已结 | 推敲：分发契约与产物身份（陌生人拿到的是什么） |
| 2026-10-25 | [2026-10-25-deployment-identity-and-workspace-guard](2026-10-25-deployment-identity-and-workspace-guard.md) | 已结 | 推敲：部署身份与盘守卫（不同公司共用同一产品） |
| 2026-10-25 | [2026-10-25-deliverables-catalog-and-audit](2026-10-25-deliverables-catalog-and-audit.md) | 已结 | 推敲：成品目录与审计产品化（生成器随产品走） |
| 2026-10-24 | [2026-10-24-run-bundle-clean-base](2026-10-24-run-bundle-clean-base.md) | 已结 | 推敲：run bundle 作为安装单元——干净底座与角色能力分层 |
| 2026-10-23 | [2026-10-23-cultivation-context](2026-10-23-cultivation-context.md) | 已结 | 推敲：培养创作面 · 可选参考背景（上下文） |
| 2026-10-20 | [2026-10-20-fresh-agent-repo-hygiene](2026-10-20-fresh-agent-repo-hygiene.md) | 已结 | 推敲：fresh agent 全仓打扫卫生——六轴腐化面与修复优先级 |
| 2026-10-19 | [2026-10-19-taskboard-table-ux-deep-dive](2026-10-19-taskboard-table-ux-deep-dive.md) | 已结 | 推敲：任务板的 UX 深挖（表格可读性 + 入口可发现性） |
| 2026-10-19 | [2026-10-19-ledger-ux-deep-dive](2026-10-19-ledger-ux-deep-dive.md) | 已结 | 推敲：台账面板的 UX 深挖（真数据可读性 → 修/立卡 → 判据） |
| 2026-10-19 | [2026-10-19-issue-card-quality](2026-10-19-issue-card-quality.md) | 已结 | 推敲：issue 卡本身的质量——当前态被历史埋住，怎样收口成 DSH-native 卡 |
| 2026-10-19 | [2026-10-19-deliverables-ledger](2026-10-19-deliverables-ledger.md) | 已结 | 推敲：成品台账——要不要把「公司产出」列成可核对的目录 |
| 2026-10-19 | [2026-10-19-company-panels-ux-priority](2026-10-19-company-panels-ux-priority.md) | 已结 | 推敲：公司面 UX 深挖——先做哪几个面板 |
| 2026-10-19 | [2026-10-19-board-dag-ux-deep-dive](2026-10-19-board-dag-ux-deep-dive.md) | 已结 | 推敲：看板 + 依赖图的 UX 深挖（呈现层 + 可读性，按 wire 真值） |
| 2026-10-17 | [2026-10-17-cultivation-gui-actions](2026-10-17-cultivation-gui-actions.md) | 已结 | 推敲：培养面板的 GUI 行动面（采纳 / 拒绝 / 验证 / 撤回） |
| 2026-10-16 | [2026-10-16-code-structure-round3](2026-10-16-code-structure-round3.md) | 已结 | 推敲：代码结构第三轮改善——宽接口模块接缝 + 观察项触发线 |
| 2026-10-16 | [2026-10-16-all-in-ai-ceo-closeout](2026-10-16-all-in-ai-ceo-closeout.md) | 已结 | 推敲：收口纪律缺口——动议可「结果=已完成」收口而不经 `present`（all-in-ai-2026 现场） |
| 2026-10-13 | [2026-10-13-agent-cultivation](2026-10-13-agent-cultivation.md) | 已结 | 推敲：公司页改为培养，每个人培养自己的角色分身 |
| 2026-10-12 | [2026-10-12-workspace-convergence](2026-10-12-workspace-convergence.md) | 已结 | 推敲：company-workspace 堆积治理（收敛常态化） |
| 2026-10-12 | [2026-10-12-ceo-minimal-assembly](2026-10-12-ceo-minimal-assembly.md) | 已结 | 推敲：单域动议的最小在屋组队判断（CEO 不全员铺开） |
| 2026-10-12 | [2026-10-12-backlog-process-made-explicit](2026-10-12-backlog-process-made-explicit.md) | 已结 | 推敲：把 _backlog 制度写显性——处理门票、缺陷修复流、状态生命周期与 agent 面（借鉴卡） |
| 2026-10-11 | [2026-10-11-plain-language-human-exits](2026-10-11-plain-language-human-exits.md) | 已结 | 推敲：对人的出口面统一「人话翻译段」——语言规范层（双轨制） |
| 2026-10-11 | [2026-10-11-human-exits-replay-scene](2026-10-11-human-exits-replay-scene.md) | 已结 | 推敲：阻塞型问询场景固化成 replay——先给重放侧一个答题人 |
| 2026-10-11 | [2026-10-11-human-exits-expression](2026-10-11-human-exits-expression.md) | 已结 | 推敲：对人的出口面·表达层——高管消化漏斗与 DSH 底层支撑 |
| 2026-10-10 | [2026-10-10-smoke-boot-extraction](2026-10-10-smoke-boot-extraction.md) | 已结 | 下游：checks/smoke 十个 web 启动块同款收成 |
| 2026-10-10 | [2026-10-10-proactive-wake-loop](2026-10-10-proactive-wake-loop.md) | 已结 | 推敲：主动唤醒闭环——公司到点自己醒，用户不当闹钟 |
| 2026-10-10 | [2026-10-10-plain-language-closing](2026-10-10-plain-language-closing.md) | 已结 | 推敲：收口说人话——高层看卡即懂，报告体在后 |
| 2026-10-10 | [2026-10-10-multi-instance-guard](2026-10-10-multi-instance-guard.md) | 已结 | 推敲：观察窗多实例防呆——第二扇门是静默互踩 |
| 2026-10-10 | [2026-10-10-extract-without-behavior-change](2026-10-10-extract-without-behavior-change.md) | 已结 | 推敲：两处重复收成模块，调用方观察到的行为不变 |
| 2026-10-09 | [2026-10-09-stale-pointer-cleanup](2026-10-09-stale-pointer-cleanup.md) | 已结 | 推敲：存量死指针是否清理 |
| 2026-10-09 | [2026-10-09-postmortem-guard-survival](2026-10-09-postmortem-guard-survival.md) | 已结 | 推敲：事故复盘中的护栏需要存活检查吗 |
| 2026-10-09 | [2026-10-09-decision-ledger-home-migration](2026-10-09-decision-ledger-home-migration.md) | 已结 | 推敲：D1–D9 决策归属与台账空间 |
| 2026-10-09 | [2026-10-09-collaboration-safety-acceptance](2026-10-09-collaboration-safety-acceptance.md) | 已结 | 推敲：多人协作的安全承诺是否由真实证据支撑 |
| 2026-10-06 | [2026-10-06-driver-surface-package](2026-10-06-driver-surface-package.md) | 已结 | 推敲：驾驭者表面包（driver-surface）实施待触发 |
| 2026-10-05 | [2026-10-05-repository-steerability](2026-10-05-repository-steerability.md) | 已结 | 推敲：仓库可驾驭性与 Agent 可导航结构 |
| 2026-10-04 | [2026-10-04-work-status-visibility](2026-10-04-work-status-visibility.md) | 已结 | 推敲：成员工作状态全员可见（H6 裁决落地——状态即可，ETA 回头） |
| 2026-10-04 | [2026-10-04-multi-user-concurrency-bdd](2026-10-04-multi-user-concurrency-bdd.md) | 已结 | 推敲：多用户并发数据完整性——BDD 场景组（C 系） |
| 2026-10-04 | [2026-10-04-human-agent-unity-ux-bdd](2026-10-04-human-agent-unity-ux-bdd.md) | 已结 | 推敲：人机合一 UX——BDD 场景组（H 系） |
| 2026-10-04 | [2026-10-04-doc-snr-cleanup-audit](2026-10-04-doc-snr-cleanup-audit.md) | 已结 | 推敲：入口链信噪比与一致性清扫批（2026-10-04 四线审计） |
| 2026-10-04 | [2026-10-04-cross-process-shared-disk](2026-10-04-cross-process-shared-disk.md) | 已结 | 推敲：跨进程共享盘写完整性——多真人各开实例的丢失更新问题 |
| 2026-10-02 | [2026-10-02-feedback-channel-cultivation](2026-10-02-feedback-channel-cultivation.md) | 已结 | 推敲（消费决定）：货架残余增量的三个消费候选——feedback 赞/踩、contextPressure、modelSelection |
| 2026-10-02 | [2026-10-02-deferred-verifications](2026-10-02-deferred-verifications.md) | 已结 | 推敲（残检收口）：两笔挂起的验证债——browser 行为复跑与 probe --full 低峰收口 |
| 2026-09-29 | [2026-09-29-writing-collab-locks-redis](2026-09-29-writing-collab-locks-redis.md) | 已结 | 推敲：写作协作的锁与感知——文件系统现状盘点、Redis 评估与原生替代阶梯 |
| 2026-09-29 | [2026-09-29-deliverables-lifecycle-metadata](2026-09-29-deliverables-lifecycle-metadata.md) | 已结 | 推敲：deliverables 的日期、元数据与生命周期归宿（archived / rejected / implemented 怎么落进目录） |
| 2026-09-29 | [2026-09-29-date-channel-mechanism](2026-09-29-date-channel-mechanism.md) | 已结 | 推敲：日期通道——启用出厂 time-context，让角色开局即有真日期 |
| 2026-09-29 | [2026-09-29-collab-mechanism-evidence](2026-09-29-collab-mechanism-evidence.md) | 已结 | 推敲（调研）：协作机制证据底座——原生栈实测 E1/E2/E3 + 生态与先例扫描 Q1/Q2/Q3 |
| 2026-09-28 | [2026-09-28-sidebar-split-budget](2026-09-28-sidebar-split-budget.md) | 已结 | 推敲：右栏停靠分栏预算 2 → 4（用户最多需要 4 个面板） |
| 2026-09-28 | [2026-09-28-float-geometry-memory](2026-09-28-float-geometry-memory.md) | 已结 | 推敲：浮窗几何记忆（浮出位置/大小下次还原 + 视口不足时的摆位） |
| 2026-09-28 | [2026-09-28-dag-edge-routing](2026-09-28-dag-edge-routing.md) | 已结 | 推敲：依赖图边线路由（中段打结的视觉缓解） |
