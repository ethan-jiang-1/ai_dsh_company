---
status: 已定性
opened: 2026-12-29
---

# `06-what-and-eval-not-how` 四轮剥洋葱（HEAD `0de452e0`）：补齐真执行缝、紧反馈环、深模块门与三层 Eval

> 问题：在一轮（W0A–W2）、二轮（R2-W1–W5）与三轮（R3 Wave 0–3，至 HEAD `0de452e0`）消化 `06-what-and-eval-not-how` 之后，剥开第四层洋葱：为什么全历史已累计 **1,204 张已修缺陷**（且 R1–R3 期内仍有 **23 次未建卡 `fix(...)` 逃逸**）、`tests/`（153.3k LOC）对 `src/`（72.5k LOC）仍保持 **99.3% 深引内部实现**、治理代码（83.0k LOC）超过产品源码、`quality_loop_verify` Layer-1 预检在生产路径仍 **必 fail-open**、且产品 CEO/CMO 实时评测仍停在 **`pass^3 = 0.0000` / EN `0/3`**？回答：如何用 A 级实证方案从**硬功夫、流程、下笔改代码思路、智能体质量思路**四个维度根本改观本仓，并准备好可升格为 Issue + `/goal` 的 Behavioral What 契约。
> 消费者：[R4-W0](../../issues/2026-12-29-r4-wave0-enforcing-host-tools-layer1-and-eval-isolation.md) · [R4-W1](../../issues/2026-12-29-r4-wave1-tight-loop-telemetry-doc-relief-and-what-gate.md) · [R4-W2](../../issues/2026-12-29-r4-wave2-deep-module-boundaries-cultivation-codec-zod-and-seams.md) · [R4-W3](../../issues/2026-12-29-r4-wave3-close-motion-prompt-coherence-and-3layer-eval.md)
> 产出的卡：[R4-W0](../../issues/2026-12-29-r4-wave0-enforcing-host-tools-layer1-and-eval-isolation.md) · [R4-W1](../../issues/2026-12-29-r4-wave1-tight-loop-telemetry-doc-relief-and-what-gate.md) · [R4-W2](../../issues/2026-12-29-r4-wave2-deep-module-boundaries-cultivation-codec-zod-and-seams.md) · [R4-W3](../../issues/2026-12-29-r4-wave3-close-motion-prompt-coherence-and-3layer-eval.md)（用户已拍板蓝图第四节全部 5 题并启动 `/goal` 逐波落地）
> 结论：6 项实证证伪实验（`EXP-R4-1..6`）已将 R4-W0..W3 核心机制验证为 **A 级**（且纠正了 4 项初始假设）；核心病灶是 R1–R3 多停在“造了抽象壳/改了半截/写了提示词补丁”，未把 **What & Seam 护栏真正接通到执行面**（`defineCompanyHostTool` 仅包 2/6 工具且不拦 `execute()`、`quality_loop_verify` 提示词格式与预检错位、`validate_deliverable` 错档封杀 CMO 诱发 Playwright 逃逸、`mirror.spec.ts` 体制化固化 99.3% 深引、`run-gates.ts` 与 `notes:drift` 拖慢反馈环、评测混入真实外网 `web_search` 与递归子代理）；按 R4-W0 → R4-W1 → R4-W2 → R4-W3 四波推进，零改动 `vendor/dsh/`、零新增第 58 门、严守全部 7 份 `notes/rejected/` 护栏。

## 一、三轮已完成基线（本轮零重复）

- **一轮**（[`what-and-eval-not-how-harvest`](../../_archive/research/what-and-eval-not-how-harvest/README.md)）：`CODING_STANDARDS.md`、`GLOSSARY.md`、§P5 并行双轴盲审、删 4 只死面板、W0B 校准模板对齐。
- **二轮**（[`what-and-eval-onion-round2`](../../_archive/research/what-and-eval-onion-round2/README.md)）：`doc-budget` `SLACK_FLOOR` 降 WARN、`What 契约` 模板接线、6 项 live 缺陷修复、`cultivation-copy.ts` 退役、2 个宿主新工具与 3 个 `productized` 技能初稿。
- **三轮**（[`what-and-eval-onion-round3`](../../_archive/research/what-and-eval-onion-round3/README.md)，至 `0de452e0`）：`HOST_TOOL_TIERS` 单源分档、v2 域加权覆盖率基线（46 域 + 13 安全单钉）、`link-debt` 折入 `md-links`（58→57 门）、手册头去易变 sha256、28 篇 R2 施工日志封存、核心 JSON 接 Zod、`deliverables-command-codec` 接线、`quality-loop-precheck.ts` 抽离、`motion-ledger.md` 契约统一、`failure-trace.ts` 超时留证、Tier-A 脚手架。

## 二、第四层洋葱：五个最深层的未闭环病根

1. **硬功夫缺位（半接线抽象与未闭环防线）**：`defineCompanyHostTool` 仅包 2/6 全局工具，且在 `1752607e` 删掉死参数 `mutating` 后不再包裹 `execute()`；`request_signoff` 仍缺 `sandboxPolicy` 只读检查，`cultivation_propose` 兜底写分支仍绕过 `sandboxPolicy`；`encodeCheckCommand` 与 `StrictCompanyT` 零生产调用；`/cultivation`（1,609L / 48 BUG / 19 波次）12 个子命令仍零 codec；`packages/company-pack/src/` 内 **49/59 处 `JSON.parse` 裸解析**、AST 正则反增 **`444 → 470`**。
2. **测试与模块边界倒挂（体制化奖励耦合实现）**：**99.3%（294/296）** 接触源码的测试直引深层内部文件，而 `tests/repo/structure/mirror.spec.ts` 强锁 1:1 目录镜像；`src-layering.ts` 对 `src/host/`（247 跨子域边 / 10 双向耦对）和 `src/lib/`（64 跨子域边 / 1 双向耦对）零域边界与零环检查（实测三层当前均 **0 环**，可零成本立刻锁死）；`bug-graduation.json` 仅 **19/1,204（1.58%）**；R3 Wave 2 HQ 拆出后总代码反增 **+366L**（共 72+ hooks），还为过覆盖率补了一条 188L 内部 hook `<Probe>`。
3. **元治理自噬与反馈环失速**：25.1%（303/1,204）历史缺陷是自建门禁/工具/发布设施自身制造；**28/57（49.1%）门禁管簿记卫生**，占 `pnpm verify` 约 **48.5%** 耗时；`doc-budget` 仍有 **26/52 文档 ≤100B 余量**（`docs/testing.md` 余 0B，且 23.0% 字节被 `notes-supersession` 强制塞入的 Note 链接占据）；活跃 `notes/implemented/` 从 250 反涨至 **272**（**72.1% 漂移**）；`escape-ledger.ts` 把 **58/58** 热 UI 缺陷误判成 Class 12 并清空 **95.2%** 历史 FixBites；`notes:drift` 慢达 **35.2s（冷态 2m39s）**，而单门 `--only doc-budget` 仅因预载全部 57 门就耗时 **1.5s–2.7s（冷态 9.4s）**。
4. **指令文档自相矛盾与 `What 契约` 空转**：核心治理/指令散文达 **215.5 KB**（大于本机全部 28 个 Matt 全局技能总和 131.6 KB），存在 5 处直接规则矛盾（含 `CODING_STANDARDS.md` 实现态加载冲突、原型留删冲突、3 处旧 `productized` 路由缺失与 `What 契约` 零门禁检查）及 83 处粉红大象禁令；`.agents/skills/` 中 `company-ui-change-definition` 仍保留裸行数/文件数代理 KPI，与 R3 禁令相悖。
5. **产品智能体与 Eval 违背 `06/what-to-evaluate-ai.md`**：`quality_loop_verify` Layer-1 预检要求 `artifact:`，而 `quality-loop/SKILL.md` 教 `Artifact path:`，**导致生产路径必 fail-open**；`validate_deliverable` 锁 `eng-and-ceo` 逼迫 CMO 在英文超时试跑里触发 `mcp__playwright-mcp__browser_run_code_unsafe` 并拉起真 Chromium；缺 `close_motion` 使预置齐全的 CEO 收口仍需 **37 次工具调用**；`tier-a-eval.ts` 未按 LLM Seam 在 Lead `turn/end` 截断，反等递归子代理与真实外网 `web_search`（HTTP 500 + 60s 超时）；非超时失败零 trace；校准集 5/9 坏稿属 Layer-1 机械缺陷且审计器未接入预检，另 4/9 为自曝式卡通稿；`cases.json` 0/24 来自真实用户反馈。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-29-bug-corpus-1204-and-r3-escapes.md](./2026-12-29-bug-corpus-1204-and-r3-escapes.md) | 全量 1,257 ID 对账、1,204 张缺陷根因分桶、Top 15 复发模块、23 次 R1–R3 未建卡逃逸、4 项遥测缺陷与水龙头开关清单 | 2026-12-29 |
| [2026-12-29-code-seams-and-test-inversion.md](./2026-12-29-code-seams-and-test-inversion.md) | 源码/测试/治理 LOC 倒挂、99.3% 深引测试与 `mirror.spec.ts`、`src-layering` 7 盲区、宿主工具/Zod/codec/HQ/正则现状与 R3 半接线审计 | 2026-12-29 |
| [2026-12-29-governance-tax-and-tight-loop-audit.md](./2026-12-29-governance-tax-and-tight-loop-audit.md) | 57 门全量四桶分类与耗时、215.5 KB 指令税与 5 处矛盾、`doc-budget` 窒息与 Note 死循环、`What 契约` 空转及 `pre-push` 节奏审计 | 2026-12-29 |
| [2026-12-29-product-agents-and-3layer-eval-redesign.md](./2026-12-29-product-agents-and-3layer-eval-redesign.md) | 11 preset / 424 KB 字节全景、4 大评测谜题逐帧 trace、Layer-1 五处 fail-open、提示词内战、`cases.json` 与校准集失真及三层重设计 | 2026-12-29 |
| [2026-12-29-empirical-falsification-and-prototypes.md](./2026-12-29-empirical-falsification-and-prototypes.md) | `EXP-R4-1..6` 实证命令、耗时对比、红→绿反证、4 项被修正初始假设与 A/B/C 置信度表 | 2026-12-29 |
| [2026-12-29-round4-turnaround-blueprint-and-goal-plan.md](./2026-12-29-round4-turnaround-blueprint-and-goal-plan.md) | R1–R4 零重复总表、Matt OS 映射、R4-W0..W3 Behavioral What 契约、8 项北极星指标、5 题 Frontier 决策与 `/goal` Objective 蓝本 | 2026-12-29 |

## 证据边界与红线

- **审计基线**：HEAD `0de452e020e676d925bb615ac761ee93b9722b57`（2026-12-29）；本轮仅写入本调研目录与索引行，**零改动**生产代码、门禁、`docs/`、`notes/`、`_backlog/issues/` 与 `vendor/dsh/`。
- **临时原型已清净**：`EXP-R4-1..2` 使用的独立 worktree 已执行 `git worktree remove --force` 并清理全部临时脚本，主工作树干净。
- **硬红线**：严格遵守 [`docs/policy.md`](../../../docs/policy.md) §P0（`vendor/dsh/` 零字节只读）与全部 7 份活跃 `notes/rejected/` 护栏（不建中心 Note 索引、不机械删 `src/` `BUG-NNN` 注释、不往 `pre-push` 塞 diff-mutation、不靠同模型辩论替代实证、不新增第 58 门、不引 Redis/账号权限层/运行时自改技能/`worker-workflow`）。
