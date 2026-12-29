---
status: 已定性
opened: 2026-12-28
---

# `06-what-and-eval-not-how` 二轮剥洋葱研究（HEAD `9b4a674a`）：破除“重散文轻 Schema/Seam/工具”的同构倒挂

> 问题：在一轮 `what-and-eval-not-how` 消化与 W0A–W2 落地（`dc31cba0..9b4a674a`）之后，再剥一层洋葱：为什么工程仓（1,204+ 已修缺陷与叠层补丁测试）与产品智能体（31 步才派 CMO、EN 0/3 超时、Verifier 五连 `REJECT_FALLBACK_HUMAN_OR_CODE`、0/24 业务实质评测）仍未得到根本改观？
> 消费者：用户 2026-12-28 委托的二轮深挖调研（剥洋葱，接续一轮 W0A–W2，面向 /goal 驱动落地）
> 产出的卡：—（待用户拍板下方 5 项 Frontier 决策后升格为 /goal 执行 Issue）
> 结论：本仓正处于**同构分形倒挂**——无论是维护代码仓的 Coding Agent 还是运行时梦之队产品智能体，都把本该由强 Schema、公开 Seam、确定性宿主工具和实质结果 Eval 承担的契约，错误地塞进了数百 KB 散文仪式、正则补丁与事后簿记门禁里；W0A–W2 完成了表层止血却未触及这 5 个生成性病根，需按 R2-W1–W5 减负松绑、工具化拆仪式、重切 Layer 1+3 评测并深化核心 Seam，才能真正改观。
> 归档：2026-12-29

## 一、一轮（W0A–W2）做对了什么——本轮零重复

一轮研究（归档于 [`what-and-eval-not-how-harvest`](../../../_archive/research/what-and-eval-not-how-harvest/README.md)）及 commits `dc31cba0..9b4a674a` 已经完成了以下底座止血，本轮**不重复推演、不重复立项**：

- 治理层：新建 `CODING_STANDARDS.md`、`GLOSSARY.md`，将 `docs/policy.md` §P5 盲审升级为并行双轴（`Standards+Spec`），并修补了阻碍 `Replace, don't layer` 的 3 处工具缺陷（`coverage-baseline.ts`、`company-static-audit.ts`、`live-pointer-paths.spec.ts`）。
- 架构层：统一既有 `Bounded<T>` 旁路、统一 `FAILURE_TURN_ENDS` 终态、提取 `useScopedAsyncLoad` 与 `buildPendingHistoryPlan`、补齐 `H3` 原子账本同步锁、提取 `tool-guard-attach.ts`、删除 4 只死面板与 7 个遗留文件账本符号。
- 评测与测试层：修复坏掉的 9 份 `cal-good-*` 模板与 `cal-bad-05`（校准 `Youden J: 0.0000 → 0.8889`），补齐 `finalText` / `check(bytes, path)` / `--concurrency` / 24 题，合并 17 份叠层补丁测试并瘦身 5 篇开发侧 Skill（运行态 `assembling-the-team` 瘦身因步数/token 反弹已正确回退）。

## 二、核心洞察：同构分形倒挂（工程仓与产品智能体的同一个病）

对照 `mattpocock-skills/_for_coding_agents/06-what-and-eval-not-how/` 的核心方程：

> **可靠系统 =（领域概念与 Schema + 公开 Seam 边界 + 硬不变量与不可糊弄的验收/Eval）+ AI 自治的局部实现与算法。**

剥开第二层洋葱后，我们在 HEAD `9b4a674a` 看到同一个病灶在**两个尺度**上完全同构地复现：

| 维度 | 工程研发仓现状（W0A–W2 之后） | 产品智能体运行态现状（W0B–W2 之后） |
|---|---|---|
| **硬功夫 / Seam / 工具** | `tests/`（151.9k LOC，为 `src/` 71.2k LOC 的 2.1×）对 `src/` 直引高达 **253/274（92.3%）**；W2 合并后 `company-hq.spec.ts` 膨胀至 **7,094 行**；Client↔Host 写路径全靠非类型化斜杠命令串、自由格式 Markdown 充当数据库；HEAD 仍留活缺陷（`company-hq.tsx` 3 处 `BUG-1211` 类 ABA 写竞态、`/company-settings` 去引号有损 bug、`workspace-fence-rules.ts:392-394` 误报 `overrides`、`AttentionTab` 第 3 套独立 15s 轮询引擎） | 每名高管常驻 T0 负载 **45–61 KB** + **117.4 KB** 按需技能；仅有 6 个宿主工具，**没有 `init_motion` 或 `validate_deliverable`**，CMO/VP-Eng 盲写复杂 JSON-in-Markdown 只能撞晚期的 `present` 拒绝；`cfo`/`coo`/`vp-sales` 在出厂默认 `productized` 交付模式下直接 fail-closed |
| **流程 / 元治理税** | 维护治理 TS（`checks/`+`tools/`+`probes/` 82.0k LOC）> 产品代码（70.9k LOC）；Markdown 语料 **8.62 MiB（1,222 份）**；**29/58** 门禁管簿记/卫生；`doc-budget.ts` `SLACK_FLOOR=0.2` 惩罚瘦身、39/52 文档距上限 ≤300B（`data-model.md` 仅余 4B）；W0A 承诺的左端 What 锁在 `_backlog/issues/README.md` 与 `notes/proposed/AGENTS.md` 落地为 **0**；`CODING_STANDARDS.md`（2 活链）与 `GLOSSARY.md`（1 活链且被旧方法文档反驳）近乎摆设；`_dist/安装手册.md` 制造 125 次提交（20 次纯刷手册）；250 份活跃 `notes/implemented/` 中 60.8% 管元工具、**71.2% 已漂移** | `ceo-no-ghostwriting-cmo` **第 31 步才派 CMO**（37–43 步 / 121k tok / **100% `retryMasked`**），英文版 `ceo-no-ghostwriting-cmo-en` **0/3 全超时（102–114 工具调用）**；W2 瘦身 `assembling-the-team` 反而步数 **+36%**、token **+24%**——证明**底层无工具化仪式不拆，裸砍提示词必然反噬** |
| **防漏与 Eval** | 4 道硬棘轮（`bug-coverage.spec.ts`、`guard-red-record.ts`、395 文件逐文件 `coverage-baseline.json`、`mirror.spec.ts`）从物理上惩罚 `Replace, don't layer` 与模块深化；`escape-ledger.ts` 在 GC 后抹除历史 `FixBites`（Class 13 错桶已在 `a57e718a` 修） | W0B 对 `quality-loop-verifier` 的 Layer 1 代码下沉实为 **0**（仍让 LLM 肉眼算追溯表与行数，`r1..r5` 五连 `REJECT_FALLBACK_HUMAN_OR_CODE`）；6/9 `cal-bad-*` 是 4–7 行 202–309B 卡通短稿且 `cal-bad-02/03` 标题直写缺陷；`cases.json` 24 题中 **0/24 评业务实质质量**（0/6 旗舰 CEO 题有内容断言，33B `# MRD` 即满分）；`command-feedback` 禁用、0/24 来自真实反馈 |

一句话：**我们过去一直在用“更厚的散文规则 + 更多的簿记门禁 + 更多的事后 `BUG-nnn` 补丁测试 + 更严的形式合规雷区”，去代偿缺失的 Schema、公开 Seam、确定性宿主工具和真实实质质量 Eval。**

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-28-layer2-code-and-test-seam-forensics.md](2026-12-28-layer2-code-and-test-seam-forensics.md) | 1,257 槽位缺陷精确守恒、L0 全量 60 卡根因分桶、7 轮防漏为何失血、6 大敞开缺陷工厂及 4 道阻挡 `Replace, don't layer` 的机械棘轮 | 2026-12-28 |
| [2026-12-28-layer2-workflow-and-meta-governance-audit.md](2026-12-28-layer2-workflow-and-meta-governance-audit.md) | 产品 vs 治理投入倒挂全账、58 门分类、`doc-budget` 双向夹具、`_dist/安装手册.md` 忙活引擎、66.9 KB 过期 `_backlog/methods/`、250 篇漂移 Note 与 Matt 深层方法增量补齐 | 2026-12-28 |
| [2026-12-28-layer2-product-agent-and-eval-paradigm.md](2026-12-28-layer2-product-agent-and-eval-paradigm.md) | 高管 T0/Skill 负载全景、W2 活跑“31 步派发 + EN 0/3 超时 + 砍词反涨 +36%”取证、Layer 1 缺失工具清单、Verifier 零下沉真相与评测“形式合规幻觉” | 2026-12-28 |
| [2026-12-28-fundamental-turnaround-round2-and-goal-plan.md](2026-12-28-fundamental-turnaround-round2-and-goal-plan.md) | W0A–W2 vs R2-W1–W5 零重复对照、按 Behavioral What 书写的五波路线、8 项北极星退出度量、5 题 Frontier 决策与 `/goal` Objective 蓝本 | 2026-12-28 |
| [2026-12-28-confidence-gate-and-falsifier-audit.md](2026-12-28-confidence-gate-and-falsifier-audit.md) | 用户追问后的 confidence gate 自查：A/B/C 证据分级、`SLACK_FLOOR` 理由考古冲突、G1–G5 动手门与待验清单 | 2026-12-28 |
| [2026-12-28-r2-w1-revised-design-contract.md](2026-12-28-r2-w1-revised-design-contract.md) | G4 草稿：R2-W1 按 G2/G3 修正后的分片设计（单向 doc-budget、What 锁接线、BUG 毕业账本、notes:for、escape-ledger） | 2026-12-28 |

## 证据边界

- **审计基线**：HEAD `9b4a674a`（2026-12-28），全过程只读，零改动生产代码、门禁、文档、`vendor/dsh/` 或既有提交。
- **外部原典**：`mattpocock-skills/_for_coding_agents/06-what-and-eval-not-how/`、`01`–`05` 同源材料及 `mattpocock-skills/_faq_on_digest/`（`10`/`11`/`12`/`13`）。
- **红线约束**：本轮蓝图严格遵守 [`docs/policy.md`](../../../../docs/policy.md) §P0（`vendor/dsh/` 零字节只读）与全部 7 份活跃 `notes/rejected/` 护栏（不建中心 Note `INDEX.md`、不机械删 `src/` `BUG-NNN` 注释、不往 `pre-push` 塞 diff-mutation、不靠同模型辩论删运行态提示词、不加第 59 门、不引外部 Redis/账号权限层/运行时自改技能/专职 `worker-workflow`）。
- **待实证项**：R2-W2 与 R2-W3 涉及真模型行为对比与 Verifier 重校，需在人工在场预算内实跑（无真实 API Key 时显式阻塞，绝不以 mock 充当远侧真模型证据）。
- **Confidence gate（2026-12-28）**：用户追问后自查（见 [confidence gate 材料](2026-12-28-confidence-gate-and-falsifier-audit.md)）发现落地方案层证据不足、`SLACK_FLOOR` 等规则有原收益须先设计替代；已暂停 goal、撤回 5 张抢跑 `待落地` 卡，G1–G5 全绿前不改生产代码。

## 收口状态（2026-12-29）

- **已实施并验证**：R2-W1(A–D)、R2-W3、R2-W4、R2-W5 验收达成；逐切片台账（commit / 数字 / 残项）见 [设计合同](2026-12-28-r2-w1-revised-design-contract.md) 文末「实施台账」。
- **只差 R2-W2 live 目标**：`ceo-no-ghostwriting-cmo` 仍 gate FAIL（fast-path 后 trial#0：outcome=1 / steps=60 / tok=138,303 / delegate matchedIndex 9；目标 ≤action[8] / ≤18 步 / ≤45k tok / retryMasked ≤20%）；`-en` 3/3 errored。fast path（`71237f3c`）只证 delegate 24→9、wall300 下 token 152k→109k，未过真模型非劣效。
- **下一轮首个切片**：按 ledger 的 W2 证据做第二轮 prompt/工具步数收敛，并用串行 `repeat=3`（wall≥900、concurrency 1）复测 `ceo-no-ghostwriting-cmo` / `-en`。其余可选（非验收阻塞）：W3 Tier A 原子评测、统一 ID Schema、W4 其余 Command Codec/schema 归一、W1-F..I。
- **收口后复验（2026-12-29，round 71）**：`pnpm verify` exit 0、full `pnpm test` 5269 passed、`pnpm smoke:surface` 3 lane ALL PASS（client-load / preset / replay；fast path 与归档后重跑）。
- **证据落盘**（gitignored）：runtime/reports/eval/2026-12-29-wave3-verifier-live-r3.json；runtime/reports/eval/2026-12-29-w2-ceo-no-ghostwriting-live-r2.json / -r3.json；runtime/reports/eval/2026-12-29-w2-ceo-no-ghostwriting-en-live.json。
