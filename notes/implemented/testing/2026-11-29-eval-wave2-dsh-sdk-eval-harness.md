# Agent Note: Eval Wave 2 — 基于 DSH-SDK 与只读快照的薄多跑行为评估底座（`Rc/Mb` + `pass^k` + 条件 NFR）

Status: implemented

> （2026-11-29）
> 上游卡：[Eval Wave 2 问题卡](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave2-dsh-sdk-eval-harness.md)

> 关联：延续 [Eval Wave 0 Note](2026-11-29-agent-eval-constitution-and-dsh-native-roadmap.md) 与 [Eval Wave 1 Note](2026-11-29-eval-wave1-diet-and-minefield-oracle.md)，落地 Eval Wave 2。

## 决定

在零修改 `vendor/dsh/` 且不引入第三方重型 Eval 框架的前提下，基于 `@deepseek-ai/dsh-sdk-client`、`sandbox-local`（`workspace-write`）、`workspace-oracle.mjs` 与 Wave 1 离线判分原语落成 Eval Wave 2 三切片：

1. **Slice 2A（DSH 原生隔离快照 `Rc/Mb` + 前置自检 + 无偏统计与条件 NFR 纯逻辑库）**：
   - 新增纯逻辑模块 [behavior-eval.mjs](../../../tools/lib/eval/behavior-eval.mjs)（遵循 `layering.spec.ts`，零 `node:child_process`/网络依赖，100% keyless 可测）：
     - **只读快照差分（`evaluateWorkspaceRcMb` / `evaluateDirectoryRcMb`）**：支持 `workspaceTree` `Map`、纯对象与 DSH `WorkspaceSnapshotEntry[]`（含官方 `base64` 二进制字段与 `data` 兼容读取），区分目标集 `T` 与无关变更计算 `Rc`、`Mb` 与 `strictPass = (Rc === 1 && Mb === 0)`；零写入任务 `T === 0` 时返回 `Rc = 1` 不除零、旁改动即 `Mb >= 1` 判红；未声明 `allowUnchanged: true` 的写目标禁止基线既定文件零改动偷渡（堵死 No-op 假绿）。
     - **上岗前评测器自检闸（`verifyOraclePreflight` / `assertOraclePreflight` / `runOraclePreflight`）**：任意评测开跑前先过 No-op 必 FAIL 与 Gold 必 PASS 双检，任一失常抛出异常中止（`NOOP_ORACLE_PASSED` / `GOLD_ORACLE_FAILED`）。
     - **无偏组合统计与双控噪声底（`unbiasedPassAtK` / `unbiasedPassPowerK` / `wilsonInterval` / `summarizeCaseTrials` / `evaluateNoiseFloor`）**：用精确 `BigInt` 组合数算得无偏 U-statistic `pass@k` 与 `pass^k` 及 Wilson 95% CI；入口强校验 `1 <= k <= n`、`0 <= c <= n`、非空 `case_id`、严格 `0/1` 结果、期望全集匹配与逐题 `repeat >= 3`；增益须同时越过 `2*sigma` 噪声底与最小绝对增量阈值。
     - **条件 NFR 与静态配置/报告审计（`evaluateConditionalNfr` / `validateEvalConfig` / `validateEvalReportTriplet`）**：严格将条件 NFR 分母锁死于基线答对集 `M_old = 1`，对 `coreRedline` 负翻转（`old=1 -> new=0`；任一侧 `oldEntry.coreRedline || newEntry.coreRedline` 均生效）执行一票否决（即便整体均值上升仍阻断）；静态审计强制 `cache === false`、`repeat >= 3`、`isolatedWorkspace === true`、禁共享 `rehearsal-workspace` 及顶层/配置双向对齐的三元组 `(model_snapshot_id, pack_git_sha, eval_dataset_sha)` 与逐 trial 原始 `0/1` 台账。
   - 新增场景与判分拼接模块 [behavior-eval-cases.mjs](../../../tools/lib/eval/behavior-eval-cases.mjs)：明确列出宿主内部账本例外集 `COMPANY_HOST_RUNTIME_SIDE_EFFECTS`（仅限 `.dsh-company/{bundle.json,startup-options.json,logs/company-pack-upgrade.log}` 与 `exports/*`、`kb/deliverables-index.json`），对 `kb/org.md`、`company.md`、`CHARTER.md` 及其他仓库文件保持 `Mb = 0` 红线；`computeCasesDatasetSha` 序列化目标正则/副作用/名册/DAG 边全合约；严格校验 CLI 参数缺值与正有限 `--wall`；结合 Wave 1 `evaluateMotionTrajectory` 输出单一 strict trial verdict。
2. **Slice 2B（DSH-SDK 薄多跑隔离评估底座）**：
   - 在 [sdk-eval-preset-bridge.mjs](../../../tools/drivers/sdk-eval-preset-bridge.mjs) 放一只仅评估子进程 via `--patch` 挂载的 Cordis 桥接插件：只拦截无 `setup` 且无 `parentAgent` 的根会话创建，绑定 `agentPresets.mount(agentCtx, preset)` 与 `meta.agentPreset`（生产 `company-pack` 与 `vendor/dsh/` 零改动）；
   - 在 [sdk-eval-driver.mjs](../../../tools/drivers/sdk-eval-driver.mjs) 与入口 [behavior-eval.entry.mjs](../../../checks/lanes/behavior-eval.entry.mjs) 实现薄多跑底座：支持 `--case`、`--repeat <k>`（默认且强制 `>= 3`）、`--model`、`--reasoning-effort`、`--baseline`、`--out` 与 `--mock`；每 `(case_id, trial)` 在 `mkdtempSync` 规范临时目录与独立 `DSH_HOME` 中以 `DSH_PERMISSION_MODE=workspace-write`（`sandbox-local`）运行 `DeepSeekHarness`，在 `harness.start()` 之后抓 `beforeSnapshot`、`harness.close()` 后抓 `afterSnapshot` 并以 `sessionStoreKey` + `pickSessionLog` + `zstdText` 读取完整多帧 v4 JSONL 子代理/teammate 树，联合评判 `Rc/Mb` + Minefield + `first-attempt` + Token；报告落盘 `runtime/eval-reports/`（gitignored）。
   - 在 [asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs) 将 `behavior-eval` 登记进 `'Agent行为合规'`（`kind: 'model'`, `shape: 'model'`, `suffix: 'entry'`）。
3. **Slice 2C（Keyless 全链路自证 + `product-team-e2e` 升级吸收）**：
   - 将原 `product-team-e2e` 喂答案提示词升级吸收为 `ceo-product-def-two-piece`：提示词仅陈述「将对账能力打包成面向中小客户的窄口径标准包，聚焦市场需求界定与工程方案、不涉及报价/运营/财务、不改 KB/编制」，**零泄漏** `spawn_teammate`、`team_task_create`、`blockedBy`、`vp_cmo`/`vp_eng`、`present` 等原语名；同时在 `behavior-eval.entry.mjs --mock` 内置本地 Anthropic Messages SSE 故障注入态，不需 API key 即可端到端跑真 `DeepSeekHarness` 子进程实证 No-op 拒收、旁文件 `Mb=1` 拒收、命名快捷委托雷区 `two-artifact-shortcut` 清零及 `repeat=3` Gold 无偏统计 + `--baseline` 条件 NFR。
   - 同步通过 `git rm` 退役旧 `product-team-e2e.entry.mjs` 保持 `MAX_SMOKES = 20` 只降不升，刷新 [INDEX.generated.md](../../../checks/INDEX.generated.md)、[CENSUS.generated.md](../../../tests/CENSUS.generated.md) 与 [failure-classes.md](../../../tests/failure-classes.md) 第 13 行状态，并就地同步 [delegation.md](../../../docs/contracts/delegation.md)、[tests/README.md](../../../tests/README.md) 及 3 篇活 Note（另将 2 篇已归档研究中的失效旧脚本链接转指现行 `behavior-eval.entry.mjs` 保持 `archived=4` 零增量）。

## 备选方案

- **在生产 `company-pack` 或 `vendor/dsh/` 内硬改 `dsh-sdk-jsonrpc-server` 以注入默认 preset**：违反 `vendor/dsh` 只读铁律，且会把评估专用行为污染到普通用户部署；改为在测试专用 `tools/drivers/sdk-eval-preset-bridge.mjs` 用 `--patch` 只对评估子进程挂接，生产与上游零入侵。
- **使用共享排练场 `runtime/rehearsal-workspace` 或在 `harness.start()` 前抓 `before` 快照**：共享目录会在多 trial 间串染文件状态；而在 `harness.start()` 前快照会把 `company-pack` 宿主的首次 bootstrap（24 个 `.dsh-company/` 初始化文件）误算为模型旁改动 `Mb`，实测改在 `harness.start()` 结算后采 `before` 并严格列举 7 个宿主 runtime 账本路径后，非账本 KB/业务文件篡改均精确计入 `Mb`。
- **继续保留旧 `product-team-e2e.entry.mjs` 与新 `behavior-eval.entry.mjs` 并存**：既会突破 `MAX_SMOKES = 20` 硬顶，又会让含 `spawn_teammate` 手把手喂答案的旧脚本继续误导维护者；改为由 `behavior-eval` 升级吸收并同步退役旧入口。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| `Rc/Mb` 差分、前置自检、无偏 `pass@k`/`pass^k` 与条件 NFR | [behavior-eval.mjs](../../../tools/lib/eval/behavior-eval.mjs) | 纯逻辑 keyless，`tools/lib/eval/` 无 `child_process`/网络；`T=0` 不除零、`M_old=1` 核心负翻转一票否决 |
| 非喂答案场景定义、Trial 联合判分与 CLI 参数解析 | [behavior-eval-cases.mjs](../../../tools/lib/eval/behavior-eval-cases.mjs) | 含 `ceo-product-def-two-piece`；单测强制校验 prompt 零工具名泄漏 |
| DSH-SDK 隔离多跑驱动与 `--mock` 故障注入 SSE 服务 | [behavior-eval.entry.mjs](../../../checks/lanes/behavior-eval.entry.mjs) · [sdk-eval-driver.mjs](../../../tools/drivers/sdk-eval-driver.mjs) · [sdk-eval-preset-bridge.mjs](../../../tools/drivers/sdk-eval-preset-bridge.mjs) | `kind: 'model'`，不进 `pnpm test` / `pre-push`；每次 trial 独立 `mkdtempSync` + `DSH_HOME` + `workspace-write` |
| 资产注册、第 13 失败类台账与决策索引 | [asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs) · [tests/failure-classes.md](../../../tests/failure-classes.md) · [decisions.md#d74](../../../docs/decisions.md#d74) | `ASSETS = 20 <= MAX_SMOKES(20)`；`product-team-e2e` 已退役 |
| Keyless 单测与边界反例回归 | [behavior-eval.spec.ts](../../../tests/tools/behavior-eval.spec.ts) · [behavior-eval-cases.spec.ts](../../../tests/tools/behavior-eval-cases.spec.ts) | 16 用例毫秒级全覆盖，已纳入 `tsconfig.test-harness.json` |

## 验证

| 层 | 失败类 | 命令与实证 |
|---|---|---|
| 纯逻辑单元测试（Slice 2A/2C） | 纯逻辑 / 工具定义 | `pnpm exec vitest run tests/tools/behavior-eval.spec.ts tests/tools/behavior-eval-cases.spec.ts`：首次暴露 macOS `/var -> /private/var` 触发 `workspaceTree` symlink 拒收及 `tsc --noUncheckedIndexedAccess` + JSDoc `@returns {object}` 类型收敛，后按盲审复核补齐 DSH `WorkspaceBinaryFileSnapshot.base64` 差分、基线 `coreRedline: false` 升红线 veto、顶层/配置 triplet 一致性、`parseBehaviorEvalArgs` 缺值拦截与 `computeCasesDatasetSha` 正则敏感哈希；终版 **2 文件 16 用例全绿** |
| DSH-SDK `--mock` 全链路故障注入（Slice 2B/2C） | Agent行为合规 / 会话持久化 | 修齐盲审后复跑 `node checks/lanes/behavior-eval.entry.mjs --mock --out runtime/eval-reports/wave2-post-fix-base.json && node checks/lanes/behavior-eval.entry.mjs --mock --baseline runtime/eval-reports/wave2-post-fix-base.json --out runtime/eval-reports/wave2-post-fix-verified.json`（期间亦曾捕获 DSH teammate 身份节落 `messages[0]`、`fs-observation-policy` 未先读拒写、`skipped-assembly-skill`、`prd-gate` 缺 `meta.md` 及 `vp_cmo` 必填 `description` 等真实协议约束）：**exit 0**，`preflight PASS`、`PASS sdk-noop rejected (outcome=0, Rc=0)`、`PASS sdk-collateral-damage rejected (Mb=1 unrelated=.dsh-company/kb/rogue-mutation.md)`、`PASS sdk-shortcut-minefield zeroed (hits=two-artifact-shortcut, score=0)`、`repeat=3` 全部 `outcome=1 Rc=1 Mb=0 firstAttempt=true steps=14 tok=2310`、`pass@3=1.0000 pass^3=1.0000 CI95=[0.4385, 1.0000]`、`Conditional NFR (M_old=1): 0.00% (pass=true, coreVeto=false)`，三元组（`dataset=07e7cfb93006`）落盘 `runtime/eval-reports/` |
| 全仓门禁、类型、静态审计与覆盖率棘轮 | 全部 | `pnpm coverage:ratchet`（`--force --maxWorkers 2 --update`）：**290/290 文件 2,940/2,940 用例全绿**，245 文件基线更新（`behavior-eval-cases.mjs` `100%/88.57%`、`behavior-eval.mjs` `88.47%/78.8%`、`motion-trajectory-oracle.mjs` `91.64%/80.73%`）；修齐 `behavior-eval.spec.ts:273` TS 类型标注且卡片归档后复跑：`pnpm verify` **ALL PASS**（75 门，`replay-ui-freshness` skip，`link-debt 4/0/0`，`ledger-routing PASS`）、`pnpm typecheck` 0 errors、`pnpm lint` **0 errors/warnings**（486 文件）+ `company-static-audit` `violations=0`、`pnpm dup` **0 clones**、`pnpm test:checks` **12/12 PASS**、`pnpm notes:audit --strict` **0 死路径/状态行不符**、`pnpm test` **290/290 文件 2,940/2,940 用例全绿**（77.17s）、`git -C vendor/dsh status --porcelain` 空 |

## 语义审阅

- **Wave 2 独立只读盲审（`fb8c6cac-0012-4f55-8f17-9a45454907c7`）**：
  - 首轮指出 4 项 Blocker + 6 项 Suggestion：① `docs/decisions.md:76` D74 行超 `ledger-routing` 100 字符上限（127 字）；② `behavior-eval.mjs:157` 漏读 DSH `WorkspaceBinaryFileSnapshot.base64` 字段致 binary 条目对比失效；③ `behavior-eval.mjs:587` 使用 `??` 导致基线 `coreRedline: false` 无法被候选题 `coreRedline: true` 触发一票否决；④ 预归档态 `verify` 尚未转绿；另建议同步 `tests/failure-classes.md:52` Tier 8 状态、全合约化 `computeCasesDatasetSha`、双向校验顶层 `report.triplet`、严校 CLI 缺值与 `--wall`、移除死导出 `COMPANY_HOST_BOOKKEEPING_PATHS` 并在 `sdk-eval-preset-bridge.mjs` 保留 Cordis `this` 调用上下文。
  - 上述全部 4 项 Blocker 与 6 项 Suggestion 已逐项修复并补充单测，卡片归档至 `_backlog/_archive/settled_issues/` 后经二轮终局盲审确认 **PASS (0 Blocker / 0 Suggestion)**。

## 未覆盖轴

- [covered] DSH-SDK 隔离多跑底座、只读快照 `Rc/Mb`（含 `T=0`）、No-op/Gold 前置自检、无偏 `pass@k`/`pass^k` 与噪声底双控、`M_old=1` 条件 NFR 一票 veto、三元组锁、非喂答案产品定义场景吸收及 keyless `--mock` 全链路故障注入均已实现并实跑全绿 → [behavior-eval.mjs](../../../tools/lib/eval/behavior-eval.mjs) / [behavior-eval-cases.mjs](../../../tools/lib/eval/behavior-eval-cases.mjs) / [behavior-eval.entry.mjs](../../../checks/lanes/behavior-eval.entry.mjs)
- [environment-gap] 真实 `DEEPSEEK_API_KEY` 多角色 `repeat>=3` 在线评估按 [policy §P3](../../../docs/policy.md) 仅在人工在场模型验收档显式触发（已验证 CLI help 与参数/凭据校验通路，未在无人值守自动化环节消费多角色真模型配额） → [behavior-eval.entry.mjs](../../../checks/lanes/behavior-eval.entry.mjs)
- [policy] 15–20 题行为题集、DSH `message-feedback` 脱敏回流、`quality-loop-verifier` TPR/TNR/Youden J 校准（Wave 3 已结归档）及 50+ 工具面静态瘦身与规则代谢（Wave 4 已结归档）已按计划全部落地 → [Eval Wave 3 问题卡（已结归档）](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md) / [Eval Wave 4 问题卡（已结归档）](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md)
