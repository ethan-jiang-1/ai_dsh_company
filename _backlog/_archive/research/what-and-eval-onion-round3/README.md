---
status: 已定性
opened: 2026-12-29
---

# `06-what-and-eval-not-how` 三轮剥洋葱（HEAD `8092e5d6`）：拆解 Goodhart 激励机、关掉缺陷水龙头、提速与永久内化

> 问题：在一轮（W0A–W2）与二轮（R2-W1–W5，133 commits / 16.8h 至 HEAD `8092e5d6`）消化 `06-what-and-eval-not-how` 之后，剥开第三层洋葱：为什么二轮自己把 ~85% 提交耗在簿记/浅拆分/覆盖率补丁上、让活跃 Note（250→296）与测试（488→517 / HQ 7,093→7,347L）继续膨胀、交付 3 处半接线产物并引入 1 个真实只读越权漏洞，且产品 CEO 仍 60 步 / 138k tok / EN 0/3 超时？回答三件事：① 如何挖透并过置信度门再动手；② 如何让下一轮落地提速 3–5×；③ 如何把关键教训永久内化进仓内骨架与反馈回路。
> 结论：EXP-1 至 EXP-5 已验证 P0/P1/P2/P3a 为 A 级可开工方案，并抓出 `sdk-eval-driver.ts` 超时删 `trialRoot` 致盲前置（排入 Wave 0）；全部 4 波方案已获用户授权升格为活跃问题卡推进落地。
> 消费者：[Wave 0](../../settled_issues/2026-12-29-r3-wave0-host-tool-factory-and-eval-trace.md) · [Wave 1](../../settled_issues/2026-12-29-r3-wave1-anti-goodhart-governance-and-internalization.md) · [Wave 2](../../settled_issues/2026-12-29-r3-wave2-deep-seams-and-replace-dont-layer.md) · [Wave 3](../../settled_issues/2026-12-29-r3-wave3-layer1-runtime-guard-and-ceo-eval-loop.md)
> 产出的卡：[Wave 0](../../settled_issues/2026-12-29-r3-wave0-host-tool-factory-and-eval-trace.md) · [Wave 1](../../settled_issues/2026-12-29-r3-wave1-anti-goodhart-governance-and-internalization.md) · [Wave 2](../../settled_issues/2026-12-29-r3-wave2-deep-seams-and-replace-dont-layer.md) · [Wave 3](../../settled_issues/2026-12-29-r3-wave3-layer1-runtime-guard-and-ceo-eval-loop.md)
> 归档：2026-12-29

## 零重复基线

本轮建立在一轮与二轮已完成事实之上，**不重复推演或重做已落项**：

- 一轮（[`what-and-eval-not-how-harvest`](../what-and-eval-not-how-harvest/README.md)）：已落 `CODING_STANDARDS.md`、`GLOSSARY.md`、§P5 并行双轴盲审、W1 公共原语止血、删 4 死面板、W0B 模板校准。
- 二轮（[`what-and-eval-onion-round2`](../what-and-eval-onion-round2/README.md)）：已落 `doc-budget` `SLACK_FLOOR` 降 WARN、What 契约模板接线、`bug-graduation.json` 空壳、GC `priorBugRefsByBug`、`notes:for` 排序、2 个宿主新工具与 3 个 productized 方法、6 项 live 缺陷修复（ABA epoch / 引号往返 / `overrides` 误报 / `AttentionTab` 轮询 / parser 去重 / 2 个命令 codec）、6→1 >1,000L 文件拆出与 `cultivation-copy.ts` 退役。

## 第三层洋葱总判断（4 大深层根因）

1. **Goodhart 激励机器仍在运转**：现行 414 键逐文件覆盖率地板、Note 施工日记化、零余量字节棘轮（CEO persona 余量 **0 B**、VP-Eng **9 B**）与代理 KPI，系统性奖励簿记、碎片浅拆与叠层测试，系统性惩罚真深化与减法。
2. **4 个架构缺陷水龙头未收口**：Markdown-as-DB（444 条 AST 正则、`src/lib/` 与 `src/client/` **0** 处 Zod）、缺统一宿主工具与命令契约面、61-hook React 上帝壳无无头状态机（i18n `{param}` 实测 `0/713` 不匹配，属预防加固而非活缺陷）、疤痕微测替代公开 Seam 与属性不变量（86.3% 直引，仅 1 处 `mulberry32` 标杆）。
3. **产品自身把 `06` 做反了**：CEO/VP 仍被关进 ~50 KB T0 + 117 KB 技能的 Procedural-HOW 文书工厂，T0 与 Fast Path 互搏，新工具未闭环，评测测服从不测质量且 `Mb=1` 与手册互打（`motion-ledger.md`）。
4. **只抄了 Matt Pocock 的词，未装其操作系统**：端到端垂直穿透、真深模块、`Replace, don't layer`、亚 5 秒/10 秒级紧反馈与反官僚剪枝尚未落进本仓执行环。

## 即时高危发现（P0/P1 活漏洞）

只读审计抓到二轮 `init_motion` 引入的真实能力/沙箱逃逸，**且已穿过 58 门 + 5,269 测试 + 6 轮盲审**：

- [`tool-diet.ts`](../../../../packages/company-pack/src/host/delegation/tool-diet.ts) 的 `SUPPORT_DENY` 与 `NON_ENG_OPERATING_DENY` 均漏列 `init_motion` 与 `validate_deliverable`。
- [`init-motion-tool.ts`](../../../../packages/company-pack/src/host/commands/init-motion-tool.ts) 漏查 `sandboxPolicy`（read-only）、`targetWorkspaceWriteBlockReason`、`resolveCompanySessionRoot`、`ctx.workingDirectory.get` 与 `validateProductTypeLayers`。
- 后果：“真只读”的 `quality-loop-verifier` 与 `worker-researcher` 可直接调用 `init_motion` 创建交付物目录并写入 `meta.md` / `drafts/ceo.md`。

## 用户三大核心要求落点

1. **挖透有信心再动手**：全部现状数据与 **EXP-1 至 EXP-5 证伪原型** 均为 HEAD `8092e5d6` 一手复测（见 [实证证伪与原型结果](./2026-12-29-empirical-falsification-and-prototypes.md)）；P0 / P1（修正后）/ P2 / P3a 已达 **A 级原型已证**，仅 CEO/Skill 重写须等 Wave 0 修完 `sdk-eval-driver.ts` 超时日志留存后基于真 trace 落地（见 [路线与授权](./2026-12-29-turnaround-thesis-confidence-plan-and-frontier.md)）。
2. **思考清楚如何动手快**：见 [提速与永久内化](./2026-12-29-execution-velocity-and-internalization.md) 第一部分（V1–V6 六条提速架构：消灭提交级仪式税、先原型后盲审、三档反馈环、高杠杆垂直减法、10–20s Tier-A LLM 评测、Frontier 并行）。
3. **重要经验永久内化**：见 [提速与永久内化](./2026-12-29-execution-velocity-and-internalization.md) 第二部分（I1–I6 六处结构化常驻落点：机械契约族优先 > 审查准则 > 模板/技能 > 产品合同，拒绝只写归档散文）。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-29-round2-autopsy-and-goodhart-machine.md](2026-12-29-round2-autopsy-and-goodhart-machine.md) | 二轮受控实验前后对照、133 次提交墙钟账、两份反深化自供状、3 处半接线清单与 Goodhart 激励剖析 | 2026-12-29 |
| [2026-12-29-bug-faucets-and-product-agent-inversion.md](2026-12-29-bug-faucets-and-product-agent-inversion.md) | 全历史 1,204 张缺陷纵向解剖、HEAD AST 实测 4 大缺陷水龙头与产品智能体 `06` 倒置取证 | 2026-12-29 |
| [2026-12-29-execution-velocity-and-internalization.md](2026-12-29-execution-velocity-and-internalization.md) | 六条实证提速架构（V1–V6）与六处永久内化落点矩阵（I1–I6） | 2026-12-29 |
| [2026-12-29-turnaround-thesis-confidence-plan-and-frontier.md](2026-12-29-turnaround-thesis-confidence-plan-and-frontier.md) | 三轮零重复总对照、P0–P4 改观支柱（原型定级）、EXP-1..5 汇总与分波授权路线 | 2026-12-29 |
| [2026-12-29-empirical-falsification-and-prototypes.md](2026-12-29-empirical-falsification-and-prototypes.md) | EXP-1 至 EXP-5 实证证伪与独立 worktree 原型结果、7 条被修正假设与 3 个隐性缺陷 | 2026-12-29 |

## 证据边界与红线

- **基线**：HEAD `8092e5d6`（2026-12-29）；本轮建立研究工作区，**零改动**生产代码、门禁、`docs/`、`notes/`、`_backlog/issues/` 与 `vendor/dsh/`；不代表任何方案已实施或获批。
- **证据分级**：一手复测的仓库统计、AST 计数、git 历史、源码行号、实跑评测 JSON 与 EXP-1 至 EXP-5 独立 worktree 原型（已清理移除）为 **A 级**；尚未拿到超时时间线的 CEO/Skill 瘦身收益预测仍为待 trace 锁定的实施项。
- **硬红线**：严格遵守 [`docs/policy.md`](../../../../docs/policy.md) §P0（`vendor/dsh/` 零字节只读）与全部 7 份活跃 `notes/rejected/` 护栏（不建中心 Note `INDEX.md`、不机械删 `src/` `BUG-NNN` 注释、不往 `pre-push` 塞 diff-mutation、不靠同模型辩论替代实证、不增第 59 门、不引 Redis/账号权限/运行时自改技能/`worker-workflow`）。
