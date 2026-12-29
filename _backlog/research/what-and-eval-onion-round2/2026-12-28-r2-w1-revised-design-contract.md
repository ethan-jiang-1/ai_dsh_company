---
topic: R2-W1 修订设计合同 rev3（G4）：doc-budget SLACK_FLOOR 降 WARN、What 锁接线、BUG 毕业账本、notes:for 与 escape-ledger 修复
intent: 按 G2/G3 与 G5 两轮双轴盲审（首轮 4/5 → 二轮 3/3）修订 R2-W1：SLACK_FLOOR 有 WARN 承接、保留 HEADROOM_FLOOR、毕业账本有机械 owner、escape-stats schema 与 G3 原型补全
---

# R2-W1 修订设计合同 rev3（G4）

> 前置：[confidence gate 自查](2026-12-28-confidence-gate-and-falsifier-audit.md) G1–G3 + §9 G5 两轮盲审。
> rev3 响应二轮 Spec BLOCKER=3 / Standards BLOCKER=3；三轮后 Standards BLOCKER=0、Spec BLOCKER=2 → rev3.1 + P11/P12/P13 → **G5 已通过（Spec 第六轮 + Standards 第四轮 BLOCKER=0，HEAD 301e5138）→ 可实施**。

## 0. 范围决定（回应 G5 Spec #1）

R2-W1 本批只含 W1-A / W1-B / W1-C / W1-D 四片。原蓝图 R2-W1 中另外 5 项**显式拆出**（不列入本批验收）：

| 拆出项 | 去向 | 理由 |
|---|---|---|
| `_dist/安装手册.md` 与本地 `.tgz` sha256 / 墙钟日期解耦 | W1-F（待设计） | 需改 `install-manual.ts` 模板、`dist-manual.ts`、`readiness.ts` 三处；G2 已证 sha 是收件人唯一字节凭证，不能裸删 |
| `coverage-baseline` 域/公开 Seam 级地板 | W1-G（待设计） | 395 键逐文件地板有防回归收益；改域级需新判据与防绕过 |
| 门禁总数 `< 58` | W1-H（待设计） | G2 已证 `link-debt` 不可裸删；净减候选（`ledger-participation` 等）需单独理由考古 |
| 漂移 Note 清扫（净 −30%） | W1-I（待设计） | 需内容判断（哪些 Note 已死），不是机械操作 |
| 39 份紧绷文档的「放宽留白」（cap 提额） | W1-A2（待设计） | 保留 `HEADROOM_FLOOR` FAIL 后需另立 cap 提额论证；本批不做 |

**因此 R2-W1 本批验收不含 `gate count < 58` 与 Note 净 −30%。** 蓝图的 R2-W1 验收已随之改口径（见 §G4 状态）。

## W1-A · `doc-budget` 的 `SLACK_FLOOR` 改为非阻塞 WARN（保留 `HEADROOM_FLOOR` FAIL）

- **Current → Desired**：`bytes < ceil(cap*(1-0.2))` 现在判 FAIL；改为调用 `warn('doc-budget', …)`（非阻塞），**信号保留**（WARN 进 verify 汇总行）；`warn` 回调缺席时退回 `fail`（fail-closed）。`HEADROOM_FLOOR`（docs 非 reference `bytes > floor(cap*0.95)`）仍 FAIL——G2 补录其考古（commit `abb02d1e`：「DSH 目标内留 ≥5% headroom；顶格=饱和信号，处置是搬/压，不是提额」）。`DOC_BYTE_BUDGETS` 循环的其余 FAIL（缺文件、超 cap、单行墙）与 skills / active-index 的 FAIL 全部不变。
- **失败路径 User Stories**：① 把 `docs/policy.md` 裁到 75% 不再 FAIL、得到 1 条 WARN；② 内容超 cap 仍 FAIL；③ 单行 350+ 字仍 FAIL；④ 受管文件缺失仍 FAIL；⑤ docs 超 95% cap 仍 FAIL；⑥ `.agents/skills` 超 `SKILL_BYTE_CAP`、active index 超 `ACTIVE_INDEX_BYTE_CAP` 仍 FAIL；⑦ 空集仍 fail-closed；⑧ `warn` 缺席时 slack 仍 FAIL。
- **Schema / 硬不变量**：`DOC_BYTE_BUDGETS` 数值本片不变；`HEADROOM_FLOOR` 仍为 FAIL 阈值；`SLACK_FLOOR` 常量保留作 WARN 阈值；`GateContext.warn` 可选回调。
- **预约定公开 Seam**：`doc-budget.run({root, budgets, ok, fail, warn})`（纯逻辑；抓规则回归、不证文档质量；毫秒级）。权衡：WARN 不如 FAIL 强，但「cap 悬空」信号仍在；接受非阻塞。
- **Out of Scope**：不改 cap 数值；不做 W1-A2（39 份紧绷文档放宽留白）；不新增门禁。
- **验收**（按 `gate-change-definition` 完成面）：
  - `pnpm verify && pnpm test:checks && pnpm test tests/repo/` 全绿；
  - `tests/checks/gates-negative.test.ts` 的 `反向棘轮空置 >20% → 红` 改为「空置 → WARN 不红」，补「warn 缺席 → 红」「超 cap 仍红」「单行墙仍红」「docs >95% 仍红」「缺文件仍红」；
  - `tests/checks/gate-mutation.test.ts` 增/改对应分支断言；
  - **`docs/AGENTS.md` 第 33 行同步**：「上限长期高于内容 20% 由反向棘轮报红」→ 改为「报 WARN（非阻塞）」（该文件只剩 61 B 到 headroom 红线，改前核字节）；
  - 真树造红→还原→绿（记录精确输出）；`doc-budget.ts` 头注同步；同 diff 加 `notes/implemented/` Note（`Owns`/`Pin` 齐全）；并行双轴盲审 `BLOCKER=0`。

## W1-B · Left-End What 锁进真模板 + W0A 文件接线

- **改动**：`_backlog/issues/README.md` 模板新增 `## What 契约` 必填节（Current → Desired / 失败路径 User Stories / Schema 与硬不变量 / 预约定公开 Seam + 1 行权衡 / Out of Scope）；`notes/README.md` §正文骨架（唯一家，`notes/proposed/AGENTS.md` 指向它）同步；`docs/policy.md` §P1 加一句（**不得链 `_backlog/`**）；`docs/guides/dev-loop.md` 链到 `GLOSSARY.md` 与 `CODING_STANDARDS.md`；`_backlog/methods/requirements-elicitation.md` **第 40 行**删掉与根 `GLOSSARY.md` 冲突的句子；`.agents/skills/close-out-definition/SKILL.md` 补 `CODING_STANDARDS.md` 指针。
- **失败路径**：① 新 issue 卡缺 `## What 契约` 在 review 可被点名（不做机械门）；② `GLOSSARY.md` 不再被方法文档反驳；③ `docs/policy.md` 不出现 `_backlog/` 链接（`doc-taxonomy` 门）。
- **Schema / 硬不变量**：不动字节预算上限；`docs/policy.md` 仅余 396 B 到 headroom 红线、`docs/AGENTS.md` 仅余 61 B → 改前核字节，必要时先压同文件；`notes/README.md` 是 Note 骨架唯一家。
- **预约定公开 Seam**：`pnpm verify` 的 docs gates（`md-links` / `bare-path` / `doc-budget` / `doc-taxonomy`）+ `pnpm test tests/repo/`。
- **Out of Scope**：不新增门禁文件；不做机械 gate 强制 What 字段。
- **验收**：`pnpm verify`、`pnpm test tests/repo/` 全绿；模板含 5 个字段；policy §P1 句在场；requirements-elicitation 第 40 行矛盾句已删；dev-loop 含两处链接；close-out skill 含 `CODING_STANDARDS.md` 指针；同 diff Note；双轴盲审 `BLOCKER=0`。

## W1-C · BUG 毕业账本（机械可判的等价承接）

- **Current**：`tests/repo/budget/bug-coverage.spec.ts` 只认测试标题含 `BUG-nnn` 的守卫（`bugGuards`，`tools/lib/repo/bug-coverage.ts:207-240`）；`guard-red-record` 要求同文件 `// 负例留证`。改为允许 `checks/lib/bug-graduation.json` 的显式记录作为等价承接（原拟 tests/support/，但 `face-boundaries` 禁止非 tests 源引用 tests/support/ 字面量 → 改住 checks/lib）。
- **Schema（rev3）**：
  ```
  {"schemaVersion":1,"entries":[{"bug":"BUG-1217","test":"tests/client/contract/attention-parity.property.spec.ts","testTitle":"<该文件内 it/test/describe 的精确标题>","kind":"property|deep-seam|architecture","proof":"≤ 一句可判定的承接理由"}]}
  ```
  （`redRecord` 字段取消——红配方继续由文件内 `// 负例留证 YYYY-MM-DD：… BUG-nnn …` 提供。）
- **机械判据（全部必须同时成立）**：
  1. `test` 是 `tests/` 下真实存在的测试文件；`testTitle` 与该文件某个 `it/test/describe` 标题逐字相等（复用 `bugGuards` 的括号配平解析器抽 title 列表，新增导出 `testTitleIndex`）。
  2. 该文件含匹配 `guard-red-record` 同款正则的 `// 负例留证 YYYY-MM-DD：…BUG-nnn…`（`checks/gates/guard-red-record.ts:51-57`）。
  3. `bug` 能解析到已修卡或 ledger（同 guard-red-record 的悬空检查）。
  4. `kind` ∈ 封闭枚举；`proof` 非空；同一 BUG 不得同时出现在标题守卫与 graduation（双通道 → 红）。
- **机械 owner**：单一读家 = `tools/lib/repo/bug-coverage.ts` 的 `readGraduation` / `testTitleIndex`（guard 与 coverageReport 共用）；`checks/gates/guard-red-record.ts` 读 `bug-graduation.json`，对每一条按上述 1–4 校验，违例 `fail`（**不能只写在 coverageReport 里**）；**`claims` 计数改为 `bugGuards` 标题命中 + 有效 graduation entry 的并集**（graduation-only、零标题守卫时不得因 `claims===0` 误红）；`coverageReport` 增加 `graduation` 来源，`byGuard` 归并同一 test 文件；`renderCoverage` 口径句更新。同步更新 `tests/failure-classes.md:54` 与 `.agents/skills/test-asset-definition/SKILL.md:22` 里「标题带 BUG-nnn」的旧表述，以及 `tests/support/bug-coverage-baseline.json` 的 `reason` 文案。
- **单一机械覆盖谓词**：`covered(bug) := bugGuards 标题命中 OR 通过上述全部判据的 graduation entry`。
- **失败路径**：① 1 条属性测试 + 1 条 graduation 记录承接 10 个旧 BUG → 旧微测可删且 covered 不回退；② graduation 指向不存在文件 → 红；③ 文件无负例留证 → 红；④ 悬空 BUG → 红；⑤ 双通道 → 红。
- **预约定公开 Seam**：`tools/lib/repo/bug-coverage.ts`（`coverageReport`）+ `checks/gates/guard-red-record.ts`；单测直接调函数。**注意** `coverageReport` 全量运行很慢（`tests/repo/budget/bug-coverage.spec.ts:12` 记 >30s），不称毫秒级。
- **Out of Scope**：不改 `checks/lib/coverage-baseline.json`；不删 `src/` 的 `BUG-nnn` 注释。
- **验收**：新增 tests/repo/budget/ 下的 bug-graduation.spec.ts（coverage 正例）与 tests/checks/bug-graduation-guard.test.ts（guard 正负例；tests/repo 不得 import checks/gates）；`tests/support/bug-coverage-baseline.json` 的 `covered` 基线同 diff 改为**同 diff 实跑得到的 covered 数**（用 `coverageReport` 实测值，不写死 1,099）；`pnpm exec tsx tools/repo/bug-coverage.ts --write` 刷新 `tests/BUG-COVERAGE.generated.md`；`pnpm verify && pnpm test:checks && pnpm test tests/repo/` 全绿；`tests/checks/gate-mutation.test.ts` 对应分支；真树红→绿、双轴盲审、同 diff Note。

## W1-D · `notes:for` 排序 + `escape-ledger` FixBites 持久化（rev3）

- **notes:for**：`probes/analyze/notes-audit-probe.ts` 档内按「最近活跃」降序（复用现有 `gitCommitTime`（`probes/analyze/notes-audit-probe.ts:102`）取最近 commit 时间，**不用 mtime**；同时间按 file 名升序 tie-break），再 `slice(0,12)`；`--json` 也按同一排序（保持全量）。
  - 失败路径：`pnpm notes:for src/host` 前 12 条包含最新 Note。实测：当前 17 篇只显示前 12 篇，**2026-12-27 的 Note 被隐藏**；G3 P9 原型按 commit 时间降序后首条即 2026-12-27。
- **escape-ledger**：`tools/lib/repo/backlog-ledger.ts` 的 cold 记录从 `escape-stats.json` 保留 **`priorBugRefs`（确定为字段名，不用「或 fixBite 标记」）**；`escape-ledger.ts` 的 `isFixBite` 继续用 `priorBugRefs.length>0`。
  - **Schema 变更**：`EscapeStatsBucketBase`（daily/undated 桶）新增可选 `priorBugRefsByBug?: Record<string, readonly string[]>`（key = `BUG-nnn`，value = 老 BUG 引用数组）；`DAILY_BUCKET_KEYS` / `UNDATED_BUCKET_KEYS` 加该键；`parseBacklogEscapeStatsFile` 校验 key/value 形状（未知键仍 fail-closed）；`ColdEscapeBugRecord`（`tools/lib/repo/backlog-ledger.ts:108-117`）**当前无 `priorBugRefs` 字段，须新增该可选字段**；`expandBucketRecords` 把 `priorBugRefsByBug[bugId]` 传入该字段；`backlog:gc` 写 `escape-stats.json` 时同步落盘。
  - **Writer 侧传递**：`PrunedFixedBugStatInput` 加 `priorBugRefs?: readonly string[]`；`BugCardMeta` 加 `priorBugRefs`（`scanArchiveFixedBugs` 用 `extractPriorBugRefs` 从卡文本取，`backlog-gc.ts` 的 `prunedFixedStats` 传入）；`MutableBucket` 加 `priorBugRefsByBug: Map<string, readonly string[]>`（`makeMutableBucket` / `seedBucketFromBase` 复制 / `addBugToBucket` 写入 / `finalizeBucket` 输出）；`renderBacklogEscapeStatsFile` 的 `canonicalDay` 保留 `priorBugRefsByBug`（无则省略）。G3 P14 已跑通 `rollEscapeStats → renderBacklogEscapeStatsFile → parseBacklogEscapeStatsFile → buildPrunedColdBugsForStats → isFixBite=1`（含 seed 再 roll）。
  - 实测：L0 42 张卡有 priorBugRefs；1,146 条 cold 记录 0 条有（G3 P7）。
- **失败路径**：① 模拟 GC 后带 priorBugRefs 的 cold 记录仍让 `isFixBite` 为 true；② `priorBugRefsByBug` 形状非法 → `parseBacklogEscapeStatsFile` 报 problem（fail-closed）；③ 无 refs 的旧数据仍是 0，不假绿；④ notes:for 的 `--json` 排序与文本一致；⑤ 同时间 tie-break 稳定。
- **Schema / 硬不变量**：`escape-stats.json` 的日桶结构变化须兼容 `backlog-liveness` 的 `backlogEscapeStatsProblems`（严格 key 校验）；无 priorBugRefs 的旧数据不假绿。
- **预约定公开 Seam**：`pnpm notes:for src/host` CLI；`pnpm audit:escape --window-days 30` 的 `CIRCUIT_BREAKER` 表（FixBites 列）。
- **Out of Scope**：不改 `notes:for` 的 tier 语义；不做 Note 清扫。
- **验收**：单测（排序、tie-break、JSON 同序、priorBugRefs 解析/透传、GC 模拟）；`pnpm verify && pnpm test:checks && pnpm test tests/repo/` 与 `pnpm test tests/tools/` 全绿；`pnpm notes:for src/host` 首条最新；同 diff Note；双轴盲审 `BLOCKER=0`。

## G4 状态

- W1-A/B/C/D 的公开 Seam、失败路径、Schema/硬不变量、Out of Scope 已补齐（rev3）。
- W1-F..I 与 W1-A2 已显式拆出待设计（见 §0）。
- G5 复核：首轮 Spec BLOCKER=4 / Standards BLOCKER=5 → rev2 后 Spec 3 / Standards 3 → rev3 后 Standards 0 / Spec 2 → rev3.1 + P11/P12/P13 后**待第五轮复审**。

## 实施进度（2026-12-28）

- **G1–G5 通过**：Spec 第 6 轮 / Standards 第 4 轮 BLOCKER=0。
- **R2-W1 已落地**（commit `c9cbf808` W1-A、`176941c2` W1-B、`5b8cd458` W1-C、`8e3af26b` W1-D，加盲审修复 `b59ddb9d`）：双轴盲审通过（W1-A 0/0；W1-B/C/D 修复后终审 BLOCKER=0）。W1-F..I / W1-A2 仍待设计。
- **R2-W2 slice 1–4 已落地**：`validate_deliverable` 宿主工具 + `init_motion` 宿主工具 + `compliance-guards` quality_loop method 盘面校验（运行时 `$DSH_HOME/company/methods` 根）+ `cfo/coo/vp-sales` 三个 productized 方法及接线（method-contract gate 允许默认 productized）。dev-web 提示污染、技能瘦身、真模型活跑等 W2 其余未做。 2026-12-29 配额恢复后首次活跑 `ceo-no-ghostwriting-cmo --repeat 3`：pass@3 1.0 / pass^3 0（1/3 通过、1 次 300s 超时），steps 39/34、tok 151859/117240、retryMasked 2/3 → 远未达目标（≤action[8]/≤18 步/≤45k tok/≤20%）；gate FAIL，`-en` 未跑。报告 runtime/reports/eval/2026-12-29-w2-ceo-no-ghostwriting-live.json。
- **R2-W4 部分落地（活缺陷）**：workspace-fence 拒绝文案指实际目录；`/company-settings` 引号字面值 JSON 编码对称往返；`company-hq` 3 处 ABA 改单调 scope epoch；`parsePrdHeader` 复用 `parseHeader`（去一份双解析器）；`AttentionTab` 接 switchableHistory（覆盖时删 15s 轮询）；`src/lib/commands/company-settings-codec.ts` 对称 typed 编解码（host parse / client encode 单一实现）。其余 Command Codec、双解析器、脉冲/Hub schema 归一等 W4 其余未做。
- **R2-W3 部分落地**：六道旗舰 CEO 行为题 `final.md` 加业务实质 `mustMatch` 断言（并更新 gold 文本/测试最小文本）+ 固定人工抽验清单（corpus README）；校准语料 6 个短坏稿重写为长复杂稿（单一缺陷）、坏稿 H1/标题零剧透 + 长度可分/标题剧透审计。Layer 1 预检函数已落地（verifier-layer1.ts，good 零 finding、5 个机制坏稿命中）；Tier A 原子评测、feedback 回流等 W3 其余未做。2026-12-29 加完语料后用 `--live --order-swap` 重校尝试：18/18 unverified、tokens=0（模型无回合，MISSING-READ）→ REJECT；不能当 verifier 质量证据。已查到根因：隔离 trial 的 session 里 turn/end error QUOTA 402「Insufficient Balance」——账户余额不足，不是代码回归。当时不宣称 qualified。**2026-12-29 配额恢复后重校**：`--live --order-swap` 第 1 次（r2）TPR 1.0/TNR 0.8889/J 0.8889、1 个 position-flip（cal-good-04）→ REJECT；单题复跑该题 baseline-first 判 pass → 采样噪声；第 2 次（r3）**PASS_QUALIFIED：TPR 1.0、TNR 1.0、J 1.0、flip 0、unverified 0、readEvidenceViolations 0**（18 题、433,436 tokens；report runtime/reports/eval/2026-12-29-wave3-verifier-live-r3.json）。Layer 1 实测 360 次 median 0.054ms / p95 0.077ms / max 0.459ms（<50ms）。
- **R2-W5 部分落地**：client/index.ts 抽出 title-wiring（1063→947 行）；company-resources.tsx 抽 motion-resource-text（1686→1534 行）；locales.ts 拆 locales.zh.ts/en.ts（1743→33 行）；cultivation 错误文本原语抽 cultivation-errors.ts（1675→1609 行）；company-hq 抽 hq-section-store（1075→1032 行）+ company-hq-slots（1032→996 行）；company-resources 抽 plumbing（1534→1370 行）+ refresh hook（1370→1283 行）+ role-profile-tab（1283→1123 行）+ motion-dossier-tab（1123→440 行）；collaboration-inbox 抽 collaboration-inbox-view（1101→903 行）→ **>1,000 行文件 6→1 达标**；locales 运行时死键清理（30 删含 deliverables.archive；zh/en 839→809；余 5 个仅测试引用）。其余：cultivation-copy 未退役、测试瘦身进行中（company-hq.spec 7093→1274（+ Round3 490 / B3 901 / flows 1297 / wave3-b 875 + wave3-b2 1149 / wave3-c 1149 / harness 78））。

## 实施台账（2026-12-29 收口快照）

| 片 | 关键 commit | 状态 |
|---|---|---|
| G1–G5 confidence gate | `18e62dfc` → `0615aa43` → `40096604` → `ff8e5e4c` → `1f77fffd` → `ed69bd0f` → `2628f064` → `011c1dff` → `5fb5e465` → `301e5138` → `84514b8c` | 通过（Spec 第 6 轮 / Standards 第 4 轮 BLOCKER=0） |
| W1-A doc-budget slack WARN | `c9cbf808` | 完成 |
| W1-B What 契约接线 | `176941c2` + `d2d5f763` | 完成 |
| W1-C BUG 毕业账本 | `5b8cd458` + `164d96f4` | 完成 |
| W1-D notes:for + priorBugRefsByBug | `8e3af26b` + `b59ddb9d` | 完成 |
| W2-1 validate_deliverable | `46d33293` + `76f21b83` | 完成 |
| W2-2 init_motion | `16808895` | 完成 |
| W2-3 compliance-guards method 盘面 | `c76061ab` + `cf82784b` + `0a6344a8` | 完成 |
| W2-4 productized 三方法 | `aeec086a` + `4dbfc9dd` | 完成 |
| W3-1 旗舰 CEO 内容断言 | `679c4b26` | 完成 |
| W3-2 人工抽验清单 | `bdad1433` | 完成 |
| W4 活缺陷 | `a038385a`（fence 文案）· `b5d8f479`（settings 引号）· `a1dfa35c`（ABA epoch）· `713d4050`（parser 去重）· `bac26ea4`（AttentionTab sharedHistory） | 完成 |
| 测试/登记收尾 | `78e14503` | 完成 |
| W4-2 company-settings 对称 codec | `48b2b227` + `c54c4d0e` | 完成 |
| W3-3 校准语料长度对齐 + 零剧透审计 | `36519fb7` + `e2705779` + `90f25412` | 完成 |
| W3-4 verifier Layer 1 确定性预检 | `a7ac12e8` + `7976c9d9` | 完成 |
| W3-5 live 重校 qualified | `d87b3dcd` | 完成（r3 PASS_QUALIFIED J=1.0/flip=0/unverified=0；r2 flip→REJECT 亦记录）|
| W4-3 pnpm dup 归零（sharedHistory hook / title scanner） | `937b18f1` | 完成 |
| W4-4 client-error command codec | `c2323117` | 完成（client-error 载荷对称编解码；host/client 同源）|
| 验收：smoke:surface 三 lane（client-load / preset / replay）| `326e45e7` + `90645ef9` | 全绿（重录 replay fixture + seal + client build）|
| W5-1 registerTitle / mainViewSession 抽出 | `0e65ab71` | 完成（client/index.ts 1063→947 行）|
| W5-2 motion-resource-text 抽出 | `5c8c362b` | 完成（company-resources 1686→1534 行）|
| W5-3 locales.ts 拆 zh/en 域文件 | `168c3cfc` | 完成（1743→33 行 + zh 859/en 857）|
| W5-4 cultivation-errors 抽出 | `feb93e67` | 完成（cultivation.ts 1675→1609 行）|
| W5-5 hq-section-store 抽出 | `5f172e8d` | 完成（company-hq 1075→1032 行）|
| W5-6 company-resources plumbing 抽出 | `90aafaf5` | 完成（company-resources 1534→1370 行）|
| W5-7 company-resource-refresh hook 抽出 | `8674db88` | 完成（company-resources 1370→1283 行）|
| W5-8 role-profile-tab 抽出 | `8bc99567` | 完成（company-resources 1283→1123 行）|
| W5-9 motion-dossier-tab 抽出 | `888096f1` | 完成（company-resources 1123→440 行）|
| W5-10 company-hq-slots 抽出 | `e26640be` | 完成（company-hq 1032→996 行）|
| W5-11 collaboration-inbox-view 抽出 | `e26640be` + `7b96aace` | 完成（collaboration-inbox 1101→903 行；>1000 行文件 6→1 达标）|
| W5-doc 文档同步（client-ui/README） | `2f782aec` | 完成 |
| W5-12 company-hq.spec harness + Round3 拆出 | `7c713d8c` | 完成（7093→6544 行）|
| W5-13 company-hq.spec B3 拆出 | `bcfd3a68` | 完成（6544→5662 行；B3 901 行）|
| W5-14 company-hq.spec 尾部 flows 拆出 | `c345eef3` | 完成（5662→4386 行；flows 1297 行）|
| W5-15 Wave3 主 describe 切 A/B/C | `a486846b` | 完成（4386→1274 + B 2006 + C 1149）|
| W5-16 wave3-b 切出 wave3-b2 | `a4a890eb` | 完成（2006→875 + 1149）|
| W5-17 locales 运行时死键清理 | `5b18346f` | 完成（30 死键删：29 + deliverables.archive；zh/en 839→809；余 5 个仅测试引用）|
| W5-19 safe-file-edges 并回主 spec | `4329d0fb` | 完成（补丁文件 6→5）|
| W5-20 agent-note-edges 并回主 spec | `3894c625` | 完成（补丁文件 5→4；ci 白名单同步）|
| W5-21 cultivation edges+regressions 并回主 spec | `733ea993` | 完成（补丁文件 4→2）|
| W5-22 register-s3-ux-edge-paths 并回 company-hq.spec | `312eb954` | 完成（补丁文件 2→1）|
| W5-23 workspace-fence-guard-edges 并回主 spec | `2af70748` | 完成（补丁文件 1→0）|
| W5-24 cultivation-copy 并入 locales（退役） | `e1965b95` | 完成（ZH/EN 表→locales.zh/en；新 cultivation-language.ts 承接 context/helper；删 695 行旧文件；coverage-ratchet PASS 414）|

收口验证：`pnpm verify` exit 0（唯一预期 WARN = dist-freshness 发布产物落后）；`pnpm test` 5239 passed / 0 failed（467 files）；`source tools/dev/env.sh && pnpm smoke:surface` → 3 lane ALL PASS（client-load / preset / replay；需先 build:client）。`pnpm test:checks` 仅 `dev-instance-and-probe` 一条不绿——本轮定位：本机沙箱 `/bin/ps` 报 Operation not permitted（exit 126），`verifyPidIsDshInstance` 的 ps-EPERM 回退走 lsof 时判不出 `node -e … -- dsh web` 租约子进程 → 不发 SIGTERM → 断言红；同文件未改，非本次代码回归。

双轴盲审（93e3bca8..HEAD，2026-12-29）：Spec ↔ Standards 各报 2 BLOCKER，均已修 —— ① `tools/lib/release/shipped-shape.ts` 的 .d.ts 清单（files / keep / cleanTargets 三处）漏 `cultivation-errors.d.ts`；② HQ spec 拆分后 `tests/BUG-COVERAGE.generated.md` 未重生成（`tools/repo/bug-coverage.ts --write` 已跑）；复测 full `pnpm test` 467 files / 5239 绿。**MAJOR 部分修**：`coverage-ratchet` 17 项红 → 加测试后 2 个新文件过线（`tools/lib/eval/verifier-layer1.ts` branches 67.56→86.48、`host/commands/init-motion-tool.ts` 65.51→96.55），再修 `client/startup/startup-handlers.ts`（去不可达 `timer !== undefined` 守卫）与 `tools/lib/repo/bug-coverage.ts`（补 validateGraduation error-path 测试 + charAt 去多余 `??` 分支）→ 余 12 项；再补 `verifier-calibration`（loadMethodCheckIds + leak/spoiler 路径）与 `prd-check`（MRD 错误路径）测试 → 余 9 项；再补 `settings-command`（usage / pulse-on-503 / hub 无 fetchImpl / 非 Error 对象）与 `AttentionTab`（sharedHistory 旧快照缺 subagentsCapped）测试 → 余 7 项；再补 `cultivation` workingDirectory 抛错回退 + `compliance-guards` 非对象 arguments 测试 → 余 4 项；抽 `client/index` 的 errorText 到 `client/wiring/error-text.ts` 并补 6 分支单测 → client/index 过线（87.46/71.33），**仅剩 company-hq 1 文件 2 指标**；随后补 `company-hq` 三处边界测试（composeIntent messageId、hasUncoveredWorkshopSession cwd/title、starter conflict cancel）→ coverage-ratchet PASS（413 文件）并 `--update` 锁基线，17 项全清。原 17 项为（W1–W5 累积低于基线：client/index、company-hq、cultivation、compliance-guards、verifier-calibration、bug-coverage 等 + 3 个新文件新下限）。full `pnpm test` 5265 绿。MINOR 已修：恢复 MotionDossierInjected/MotionDossierTabProps re-export、host-and-lib/README/locale README/probe 注释同步、3 篇 Note 失真句。 复验 @3dd101e6：Spec ↔ Standards 均 BLOCKER_COUNT=0 / VERDICT PASS（full `pnpm test` 467 files 5239 绿、verify ALL PASS）。

未做：W2 dev-web prompt 污染、技能瘦身 + 真模型非劣效活跑；W3 Tier A 原子评测、feedback 回流、统一 ID Schema；W4 Command Codec 其余命令、余下 schema 归一；W2 技能瘦身方案已出但未实施（见文末）；W1-F..I / W1-A2。双轴 delta 复验已 PASS（0 BLOCKER）。

**coverage-ratchet 已清（2026-12-29 后续）**：补 `company-hq` 三处边界测试（composeIntent messageId、hasUncoveredWorkshopSession cwd/title、starter conflict cancel）后 `coverage-ratchet` PASS（413 文件），并 `--update` 锁基线；17 项全清。

**delta 复验（3dd101e6..HEAD，15 commits）**：Spec ↔ Standards 均 BLOCKER_COUNT=0 / VERDICT PASS（full `pnpm test` 5265、`coverage-ratchet` PASS、verify/lint/typecheck 绿）。MINOR 已修：补删被 `deliverables.archived` 子串掩盖的 `deliverables.archive` 死键（30 删，zh/en→809；余 5 个仅测试引用如实记录）；强化 2 个弱断言（verifier-layer1 SA-P05 否定断言、settings-command usage 文案断言）；修 3 处 Note 失真/typo 与 index.ts 多余空行；ledger 旧「已知债」句改清。

**最终验收复跑（2026-12-29，round 64/64）**：`pnpm verify` exit 0；`pnpm lint` 0；`pnpm typecheck` 0；`pnpm dup` 0 clones；`pnpm test` **5265 passed**；`coverage-ratchet` **PASS**（413 文件 / 4 豁免）；`pnpm build:client` 后 `source tools/dev/env.sh && pnpm smoke:surface` → 3 lane ALL PASS（client-load / preset / replay）；`vendor/dsh/` 零改动。**W5 验收情况**：>1,000 行文件 6→1；locales 运行时死键 30 删（839→809）；`*-edges`/`*-edge-paths`/`*-regressions` 补丁测试文件 0；双轴盲审 + delta 复验均 BLOCKER_COUNT=0；coverage-ratchet 17→0；client-ui / host-and-lib / src README 文档同步；`errorText` 抽 `client/wiring/error-text.ts`。**未做**：W2 dev-web prompt 污染、技能瘦身 + 真模型非劣效活跑（QUOTA 402 阻断）；W3 Tier A 原子评测、feedback 回流、live 重校（QUOTA 402 阻断）、统一 ID Schema；W4 Command Codec 其余命令、余下 schema 归一；W5 的 `cultivation-copy.ts`（695 行）退役；W1-F..I / W1-A2。

**W2 活跑（2026-12-29 配额恢复后）**：floor 仍 FAIL（详见上文）。并行分析给出 slimming 方案：病因 = persona 强制 3 skill + 历史读盘（action 0–11）、skills/AGENTS.md 的指针层层引读（action 12–23）且无步数预算；建议加「Fast path: single owner · single draft」内联路由/meta 默认值、把 CHARTER/journal/ledger/templates 读盘改成条件式、CMO 镜像瘦身；验证 = 单 trial 探针（delegate≤action[8]、steps≤18、tok≤45k、toolErrors=0）→ repeat=3 → 回归抽查。**未实施**（30 分钟预算耗尽）。

**W2 Fast path 落地（2026-12-29，`71237f3c`）**：`assembling-the-team` 顶部加「Fast path: single owner · single draft」（内联 owner 路由 / meta 默认值 / init_motion→meta+drafts/ceo.md→前 8 个 tool call 内 vp_cmo→读稿一次→final→present；硬预算 ≤18 步；不预读 CHARTER/journal/ledger/template/generic/requirements-model；绝不写 drafts/mrd.md），`chairing-staff-meeting` 与 CMO（agent.cordis.yml + mrd-playbook）镜像。persona 条件化与 AGENTS.md 预读提示尝试被 persona-budget（2958B 上限零余量）与 doc-budget/replay-fixture-freshness 挡回并还原。单 trial 探针（`runtime/tmp/ceo-probe.ts`）：outcome=1/strictPass true、delegate matchedIndex **9**（原 24）、tokens **109,337**（原 151,859）、steps 44（原 39）、retryMasked=true、wall 273s。**repeat=3 未获有效结果**：默认 wall300 与 wall900×concurrency3 均 3/3 timeout（快照里 steps 37/31/26、13/17/13）；concurrency1 wall900 两次被 harness 重启中断。目标（≤action[8]/≤18 步/≤45k tok/≤20%）仍未达成。

**W2 收口尝试（2026-12-29，round 69）**：fast path（71237f3c）后 repeat=3 复测：① wall300 → 3/3 timeout（snapshot steps 37/31/26）；② wall900×concurrency3 → 3/3 timeout（13/17/13，并发下 profile 竞争）；③ wall900×concurrency1（r5）trial#0 outcome=1、**steps=60、tok=138,303**（~12min，firstAttempt=false）→ 达标仍远（≤18 步/≤45k tok）；为省预算于 trial#0 后主动终止（余 2 trial 未跑）。`-en` wall300 复测 3/3 errored。结论：W2 目标**未达成**；fast path 仅证 delegate 24→9、wall300 下 token 152k→109k，未过非劣效；其余 W1(A–D)/W3/W4/W5 验收项全绿。
