---
status: 已结
opened: 2026-12-26
---

# 推敲：右头 Eval 假证与漏洞修补、数字纪律与双编辑清理（P0/P1 · 假证纠正 / Verifier 盲读 / 饱和态与 ITT / 禁词 / Mock 与 PID 清理）

> 立卡：2026-12-26 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — 独立只读子代理（interrogate）盲审 `d074b41c..d44fc4fd` 得 `BLOCKER=0`，并修净 2 WARNING / 2 NIT
>
> **结论/去向**：note — 已落于 [2026-12-26-eval-integrity-explain-the-number-and-double-edit.md](../../../notes/implemented/testing/2026-12-26-eval-integrity-explain-the-number-and-double-edit.md)
> **来源研究**：[围绕两头 Schema 与验收塑形研究题](../../research/shape-data-and-evals-pstack-05/README.md) · [全仓四切面实证基线](../../research/shape-data-and-evals-pstack-05/2026-12-26-repo-baseline-and-impact-audit.md) · [Owner 自我质询与验证计划](../../research/shape-data-and-evals-pstack-05/2026-12-26-owner-interrogation-and-verification-plan.md)
> **兄弟卡**：[W1 传统软件左头止血（P0·已结）](./2026-12-26-pstack05-w1-left-end-schema-and-write-safety.md) · [W3 智能体内容哈希与零误杀守卫下沉（P1）](../../issues/2026-12-26-pstack05-w3-agent-content-hash-guards-and-skill-diet.md) · [W4 维护脚本杠杆与 Skill 反官僚瘦身（P2）](../../issues/2026-12-26-pstack05-w4-maintenance-levers-and-skill-debloating.md)

**问题与期望结果：** 右头验收体系全仓核查暴露出 5 处高杠杆真问题：① [tests/failure-classes.md](../../../tests/failure-classes.md)（L20）仍用 2026-12-24 盲化去泄题前的作废成绩 `J=1.0` 背书 Verifier 校准现状；② [verifier-calibration-audit.ts](../../../checks/audit/verifier-calibration-audit.ts#L224-L243) `--live` 未核查 `sessionTree.timeline` 中是否真调用了 `file-read`（目标稿件）与方法 skill（`skill-invoke` 或 `file-read SKILL.md`），不读文件盲判也能计 TP；③ [behavior-eval.ts](../../../tools/lib/eval/behavior-eval.ts#L593-L605) 在全对/全错时 `pooledWithinCaseSigma === 0` 令 `noiseFloor` 退化，且 [behavior-eval.entry.ts](../../../checks/lanes/behavior-eval.entry.ts#L219-L294) live trial 异常直接 `throw` 丢弃整轮（缺 ITT vs PP 双切片）、终端一刀切 `meanPassPowerK < 1` 不区分 Regression/Capability 且缺 `explain-the-number` 归因；④ 10 考场禁词表两处漏词且不统一，`sdk-eval-preset-bridge.ts` 路径含 `eval`；⑤ [duty-host.spec.ts](../../../tests/host/company-node/duty-host.spec.ts#L116-L197) 未登记 `vi.mock` 掉 9 个内部 host 模块（漂移出 `docs/testing.md` 2 处白名单），`client-face`/`client-css` 残留源码正则锁，且 5 处真入口车道仍用粗糙 `SIGTERM + sleep` 清理子进程。期望结果：100% keyless 补全这 5 类右头验收漏洞并固化单测/自检反证。
**当前情况：** Slice W2-S1 至 W2-S4 及盲审收尾（`f2622287`、`69e789a4`、`c21ae475`、`d44fc4fd`、`8cedaedd`）已全部落地并经独立盲审通过。
**未决问题：** 无（盲化 + 读证据活跑基线按范围排除项留待人工在场单独预算）。
**下一步：** 已关闭归档。

## 范围与排除项

- **范围内（4 个独立切片）**：
  1. **Slice W2-S1 · 假证修正 + Verifier 读取核真 + 10 禁词统一**：
     - 修正 [tests/failure-classes.md](../../../tests/failure-classes.md)（L20），明确标注旧 `J=1.0` 为 2026-12-24 盲化前历史记录、盲化 + `--order-swap` 尚待人工在场活跑；
     - 在 [verifier-calibration.ts](../../../tools/lib/eval/verifier-calibration.ts) 抽纯函数 `auditVerifierReadEvidence(timeline, { artifactPath, methodPack })`，检查目标 `artifactPath` 的 `file-read`（`ok !== false`）与方法包双通道读取（`skill-invoke` 或 `file-read <packName>/SKILL.md`，剥离 `@version`），接入 [verifier-calibration-audit.ts](../../../checks/audit/verifier-calibration-audit.ts#L189-L243) `--live`（缺读证据 fail-closed 折算 `unverified` 并阻断）与 `--self-test`（补 4 条合成 timeline 自检）；
     - 收口 `behavior-eval-corpus.ts` 与 `verifier-calibration.ts` 共用同一套考场上下文禁词表：补齐 `experiment`/`compare`/`arena` + 统一 `test`/`score`/`candidate`/`judge` 上下文短语（**零误杀 11 处 agent-visible 业务词**）；将 [sdk-eval-driver.ts](../../../tools/drivers/sdk-eval-driver.ts#L47) 注入到 `trialRoot/session.patch.yml` 的桥接文件名从 `sdk-eval-preset-bridge.ts` 中性化。
  2. **Slice W2-S2 · `behavior-eval` 饱和态、ITT/PP 双切片与 `explain-the-number`**：
     - [behavior-eval.ts](../../../tools/lib/eval/behavior-eval.ts)：`SuiteTrialsSummary` 新增 `saturated: boolean`、`wilsonPooledSigma: number` 与 `byTier: { regression; capability }`；`evaluateNoiseFloor` 饱和时退回 `wilsonPooledSigma`（保留原 `noiseSigma` 兼容旧断言）；
     - [behavior-eval.entry.ts](../../../checks/lanes/behavior-eval.entry.ts#L219-L294)：trial 级 `try/catch` 捕获异常为结构化 `trialError`（**保持 `outcome: 0`** 100% 兼容 `validateTrialRecord`），报告增 `explain` 块（`plannedTrials`/`executedTrials`/`erroredTrials`/`errorRate`、`itt`/`pp` 双切片、`byTier`、`failedCases`、`retryMaskedCases`、`noiseFloorNote`）；终端门控分层（`regression` 硬拦 `pass^k === 1` + `coreVeto === false`、`capability` 报数不阻塞，新增 `--strict-capability` 且遵循条件展开防破 `parseBehaviorEvalArgs` 严格 `toEqual`）；
     - [scale-budget.spec.ts](../../../tests/repo/budget/scale-budget.spec.ts#L59-L67) 与 [ask-latency-probe.ts](../../../probes/analyze/ask-latency-probe.ts#L142-L189) 补齐 `spread` / 余量或等待归因输出。
  3. **Slice W2-S3 · 双编辑违例清理（去过度内部 Mock 与源码正则锁）**：
     - [duty-host.ts](../../../packages/company-pack/src/host/company-node/duty-host.ts#L52-L60) 增可选 `deps?: Partial<DutyHostDeps>`（默认生产实现，生产调用方零改动），[duty-host.spec.ts](../../../tests/host/company-node/duty-host.spec.ts#L116-L197) 删 9 块 `vi.mock`（`collaboration-inbox-store`/`notice-router`/`duty-shell` 尽量走真实现，网络/轮询/端口副作用走轻 `deps`），并同步核正 [docs/testing.md](../../../docs/testing.md)（L45）mock 白名单（评估给 `lease.ts` 补可选 `readProcText` 以一并清掉 `lease-proc.spec.ts` `vi.mock('node:fs')`）；
     - [client-face.spec.ts](../../../tests/client/wiring/client-face.spec.ts#L55-L76) 与 [client-css.spec.ts](../../../tests/client/ui/client-css.spec.ts#L158-L165) 改可见行为断言，移除锁死 `src/client/index.ts` 正则调用次数与 5 条 `.wk-role-badge` 精确顺序的脆锁。
  4. **Slice W2-S4 · 真入口 PID 进程组安全回收与薄 `feature map`**：
     - 在 `tools/drivers/` 下抽轻量进程组清理模块 `process-group.ts`（复用 [release-process.ts](../../../tools/drivers/release-process.ts#L51-L218) 的 `detached: true` + `-child.pid` + `EPERM`/`ESRCH` + `SIGKILL` 升级），统一替换 `preset.entry.ts`、`client-load.entry.ts`、`replay.e2e.ts`、`lane-harness.ts` 与 `cdp-driver.ts` 的粗糙 `SIGTERM + sleep`；
     - 在 [docs/guides/cdp-probe.md](../../../docs/guides/cdp-probe.md) 原地补薄版用户可见 `feature map`（功能面 → 入口/选择器 → Gotchas → 对应回归命令，严守 `7,680B` 预算与 5% headroom，不建第二份文档）。
- **排除项**：
  - 不建异厂商自动行为裁判平台、不跑三臂 `no-prose` 消融（维持 2026-12-23 决定）；
  - 不在本卡强制烧真模型 key 跑 20 题全量活基线或 `--live --order-swap`（仅要求 `--preflight-only`、`--mock --repeat 3`、`--self-test` 全绿；活跑留待人工在场单独预算）；
  - 不新增第 59 门或第 7 个探针（守 `MAX_GATES = 58`、`MAX_PROBES = 6`），不改 `vendor/dsh/`（§P0）。

## 已知与未决

- **历史 ADR 与否决边界核对**：已核对 [docs/testing.md](../../../docs/testing.md)、[2026-12-23 L4 净化 Note](../../../notes/implemented/testing/2026-12-23-l4-behavior-eval-decontamination-and-baseline.md)、[2026-12-24 盲校 Note](../../../notes/implemented/testing/2026-12-24-blind-verifier-calibration-and-ratchet-hardening.md)、[2026-12-25 Gate 治理 Note](../../../notes/implemented/process/2026-12-25-gate-verdict-and-exemption-governance.md) 与 [2026-12-21 否决 diff-mutation Note](../../../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)。
- **已查实 4 处精确边界**：① 11 处 agent-visible 业务词绝不可被裸词误杀；② `validateTrialRecord` 强校验 `outcome: 0 | 1`；③ `parseBehaviorEvalArgs` 单测严格 `toEqual`，未传 flag 禁产 `undefined` 键；④ `tools/drivers/` 被 `face-boundaries` 允许 `checks/lanes/` 与 `probes/` 导入，且不触发 `script-triggers`/`script-index`。

## 方案与取舍

- **为什么用 Wilson 导出等效标准误做饱和态噪声底，而不是硬编码固定阈值？** `wilsonInterval` 与 `DEFAULT_Z_95` 已存在于 `behavior-eval.ts`，直接反映小样本 `repeat=3` 的真实统计不确定性（`M=20, n=3` 时 `2σ ≈ 0.064`），比固定魔法常数更有数学解释力。
- **为什么在 `cdp-probe.md` 原地补薄版 `feature map` 而不新建文档？** 遵守 `one home per fact` 与文档预算治理，避免制造新的同步债。

## 事实与读者

- 事实（新增/修改）：Verifier 校准真实状态声明、`auditVerifierReadEvidence`、共享上下文禁词表、`behavior-eval` 饱和态/ITT/PP/`explain` 块、`DutyHostDeps` 注入接口、`process-group` 清理原语、薄 `feature map`。
- 唯一入口：`tools/lib/eval/behavior-eval-corpus.ts`、`tools/lib/eval/verifier-calibration.ts`、`tools/lib/eval/behavior-eval.ts`、`packages/company-pack/src/host/company-node/duty-host.ts`、`docs/guides/cdp-probe.md`。
- 读载体 / 写载体：`checks/lanes/behavior-eval.entry.ts`、`checks/audit/verifier-calibration-audit.ts`、真入口车道与浏览器探针、`tests/tools/` 与 `tests/host/`。
- 环境坏法：未读文件盲评假阳、trial 超时丢全轮报告、`sigma=0` 假显著、孤儿 web/chrome 进程抢端口或 `ENOTEMPTY` 删盘竞态、内部重构触发假红。

## 动筋骨执行流程与分层测试计划

1. **开工前基线验证**：
   - 先跑 `pnpm test -- tests/tools/behavior-eval*.spec.ts tests/tools/verifier-calibration*.spec.ts tests/host/company-node/duty-host.spec.ts && npx tsx checks/lanes/behavior-eval.entry.ts --preflight-only && npx tsx checks/audit/verifier-calibration-audit.ts --self-test` 确认现状绿基线。
2. **逐切片红→绿施工律（每切片独立 commit）**：
   - **W2-S1（假证 + 盲读 + 禁词）**：先写 4 条 `auditVerifierReadEvidence` 红测（双读绿 / 漏读 artifact 红 / 漏读 methodPack 红 / `ok: false` 红）与禁词正负例（11 业务词必绿、`compare candidates`/`eval experiment`/`blind arena` 必红），改实现至绿；改桥接文件名后验证 `behavior-eval-corpus.spec.ts` 与 `--mock --repeat 3` 全绿。
   - **W2-S2（饱和态 + ITT/PP + explain）**：先写 `repeat=3` 全对/全错 `saturated===true && effectiveNoiseSigma > 0` 红测、trial 异常写 `trialError` 且 `outcome===0` 且 `itt < pp` 红测、Regression vs Capability 分层门控红测；改实现至绿，复跑 `behavior-eval.spec.ts`、`behavior-eval-cases.spec.ts`、`--preflight-only`、`--mock --repeat 3`。
   - **W2-S3（双编辑清理）**：移除 `duty-host.spec.ts` 9 块 `vi.mock` 并验证全部 4 条异常分支仍全绿；对 `client-face.spec.ts` 与 `client-css.spec.ts` 做双编辑实证（改内部顺序/helper 必绿、破坏真实行为必红）；全仓检索 `vi.mock(` 与 `docs/testing.md` 白名单 100% 一致。
   - **W2-S4（PID 进程组清理 + `feature map`）**：先为 `process-group` 写子进程树退出、`SIGKILL` 升级、`ESRCH` 幂等单测（红→绿），再接入 5 处车道与 `cdp-driver`；实跑 `client-load.entry.ts` 与 `preset.entry.ts` 确认结束后零残留子进程；补 `cdp-probe.md` 后跑 `doc-budget` 确认满足 5% headroom 与 350 字单行墙。
3. **收口验证与独立盲审（§P5）**：
   - 全跑 `pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm coverage:ratchet`；
   - 派无历史上下文只读独立子代理跑 `interrogate` 实跑破壁盲审（重点核查 `behavior-eval.entry.ts --mock --repeat 3`、`verifier-calibration-audit.ts --self-test`、桥接文件名重命名后的全引用清零与 `cdp-probe.md` 预算），至 `BLOCKER = 0`。
4. **Stop-the-Line 拉停条件**：
   - 禁词表误伤任意现有语料样本、`behavior-eval` 改字段破坏 `validateTrialRecord` 或 `parseBehaviorEvalArgs` 既有契约、或 `process-group` 在 macOS 沙箱下触发 `EPERM` 未降级导致进程泄漏 → 立刻停步修净或整片回滚。

## 验收标准

| 面 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| 假证纠正、Verifier 盲读与 10 禁词 | `pnpm test -- tests/tools/behavior-eval-corpus.spec.ts tests/tools/verifier-calibration.spec.ts tests/tools/verifier-calibration-coverage.spec.ts && pnpm exec tsx checks/audit/verifier-calibration-audit.ts --self-test` | `failure-classes.md` 不再用泄题前 `J=1.0` 背书现状；`auditVerifierReadEvidence` 拦截漏读 artifact/methodPack 与 `ok:false`；11 处业务词零误报且 10 禁词考场搭配全拦；驱动桥接路径零 `eval` 词 | 漏读仍判 TP、业务词误报、考场搭配逃逸或残留 `sdk-eval-preset-bridge` → 红 |
| 饱和态、ITT/PP 与数字纪律 | `pnpm test -- tests/tools/behavior-eval.spec.ts tests/tools/behavior-eval-cases.spec.ts tests/repo/budget/scale-budget.spec.ts && pnpm exec tsx checks/lanes/behavior-eval.entry.ts --preflight-only && pnpm exec tsx checks/lanes/behavior-eval.entry.ts --mock --repeat 3` | 全对/全错 `saturated=true` 且 `effectiveNoiseSigma > 0`；trial 异常落盘 `trialError`（`outcome=0`）并输出 ITT/PP 与 `explain` 块；Regression/Capability 分层门控正确；`scale-budget` 输出 spread | `sigma=0` 假显著、trial 异常炸穿丢报告或既有单测契约破裂 → 红 |
| 双编辑标尺与白名单对齐 | `pnpm test -- tests/host/company-node/duty-host.spec.ts tests/client/wiring/client-face.spec.ts tests/client/ui/client-css.spec.ts` | `duty-host.spec.ts` 零 `vi.mock`；全仓 `vi.mock(` 清单与 `docs/testing.md` 声明完全对齐；`client-face`/`client-css` 改内部不红、破行为必红 | 未登记 `vi.mock` 残留或源码正则脆锁未清 → 红 |
| PID 进程组回收与全仓门禁 | `pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm coverage:ratchet && source tools/dev/env.sh && pnpm smoke:surface` | 5 处车道与 `cdp-driver` 统一走进程组回收（含 `EPERM` 降级与 `SIGKILL` 升级单测）；`cdp-probe.md` 过 `doc-budget`；58/58 门与真入口烟测全绿 | 进程组清理缺测、`face-boundaries` 违规、`doc-budget` 超限或真入口孤儿残留 → 红 |

## 落地证据

- **改了哪些系统面（路径）**：
  - W2-S1（`f2622287`）：`tests/failure-classes.md`、`tools/lib/eval/verifier-calibration.ts`、`tools/lib/eval/behavior-eval-corpus.ts`、`checks/audit/verifier-calibration-audit.ts`、`tools/drivers/sdk-session-preset-bridge.ts`（原 `sdk-eval-preset-bridge.ts`）、`tools/drivers/sdk-eval-driver.ts`、`tests/tools/{behavior-eval-corpus,verifier-calibration}.spec.ts`
  - W2-S2（`69e789a4`）：`tools/lib/eval/behavior-eval.ts`、`tools/lib/eval/behavior-eval-cases.ts`、`checks/lanes/behavior-eval.entry.ts`、`tests/tools/{behavior-eval,behavior-eval-cases}.spec.ts`、`tests/repo/budget/scale-budget.spec.ts`、`probes/analyze/ask-latency-probe.ts`
  - W2-S3（`c21ae475`）：`packages/company-pack/src/host/company-node/duty-host.ts`、`packages/company-pack/src/host/run-bundle/lease.ts`、`tests/host/company-node/duty-host.spec.ts`、`tests/host/run-bundle/lease-proc.spec.ts`、`tests/client/wiring/client-face.spec.ts`、`tests/client/ui/client-css.spec.ts`
  - W2-S4 + 盲审收口（`d44fc4fd`、`8cedaedd`）：`tools/lib/core/process-group.ts`、`tools/drivers/process-group.ts`、`checks/lanes/{client-load.entry,preset.entry,replay.e2e}.ts`、`checks/lanes/lib/lane-harness.ts`、`tools/drivers/cdp-driver.ts`、`docs/guides/cdp-probe.md`、`tests/tools/process-group.spec.ts`
- **实跑命令与结果**：
  - `pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm verify && pnpm notes:audit --strict` → ALL PASS（58/58 门绿，`company-static-audit` 0 violations，`jscpd` 0 clones，31/31 check tests）
  - `pnpm coverage:ratchet` → PASS（459 文件 / 5014 单测全绿，零覆盖率倒退）
  - `pnpm exec tsx checks/audit/verifier-calibration-audit.ts --self-test` → PASS（18 items, 3 clean prompts, antiOffsetting=blocked）
  - `pnpm exec tsx checks/lanes/behavior-eval.entry.ts --preflight-only && pnpm exec tsx checks/lanes/behavior-eval.entry.ts --mock --repeat 3` → ALL PASS（输出 `Explain` 与 Wilson 饱和态噪声底）
  - `source tools/dev/env.sh && pnpm smoke:surface` → ALL PASS（`client-load` + `preset` + `replay` 5/5，真进程组清理零孤儿）
  - 独立只读子代理（`W2 Independent Interrogate Reviewer`）盲审 `d074b41c..d44fc4fd` 得 `BLOCKER: 0`，2 条 WARNING（启动失败进程组回收、`pid <= 0` 保护）与 2 条 NIT 全部修复并通过复验。

## 关闭条件

Slice W2-S1 至 W2-S4 全部独立提交、经无历史上下文只读独立子代理 `interrogate` 盲审至 `BLOCKER = 0`，上表命令实跑全绿并在 `notes/implemented/testing/` 落成带 `Owns`/`Pin` 的决定 Note 后，翻 `可关闭：是` 同变更归档进 `_archive/settled_issues/`。
