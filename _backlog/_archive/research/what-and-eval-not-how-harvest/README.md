---
status: 已定性
opened: 2026-12-28
---

# `06-what-and-eval-not-how` 消化与根本改观研究：从重 HOW 官僚转向深 Seam 与真 Eval

> 问题：消化 `mattpocock-skills/_for_coding_agents/06-what-and-eval-not-how/` 与全局 Matt Pocock 全套 Skills，诊断为什么本仓已有 58 门 + 470 Spec 仍漏出 1,204 张缺陷且唯一 LLM Judge 活跑 `Youden J = 0.0000`，并给出减法优先的根本改观蓝图
> 消费者：[W0A（已结）](../../settled_issues/2026-12-28-what-and-eval-w0a-two-axis-review-and-replace-unblock.md) · [W0B（已结）](../../settled_issues/2026-12-28-what-and-eval-w0b-verifier-rehab-and-eval-upgrades.md) · [W1（已结）](../../settled_issues/2026-12-28-what-and-eval-w1-client-host-seam-deepening.md) · [W2（已结）](../../settled_issues/2026-12-28-what-and-eval-w2-evidence-gated-diet-and-spec-consolidation.md)
> 产出的卡：[W0A（已结）](../../settled_issues/2026-12-28-what-and-eval-w0a-two-axis-review-and-replace-unblock.md) · [W0B（已结）](../../settled_issues/2026-12-28-what-and-eval-w0b-verifier-rehab-and-eval-upgrades.md) · [W1（已结）](../../settled_issues/2026-12-28-what-and-eval-w1-client-host-seam-deepening.md) · [W2（已结）](../../settled_issues/2026-12-28-what-and-eval-w2-evidence-gated-diet-and-spec-consolidation.md)
> 结论：经二轮 4 路 HEAD `bcc8b1be` 一手源码深审完成 6 项重大勘误——`Youden J=0` 主因是 9/9 `cal-good-*` 夹具真实违约与 `blocker/advisory` 分级缺位，417k tok 主因是按需 Skills（107.2 KB）而非 `agent.cordis.yml` 注释，`Bounded<T>` 已存在但被 6 旁路绕过 R1，`C1` / `presence.ts` 终态 / `H3` 竞态仍有活缺陷，阻挡 `Replace, don't layer` 的真缺陷仅 3 处工具点；按 Wave 0A（本波治理底座换挡 + 3 工具修复）→ Wave 0B（Verifier 救治 + Eval 4 手术）→ Wave 1（Seam 深化）→ Wave 2（实证减负）推进。
> 归档：2026-12-28

## 核心判断摘要

1. **核心方程反转**：本仓在过程 HOW 簿记（29/58 门禁、~120 KB 核心流程文档、57.3 KB skills、94.4% 满载 `docs/`）与叠层补丁测试上投入极重，却在 `06` 括号里的三件事（零实现细节领域词表、深模块 Seam、真结果 Eval）存在结构性缺口。
2. **一轮研究已由二轮一手核真全面校准**（详见 [二轮勘误](./2026-12-28-round2-primary-source-verification-and-corrections.md)）：修正了 `Youden J=0` 归因、`agent.cordis.yml` 注释占比（42%）、`Bounded<T>` 既有事实、`4cef4248`/`80fbdda0` 后活结构债重排、`Replace, don't layer` 真阻塞清单与治理锁细节。
3. **换挡路线**：**不做第 59 门禁、不启动第 9 轮找 Bug、不复制 Matt Skills 正文**；Wave 0A 先落 `CODING_STANDARDS.md` + `GLOSSARY.md` + 并行双轴审查 + 3 处工具修补，后续按 Wave 0B → Wave 1 → Wave 2 推进。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-28-repo-reality-and-bug-anatomy.md](./2026-12-28-repo-reality-and-bug-anatomy.md) | 现状与 1,204 张缺陷的一轮结构性解剖（58 门分类、10 熔断模块、单日 74 缺陷簇；部分归因已由二轮勘误校准） | 2026-12-28 |
| [2026-12-28-06-and-matt-skills-adoption-matrix.md](./2026-12-28-06-and-matt-skills-adoption-matrix.md) | `06-what-and-eval-not-how` 四分支逐条采纳矩阵、既定 ADR 否决护栏与全局 Matt Skills 桥接方案 | 2026-12-28 |
| [2026-12-28-fundamental-turnaround-blueprint.md](./2026-12-28-fundamental-turnaround-blueprint.md) | 五条结构性变革杠杆、初版 Phase 0–2 路线图与 5 项硬度量（分波实施序已由二轮勘误升级为 Wave 0A–2） | 2026-12-28 |
| [2026-12-28-round2-primary-source-verification-and-corrections.md](./2026-12-28-round2-primary-source-verification-and-corrections.md) | 二轮 4 路一手源码深审与 6 项重大勘误：Verifier/Eval、417k tok、`Bounded<T>`、活结构债、`Replace, don't layer` 与治理锁 | 2026-12-28 |

## 证据边界

- 基线 = HEAD `bcc8b1be`（2026-12-28）；本研究目录本身为只读证据汇总，Wave 0A 实施变更见 `notes/implemented/process/2026-12-28-what-and-eval-two-axis-review-and-replace-unblock.md`（交付时成链）。
- 90d / 14d `escape-rate-audit` 按开卡日期计发现率（混合新注入与存量发掘）；多波次复发与 FixBites 用于判断结构债。
- `quality-loop-verifier` 修复后的活校成绩与 Tier A/B 行为回归待 Wave 0B 在人工在场真模型预算内实跑确认。
