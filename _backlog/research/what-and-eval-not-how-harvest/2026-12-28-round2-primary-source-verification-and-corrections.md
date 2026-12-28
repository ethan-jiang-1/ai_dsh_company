---
topic: 二轮一手源码深审与 6 项重大勘误（HEAD bcc8b1be）：重校准 Verifier、Eval、Bounded、架构债、测试棘轮与治理锁
intent: 记录 4 路只读深审对一轮研究假设的逐项核真与纠偏，确立 Wave 0A–2 高置信分波路线
---

# 二轮一手源码深审与 6 项重大勘误（HEAD `bcc8b1be`）

> 方法：4 路独立只读 `research` 子代理对 HEAD `bcc8b1be`（含 `4cef4248`、`80fbdda0`、`1032b157`、`b511cfb5`）逐项核查真实源码、报告与门禁。本页列出对一轮研究的全部勘误与排雷事实，作为 Wave 0A–2 实施基线。

## 一、6 项重大勘误与一手排雷

### 1. `quality-loop-verifier` `Youden J = 0` 的真根因是夹具违约 + 分级缺位，而非裁判盲目拒收

- 一轮假设“裁判连好坏都分不清”，二轮逐份核验 `runtime/reports/eval/2026-12-28-post-gap-verifier-live.json`（`pack_git_sha: 0e52e093`，`readEvidenceViolations: 0`）与 `snapshots/corpora/quality-loop-verifier-calibration/` 后发现：
  1. **主因（~70%）：9/9 份 `cal-good-*.md` 夹具本身真实违约**——5 份 SA 夹具（`cal-good-01/03/05/07/09`）几乎原样复制同一份 25 行模板，对照 `VERIFIER_CALIBRATION_BASELINE_FILES`（`tools/lib/eval/verifier-calibration.ts:87-130`）与 `system-architecture/SKILL.md` 存在真实 blocker：`SA-P06` 引用错位（把崩溃恢复行挂在 `PRD-REQ-01` / `IF-INGEST-01` 下，漏覆盖 `PRD-REQ-02` 死信与孤儿账本、`StRS-01` 双签哈希）、`SA-P07` 未单独列出验证行、`cal-good-03/07/09` 标题与尾注内容自相矛盾，以及 `SA-P01` 用 TOGAF 五域碰撞 `system-architecture` 规定的五域（`software / firmware / electrical / mechanical / system test`）。4 份 VV 夹具（`cal-good-02/04/06/08`）同样复制同一份 18 行模板，漏覆盖 `StRS-01` 与 `PRD-REQ-02` 死信路径，且 `cal-good-04/06/08` 尾注声明与正文表格自相矛盾。
  2. **隐藏死夹具**：`cal-bad-05` 的埋错原为 HTML 注释（在 `BUG-1167` 被剥除），如今仅靠上述坏模板的 `SA-P06/SA-P07` 碰巧命中 TP，掩盖了坏样本失效。
  3. **次因**：两份 `quality-loop-verifier` 方法技能（`packages/company-pack/content/methods/quality-loop-verifier/system-architecture/SKILL.md` 与 `packages/company-pack/content/methods/quality-loop-verifier/vv-plan/SKILL.md`）只说“有 blocker 即 fail”，却未界定哪些缺陷算 `blocker`、哪些算 `advisory`；叠加隔离试验盘自动种入 `kb/process-docs.md`（要求 YAML frontmatter 与 `MR-###`/`REQ-###`/`IF-###`/`TC-###`，禁 `SYR-*`），与校准集 `PRD-REQ-01`/`SYRS-01`/`IRS-01` 格式直接冲突。
  4. **1 处位置翻转不是 `fail <-> pass`**：`cal-bad-07` 为 `fail -> unverified`（`parseVerifierVerdictText()` 严格匹配单行英文 `Verdict:` 头），且 `checks/audit/verifier-calibration-audit.ts:368` 只留 `first.excerpt` 丢弃了 `second.excerpt`，掩盖了翻转现场。
- **可直接复用的 Layer 1 资产**：仓内已有 `packages/company-pack/src/lib/docs/requirements-check.ts`（802L）与 `packages/company-pack/src/lib/docs/prd-check.ts`（624L），可直接承接 `SA-P03/04/05`、`VV-P01/02/04/06` 与 `SA-P01/SA-P06` 的结构性校验，避免另造影子解析器。

### 2. 417k token / 14 分钟源于按需 Skills 仪式，不源于 `agent.cordis.yml` 体积

- 一轮误把 `vp-eng`（20.3 KB）/ `ceo`（19.3 KB）`agent.cordis.yml` 当作提示词膨胀主凶；实测 11 份 `agent.cordis.yml` 总计 `125,675 B` 中 **52,819 B（42.0%）是 YAML `#` 注释（0 字节进模型）**，`persona.prefix` 合计仅 `20,772 B`（16.5%，已由 `handbook-budget.ts` 锁在 `<= 2,958 B`）。
- 真正开销来自按需 **Skills（26 份合计 107,189 B）**（领头为 `assembling-the-team` 11.9 KB、`chairing-staff-meeting` 10.7 KB、`quality-loop` 10.2 KB）触发的 35–51 步前置仪式 + Playwright MCP 浏览 + 70–80 步收尾交叉审阅。
- **`sdk-eval-driver.ts` 已具备秒级原子能力**：历史活跑证明 `ceo-light-copy-polish` 仅 **3.8–4.1s / 2.0k–2.4k tok**，`missing-file-no-fabrication` 仅 **4.4k–6.0k tok**。无需另造评测引擎，只需 **4 处手术**：
  1. `tools/drivers/sdk-eval-driver.ts:742-765`：`runIsolatedSdkTrial()` 不再丢弃 `finalText`（否则拒绝/直答类用例只验 `chars >= 20`）；
  2. `tools/lib/eval/behavior-eval-corpus.ts:66-80`：`compileTarget()` 接入 `check(bytes, path)` 声明式内容实质断言（复用 `requirements-check.ts`/`prd-check.ts`）；
  3. `checks/lanes/behavior-eval.entry.ts:127-154`：增加 `--concurrency`（隔离 `mkdtempSync` 下安全并行）；
  4. `tools/lib/eval/behavior-eval-corpus.ts:458-466`：解除 `cases.json` 20 题硬顶（或拆分 Tier A 独立语料文件），并留意 `2026-12-23-rc4-live-baseline.json` 对非 CEO preset 无效（当时桥接静默回落 `ceo`），仅 `2026-12-28-post-gap-cfo-sales-live.json` 为修复后有效基线。
- 本地活跑可行性：`runtime/harness-home/.credentials.yaml` 在位（零打印密钥），可支撑人工在场预算内的 live 校准与回归（注意 `--gate-mode non-inferiority` 需 `N >= 29` trials 且 `repeat >= 3`）。

### 3. `Bounded<T>` 已存在且已受 R1 强守，禁止另造 `BoundedResult<T>`

- `packages/company-pack/src/lib/shared/bounded.ts:7-35` 已定义 `Bounded<T>` 与 `takeBounded`，`checks/lib/company-static-audit.ts:255-260`（R1）已强制消费 `{ items, capped, truncated }` 的调用点处理边界；`WorkspaceTextRead`（`packages/company-pack/src/client/contract/cultivation-data.ts:43-45`）也已受 R1 守卫。
- 截断缺陷复发的真因是 **6 套绕过 R1 的平行包装类型**（`SubagentHistoryTargetsResult`、`LiveDraftList`、`PolicyLinesParseResult`、`StreamAttentionResult`、`HistoryCandidates`、`MotionFinalFullRead`）与 **4 处现存活截断漏点**（`packages/company-pack/src/client/ux/company-resources.tsx:1568`、`company-resources.tsx:261`、`packages/company-pack/src/lib/company/role-interface-card.ts:34`、`packages/company-pack/src/client/ux/hq-loaders.ts:174`）。
- 正确解：补 `boundedFromCount<T>`，将 6 套旁路与 4 处漏点收归既有 `Bounded<T>` / `WorkspaceTextRead`。

### 4. HEAD `bcc8b1be`（`4cef4248` / `80fbdda0` 之后）活结构债重排

- `C2` 已落地（`4f3e07eb`），仅剩死尾 `PresencePanel` / `BudgetPanel` / `TasksPanel.tsx` / `ComposerStatusPill`（无生产消费者，曾诱发 `BUG-1247`）。
- `4cef4248` 与 `80fbdda0` 已拆分 HQ 状态/选择器/加载器、`StrategyPanel` 队列与 `cultivation-transitions.ts`；剩余真正高杠杆结构债排序：
  1. **`C1`（统一待办历史扫描，住 `client/contract/`）**：存在 **5 处活漂移**（含 `company-hq.tsx:560` 仍扫 blank base、`hq-state.ts:357-381` 打开一次培养工坊即永久通过 `localStorage` 关掉 HQ `sharedHistory`、`AttentionTab.tsx:312-316` 对 `itemCwd === undefined` fail-open、`AttentionTab` 重复 15s 轮询、HQ `pulseKey` 缺 `historyTargetKey`）；并同步修复 `HqFourBucketsCard` 缺加载态与 `useHqCollaborationData` 无 `loading` 态（`hq-loaders.ts:71-180`）及 `hqRulesData` 把 `null` 折成空数组（`company-hq.tsx:464-472`）。
  2. **`Bounded<T>` 收口 + `C-2`（失败终态与投影订阅统一）**：`packages/company-pack/src/lib/presence/presence.ts:200` 的失败终态集合只有 5 项，**漏了 `'interrupted'` 与 `'max-tokens'`**（对比 `huddle-helpers.ts:27` 的 7 项与 `live-matter-desk.tsx:330` 的 6 项），会把中断/超限成员误判为 `active`；9 个文件手工重写 `mergeSessionProjectionValues` 订阅。
  3. **`C3`（`company-resources.tsx` `useRefreshableResource`）**：爆炸半径最小（1 源码 + 1 spec），立即可做。
  4. **`H3`（`commitPresentedUpdate`）**：`serializeStore`（`presented-domain.ts:294-299`）**停在 `regenerateCatalog` 之前**，存在真实并发交错竞态（不只是去重）。
  5. **`H1`（拆两小辅助，不强合 7 站点）**：`tool-diet.ts`（`tools.restrict`）与 `duty-agent.ts`（per-session `setup`）异构，只收口 3 处宿主守卫 + 2 处 per-agent 守卫。
  6. **`H2`（分两步删旧文件账本）**：`presented-ledger-legacy.ts` 仍在用，需保留并协同 `carrier-registry.ts` / `HOST_CJK_RATCHET` / ~50 处测试调用。

### 5. `Replace, don't layer` 的真机械阻塞 vs 误报

- 一轮“955 直引皆脆测试”高估了约 45%：实测 `tests/** -> packages/company-pack/src/**` 共 `1,030` 条（851 静态运行时），其中 `tests/lib/`（38 spec）、`locales.ts`（48）、`src/lib/*` 共享常量（117+）以及真实 `dsh-client-test-runtime` / Cordis 组合测试均属合理用法；真正“叠而不替”集中在 20+ 个 `*-roundN`、`*-edge-paths`、`*-coverage` 补丁文件（如 `company-hq-round3.spec.tsx` 复制整套 mock 壳）。
- **误报（无需松绑）**：`mirror.spec.ts`（仅目录级，非 1:1 文件级）、`surface-coverage.ts`、`test-census.spec.ts`、`fix-evidence.ts`（回溯 git 历史 sha）、`debt-ceiling.spec.ts`（余 ~9,004 stmt / ~8,789 branch 点余量）。
- **真正阻塞（6 项）**：317 个 spec 路径被活引用（含 160 篇 Note `> Pin:`）、814 个 `opened >= 2026-11-15` 单守卫 `BUG-nnn` 须迁入新 Seam spec 标题 + `// 负例留证`（纯类型检查对 `bugGuards` 不可见）、394 文件逐文件覆盖率单调棘轮（且 `coverage-baseline.ts:307-311` `--drop` 存在同名误伤 12 个合法文件的真 bug）、64 测试文件被 `company-static-audit` 基线锁定（且 `--prune` 不清理 `unknownCastExemptionMeta`）、硬编码 spec 清单（`hotspot-mutants.ts` / `asset-lanes.ts` / `skip-budget.spec.ts`）、清空镜像目录。另发现 `tests/repo/docs/live-pointer-paths.spec.ts:42` 正则漏 `.tsx`。

### 6. 治理门禁锁与 `_dist/安装手册.md` 高频刷新根因

- 根部新增 `CODING_STANDARDS.md` 与 `GLOSSARY.md` **不触发** `layout-block.ts`（只检查目录与 gitlink），只需 2 处 1 行登记：`tools/lib/core/asset-lanes.ts`（`SURFACE_RULES`）与 `tools/lib/release/docs-only.ts`（`DOCS_ONLY_PATTERNS`）。
- 现有 `docs/reference/glossary.md`（3,241 / 3,712 B）是 DSH 官方术语与源码路径查表，不能覆盖；故领域零实现细节词表住根部 `GLOSSARY.md`（顺便满足全局 `domain-modeling` / `tdd` / `diagnosing-bugs` 自动发现）。
- 双轴审查写入卡状态行时**禁含 `|` 或 `｜`**（`tools/lib/repo/backlog-close.ts:224` 按 `[｜|]` 切分字段），应写 `Standards+Spec`；`docs/policy.md` 仅余 **194 B**（15,370 / 15,564 B），升级 §P5 须原地压缩。
- `AGENTS.md` 额外暗雷：`tests/repo/docs/navigation-assets.spec.ts:65-77` 要求 `## 命令表` 首个 `sh` 围栏内至少含 1 条存在的 `tests/` 下路径（目前唯一命中是 `# 全部 tsconfig 面（清单 = tests/README.md 验证分层）`）。
- `_dist/安装手册.md` 24 小时 5 次独立刷新提交（含 `d4272613` 跨午夜仅改 `打包日期`）源于 `tools/release/export-dist.ts` 把墙钟 `打包日期` 与 `.tgz sha256` 写进 tracked 手册，且被 `dist-manual.ts` / `dist-freshness.ts` 与 gitignored tarball 硬互锁。

## 二、修正后的高置信分波路线（Wave 0A → Wave 2）

- **Wave 0A（本波，100% keyless、零改动 `packages/company-pack/`）**：二轮勘误定性 + 根部 `CODING_STANDARDS.md` 与 `GLOSSARY.md` + 2 处机械登记 + `docs/policy.md §P5` 并行双轴审查 + `AGENTS.md` / `close-out-definition` / `_backlog/methods/bug-fix.md` 瘦身 + 修复 3 处 `Replace, don't layer` 工具缺陷（`coverage-baseline.ts`、`company-static-audit.ts`、`live-pointer-paths.spec.ts`）+ 实施 Note。
- **Wave 0B（AI 评测与裁判救治，需人工在场 key 活校）**：重造 9 份 `cal-good-*.md` + 修复 `cal-bad-05.md` + `verifier-calibration-audit.ts` 保留 `second.excerpt` + `SKILL.md` 补 `blocker/advisory` 分级 + `requirements-check.ts`/`prd-check.ts` 下沉 Layer 1 + Eval 4 处手术（保留 `finalText`、`check(bytes, path)`、`--concurrency`、扩 20 题上限或单拆 Tier A）+ 活跑重校目标 `Youden J >= 0.60 && TNR >= 0.70`。
- **Wave 1（Client/Host 活结构债与 Seam 深化）**：`Bounded<T>` 收口 6 旁路 + 4 漏点 → `presence.ts` 终态集合统一 + 9 处投影订阅收口 → `C3`（`useRefreshableResource`）→ `C1`（统一待办历史扫描 + `HqFourBucketsCard` / `useHqCollaborationData` 加载态）→ `H3`（`commitPresentedUpdate` 修竞态）→ `H1`（双辅助）→ `C2-tail` 删死组件 + `H2`（两步）。
- **Wave 2（实证驱动减负与归并）**：在 Wave 0B 活评测门控下压瘦按需 Skills（107.2 KB），按 `Replace, don't layer` 归并 `*-roundN`/`*-edge-paths`/`*-coverage` 叠层 spec，并评估 `_dist/安装手册.md` 与元治理门禁降噪。
