# Agent Note: L4 裁判校准去答卷泄漏、R4/写载体破口收口与豁免到期硬闸

Status: implemented

> Owns: `tools/lib/eval/verifier-calibration.ts#neutralArtifactPathForMethod`
> Pin: `tests/tools/verifier-calibration.spec.ts`
> Supersedes: 无

> 关联：延续 [L4 去考场词 Note](./2026-12-23-l4-behavior-eval-decontamination-and-baseline.md) 与 [L1 结构减熵 Note](../architecture/2026-12-23-l1-structural-subtraction-and-legacy-deletion.md)。

## 问题

15 维深度健康体检与定向破壁核查暴露出四类真实防线缝隙：

1. **L4 裁判校准答卷直漏**：`checks/audit/verifier-calibration-audit.ts` 在 `--live` 模式把 `review-target/${item.id}.md`（即 `cal-good-01.md` / `cal-bad-01.md`）直接写入模型可见 prompt 与工作区路径，且多份金标样本一级标题自带 `(cal-good-XX)` / `(cal-bad-XX)` 或缺陷剧透标题，令裁判 LLM 无需真正审计正文即可从文件名或标题猜中答案；同时缺少 A/B 顺序互换与跨厂商 `--provider` 接线。
2. **R4 静默吞错与 R3 强转绕过**：`checks/lib/company-static-audit.ts` 的 `R4` 未拦截 `catch { return '' | 0 }`、`catch { void 0 }` 与绑定却未引用的 `catch (_e) { /* intentional-fallback: ... */ }`，且 `R4_RATCHET_CAPS` 仅按全仓总和封顶而非逐文件棘轮；`R3` 的 `isAsUnknownAsExpr` 未覆盖 `<T><unknown>x` 尖括号断言。
3. **写入口载体预筛盲区**：`checks/gates/company-root-carriers.ts` 在 AST 检查前先用 `COMPANY_REF` 正则预筛，导致不含 `.dsh-company`/`RUN_BUNDLE_PATHS` 字面量的间接传参 `src/host/**` 写模块可绕过登记。
4. **豁免缺到期与审批人、核心入口强转残留**：`coverage-baseline.json`、`js-mjs-allowlist.json`、`static-audit-baselines.json` 缺少可机读的 `reason + expiresAt/reviewBy + approver` 过期拦截；`for-each-agent.ts`、`src/index.ts` 及头部客户端测试仍保留高密度类型逃逸；`escape-rate-audit` 与 `notes:drift` 缺少可阻断阈值参数。

## 决定

在不修改 `vendor/dsh/`（P0 铁律）且不新增 `checks/gates/` 文件（守 `MAX_GATES` 封顶）的前提下，逐项从确定性与概率双轨封死：

1. **L4 盲评去标签与 A/B 顺序互换**：
   - 在 [verifier-calibration.ts](../../../tools/lib/eval/verifier-calibration.ts) 新增 `neutralArtifactPathForMethod`、`buildVerifierCalibrationPrompt`（`baseline-first` / `artifact-first` 双顺序）、`findCalibrationLabelOrExamLeaks`、`combineOrderSwapVerdicts`（顺序分歧 fail-closed 折算 `unverified`）与 `applyOrderSwapGate`（顺序翻转率超阈强制 `REJECT_FALLBACK_HUMAN_OR_CODE`，防坏件翻转伪装高 TPR），并在 `validateVerifierCalibrationCorpus` 强制校验样本正文与模型可见路径/提示词零标签与考场词泄漏。
   - 清理 [quality-loop-verifier-calibration/items/](../../../snapshots/corpora/quality-loop-verifier-calibration/items/) 全部标题中的 `(cal-good-*)` / `(cal-bad-*)` 与剧透词；在 [verifier-calibration-audit.ts](../../../checks/audit/verifier-calibration-audit.ts)、[sdk-eval-driver.ts](../../../tools/drivers/sdk-eval-driver.ts) 与 [drift-eval.yml](../../../.github/workflows/drift-eval.yml) 接通 `--provider` 与 `--order-swap`。
2. **堵死 `company-root-carriers` 与 `company-static-audit` 破口**：
   - 移除 [company-root-carriers.ts](../../../checks/gates/company-root-carriers.ts) 的 `COMPANY_REF` 预筛，按「明确 FS/safe-file 写原语全量拦 + 短名仅从 `node:fs*` 导入时拦」精确识别 `src/host/**` 写入口，并将 `hub-store.ts` 显式登记进 `EXEMPT`。
   - 在 [company-static-audit.ts](../../../checks/lib/company-static-audit.ts) 补全 `''`/`0`、`void 0`、未引用 catch 绑定变量与 `<T><unknown>x` 识别，将 `srcSilentCatchReturn` / `srcUnfilteredFallbackCatch` / `srcFailOpenUndefined` 迁入 `static-audit-baselines.json` 逐文件棘轮并在 [debt-ceiling.spec.ts](../../../tests/repo/budget/debt-ceiling.spec.ts) 锁定天花板。
3. **统一豁免元数据过期硬闸与 L1 强转清零**：
   - 在 [coverage-baseline.ts](../../../checks/lib/coverage-baseline.ts) 导出单一 `validateExemptionRecord`，统一由 `coverage-baseline`、[naming-contract.ts](../../../checks/gates/naming-contract.ts) 与 `company-static-audit.ts` 强制校核 `reason + expiresAt/reviewBy + approver`（过期即红）。
   - 在 `for-each-agent.ts` 与 `src/index.ts` 用 `ctx.effect`/`ctx.get` 结合 `Reflect.get` 运行时探测与窄化清零全部 `as unknown as`，将 `DeliverablesTabProps`/`LedgerTabProps` 收窄为最小真实契约以同步消除 `company-hq.tsx` 两处强转，并清零 `company-context-wiring.spec.ts` 与 `deliverables-tab-states.spec.ts` 全部 `as never`，同步收紧基线与天花板。
   - 为 [escape-rate-audit.ts](../../../checks/audit/escape-rate-audit.ts) 增加 `--max-circuit-breakers`、为 [notes-audit-probe.ts](../../../probes/analyze/notes-audit-probe.ts) 增加 `--max-drift-days` 失败阻断参数。

## 备选方案

- **在 `checks/gates/` 新建独立豁免门禁或复发熔断门禁**：会突破 `MAX_GATES` 封顶并制造第二事实源；改为并入各自唯一 owner（`coverage-baseline` / `naming-contract` / `company-static-audit` / `escape-rate-audit`），零新增门禁文件。
- **用第三方 YAML 库替换 `packages/company-pack/src/lib/docs/yaml-scalar.ts`**：`packages/company-pack` 浏览器与源码面保持零 runtime 外部依赖契约，且 `yaml-scalar.ts` 已有属性测试钉住 YAML 1.2 转义与边界，强引外部依赖反而破坏零依赖打包面。
- **删除 `snapshots/receipts/` 历史回执**：按 `snapshots/receipts/README.md` 契约，删除冻结历史证据需维护者显式点头，不擅自清理。

## 后果

- **付出**：后续新增任何白名单/豁免条目必须写明 `reason`、`expiresAt`（或 `permanent` + `reviewBy`）与 `approver`，到期必须清债或显式重审续期；新增 `src/host/**` 写文件无论是否含 `.dsh-company` 字面量均须在 `carrier-registry.ts` 登记。
- **买到**：堵死 L4 校准答案泄漏、R4 静默吞错绕过与 host 写入口预筛绕过三条实证破壁，将 R4 债务锁进逐文件棘轮，显著削减核心入口与客户端测试类型逃逸，并为复发熔断与 Note 漂移提供可机判阻断入口。
- **诚实未覆盖面**：真模型 `--live --order-swap` 校准与完整 20 题 `rc.4` 真模型基线仍受人工在场 API 预算约束，未在本次无 key 收口中实跑。

## 验证

- **盲评去泄漏与 A/B 顺序互换**：[verifier-calibration.spec.ts](../../../tests/tools/verifier-calibration.spec.ts) 与 `checks/audit/verifier-calibration-audit.ts --self-test`；若恢复 `review-target/${item.id}`、在样本正文写入 `cal-good-*` 或令顺序互换分歧不折算 `unverified`，断言立即转红。
- **写载体去预筛与非 FS 消歧**：[company-root-carriers.test.ts](../../../tests/checks/company-root-carriers.test.ts) 与 `pnpm verify --only company-root-carriers`；若恢复 `COMPANY_REF` 预筛使无字面量间接写入口逃逸或误伤 `rename`/`open`，门禁立即转红。
- **R4 吞错收口、尖括号强转与豁免过期闸**：[company-static-audit.spec.ts](../../../tests/tools/company-static-audit.spec.ts)、[coverage-baseline.spec.ts](../../../tests/tools/coverage-baseline.spec.ts)、[naming-contract.test.ts](../../../tests/checks/naming-contract.test.ts) 与 [debt-ceiling.spec.ts](../../../tests/repo/budget/debt-ceiling.spec.ts)；若放行 `catch { return '' | 0 }`、`catch { void 0 }`、未引用 `catch (_e)`、过期豁免或上调天花板，检查立即转红。
- **熔断与漂移阻断参数**：[audit-scripts.test.ts](../../../tests/checks/audit-scripts.test.ts) 与 [notes-audit-cli.test.ts](../../../tests/checks/notes-audit-cli.test.ts)；若超阈 `--max-circuit-breakers` 或 `--max-drift-days` 未返回非零退出码，用例立即转红。
- **全仓门禁与真挂载基线**：`pnpm verify`、`pnpm notes:audit --strict`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test:checks`、`pnpm test`、`pnpm coverage:ratchet` 与 `preset.entry` / `client-load.entry`。
