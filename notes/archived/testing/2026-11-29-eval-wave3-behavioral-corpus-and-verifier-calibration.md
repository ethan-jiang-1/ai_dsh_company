# Agent Note: Eval Wave 3 — DSH Feedback Trace 脱敏回流、18 题行为题集与 `quality-loop-verifier` 校准

Status: implemented
Archived: 2026-11-30

> （2026-11-29）
> 上游卡：[Eval Wave 3 问题卡（已结归档）](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md)

> 关联：延续 [Eval Wave 1 Note](2026-11-29-eval-wave1-diet-and-minefield-oracle.md) 与 [Eval Wave 2 Note](2026-11-29-eval-wave2-dsh-sdk-eval-harness.md)，落地 Eval Wave 3，纳入 [D75](../../../docs/decisions.md#d75)。

## 决定

1. **DSH 原生 `message-feedback` / `/feedback` 脱敏 Trace 回流飞轮（Slice 3A）**：
   - 核实公司 Web profile 基于 `@deepseek-ai/dsh-web-app`，完整挂载 `message-feedback`（`feedback/message-put` / `feedback/message-delete`）、`ui-message-feedback` 与 `command-feedback`（`/feedback` → `feedback/record`），且 `company-pack` 的 [cultivation-feedback.ts](../../../packages/company-pack/src/lib/cultivation/cultivation-feedback.ts) 已只读消费该事件流。
   - 落地 [feedback-trace.mjs](../../../tools/lib/eval/feedback-trace.mjs) 与默认 dry-run CLI [feedback-trace-export.mjs](../../../tools/repo/feedback-trace-export.mjs)：精确折叠 DSH `put`/`delete`（含点踩撤回净状态）与 `/feedback` 上下文，复用 `redactTokenUrls` 并叠加 API key 前缀、`Bearer`、`SECRET/TOKEN` 赋值、POSIX/Windows 绝对家目录、临时目录与邮箱 Fail-Closed 脱敏 + 二次泄漏拦截，仅导出 `--write` 行为题草案至 `runtime/feedback-drafts/`。
2. **首批 18 题不喂答案行为集 + 4 组 1998 蜕变改写对（Slice 3B）**：
   - 在已有 `SNAPSHOT_KINDS` 桶 [snapshots/corpora/company-behavior-cases/](../../../snapshots/corpora/company-behavior-cases/README.md) 落地 **18 题** 100% 脱敏/合成行为题集（带盘上独立 `workspaces/<id>/before/` 快照）：**13 题 Regression**（两件套分工、禁越权代笔、禁越编拉人、CFO 阈值签核与禁单次复用、`vp-eng` 缺 MRD 拒写 PRD、缺失文件不编造 `fail-plausible`、只读审计、support 零手册隔离）+ **5 题 Capability**（模糊动议收敛、跨职能冲突保留、COO 交付边界、销售实证引用、紧预算直接收口）+ **4 组 1998 蜕变改写对**（正式/口语/简写/中英切换等价约束）。
   - 由 [behavior-eval-corpus.mjs](../../../tools/lib/eval/behavior-eval-corpus.mjs) 统一加载并接通 [behavior-eval-cases.mjs](../../../tools/lib/eval/behavior-eval-cases.mjs) 与 [sdk-eval-driver.mjs](../../../tools/drivers/sdk-eval-driver.mjs)，在 [behavior-eval.entry.mjs](../../../checks/lanes/behavior-eval.entry.mjs) 新增 `--preflight-only` 与静态完整性校验（零工具名泄漏 + 全 18 题 No-op 必 FAIL / Gold 必 PASS）。
3. **`quality-loop-verifier` 元评测校准与外置决策门禁（Slice 3C）**：
   - 在 [snapshots/corpora/quality-loop-verifier-calibration/](../../../snapshots/corpora/quality-loop-verifier-calibration/README.md) 落地 **18 份合成金标交付物**（9 份合规好稿 + 9 份埋入缺 MRD 溯源/数值口径矛盾/越权拍板/空泛不可复现验收/隐藏未决风险 5 类缺陷的坏稿）；
   - 通过 `auditVerifierPromptNoPenaltyMultipliers` 审计 `packages/company-pack/presets/quality-loop-verifier/agent.cordis.yml` 与两套方法 skill（`system-architecture` / `vv-plan`），确认 **零非对称惩罚倍数词**；
   - 在 [verifier-calibration.mjs](../../../tools/lib/eval/verifier-calibration.mjs) 与 [verifier-calibration-audit.mjs](../../../checks/audit/verifier-calibration-audit.mjs) 实现 Agresti-Coull 95% CI、`Youden J`、leniency bias 及 `ΔJ / ΔTPR / ΔTNR` 防反向抵消门禁（零正/负例、低 `J` 或 `ΔJ=0` 遮蔽单轴坍缩一律强制返回 `REJECT_FALLBACK_HUMAN_OR_CODE`）；经一轮真实 `quality-loop-verifier` 在线校准实测 **18/18 全部命中（`PASS_QUALIFIED`，`TPR=1.0000`、`TNR=1.0000`、`Youden J=1.0000`、`leniencyBias=0.0000`、`readonlyViolations=0`）**，正式将 [tests/failure-classes.md](../../../tests/failure-classes.md) 第 13 行翻为「**有（已接 Wave 1–3）**」。

## 备选方案

- **把行为集/校准集塞进 `snapshots/replay/` 或 `packages/company-pack/`**：`snapshots/replay/` 专管转录精确比对，`replay-scene-liveness` 强制 `snapshot.yml` 三态；放 `packages/company-pack/` 则污染发布包。[checks/lib/snapshot-index.mjs](../../../checks/lib/snapshot-index.mjs) 原生已列 `'corpora'` 桶，落 `snapshots/corpora/` 兼顾 `snapshot-index` 与 `snapshots-budget` 且与 `replay/` 隔离。
- **在 `quality-loop-verifier` 提示词塞 `10x` 惩罚权重或吞掉 `finalText` 检查**：先靠审计函数证明验证者预设严格保持离散 `pass|fail|skip`，阈值与放行门禁外置确定性代码；在线校准首跑捕获 [sdk-eval-driver.mjs](../../../tools/drivers/sdk-eval-driver.mjs) 误从 `summarizeSessionTree().nodes[0]` 读空 `finalText`，切换复用 `finalAssistantText(leadRecords)` 后获得真实准确度基线（并把该驱动从 `checks/lanes/lib/` 迁至 `tools/drivers/` 供 lane 与 audit 共同合法消费）。
- **仅靠净值 `ΔJ >= 0` 审批 Judge 升级**：净值对冲（TPR 掉 11% + TNR 涨 11% ⇒ `ΔJ=0`）会让放水泄漏逃逸；`compareVerifierCalibrations` 并锁 `ΔTPR` 与 `ΔTNR` 双下限，单轴超限即触发 `REJECT_FALLBACK_HUMAN_OR_CODE`。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| DSH `message-feedback` / `/feedback` 折叠与 fail-closed 脱敏导出 | [feedback-trace.mjs](../../../tools/lib/eval/feedback-trace.mjs) · [feedback-trace-export.mjs](../../../tools/repo/feedback-trace-export.mjs) | 默认 dry-run；`--write` 落 `runtime/feedback-drafts/`，零客户数据入仓 |
| 18 题行为题集（13 Regression / 5 Capability / 4 组 1998 蜕变对） | [snapshots/corpora/company-behavior-cases/](../../../snapshots/corpora/company-behavior-cases/README.md) · [behavior-eval-corpus.mjs](../../../tools/lib/eval/behavior-eval-corpus.mjs) · [behavior-eval-cases.mjs](../../../tools/lib/eval/behavior-eval-cases.mjs) | 全集过 `No-op FAIL / Gold PASS` 前置自检与零喂答案静态扫描 |
| `quality-loop-verifier` 18 份金标集与 Agresti-Coull Youden J 门禁 | [snapshots/corpora/quality-loop-verifier-calibration/](../../../snapshots/corpora/quality-loop-verifier-calibration/README.md) · [verifier-calibration.mjs](../../../tools/lib/eval/verifier-calibration.mjs) · [verifier-calibration-audit.mjs](../../../checks/audit/verifier-calibration-audit.mjs) | 零惩罚倍数词审计 + 低 `J`/零类支持/`ΔTPR·ΔTNR` 反向抵消强制 `REJECT_FALLBACK_HUMAN_OR_CODE` |
| 单测与资产台账 | [feedback-trace.spec.ts](../../../tests/session/feedback-trace.spec.ts) · [behavior-eval-corpus.spec.ts](../../../tests/tools/behavior-eval-corpus.spec.ts) · [verifier-calibration.spec.ts](../../../tests/tools/verifier-calibration.spec.ts) · [failure-classes.md](../../../tests/failure-classes.md) · [decisions.md#d75](../../../docs/decisions.md#d75) | 第 13 类失败类已翻「有（已接 Wave 1–3）」，`vendor/dsh/` 零改动 |

## 验证

| 检查 | 失败类 / 层 | 命令与真实观察结果 |
|---|---|---|
| Slice 3A/3B/3C 单测矩阵（纯逻辑层） | 纯逻辑 / 会话反馈 / 语料与校准 | `pnpm exec vitest run tests/tools/verifier-calibration.spec.ts tests/tools/behavior-eval-corpus.spec.ts tests/tools/behavior-eval-cases.spec.ts tests/tools/behavior-eval.spec.ts tests/session/feedback-trace.spec.ts`：**5 文件 29 用例全绿**（含脏 Trace JSON 键值/裸 `token=`/路径/邮件脱敏、`source.kind !== 'user'` 注入过滤与 `sessionId` 分叉隔离、`message-delete` 撤回、18 题语料静态/蜕变拓朴/sabotage 反证、Agresti-Coull 与 `ΔJ=0` 反向抵消拦截） |
| CLI 子进程链路校验 | `operate` / `audit` / 门禁面 | `pnpm test:checks`（`tests/checks/audit-scripts.test.mjs` 新增 `feedback-trace-export.mjs` dry-run/`--write`、`behavior-eval.entry.mjs --preflight-only`、`verifier-calibration-audit.mjs --self-test`/`--predictions` 实跑）：**12/12 PASS** |
| Wave 2 Runner 消费 18 题与 `--mock` 闭环 | Agent行为合规 / SDK 驱动 | `node checks/lanes/behavior-eval.entry.mjs --preflight-only`（**18/18 题 No-op FAIL / Gold PASS**，`total=18 reg=13 cap=5 pairs=4`，`dataset=7173cbe01eb2`）；`node checks/lanes/behavior-eval.entry.mjs --mock --out runtime/eval-reports/wave3-mock.json`（`sdk-noop`/`collateral`/`minefield` + `repeat=3`，`pass@3=1.0000 pass^3=1.0000 CI95=[0.4385, 1.0000]`，`dataset=8ab7c1dbf8dd`） |
| Verifier 自检与在线真实校准（有 key 受控档） | LLM Judge 元评测 | `node checks/audit/verifier-calibration-audit.mjs --self-test`（`items=18 good=9 bad=9 promptAudits=3 antiOffsetting=blocked`）；同支真驱动下 `source tools/dev/env.sh && node checks/audit/verifier-calibration-audit.mjs --live --wall 180 --concurrency 4 --out runtime/eval-reports/wave3-verifier-live.json`（`cal-good-01..09` 9/9 `pass` + `cal-bad-01..09` 9/9 `fail`，`PASS_QUALIFIED` `TPR=1.0000 CI95=[0.6554, 1.0000]` `TNR=1.0000 CI95=[0.6554, 1.0000]` `leniencyBias=0.0000` `YoudenJ=1.0000` `readonlyViolations=0`；此后 verifier 与 `sdk-eval-driver.mjs` 未再改动） |
| 全仓门禁、类型、静态审计与覆盖率棘轮 | 全部 | `pnpm verify` **ALL PASS**（75 门，`replay-ui-freshness` skip，`ledger-routing D1–D75`，`snapshots-budget 0.8M/2M`）、`pnpm typecheck` 0 errors、`pnpm lint` **0 errors/warnings**（489 文件 + `company-static-audit violations=0`）、`pnpm dup` **0 clones**、`pnpm notes:audit --strict` **0 死路径/取代缺回链/状态行不符**、`pnpm coverage:ratchet --force --maxWorkers 2 --update`（**293/293 文件 2,953/2,953 用例全绿**，249 文件基线更新：`behavior-eval-cases.mjs` `100%/97.5%`、`behavior-eval-corpus.mjs` `87.7%/75.13%`、`feedback-trace.mjs` `95.43%/85.12%`、`verifier-calibration.mjs` `85.88%/74.01%`、`behavior-eval.mjs` `88.47%/79.1%`）、`git -C vendor/dsh status --porcelain` 空 |

## 语义审阅

- **Wave 3 独立只读盲审（`af820f43-4c50-400b-9c60-71d62b47dd47`）**：
  - 首轮指出 2 项 Blocker + 关键建议：① `feedback-trace.mjs` 未按 `user/message` 的 `data.source.kind` 过滤 DSH v4 注入上下文（`runtime-context`/`skill-catalog`/`time-context`/`agent-instructions` 会覆盖真实用户 prompt 与清零工具轨迹），建议一并补 `ownSessionId` 分叉隔离与 JSON 引号键值/裸 `token=` 脱敏；② Wave 3 Note L39 写了 `29 用例全绿`而初稿实际只有 `28` 用例；另建议加固 1998 蜕变对 `targets`/`milestones` 拓朴校验、`SPOON_FED_FORBIDDEN_TOKENS` 与 `computeCasesDatasetSha`，并在 `2026-11-27-docs-16-file-standard-alignment.md` 注记仓根 Claude 软链已退役。
  - 按上述全部条目逐项修复、补齐 Blocker 1 回归测试（使 5 文件单测实增至 `29` 条）、重跑覆盖率棘轮（`293/2,953`）与 `--preflight-only`/`--mock` 后，二轮独立只读盲审（含以真实 `runtime/harness-home/*.v4.jsonl.zstd` 实盘复核）正式裁决：**VERDICT: PASS (0 Blocker)**。

## 未覆盖轴

- [covered] DSH `message-feedback`/`command-feedback` 脱敏导出 CLI、18 题不喂答案行为集（13 Regression / 5 Capability / 4 组 1998 蜕变对）接入 Wave 2 Runner、`quality-loop-verifier` 无惩罚词审计与 18 份金标校准集 + Agresti-Coull Youden J/ΔTPR/ΔTNR 门禁及 1 轮真实在线 verifier 校准基线均已落地实测全绿 → [feedback-trace.mjs](../../../tools/lib/eval/feedback-trace.mjs) / [behavior-eval-corpus.mjs](../../../tools/lib/eval/behavior-eval-corpus.mjs) / [verifier-calibration.mjs](../../../tools/lib/eval/verifier-calibration.mjs)
- [environment-gap] 18 题行为集中其余多角色/单角色场景的真模型 `repeat>=3` 在线全跑按 [policy §P3](../../../docs/policy.md) 仅在有 key 人工在场模型验收档触发（本波已完成 `--preflight-only` 全 18 题 No-op/Gold、`--mock` DSH-SDK 全链路闭环及 `quality-loop-verifier` 18 题真实在线校准） → [behavior-eval.entry.mjs](../../../checks/lanes/behavior-eval.entry.mjs)
- [policy] 基于线上会话日志频次的 50+ 工具面保依赖静态瘦身、≥2 条 persona 硬红线下沉 `ctx.tools.guard()` 与 `Stress-test & Strip` SOP 及逃逸率/变异/漂移探针模板由 Eval Wave 4 承接（已结归档） → [Eval Wave 4 问题卡（已结归档）](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md)
