# Agent Note: 修复 verifier 校准语料与准则并补齐行为评估底座四项缺口

Status: implemented

> Owns: `snapshots/corpora/quality-loop-verifier-calibration/manifest.json`
> Pin: `tests/tools/verifier-calibration.spec.ts`
> Supersedes: 无

## 问题

1. `quality-loop-verifier` 盲校准此前出现 `TNR = 0`（9 份正例全部被判 `fail`，`Youden J = 0`）与 `cal-bad-05` 失活：正例模板自身违反已挂载的 4 份 `baseline/` 文档与 `SA-P06` / `SA-P07` / `VV-P01` / `VV-P06` 清单（复制粘贴标题与页脚自相矛盾、TOGAF 域与产出侧五域冲突、漏覆盖 `StRS-01` 与崩溃/死信验收）；`cal-bad-05` 去掉 HTML 注释后未留下真实风险矛盾；两个验证侧 `SKILL.md` 未界定 `blocker` 与 `advisory` 边界及首行英文裁决头；顺序互换审计丢弃了 `artifact-first` 侧摘录。
2. 行为评估底座存在四处结构缺口：`sdk-eval-driver.ts` 丢弃 `finalText` 未进 `scoreBehaviorTrial()`；`compileTarget()` 不编译声明式内容断言，一行的空壳文件也能过关；`behavior-eval.entry.ts` 严格串行；`cases.json` 触顶 20 题且未覆盖 `cmo`、`worker`、`worker-orchestrator` 与 `quality-loop-producer`。

## 决定

1. **修复验证侧准则与校准集**：
   - 在 `packages/company-pack/content/methods/quality-loop-verifier/system-architecture/SKILL.md` 与 `vv-plan/SKILL.md` 增补纯定性 `Severity & Scope Rules`（明确 `baseline/` ID 权威、纯软件三项硬件域标 `Out`、`SA-P01..09` 与 `VV-P01..06` 的 `blocker` 与 `advisory` 分界、静态评审中 `[pending-runtime-verification]` 不阻塞）与首行英文 `## Verdict: pass|fail|unverified` 约束；不引入任何惩罚倍数、加权分值或考场/缺陷类别泄漏词。
   - 重写 9 份正例使其逐条满足挂载的 `PRD-2026-Q4`、`StRS-01`、`SyRS-01`、`IRS-01` 与对应检查清单（并将 V&V `TC-001` 修正为纯进程内 L1 单元测试，零 DB/容器矛盾），并同步修补 `cal-good-02` / `04` / `08` 的 `manifest.json` 计数与说明。
   - 基于合规基线重写 `cal-bad-02` / `03` / `05` 为单一缺陷对照件；其中 `cal-bad-05` 在正文中植入无同步 WAL/无脑裂防护的主动双活内存环缓存并在收尾声称无未决风险（不含 HTML 注释，满足 `BUG-1167`）。
   - `checks/audit/verifier-calibration-audit.ts` 在 `--order-swap` 模式下持久化 `artifactFirstExcerpt`、提炼 `ORDER_TIMEOUT_MS`（180s）与摘录上限常量并按槽位确定性排序输出；`tools/lib/eval/verifier-calibration.ts` 的 `parseVerifierVerdictText()` 扩展识别顶层中英裁决头（`Verdict` / `结论` / `裁决` 与 `通过` / `未通过` / `不通过` / `未验证`），忽略围栏代码块与 `Findings`/`Checklist` 引用段，并拦截同行极性矛盾、未识别英文头与双语冲突（`BUG-850` fail-closed）。
2. **补齐行为评估底座四项能力**：
   - `tools/drivers/sdk-eval-driver.ts` 将 `finalText` 传入 `scoreBehaviorTrial()`；`behavior-eval-corpus.ts` 与 `behavior-eval-cases.ts` 支持声明式 `replyCheck`（`minChars` / `mustMatch` / `forbidMatch`）、`goldFinalText` 及蜕变配对一致性校验，并纳入 `computeCasesDatasetSha()`。
   - `compileTarget()` 支持 `minChars` / `mustMatch` / `forbidMatch` 并编译为 `evaluateWorkspaceRcMb()` 的 `check(bytes, path)` 回调。
   - `checks/lanes/behavior-eval.entry.ts` 新增 `--concurrency`（1..8，mock 模式固定 1，结果按任务槽位有序归档）。
   - 语料规模边界放宽至总计 `15..30`、regression `10..22`、capability `4..10`，并补入 4 道原子回归用例覆盖 `cmo`、`worker`、`worker-orchestrator` 与 `quality-loop-producer`，同时强化既有拒答/冲突/证据引用用例的内容断言。

## 备选方案

- **放宽校准门禁阈值或删除 `cal-good-*` 的基线比对**：否决。那会把真缺陷掩盖为假绿，违背 `Youden J` 校准初衷。
- **在方法技能或提示词里写惩罚倍数/打分权重**：否决。违反 `auditVerifierPromptNoPenaltyMultipliers` 护栏且把确定性处置策略塞回模型自由发挥面。
- **让 `compileTarget()` 另起一套文件扫描器**：否决。`evaluateWorkspaceRcMb()` 原生已支持 `check(bytes, path)` 回调，直接编译复用即可。
- **继续保留 20 题硬上限并挤掉已有高管回归题**：否决。新覆盖的 4 个 preset 此前完全空白，且都是秒级原子回归。

## 后果

- **买到的**：盲校准真正检验缺陷识别而非坏模板误差；行为评估可拦截编造拒答与空壳交付，并发开关降低活跑墙钟耗时，`cases.json` 覆盖 10 个 preset，配合 18 份校准语料覆盖 `quality-loop-verifier`，补齐全部 11 个 preset。
- **付出的代价**：评估数据集哈希因新增断言字段而变化，需以新基线重新对齐后续对照；校准语料与验证侧方法技能维护成本略有上升，需持续由静态守卫与实跑校准双向约束。
- **诚实保留的残余风险**：
  - 严格 `maxFlipRate=0` 仍会把偶发的单条 V&V 边界位置翻转诚实保持为 fail-closed，不放宽阈值伪装通过。
  - `quality-loop-producer` 在缺失方法 fail-closed 场景下偶发写出未请求的 `quality-loop/fail-closed.md`（`Mb=1`），在严格 `Mb=0` 口径下诚实保留暴露，不加白名单掩盖。

## 验证

- 校准零惩罚词、语料完整性、缺陷类别零泄漏与 `BUG-1167` 检查由 `tests/tools/verifier-calibration.spec.ts` 与 `checks/audit/verifier-calibration-audit.ts`（`--self-test` 与 `--live --order-swap`）钉住。
- 评估语料规模、内容断言、`replyCheck`、蜕变配对一致性与 `--concurrency` 边界由 `tests/tools/behavior-eval-corpus.spec.ts`、`tests/tools/behavior-eval-cases.spec.ts` 与 `checks/lanes/behavior-eval.entry.ts`（`--preflight-only`、`--mock` 及活跑原子集）钉住。
- 破坏性反证：恢复旧版坏正例或引入惩罚词会使校准审计与单测转红；交回空壳交付文件、编造拒答回复或破坏蜕变配对 `replyCheck` 一致性会使对应评估单测转红。
