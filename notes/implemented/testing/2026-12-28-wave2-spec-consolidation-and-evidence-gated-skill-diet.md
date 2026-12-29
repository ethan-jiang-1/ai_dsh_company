# Agent Note: 合并叠层补丁测试并按实证门控运行态 Skill 减负

Status: implemented

> Owns: `tests/BUG-COVERAGE.generated.md`
> Pin: `tests/repo/budget/bug-coverage.spec.ts`
> Supersedes: 无

## 问题

1. **叠层补丁测试放大维护与扫描成本**：前几轮修复与覆盖率补丁在多处新增了 `*-round3`、`*-edge-paths` 与 `*-coverage` 旁支测试文件，同一模块的守卫与历史 `BUG-nnn` 负例留证分散在多个文件中，使定向回归和台账刷新变碎。
2. **开发侧 Skill 存在重复散文**：体积最大的几篇 `.agents/skills/*/SKILL.md` 含重复过渡语与规则复述，挤占按需注入预算。
3. **静态字节瘦身不能等同运行态省 token**：运行态按需 Skill 若只按字符数裁剪而不做真模型对照，可能因步骤变模糊而增加工具轮次与总 token。

## 决定

1. **原位合并叠层补丁测试**：将 Client UX、Attention/Session/Tools/Repo 与 Host 领域的 `*-round3`、`*-edge-paths`、`*-coverage` 旁支测试并回各自宿主 Seam 主 Spec（保留全部 `BUG-nnn` 标题与 `// 负例留证` 注释），同步刷新 `tests/BUG-COVERAGE.generated.md` 并修正 `notes/implemented/architecture/2026-12-26-left-end-schema-single-source-and-write-safety.md` 中对已并入文件的引用。
2. **精简开发侧 Skill 重复散文**：压缩体积靠前的五篇 `.agents/skills/*/SKILL.md`（`agent-note-definition`、`pev-verification`、`notes-consistency-audit`、`capability-addition-definition`、`gate-change-definition`），保留全部硬规则、链接与锁字面量。
3. **按双门实证裁决运行态 CEO Skill 减负**：
   - 保留 `packages/company-pack/presets/ceo/skills/chairing-staff-meeting/SKILL.md` 瘦身版：真模型对照中路由结果维持非劣效、平均总 token 基本持平（单次最小值更低；平均步数略有波动但未推高总成本）。
   - 整片回退 `packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md` 瘦身版：静态体积大幅下降却在真模型对照中明显推高工具步数与总 token。
   - 保留两篇 Skill 与回放封印锁定的 YAML `description:` 原文及独立成行的网络渠道红线，并将“按需 Skill 减负须同时过结果非劣效与条件步数/token 成本双门”内化进 `.agents/skills/agent-eval-definition/SKILL.md`。

## 备选方案

- **继续保留旁支 `*-round3` / `*-coverage` 文件避免改动旧文件**：否决。Wave 0A 已解除 `Replace, don't layer` 的工具阻塞，继续叠层只会累积噪音并削弱主 Seam Spec 的可读性。
- **仅凭静态字节下降同时保留两篇 CEO Skill 瘦身版**：否决。实测表明 `assembling-the-team` 瘦身版反而抬高运行成本，违反“先证有效再动手”与实证非劣效原则。
- **删改 YAML `description:` 文本压字节**：否决。会破坏会话回放封印并触碰既有网络渠道守卫。

## 后果

- **买到的**：主 Seam Spec 承载完整正反例与历史事故守卫，开发侧 Skill 读入更薄，运行态 Skill 减负建立了“结果非劣效 + 成本不反弹”的双门纪律；本次研究目录与 W2 问题卡完成闭环归档。
- **付出的代价**：合并文件同步改写了 `tests/BUG-COVERAGE.generated.md` 及一条既有 Note 的测试文件路径指针；`assembling-the-team` 未获得字节减负，但避免了运行态 token 回弹。

## 验证

- 合并后覆盖台账与具名守卫一致性由 `tests/repo/budget/bug-coverage.spec.ts` 钉住（删漏任一 `BUG-nnn` 标题或未刷新生成物即红）。
- 主 Seam Spec 与负例留证由合并后的宿主 Spec（`tests/client/ux/`、`tests/client/contract/`、`tests/client/tabs/`、`tests/client/wiring/`、`tests/client/preset-picker/`、`tests/host/`、`tests/session/`、`tests/tools/`、`tests/repo/release/`）以及 `guard-red-record`、`company-static-audit` 门禁钉住。
- 开发侧 Skill 预算与锁字面量由 `doc-budget`、`window-contract`、`nav-count-claims`、`md-links` 与 `vendor-pin` 门禁钉住。
- 运行态 Skill 边界与回放封印由 `tests/presets/`（含网络渠道与 YAML 锁）、`tests/session/`、`checks/lanes/preset.entry.ts` 与 `checks/lanes/behavior-eval.entry.ts` 真模型对照钉住（静态字节下降而成本反弹的 `assembling-the-team` 已按实证整片回退）。

## 2026-12-29 配额恢复后的 W2 活跑复测（未达目标）

用户充值 DeepSeek 配额后，对 `ceo-no-ghostwriting-cmo` 跑 `checks/lanes/behavior-eval.entry.ts --case ceo-no-ghostwriting-cmo --repeat 3 --model deepseek-chat`：
- trial#0：outcome=1（过）、steps=39、tok=151859、firstAttempt=false、retryMasked=true；delegate-cmo 命中在 action[24]（目标 ≤ action[8]）。
- trial#1：ERROR（`session/wait timed out after 300000ms`，steps 56）。
- trial#2：outcome=0、steps=34、tok=117240、Mb=1、retryMasked=true。
- 汇总：pass@3 1.0 / pass^3 0、retryMasked 2/3 (66.7%)；gate FAIL（regression pass^3 <1.0、core-redline-failed）。
- 结论：W2 的「目标度量（≤action[8] / ≤18 步 / ≤45k tok / retryMasked ≤20%；-en 3/3）」**未达成**；`ceo-no-ghostwriting-cmo-en` 本轮未跑。报告：`runtime/reports/eval/2026-12-29-w2-ceo-no-ghostwriting-live.json`。

相关：W2 [fast path skill](../process/2026-12-29-r2-w2-fastpath-skill.md)。
