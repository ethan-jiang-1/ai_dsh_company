# Agent Note: Flake 可观测性、等待面收敛与 CI 成本治理

Status: implemented

> Owns: `checks/lib/flake-report.ts`
> Pin: `tests/tools/flake-report.spec.ts`
> Supersedes: 部分 notes/implemented/process/2026-12-13-closing-cost-ci-cache-and-flake-governance.md

> 批准：2026-12-24 用户单卡收口授权（`/goal` 连续落地 S1–S5；实测改善对照账见对应 `2026-12-24-flake-observability-wait-and-ci-cost-governance` 问题卡）

## 问题

1. **CI vendor 产物缓存闭环缺口与无失败现场留档**：`vendor-full-v2` 的定深缓存路径遗漏 `vendor/dsh/vendor/*/*/lib` 与 `vendor/dsh/packages/*/*/native/bin`，命中后 `setup.ts --check` 静默回退全量重建；全部工作流缺少 `if: failure()` 诊断上传。
2. **确定性测试缺少零侵占观测与重复性诊断**：无慢文件 Top-N 摘要、无失败 JSON 留档、无 opt-in `--repeat` 统计、无 `retry: 0` 配置及用例守卫，且 worker 未钉住 `TZ` 与外层 `DSH_COMPANY_HOME`。
3. **活体并发 flake 与字面量固定等待簇**：`hub-duty.spec.ts` 依赖真实时钟退避差值、`hub-docs.spec.ts` 存在大量固定 sleep 且 `hub-docs.ts` 关闭时不中断 `pollMs` 等待，同类脆弱等待波及 `duty-shell`、`hub-server`、`cultivation-data`、`attention-tab`、`attention-source`、`dev-instance-and-probe` 与 `company-entry` 停机逻辑。
4. **预算依据陈旧与周度重复全测**：`fresh-clone.yml` 的 `setup-macos` 重复跑全量单测与 `coverage-ratchet.ts`，`asset-lanes.ts` 仍保留旧耗时注释，缺少空闲暖机中位数与单双作业固定开销账。

## 决定

1. **CI 缓存目录闭环、非静默回退与四工作流失败上传**：
   - 在 [vendor-artifacts.ts](../../../tools/lib/release/vendor-artifacts.ts) 导出纯 `node:fs` 的产物目标与 glob 覆盖检查原语（`isGeneratedVendorArtifactPath`、`collectVendorBuildArtifactTargets`、`cacheGlobToRegExp`、`findUncoveredVendorCacheTargets`），由 [ci-cache-hygiene.spec.ts](../../../tests/repo/release/ci-cache-hygiene.spec.ts) 强制验证定深路径闭环覆盖全量构建目标（`vendor-full-v3` 与 `vendor-types-v3` 均纳入二级 `vendor/*/*/lib`，`vendor-full-v3` 纳入 `packages/*/*/native/bin`）。
   - [ci.yml](../../../.github/workflows/ci.yml)、[drift-eval.yml](../../../.github/workflows/drift-eval.yml) 与 [fresh-clone.yml](../../../.github/workflows/fresh-clone.yml) 在缓存预检失败回退时输出 `::warning::` 与 `$GITHUB_STEP_SUMMARY`；全部四条工作流执行运行态测试或构建的作业追加 `if: failure()` 的 `actions/upload-artifact@v4`（`if-no-files-found: ignore`、`retention-days: 7`，仅收已登记 `RUNTIME_SLOTS` 目录；`fresh-clone.yml` 仅跑静态 `verify` 的 `install-verify` 豁免）。
2. **零侵占观测仪表、opt-in `--repeat` 与环境卫生**：
   - 新增纯逻辑模块 [flake-report.ts](../../../checks/lib/flake-report.ts) 与只读审计入口 [flake-audit.ts](../../../checks/audit/flake-audit.ts)，保持 `"test": "vitest run"` 不变且零新增门禁、冒烟或探针配额；失败报告写入 `runtime/reports/test/`（登记入 [prune-runtime.ts](../../../tools/repo/prune-runtime.ts) 与 [runtime.md](../../../docs/contracts/runtime.md) 七天 TTL），成功 run 清理旧失败 JSON，任一轮失败总退出码非零并按 `first-attempt`、`pass^k`、`flaky` 与 `always-failed` 汇报（绝不洗绿）。
   - [coverage-ratchet.ts](../../../checks/audit/coverage-ratchet.ts)、`ci.yml` 与 `fresh-clone.yml` 接入慢文件 Top-N 摘要与失败 JSON 留档；[vitest.config.ts](../../../vitest.config.ts) 与 [vitest.checks.config.ts](../../../vitest.checks.config.ts) 显式声明 `retry: 0`，由 [skip-budget.spec.ts](../../../tests/repo/budget/skip-budget.spec.ts) 拦截 config 与用例级 `retry` 注入；[test-proxy-env.ts](../../../tests/support/test-proxy-env.ts) 固定 `TZ=UTC` 并清除外层 `DSH_COMPANY_HOME`。
3. **退出立即中断与等待簇收敛**：
   - [hub-docs.ts](../../../packages/company-pack/src/host/company-node/hub-docs.ts) 复用 [hub-duty.ts](../../../packages/company-pack/src/host/company-node/hub-duty.ts) 的 `sleepWithSignal`，在 `stop()` 时立即中断 `pollMs` 休眠。
   - 收敛 `hub-duty`（`vi.useFakeTimers()` 精确断言退避与零毫秒中断）、`hub-docs`（`trackBridgeFetch.waitCycles` 与 `utimesSync`）、`duty-shell`、`hub-server`、`cultivation-data`、`attention-tab`、`attention-source`（顺带修复缺失 `subscribe()` 掩盖的假绿）及 `dev-instance-and-probe` 的盲等待为条件等待或显式门控；[company-entry.entry.ts](../../../checks/lanes/company-entry.entry.ts) 改为等待真实子进程 `exit` 事件并配超时 `SIGKILL` 升级。
4. **周度去重与预算裁决**：
   - [fresh-clone.yml](../../../.github/workflows/fresh-clone.yml) `setup-macos` 去掉重复全量单测步骤，前置单次 `coverage-ratchet.ts`（同时承担 fail-fast、慢文件摘要、失败留档与 V8 棘轮）。
   - [asset-lanes.ts](../../../tools/lib/core/asset-lanes.ts) 保留 `VITEST_FULL_FALLBACK_RELATED` 与 `VITEST_FULL_FALLBACK_TARGETED` 阈值并更新过期耗时注释；`ci.yml` 保持单作业 `ci-macos`（拆出第二作业须重复承担全套检出、安装与缓存恢复固定开销）；`vitest.config.ts` 与 `vitest.checks.config.ts` 维持既有 `maxWorkers` 与 `testTimeout`。
   - **不建 `.skip` quarantine 白名单**，不引入预测选测模型，不混淆确定性 flake 与 L4 `drift-eval.yml`。

## 备选方案

- **改动 `package.json` 的 `test` 脚本包一层 JSON 包装器**：会破坏 `layering.spec.ts` 对 `"test": "vitest run"` 的约束并污染本地交互输出，不采纳。
- **使用 `retry` 或裸 `.skip` quarantine 白名单消化偶发红灯**：违反 [testing.md](../../../docs/testing.md) 证据纪律并掩盖并发退化，不采纳。
- **将 `ci.yml` 拆成测试与真浏览器两个并行作业**：单作业固定前置开销显著且 `docs_only` 与 `run_mount` 已分流非挂载提交，拆作业只会抬高 macOS runner 计费，不采纳。
- **继续保留 `fresh-clone.yml` 的 `vitest run` 与 `coverage-ratchet.ts` 双跑**：无新增发现面却白耗一次完整单测时长，不采纳。

## 后果

- **买到**：远端 `vendor-full-v3` 缓存命中后跳过全量 vendor 重建并消除静默回退；四条工作流失败时自动留档诊断产物；本地与 CI 可直接读取慢文件摘要、失败 JSON 与重复性诊断且不侵占主测试入口；并发压测下热点簇稳定零抖动，并顺带暴露了 `attention-source.spec.ts` 的漏订阅假绿。
- **边界与代价**：
  1. 若未来 `vendor/dsh` 再新增未覆盖目录深度，[ci-cache-hygiene.spec.ts](../../../tests/repo/release/ci-cache-hygiene.spec.ts) 与 `setup.ts --check` 会阻断提醒同步定深路径；
  2. `flake-audit` 属 opt-in 只读审计入口，不进默认 `pnpm test` 与 `pre-push` 热路径；
  3. 仅在极少数确实无法即时修复的外部故障场景下，才另立带 owner、上限与到期 fail-closed 的独立隔离规则；
  4. 本卡不触及 L4 概率行为评估（[behavior-eval.entry.ts](../../../checks/lanes/behavior-eval.entry.ts)）。

## 验证

- **缓存闭环、回退告警与失败留档**：[vendor-artifacts.spec.ts](../../../tests/tools/vendor-artifacts.spec.ts)、[ci-cache-hygiene.spec.ts](../../../tests/repo/release/ci-cache-hygiene.spec.ts) 与 [runtime-layout.spec.ts](../../../tests/repo/structure/runtime-layout.spec.ts)（删除任意二级或 `native/bin` 定深路径、恢复 `**`、移除回退告警或缺少 `if: failure()` 上传即红）。
- **观测逻辑、`--repeat` 诊断与 `retry: 0` 守卫**：[flake-report.spec.ts](../../../tests/tools/flake-report.spec.ts)、[flake-audit.test.ts](../../../tests/checks/flake-audit.test.ts)、[skip-budget.spec.ts](../../../tests/repo/budget/skip-budget.spec.ts)、[layering.spec.ts](../../../tests/repo/structure/layering.spec.ts)、[test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts) 与 [coverage-ratchet-retry.spec.ts](../../../tests/tools/coverage-ratchet-retry.spec.ts)（失败被洗绿、旧失败报告未清理、注入 `retry:` 配置或改写 `"test": "vitest run"` 即红）。
- **等待面收敛与退出中断**：[hub-duty.spec.ts](../../../tests/host/company-node/hub-duty.spec.ts)、[hub-docs.spec.ts](../../../tests/host/company-node/hub-docs.spec.ts)、[duty-shell.spec.ts](../../../tests/host/company-node/duty-shell.spec.ts)、[hub-server.spec.ts](../../../tests/host/hub/hub-server.spec.ts)、[cultivation-data.spec.ts](../../../tests/client/cultivation/cultivation-data.spec.ts)、[attention-tab.spec.ts](../../../tests/client/tabs/attention-tab.spec.ts)、[attention-source.spec.ts](../../../tests/client/wiring/attention-source.spec.ts)、[dev-instance-and-probe.test.ts](../../../tests/checks/dev-instance-and-probe.test.ts) 与 [company-entry.entry.ts](../../../checks/lanes/company-entry.entry.ts)（退避固定化、禁用中断唤醒、放行墓碑复活或破坏双根 TOCTOU 保护即红）。
- **门禁与真实挂载**：`pnpm verify --no-cache`、`pnpm notes:audit --strict`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test`、`pnpm test:checks`、`pnpm coverage:ratchet --force` 与 `checks/lanes/preset.entry.ts`。
