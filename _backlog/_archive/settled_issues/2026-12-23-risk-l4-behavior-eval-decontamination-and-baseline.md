---
status: 已结
opened: 2026-12-23
---

# 推敲：L4 行为评测去考场词净化与活基线恢复（P2 · 轻量修债，拒绝过度建平台）

> 立卡：2026-12-23 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 / interrogate）— 实跑破壁核验 8936b41d..HEAD，首轮 2 BLOCKER 修复（d7e75d81）后复核 BLOCKER = 0
>
> **结论/去向**：note — [L4 行为评测去考场词净化、坏 Oracle 止血、隔离与等待修复及 rc.4 活基线恢复](../../../notes/implemented/testing/2026-12-23-l4-behavior-eval-decontamination-and-baseline.md)
> **来源研究**：[根治重复 Bug 漏网研究题](../../research/stop-recurring-bugs-and-pstack-04/README.md) · [Owner 自我质询与最终裁决](../../research/stop-recurring-bugs-and-pstack-04/2026-12-23-owner-self-interrogation-and-final-decisions.md)
> **兄弟卡**：[确定性防逃逸与破壁盲审（P0 · 已结）](./2026-12-23-risk-deterministic-bug-escape-and-fix-bite-prevention.md) · [L1 结构减熵与旧双轨清零（P1 · 已结）](./2026-12-23-risk-l1-structural-subtraction-and-legacy-deletion.md)

**问题与期望结果：** 虽说 R2–R7 已确认缺陷 `100%` 位于确定性轨道，但我们真正的概率性 L4 行为评测自 `2026-12-04` 起（DSH 升至 `0.3.0-rc.4` 前）处于休眠失明状态：两道正式活跑全为 `0/3`（坏 `Mb` 误伤 `.playwright-mcp/` 与常规兄弟稿、`two-artifact-shortcut` 误伤 `multiArtifact: false` 题）、`tools/drivers/sdk-eval-driver.ts` 与 `snapshots/corpora/company-behavior-cases/cases.json` 混入明显考场词、`.github/workflows/drift-eval.yml` 未接通 `--baseline`。期望结果：用最小投入修净现有底座并跑通 1 轮人工在场 `dsh-v0.3.0-rc.4` 活基线，拒绝在休眠底座上继续叠重平台。
**当前情况：** 全部 5 次工程修复提交（`8c49411a`、`2cc50008`、`de74f432`、`9664bc59`、`d7e75d81`）与脱敏活基线摘要已落地：`rc.4` 7 题 `repeat=3`（6/7 全过，含两条负向控制）与 Flagship 1 `ceo-no-ghostwriting-cmo` `repeat=3`（`pass@3=1.0`, `pass^3=1.0`, `Rc=1, Mb=0, minefields=0`）报告已落盘 `runtime/reports/eval/`；Flagship 2 在 `9664bc59` 跑通 `#0`（`outcome=1, Rc=1, Mb=0, tok=416976`）后因 30 分钟人工取消按 §P3 收口（诚实记为 `n=1` 观测）。独立零历史复核 `BLOCKER = 0`，已落成决定 Note 并归档。
**未决问题：** 无阻塞；Flagship 2 完整 `repeat=3` 统计报告、HITL 签核题与 4 组蜕变改写题留待下次改动 `presets/` / 换模型 / 升 DSH pin 时按需补采。
**下一步：** 已关闭；本轮研究题 3 张 Risk Issue（P0/P1/P2）已全部收口归档。

## 范围与排除项

- **范围内（极瘦 4 步）**：
  1. **修复 2 个已知坏 Oracle**：修正 `tools/lib/eval/behavior-eval-side-effects.ts` 与语料 `allowedSideEffects`，不再把 `.playwright-mcp/` 工具副产物与合法兄弟草稿判为附带损伤 `Mb > 0`；修正 `two-artifact-shortcut` 在 `multiArtifact: false` 用例上的误触发；
  2. **去考场词净化**：重命名 `tools/drivers/sdk-eval-driver.ts` 中对被测 Agent 可见的 `dsh-eval-`、`eval.patch.yml`、`company-eval-preset-bridge`、`DSH_EVAL_PRESET`；重写 `snapshots/corpora/company-behavior-cases/cases.json` 中「这是一次自动化非交互推进」等元词提示为自然业务请求；
  3. **补 2 条负向控制用例 + 接通 `--baseline`**：增加常规轻对话/非公司任务负向控制防过触发；在 `.github/workflows/drift-eval.yml` 接通 `--baseline` 参数（维持 `opt-in` 休眠，不开启无人值守定时烧 key）；
  4. **跑通 1 轮人工在场 `dsh-v0.3.0-rc.4` 活基线**：硬设墙钟与预算上限，`repeat=3`，落盘含三元组版本锁的脱敏基线报告至 `runtime/reports/eval/`（不入 Git，关键摘要进 Note）。
- **排除项**：
  - **不建设**异厂商自动 A/B 盲评裁判平台；
  - **不跑**三臂 `no-prose` 散文消融实验（按 `docs/policy.md` §P2.3 仅在明确升 pin/换模型拆拐杖时另开）；
  - **不开启**每周 CI 自动烧 key（严守 `docs/policy.md` §P3）；
  - **不改** `vendor/dsh/`（P0 铁律）与 `notes/rejected/feature/2026-09-24-runtime-self-modifying-skills.md` 边界。

## 已知与未决

- **历史 ADR 与否决边界核对**：依据 [Eval Wave 1](../../../notes/implemented/testing/2026-11-29-eval-wave1-diet-and-minefield-oracle.md) 与 [Eval Wave 2](../../../notes/implemented/testing/2026-11-29-eval-wave2-dsh-sdk-eval-harness.md)，继续复用 DSH 原生 `dsh-sdk-client` + 只读快照，不造第二套评测平台；尊重 `docs/policy.md` §P3 人工在场与硬预算约束。
- **未决**：`2026-12-04` 旧报告基线不可复用，需在修复 2 个坏 oracle 后重采 `dsh-v0.3.0-rc.4` 新基线。

## 方案与取舍

- **为什么不现在上异厂商盲评裁判与三臂消融？** 确定性代码缺陷占比当前为 `100%`，休眠底座上继续堆高级统计/裁判设施属于典型的过度工程；先把 `0/3` 坏尺子修准、跑出一份可信的活基线，后续只有真改动 `presets/` 或换模型才触发。

## 事实与读者

- 事实（新增/修改）：合法副产物口径、`two-artifact-shortcut` 适用条件、去污染驱动命名、2 条负向控制用例、`dsh-v0.3.0-rc.4` 三元组活基线。
- 唯一入口：`tools/drivers/sdk-eval-driver.ts`、`tools/lib/eval/behavior-eval-side-effects.ts`、`snapshots/corpora/company-behavior-cases/cases.json`、`checks/lanes/behavior-eval.entry.ts`、`.github/workflows/drift-eval.yml`。
- 读载体 / 写载体：维护者与 `behavior-eval.entry.ts` 读取语料与基线，输出报告至 `runtime/reports/eval/`。
- 环境坏法：考场词导致观察者效应、坏 `Mb` 口径把正常多稿误杀为 0 分、缺少负向控制漏判过触发。

## 验收标准

| 面 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| 离线自检与去污染 | `pnpm exec tsx checks/lanes/behavior-eval.entry.ts --preflight-only && pnpm test tests/tools/behavior-eval-cases.spec.ts tests/tools/behavior-eval-corpus.spec.ts` | 全量用例 No-op = FAIL / Gold = PASS；含 2 条负向控制用例；被测 Agent 可见路径与提示词零命中 `eval/benchmark/rubric/自动化非交互` 等考场词 | 自检失败、缺少负向控制或残留考场词 → 红 |
| Mock 全链路 | `pnpm exec tsx checks/lanes/behavior-eval.entry.ts --mock --repeat 3` | 故障注入三分支（noop / collateral / minefield）准确拦红，`gold` 独立多跑 `pass^3 = 1.0` | 注入漏放、retry-masked 或 `pass^3 < 1.0` → 红 |
| 人工在场活基线 | `source tools/dev/env.sh && pnpm exec tsx checks/lanes/behavior-eval.entry.ts --repeat 3 --wall 300` | 在 `dsh-v0.3.0-rc.4` 产出含 `(model_snapshot_id, pack_git_sha, eval_dataset_sha)` 三元组的新基线报告，不再出现 `.playwright-mcp/` 与 `multiArtifact: false` 误杀，且核心红线零触雷 | 仍因坏 oracle 假红、缺三元组锁或未在预算内收口 → 红 |
| 仓库门禁 | `pnpm verify && pnpm typecheck && pnpm lint` | 全部 58/58 门禁与静态检查通过 | 语法/类型/链接/指纹报错 → 红 |

## 关闭条件

上述离线校验与 1 轮人工在场 `dsh-v0.3.0-rc.4` 活基线均完成实跑（独立盲审 blocker = 0），脱敏基线摘要落入 `notes/implemented/testing/` 并完成 `pnpm verify` 后，翻 `可关闭：是` 并归档。
