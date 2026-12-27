# Agent Note: 右头验收体系补齐盲读核真、饱和态 Wilson 噪声底、ITT/PP 解释块、双编辑去 Mock 与进程组回收

Status: implemented

> Owns: `tools/lib/eval/verifier-calibration.ts#auditVerifierReadEvidence`
> Pin: `tests/tools/verifier-calibration.spec.ts`
> Supersedes: 无

## 问题

2026-12-26 对本仓右头验收与测试面做实证审计时发现五处会制造假绿或双编辑摩擦的真实缺口：

1. `tests/failure-classes.md` 仍用 2026-12-24 盲化去泄题前的失效成绩（`J=1.0`）背书 Verifier 校准现状，且 `verifier-calibration-audit.ts --live` 未核验 `sessionTree.timeline` 中模型是否真读过目标稿件与方法 skill（盲判也能计 TP）。
2. `behavior-eval-corpus.ts` 与 `verifier-calibration.ts` 的考场禁词表各自为政且漏掉 `arena`/`experiment`/`compare` 等考场词，而 `sdk-eval-driver.ts` 注入到受测会话的路径仍携带 `sdk-eval-preset-bridge.ts`。
3. `behavior-eval.ts` 在全对或全错饱和态下 `pooledWithinCaseSigma === 0` 会令 `evaluateNoiseFloor` 退化为假显著；`behavior-eval.entry.ts` 在单 trial 抛错时直接中止丢失整轮报告，且终端门控一刀切要求 `meanPassPowerK === 1`，未拆 Regression/Capability 分层与 ITT/PP 双切片解释。
4. `duty-host.spec.ts` 存在 9 处未登记 `vi.mock`、`lease-proc.spec.ts` 残留 `vi.mock('node:fs')`，偏离 `docs/testing.md` 两处白名单；`client-face.spec.ts` 与 `client-css.spec.ts` 仍锁内部源码正则与选择器顺序。
5. `client-load.entry.ts`、`preset.entry.ts`、`replay.e2e.ts`、`lane-harness.ts` 与 `cdp-driver.ts` 各自以粗糙 `SIGTERM + sleep` 清理子进程，在 `detached` 启动失败或孙进程滞留时易引发端口占用或临时盘删除竞态。

## 决定

在 100% keyless 且不新增门禁与探针的前提下，补齐右头验收的五项确定性机制：

1. **假证纠偏与 Verifier 盲读核真**：在 `tests/failure-classes.md` 明确标注旧 `J=1.0` 为盲化前作废记录；在 `tools/lib/eval/verifier-calibration.ts` 抽出纯函数 `auditVerifierReadEvidence(timeline, { artifactPath, methodPack })`，要求 `ok !== false` 的目标 `file-read` 与方法包双通道读取（`skill-invoke` 或 `file-read <pack>/SKILL.md`，自动剥离 `@version`），接入 `verifier-calibration-audit.ts --live`（缺证 fail-closed 折算 `unverified` 并阻断）与 `--self-test`。
2. **统一 10 考场禁词上下文表与桥接中性化**：在 `tools/lib/eval/behavior-eval-corpus.ts` 收口 10 类考场上下文模式（含中英 `arena`/`experiment`/`compare`），由 `verifier-calibration.ts` 复用并守住业务词零误杀；将当时的受测驱动桥接文件重命名为 `sdk-session-preset-bridge.ts`（后由 `@deepseek-ai/dsh-sdk-preset` + `agent-preset-registry` 取代）。
3. **饱和态 Wilson 兜底、ITT/PP 双切片与分级门控**：在 `tools/lib/eval/behavior-eval.ts` 为 `SuiteTrialsSummary` 增加 `saturated`、`wilsonPooledSigma` 与 `byTier`（`regression`/`capability`），`evaluateNoiseFloor` 在 `noiseSigma === 0` 时退回 `fallbackSigma`；在 `tools/lib/eval/behavior-eval-cases.ts` 新增 `makeErroredTrialVerdict`（保持 `outcome: 0` 与 `trialError`）、`explain` 归因块（含 `itt` 与 `pp` 双切片）及 `evaluateBehaviorGate`（Regression 与 core-redline 硬拦，Capability 默认仅报数除非显式传 `--strict-capability` 或 `--mock`）；同步为 `scale-budget.spec.ts` 与 `ask-latency-probe.ts` 补 `spread`/归因输出。
4. **双编辑去 Mock 与行为断言升格**：为 `duty-host.ts` 增可选 `deps?: Partial<DutyHostDeps>`、为 `lease.ts` 导出可注入 `readProcStartToken`，清空两份 spec 的全部 `vi.mock` 使全仓仅剩 `docs/testing.md` 两处白名单；将 `client-face.spec.ts` 与 `client-css.spec.ts` 改为真实 Cordis 插件注册与集合等价断言。
5. **统一 POSIX 进程组安全回收与薄 Feature Map**：拆出纯逻辑 `tools/lib/core/process-group.ts`（`detachedSpawnOptions`/`signalProcessGroup`/`terminateProcessGroup`，含 `pid <= 0` 保护、`SIGTERM → graceMs → SIGKILL`、`EPERM` 退回 `child.kill`、`ESRCH` 幂等）与薄驱动 `tools/drivers/process-group.ts`，统一替换 5 处真入口车道与 `cdp-driver.ts`（含启动失败 `try/catch` 回收），并在 `docs/guides/cdp-probe.md` 原地补薄版功能面速查表。

## 技术落点

- 盲读与禁词：`tools/lib/eval/verifier-calibration.ts`、`tools/lib/eval/behavior-eval-corpus.ts`、`checks/audit/verifier-calibration-audit.ts`、`tools/drivers/sdk-eval-driver.ts`、`tests/failure-classes.md`。
- 饱和态与解释块：`tools/lib/eval/behavior-eval.ts`、`tools/lib/eval/behavior-eval-cases.ts`、`checks/lanes/behavior-eval.entry.ts`、`tests/repo/budget/scale-budget.spec.ts`、`probes/analyze/ask-latency-probe.ts`。
- 双编辑清理：`packages/company-pack/src/host/company-node/duty-host.ts`、`packages/company-pack/src/host/run-bundle/lease.ts`、`tests/host/company-node/duty-host.spec.ts`、`tests/host/run-bundle/lease-proc.spec.ts`、`tests/client/wiring/client-face.spec.ts`、`tests/client/ui/client-css.spec.ts`。
- 进程组回收与速查：`tools/lib/core/process-group.ts`、`tools/drivers/process-group.ts`、`checks/lanes/{client-load.entry,preset.entry,replay.e2e}.ts`、`checks/lanes/lib/lane-harness.ts`、`tools/drivers/cdp-driver.ts`、`docs/guides/cdp-probe.md`。

## 备选方案

1. **饱和态噪声底使用固定魔法常数（如 0.05）**：放弃。固定常数不随样本量与重复次数缩放；复用既有 `wilsonInterval` 反推 `wilsonPooledSigma` 直接反映小样本不确定性，且保留原 `noiseSigma` 字段向后兼容。
2. **单 trial 异常直接标记 `outcome: 'error'` 或跳过该 trial**：放弃。改 `outcome` 枚举会破坏既有 `validateTrialRecord` 的 `0 | 1` 契约，而直接跳过会掩盖基建故障；保持 `outcome: 0` + `trialError` 并在 `explain` 并列呈现 ITT 与 PP 既保契约又保透明。
3. **保留 `duty-host.spec.ts` 的 `vi.mock` 并扩写 `docs/testing.md` 白名单**：放弃。内部模块 `vi.mock` 每次重构即触发双编辑假红，还会掩盖 `collaboration-inbox-store` 真实落盘契约；改用可选 `deps` 默认生产实现可在零改动调用方的前提下让测试直跑真实落盘。
4. **新建独立功能面速查文档**：放弃。违反 `one home per fact` 并增加同步维护面；原地合入 `docs/guides/cdp-probe.md` 严守文档预算即可。

## 后果

- **买到**：盲评逃逸、饱和态假显著、trial 异常丢报告、未登记内部 `vi.mock` 漂移与真入口孤儿进程竞态全部被机械钉死；10 类考场禁词单源复用且零误杀业务词。
- **付出**：`duty-host.ts` 与 `lease.ts` 多了一个带生产默认值的可选注入形参；`process-group.ts` 因 `layering.spec.ts` 禁止 `tests/` 导入 `tools/drivers/` 与 `node:child_process`，拆为 `tools/lib/core/` 纯状态机与 `tools/drivers/` 薄包装两层；盲化后带读证据的真模型 Verifier 活跑基线仍需人工在场单独预算执行（未假称已跑）。

## 验证

- `tests/tools/verifier-calibration.spec.ts` 与 `checks/audit/verifier-calibration-audit.ts --self-test`：删掉目标读、方法技能读或置 `ok: false` 即红；10 考场禁词搭配漏拦或业务词误报即红。
- `tests/tools/behavior-eval.spec.ts`、`tests/tools/behavior-eval-cases.spec.ts` 与 `checks/lanes/behavior-eval.entry.ts --mock --repeat 3`：饱和态 `effectiveNoiseSigma` 退回 `0`、trial 异常炸穿或缺失 ITT/PP、Regression 失分放行或 Capability 失分在默认 live 误拦即红。
- `tests/host/company-node/duty-host.spec.ts`、`tests/host/run-bundle/lease-proc.spec.ts`、`tests/client/wiring/client-face.spec.ts`、`tests/client/ui/client-css.spec.ts`：引入未白名单 `vi.mock` 或破坏真实插件注册/样式集合即红。
- `tests/tools/process-group.spec.ts`、`tests/repo/structure/layering.spec.ts` 与真入口烟测 `pnpm smoke:surface`：`SIGTERM` 未退未升 `SIGKILL`、`pid <= 0` 误发组信号、`EPERM` 未降级或真入口清理残留即红。
