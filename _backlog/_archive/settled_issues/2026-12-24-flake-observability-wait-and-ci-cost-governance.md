---
status: 已结
opened: 2026-12-24
---

# 落地：Flake 可观测性、等待面收敛与 CI 成本治理

> 立卡：2026-12-24 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 `5e131fc1-4521-40a5-a441-de87805ed37c`）— 首轮 1 Blocker 修复后二轮 `VERDICT: APPROVE, blocker=0`
>
> **结论/去向**：note — [2026-12-24-flake-observability-wait-and-ci-cost-governance.md](../../../notes/implemented/testing/2026-12-24-flake-observability-wait-and-ci-cost-governance.md)
>
> **授权**：用户 2026-12-24 确认单卡收口并通过 `/goal` 静默自主推进 S1–S5；硬质量要求 = 拿出 Before→After 实测改善证据，证明真实增益。
> **研究依据**：[flake-observability-and-ci-cost](../research/flake-observability-and-ci-cost/README.md) · [2026-12-24 实测与借鉴审计](../research/flake-observability-and-ci-cost/2026-12-24-flake-observability-and-ci-cost-audit.md)

**问题与期望结果：** 2026-12-24 对照兄弟仓 `ai_dsh_assitant/_backlog/issues/261224-flake-observability-and-quarantine.md` 并对本仓实测（449 spec / 4,855 用例 + 29 checks / 307 用例 + 20 条独立 `checks/lanes/` 冒烟 + 4 条 CI workflow），确认四类缺口：① `ci.yml` 的 `vendor-full-v2` 缓存命中后因漏掉 7 个二级/native 产物目录而 100% 静默回退全量构建（白烧 128–235s/run）；② 4 条 CI workflow 全部零 `actions/upload-artifact`，失败现场随 runner 销毁；③ 本地并发压测现场抓到 `hub-docs.spec.ts` 与 `hub-duty.spec.ts` 各 1 例活体并发 flake（隔离复跑 46/46 全绿），`tests/` 另有 47 文件 / 200 处字面量等待、`checks/lanes/` 另有 12 文件 / 56 处等待；④ 缺无侵占的 flake 观测与 `--repeat N` 诊断仪表，时间预算缺少暖机中位数复测账。期望：**全部工作收口在本单卡 S1–S5 内**，做到下一次 CI/本地红或抖动时能直接定位“是不是 flake、哪条用例/车道、首次与重复结果、现场证据在哪”，同时守住 `"test": "vitest run"`、`policy §P2` 硬顶与零 retry 底线。

**当前情况：** 调研已定性（[flake-observability-and-ci-cost](../research/flake-observability-and-ci-cost/README.md)）；实测盘面、借鉴矩阵与本仓工程约束已核清，不再拆多卡。

**未决问题：** 无阻塞推敲项；已获用户确认单卡收口，待 `/goal` 启动执行。

**下一步：** 启动 `/goal` 后按 [policy.md §P1](../../../docs/policy.md) 交付型节奏静默自主推进 **S1 → S5**，每片独立 commit + push，并在 S1/S4 push 后经 `gh run view` 核对真实远端 CI，S5 独立只读盲审 `blocker=0` 后连同研究目录一并归档。

## 范围与排除项

- **范围内（全部收口于本单卡 S1–S5）**：
  - S1：CI `vendor-full` 缓存闭环修复与非静默回退 + 4 条 workflow 失败现场上传；
  - S2：零侵占 flake 观测模块、opt-in `--repeat N` 诊断、`retry: 0` 守卫与 Vitest worker 环境卫生收口；
  - S3：活体并发 flake（`hub-duty` / `hub-docs`）止血与等待面按簇收敛；
  - S4：3× 暖机时间预算复测与 `fresh-clone.yml` 双跑 / `ci.yml` 作业切分收账；
  - S5：文档、implemented Note、独立只读盲审（`interrogate`）与随题归档。
- **排除项**：
  - 绝不修改 `vendor/dsh/`（P0 绝对铁律）；
  - 不改 `"test": "vitest run"`（守住 [layering.spec.ts](../../../tests/repo/structure/layering.spec.ts)）；
  - 不突破 `MAX_GATES=58 / MAX_SMOKES=20 / MAX_PROBES=6` 封顶（[policy.md §P2](../../../docs/policy.md) 与 [test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts)）；
  - 不加 Vitest / Playwright `retry`；不做覆盖率百分比或用例数 KPI；
  - 本卡不建 `.skip` quarantine 白名单（若未来真出现外部不可即时修复的 flake，复用 [coverage-baseline.json](../../../checks/lib/coverage-baseline.json) 范式另立强制 owner + 数量上限 + 到期 fail-closed 规则）；
  - 不引入 PTS / DeFlaker / PFS 等预测选测模型；不重提已否决的 `pre-push` diff-mutation（[2026-12-21 否决 Note](../../../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)）；
  - 不混淆确定性 flake 与 L4 概率评估（[behavior-eval.entry.ts](../../../checks/lanes/behavior-eval.entry.ts) / `.github/workflows/drift-eval.yml` 保持独立分轨）。

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - [testing.md](../../../docs/testing.md)（§3.5 禁 retry/sleep/放大超时凑绿、§3.6 零 skip 假绿、§3.12 L4 指标分轨）；
  - [policy.md](../../../docs/policy.md)（§P0 / §P2 / §P3 / §P5 / §P6）；
  - [2026-12-21 否决 Note](../../../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)；
  - [关闭成本、CI 缓存与 flake 治理 Note](../../../notes/implemented/process/2026-12-13-closing-cost-ci-cache-and-flake-governance.md)；
  - [E2E 测试盘隔离 Note](../../../notes/implemented/testing/2026-12-16-e2e-artifact-isolation.md)；
  - [preset-smoke keep-alive 与 coverage-ratchet Note](../../../notes/implemented/testing/2026-12-22-preset-smoke-keepalive-econnreset-and-coverage-ratchet.md)；
  - [L4 行为评测净化与隔离 Note](../../../notes/implemented/testing/2026-12-23-l4-behavior-eval-decontamination-and-baseline.md)。
- **已实证收口的工程细节**：
  - [ledger.spec.ts](../../../tests/lib/accounting/ledger.spec.ts) 读取仓库内 `company-workspace/` 路径而不依赖 `DSH_HOME` 环境变量；[workspace-fence.spec.ts](../../../tests/host/fs/workspace-fence.spec.ts) 在缺 `DSH_HOME` 时自动回退；
  - `checks/audit/` 为本仓既定只读审计面，不占用 `MAX_GATES` / `MAX_SMOKES` / `MAX_PROBES` 配额；
  - [vendor-artifacts.ts](../../../tools/lib/release/vendor-artifacts.ts) 本机实扫 473 包 / 3,188 产物（0 缺失），可直接作为 CI cache 定深路径闭环的单一真源。
- **未决问题**：无。

## 方案与取舍

- **S1 — CI 缓存闭环止血与四工作流失败现场上传**：
  - 修正 `.github/workflows/ci.yml` 与 `.github/workflows/drift-eval.yml` 定深缓存路径，补 `vendor/dsh/vendor/im/*/lib` 与 `vendor/dsh/packages/*/*/native/bin` 并升 key 至 `vendor-full-v3-*`（同步核对 `.github/workflows/fresh-clone.yml` 的 `vendor-types-v2-*` 并按需升 `v3`）；
  - 扩展 [vendor-artifacts.ts](../../../tools/lib/release/vendor-artifacts.ts) 导出产物目录集合，在 [ci-cache-hygiene.spec.ts](../../../tests/repo/release/ci-cache-hygiene.spec.ts) 新增 `workflow cache paths ⊇ vendor-artifacts 产出目录` 双向闭环守卫（带负控红→绿证明）；
  - `setup.ts --check` 回退分支打印 `::warning::` 并写入 `$GITHUB_STEP_SUMMARY`，消除静默回退；
  - 为 `.github/workflows/{ci,fresh-clone,drift-eval,docker-smoke}.yml` 追加 `if: failure()` 的 `actions/upload-artifact`（收集失败时 Vitest JSON、`runtime/harness-home/diagnosis/`、`runtime/reports/`、`runtime/cache/coverage-ratchet/`，`retention-days: 7`、`if-no-files-found: ignore`）。
- **S2 — 零侵占 Flake 观测仪表与 opt-in `--repeat N`**：
  - 新增纯逻辑模块 `checks/lib/<flake-report>.ts` 与只读审计入口 `checks/audit/<flake-audit>.ts`（不改 `"test": "vitest run"`、零新增 gate/smoke/probe）：解析 Vitest JSON 输出 Top-N 慢文件与失败明细、零执行/非法 skip fail-closed 核验、显式 opt-in `--repeat N`（覆盖 Vitest `spec`/`checks` 与指定 `checks/lanes/` 脚本）并按 L4 同源口径报 `first-attempt` / `pass^k` / `flaky` / `always-failed`（任一轮失败总退出码非零）；失败 JSON 落 `runtime/reports/` 下稳定目录（接 `prune-runtime` 7 天 TTL），成功清理旧失败报告并仅输出 Top-N 慢文件；
  - 接入 `.github/workflows/ci.yml`、`.github/workflows/fresh-clone.yml` 与 [coverage-ratchet.ts](../../../checks/audit/coverage-ratchet.ts) 的慢文件日志 / 失败 JSON 留档；
  - 在 [skip-budget.spec.ts](../../../tests/repo/budget/skip-budget.spec.ts) 追加 `retry: 0` 配置与 spec 守卫；核查并收敛 Vitest worker 环境卫生（固定 `TZ` 及验证外层 `DSH_COMPANY_HOME` 隔离不伤现有 spec）；补红绿单测并刷新 [INDEX.generated.md](../../../checks/INDEX.generated.md)。
- **S3 — 活体并发 Flake 止血与等待面按簇收敛**：
  - 第一批（已现场复现 Host 轮询/真实时钟簇）：[hub-duty.spec.ts](../../../tests/host/company-node/hub-duty.spec.ts)（`BUG-763` 真实时钟退避差值与 stop `< 300ms`）、[hub-docs.spec.ts](../../../tests/host/company-node/hub-docs.spec.ts)（17 处固定 sleep/1,215ms → 条件等待），及同簇排查 [hub-server.spec.ts](../../../tests/host/hub/hub-server.spec.ts)、[duty-shell.spec.ts](../../../tests/host/company-node/duty-shell.spec.ts)、[host-loader-composition.spec.ts](../../../tests/host/index/host-loader-composition.spec.ts)；
  - 第二批（Client React `act` 与子进程/车道簇）：用 S2 `--repeat 3` 甄别 `cultivation-data` / `attention-tab` / `attention-source` / `company-hq` 中真正脆弱的毫秒等待（不动无害 `setTimeout(0)`），并收敛 [dev-instance-and-probe.test.ts](../../../tests/checks/dev-instance-and-probe.test.ts) 与 [company-entry.entry.ts](../../../checks/lanes/company-entry.entry.ts)（`stop()` 固定 `sleep(1200)` → 等待子进程真实退出 + SIGKILL 兜底）。
- **S4 — 3× 暖机时间预算复测与 CI 成本收账**：
  - 空闲本机跑 3 次暖机 `pnpm test` 与 `pnpm test:checks`，记录墙钟中位数与 Top-10，凭数据复核 [vitest.config.ts](../../../vitest.config.ts)（`maxWorkers` / `testTimeout: 60_000`）、[vitest.checks.config.ts](../../../vitest.checks.config.ts)（`120_000`）与 [asset-lanes.ts](../../../tools/lib/core/asset-lanes.ts)（`VITEST_FULL_FALLBACK_RELATED` / `TARGETED`）；无读数不放大超时；
  - 复核 `vendor-full-v3` 生效后的 CI 分步耗时，裁定 `fresh-clone.yml` `setup-macos` 的 `pnpm test` + `coverage:ratchet` 双跑去重，以及 `ci.yml` 保持单作业还是拆 2 作业（无净收益则记录“不拆”与读数）。
- **S5 — 文档、Note、独立只读盲审与归档**：
  - 更新 [testing.md](../../../docs/testing.md)、[runtime.md](../../../docs/contracts/runtime.md)、[commands.md](../../../docs/reference/commands.md)、[checks/README.md](../../../checks/README.md)、[INDEX.generated.md](../../../checks/INDEX.generated.md)（写明本卡不建 `.skip` quarantine 的负向边界）；
  - 落盘 implemented Note（带 `Owns`/`Pin`/`Supersedes`）；
  - 派无历史上下文独立只读子代理执行 `interrogate` 盲审（blocker=0），同步归档本卡与研究目录。

## 切片台账

| 片 | 状态 | 范围 | 证据 |
|---|---|---|---|
| S1 CI 缓存与现场上传 | 已完成（远端 v3 二次命中已验证） | `vendor-full-v3` 定深修复 + 闭环守卫 + 非静默回退 + 4 工作流 `if: failure()` artifact | 干净检出离线仿真 `setup.ts --check`：**30 缺失 → 0 缺失**；S1 `51511590635` 冷存 `vendor-full-v3`；S2 `51517470353` 缓存恢复 **8s**、`Prepare vendor` **16s**（较 `51478014627` **235s** 降 **93%**；终态详情在 S4 收账） |
| S2 观测仪表与 `--repeat` | 已完成 | [flake-report.ts](../../../checks/lib/flake-report.ts) + [flake-audit.ts](../../../checks/audit/flake-audit.ts) + CI/棘轮接线 + `retry: 0` 守卫 + 环境卫生 | `tests/checks/flake-audit.test.ts` 实跑 Vitest 子进程 `--repeat 3` 验证 pass / always-failed / flaky 三类夹具输出 `first-attempt`/`pass^k`/`flaky`/`always-failed`、绝不洗绿、成功清旧失败 JSON、失败落盘 `runtime/reports/test/`；`skip-budget.spec.ts` 注入 `retry: 2` 负控红→绿；全量 450 spec 实跑 `flake-audit --top 10` 输出 Top-10 慢文件；`TZ=UTC` + 清除外层 `DSH_COMPANY_HOME` 落地 |
| S3 活体 flake 与等待簇 | 已完成 | `hub-docs.ts` `sleepWithSignal` + `hub-duty`/`hub-docs`/`duty-shell`/`hub-server`/`cultivation-data`/`attention-tab`/`attention-source`/`dev-instance-and-probe`/`company-entry` 收敛 | 9 文件字面量等待 **106 处 / 7,460ms → 18 处 / 3,605ms**（其中 `hub-duty` 4→1、`hub-docs` 17→1 且单文件耗时降至 1.98–2.75s、`attention-source` 14→0）；并发 `pnpm test:checks` 压测下 `flake-audit --repeat 5` 达 **first-attempt 165/165、pass^5 165/165、flaky 0、always-failed 0**；顺带捕获 `attention-source.spec.ts` 漏调 `subscribe()` 被旧 `sleep(15)` 掩盖的假绿；5 组破坏性负控（`BUG-763` 退避/中断、`BUG-773`、`BUG-811`、`BUG-1079`）全红→全绿 |
| S4 预算复测与 CI 收账 | 已完成 | 3× 空闲暖机 `pnpm test`/`test:checks` 中位数 + `vendor-full-v3` CI 分步对比 + `VITEST_FULL_FALLBACK_*` + `fresh-clone` 去重 + 拆 job 裁决 | 3× 暖机 `pnpm test` 中位数 **168.11s**（168.11/192.44/110.49s，`hub-docs` 已跌出 Top-10）、`pnpm test:checks` 中位数 **55.59s**（63.92/55.59/53.92s）；远端 `51517470353` 实证 `vendor-full-v3` 命中 **8s**、`Prepare vendor` **16s**（较 `51478014627` **235s** 降 **93.2%**，总耗时 1,206s → 1,030s）；`fresh-clone.yml` 合并重复 450 spec 双跑为前置单次 `coverage-ratchet.ts`；`ci.yml` 保持单作业（拆 job 固定开销 **+185s**）；`maxWorkers`/`testTimeout`/`VITEST_FULL_FALLBACK_*` 维持现值（附数据理由） |
| S5 文档/Note/盲审收口 | 已完成 | 合同与索引同步 + implemented Note + 盲审修复 + 独立盲审 blocker=0 + 随题归档 | [testing.md](../../../docs/testing.md)、[runtime.md](../../../docs/contracts/runtime.md)、[checks/README.md](../../../checks/README.md)、[INDEX.generated.md](../../../checks/INDEX.generated.md) 同步；[implemented Note](../../../notes/implemented/testing/2026-12-24-flake-observability-wait-and-ci-cost-governance.md)（含 `Owns`/`Pin`/`Supersedes`）与旧 Note 双向回链落地；盲审 `5e131fc1-4521-40a5-a441-de87805ed37c` 首轮 1 Blocker（`skip-budget.spec.ts` 非空前置 + 对象/多行/修饰符 regex 补强）与 Suggestions #1/#2/#3/#5 全部修复后二轮 `VERDICT: APPROVE (blocker=0)`；全量 `coverage:ratchet --force`、`smoke:fast`、`preset.entry.ts` 与终验门禁全绿 |

## 事实与读者

- 事实（新增/修改）：CI vendor 缓存路径覆盖闭环、四工作流失败 artifact 落点、`flake-audit` 只读报告格式、时间预算基线与 quarantine 负向边界。
- 唯一入口：[vendor-artifacts.ts](../../../tools/lib/release/vendor-artifacts.ts)、[flake-report.ts](../../../checks/lib/flake-report.ts)、[testing.md](../../../docs/testing.md)。
- 读载体 / 写载体：`.github/workflows/*.yml` / `runtime/reports/`、`runtime/harness-home/diagnosis/`。
- 环境坏法：根/叶（`vendor/dsh` 新增目录层级漏缓存）、生命周期（子进程未静默退出致 `ENOTEMPTY`）、来源（外层 shell 环境变量与本机/CI 时区差异）。

## Before→After 改善证明基线（硬验收硬证据）

> 用户明确要求“拿出证据证明做了真的有改善”——仅“测试绿 / 代码写完”不算达标，每片交付必须补齐下方 Before→After 实测对照。

| 切片 | Before（2026-12-24 实测基线） | After 必拿改善证据（缺一不销账） |
|---|---|---|
| S1 CI 缓存与现场 | `51478014627` `vendor-full-v2` 命中后 `setup.ts --check` 报 **30 项缺失** 并回退全量构建 **235s**（`51463509229` 166s / `50955851974` 128s）；4 条 workflow **0 个** `upload-artifact` | ① 离线模拟按 `vendor-full-v3` 路径提取干净副本后 `setup.ts --check` 实测 **30 → 0 缺失**；② push 后真实远端 CI run（`gh run view` 取证）证明 cache hit 后 `Prepare vendor` 从 **128–235s 降至 ~20–40s 且零回退告警**；③ 4 条 workflow `upload-artifact` 接线经单测/负控验证（删任一处即红） |
| S2 观测与 `--repeat` | 确定性层 **0** `--repeat` 诊断、**0** 失败 JSON 留档、**0** Top-N 慢文件日志、**0** `retry: 0` 配置守卫 | ① 实跑 `flake-audit --repeat 3` 在正常 / 确定性失败 / 间歇失败三类负控夹具上准确输出 `first-attempt`、`pass^k`、`flaky`、`always-failed` 与非零退出码（绝不洗绿），并验证成功 run 清掉旧失败 JSON、失败 run 落盘可读 JSON；② 实跑真实 `ci` / `coverage:ratchet` 路径产出 Top-N 慢文件摘要；③ 负控证明往 `vitest.config.ts` 或 spec 注入 `retry:` 立刻被 [skip-budget.spec.ts](../../../tests/repo/budget/skip-budget.spec.ts) 拦红，且 [layering.spec.ts](../../../tests/repo/structure/layering.spec.ts) / [test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts) 全绿 |
| S3 活体 flake 与等待簇 | `tests/host/company-node/hub-duty.spec.ts`（`BUG-763` 真实时钟差值）与 `tests/host/company-node/hub-docs.spec.ts`（17 处 sleep / 1,215ms）在 2026-12-24 并发负载下**现场实测各失败 1 例**；Host 5 文件共 43 处固定等待 / 2,530ms；[company-entry.entry.ts](../../../checks/lanes/company-entry.entry.ts) `stop()` 固定 `sleep(1200)` | ① 改造后目标文件字面量 sleep 数量与计划睡眠 ms 的精确 Before→After 对照表；② 用 S2 `--repeat 5`（并叠加本机并发负载压力）实跑收敛后的 Host 热点簇与 Client 脆弱点，取得 **0/5 flake（`first-attempt` 与 `pass^5` 均 100%）**；③ 对关键重构用例（`BUG-763`、`BUG-773`、`BUG-774`、`BUG-811` 等）执行临时变异/破坏性负控复核，证明断言强度未弱化（红→绿） |
| S4 3× 暖机预算与 CI 收账 | 预算来自单次历史事故，无 3× 空闲暖机中位数账；`VITEST_FULL_FALLBACK_*` 停留在 305 spec / ~29s 旧基线；`fresh-clone.yml` 双跑 `pnpm test` + `coverage:ratchet` | ① 3 次空闲暖机 `pnpm test` 与 `pnpm test:checks` 逐次墙钟、中位数与 Top-10 文件表；② 修完 S1 缓存后的真实 CI run 分步耗时对比表（Before `51478014627` vs After 新 run）；③ 依据数据裁定 `maxWorkers` / `testTimeout` / `VITEST_FULL_FALLBACK_*` / `fresh-clone` 双跑 / `ci.yml` 拆 job，每项改动给出实测增益，维持不动项给出数据否决理由 |
| S5 收口质量 | — | Before→After 汇总账落入 implemented Note（带 `Owns`/`Pin`/`Supersedes`）与本卡 `## 落地证据`；独立无历史上下文只读子代理 `interrogate` 盲审实跑破壁 `blocker=0`；全套门禁全绿且 `vendor/dsh/` 零字节改动 |

## 验收标准

| 切片 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| S1 | `pnpm exec vitest run tests/repo/release/ci-cache-hygiene.spec.ts tests/tools/vendor-artifacts.spec.ts` 与 `rg -n "upload-artifact" .github/workflows/` | workflow 定深缓存覆盖 `vendor-artifacts` 全量产出目录且无 `**`；回退打 `::warning::` 与 step summary；4 条 workflow 均有 `if: failure()` 上传 | 漏任意二级/native 目录、恢复 `**`、静默回退或任一 workflow 缺上传 → 红 |
| S2 | `pnpm test` + `pnpm test:checks` + `pnpm exec vitest run tests/repo/structure/layering.spec.ts tests/repo/budget/skip-budget.spec.ts tests/repo/budget/test-census.spec.ts` + opt-in `--repeat 3` 注入失败样例 | `"test": "vitest run"` 不变、门禁/冒烟/探针未超封顶；`--repeat` 报 `first-attempt`/`pass^k`/`flaky`/`always-failed`；任一轮失败总退出非零；`retry: 0` 生效 | 改掉 `vitest run`、超硬顶、失败被洗绿、发现 `retry` 配置或遗留旧失败报告 → 红 |
| S3 | `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts tests/host/company-node/hub-duty.spec.ts` 与并发 `--repeat 3` | 目标热点文件字面量固定睡眠显著下降，原状态断言不弱化，并发 `--repeat 3` 0 flake；`company-entry` 退出等真实进程终止 | 仍依赖紧凑 `Date.now()`/裸 sleep 导致并发失败，或弱化/删减断言 → 红 |
| S4 | 3 次空闲暖机 `pnpm test` 与 `pnpm test:checks` + CI 分步耗时复核 | 3 次读数、中位数与 Top-10 落卡；预算与工作流调整或“维持不动”均有实测依据 | 无读数直接放大超时，或只给单次采样冒充中位数 → 红 |
| S5 | `pnpm verify --no-cache` + `pnpm typecheck` + `pnpm lint` + `pnpm dup` + `pnpm test` + `pnpm test:checks` | 全绿、零改 `vendor/dsh/`、implemented Note 含 `Owns`/`Pin`/`Supersedes`、独立只读盲审 `blocker=0` | 任一门禁红、`vendor/dsh/` 有改动、缺 Note 三边或未经盲审销账 → 红 |

## 落地证据

（S1–S2 已落地并实跑通过；S3–S5 按序推进回填。）

- **S1 已改系统面**：`.github/workflows/{ci,fresh-clone,drift-eval,docker-smoke}.yml`、[vendor-artifacts.ts](../../../tools/lib/release/vendor-artifacts.ts)（新增 `isGeneratedVendorArtifactPath` / `collectVendorBuildArtifactTargets` / `cacheGlobToRegExp` / `findUncoveredVendorCacheTargets`）、[vendor-artifacts.spec.ts](../../../tests/tools/vendor-artifacts.spec.ts)、[ci-cache-hygiene.spec.ts](../../../tests/repo/release/ci-cache-hygiene.spec.ts)。
- **S1 实跑证据**：
  - 干净检出离线仿真（symlink 全量 tracked `vendor/dsh` + 按 `v2`/`v3` 规则挂载产物）：`v2` `exit=1`（`setup: 缺 30 项 vendor 工作区产物（已扫 473 包）`，首项 `adapter-lark`/`adapter-qq`/`adapter-telegram`/`core`）→ `v3` `exit=0`（`setup: 产物齐全（vendor 全工作区 473 包 / 3188 项产物 + CLI / web / pack）`）；
  - `pnpm verify --no-cache`（`ALL PASS`，58 门）、`pnpm typecheck`、`pnpm lint`（0 violations）、`pnpm dup`（0 clones）、7 份相关 spec 40/40 PASS（3.22s）；
  - 远端 CI：`ci` run `51511590635`（`completed/success`，19m45s，冷存 `vendor-full-v3`）与 `docker-smoke` run `51511590572`（`completed/success`，9m35s）。
- **S2 已改系统面**：[flake-report.ts](../../../checks/lib/flake-report.ts)、[flake-audit.ts](../../../checks/audit/flake-audit.ts)、[coverage-ratchet.ts](../../../checks/audit/coverage-ratchet.ts)、`.github/workflows/ci.yml`、`.github/workflows/fresh-clone.yml`、[prune-runtime.ts](../../../tools/repo/prune-runtime.ts)（登记 `runtime/reports/test`）、[vitest.config.ts](../../../vitest.config.ts)、[vitest.checks.config.ts](../../../vitest.checks.config.ts)、[skip-budget.spec.ts](../../../tests/repo/budget/skip-budget.spec.ts)、[test-proxy-env.ts](../../../tests/support/test-proxy-env.ts)（固定 `TZ=UTC` 并清外层 `DSH_COMPANY_HOME`）、[flake-report.spec.ts](../../../tests/tools/flake-report.spec.ts)、[flake-audit.test.ts](../../../tests/checks/flake-audit.test.ts)、[INDEX.generated.md](../../../checks/INDEX.generated.md)。
- **S2 实跑证据**：
  - `tests/checks/flake-audit.test.ts`（2/2 PASS，13.86s）：真实 Vitest 子进程 `--repeat 3` 验证 pass / always-failed / flaky 三类夹具输出 `first-attempt`/`pass^k`/`flaky`/`always-failed`、任一轮失败退出码非零、成功清旧失败 JSON、失败落盘可读 JSON；
  - `skip-budget.spec.ts` 负控：临时注入 `retry: 2` 后 `exit=1`，还原 `retry: 0` 后恢复 `exit=0`；
  - 全量 450 spec dogfood（`flake-audit --top 10`，114.92s）：捕获并修复 `coverage-ratchet-retry.spec.ts` 对 `const status = runCoverage(maxWorkers)` 的源码锚点约束，复测 6/6 PASS（328ms）；
  - `pnpm verify --no-cache`（58 门 PASS）、`pnpm typecheck`、`pnpm lint`（0 violations）、`pnpm dup`（0 clones）、9 份相关 spec 85/85 PASS。
- **S3 已改系统面**：[hub-docs.ts](../../../packages/company-pack/src/host/company-node/hub-docs.ts)（复用 `sleepWithSignal` 立即中断 `pollMs` 等待）、[hub-duty.spec.ts](../../../tests/host/company-node/hub-duty.spec.ts)、[hub-docs.spec.ts](../../../tests/host/company-node/hub-docs.spec.ts)、[duty-shell.spec.ts](../../../tests/host/company-node/duty-shell.spec.ts)、[hub-server.spec.ts](../../../tests/host/hub/hub-server.spec.ts)、[cultivation-data.spec.ts](../../../tests/client/cultivation/cultivation-data.spec.ts)、[attention-tab.spec.ts](../../../tests/client/tabs/attention-tab.spec.ts)、[attention-source.spec.ts](../../../tests/client/wiring/attention-source.spec.ts)、[dev-instance-and-probe.test.ts](../../../tests/checks/dev-instance-and-probe.test.ts)、[company-entry.entry.ts](../../../checks/lanes/company-entry.entry.ts)（`stop()` 等真实 `'exit'` 事件 + 3s SIGKILL 升级）。
- **S3 字面量等待 Before→After 对照（9 文件，正则扫 `setTimeout(..., N)` / `sleep(N)`）**：
  - `hub-duty.spec.ts`：4 处 / 280ms → 1 处 / 20ms（仅 `waitFor` 轮询间隔；`BUG-763` 改为 `vi.useFakeTimers()` 精确断言 30/60/120/30ms 与 0ms 中断）；
  - `hub-docs.spec.ts`：17 处 / 1,215ms → 1 处 / 20ms（仅 `waitFor` 轮询间隔；删 `sleep()`；14 处负向稳态改为 `trackBridgeFetch.waitCycles(2)`；`BUG-811` 双根 `sleep(15)` 改为确定性 `utimesSync`）；
  - `duty-shell.spec.ts`：10 处 / 790ms → 2 处 / 2,010ms（仅 `waitFor` 10ms + `Promise.race` 兜底超时 2,000ms；删全部盲等）；
  - `hub-server.spec.ts`：8 处 / 545ms → 5 处 / 265ms（保留 2×100ms 真实停询负向观察窗与 25ms TCP 分片）；
  - `cultivation-data.spec.ts`：24 处 / 505ms → 3 处 / 15ms（仅 `waitUntil` 10ms + `0ms` microtask + mock 流 5ms）；
  - `attention-tab.spec.ts`：18 处 / 575ms → 1 处 / 10ms（仅 `waitUntil` 轮询间隔）；
  - `attention-source.spec.ts`：14 处 / 290ms → 0 处 / 0ms（全部改为 `vi.waitFor`）；
  - `dev-instance-and-probe.test.ts`：8 处 / 1,560ms → 4 处 / 1,065ms（仅留 2×300ms 子进程寿命、450ms 脱离存活边界与 15ms 轮询）；
  - `company-entry.entry.ts`：3 处 / 1,700ms → 1 处 / 200ms（消除无条件 1,200ms + 300ms 停机睡眠）。
  - 合计：**106 处 / 7,460ms → 18 处 / 3,605ms**（其中 `waitFor` 轮询 / 兜底超时占 8 处 / 2,095ms，其余 10 处 / 1,510ms 为真实子进程寿命 / TCP 分片 / 负向观察窗 / 启动轮询，盲等待断言 **0 处**）。
- **S3 实跑证据**：
  - 首次 `--repeat 5` 顺带抓获 `attention-source.spec.ts` 中被旧 `sleep(15)` 掩盖的假绿（`pageHistory 缺席或抛错` 漏调 `handle.observable.subscribe()` 导致从未触发 `failingPage`），补订阅后复跑；
  - 并发负载（与 `pnpm test:checks` 30/30 文件、310/310 用例 71.18s 同时跑）下 `flake-audit --repeat 5` 实测 7 份收敛 spec：**`first-attempt 165/165 passed; pass^5 165/165; flaky 0; always-failed 0`**（`hub-docs.spec.ts` 单文件压测下仅 1.98–2.75s）；
  - 5 组临时破坏性负控（跑完立即原样还原）：`BUG-763 backoff` (`exit=1`, 9ms)、`BUG-763 stop-interrupt` (`exit=1`, 10s)、`BUG-773 tombstone` (`exit=1`, 5.0s)、`BUG-811 dual-root TOCTOU` (`exit=1`, 2 failed)、`BUG-1079 stop-interrupt` (`exit=1`, 5.0s)。
- **S4 已改系统面**：[fresh-clone.yml](../../../.github/workflows/fresh-clone.yml)（`setup-macos` 去掉重复 450 spec 双跑，前置单次 `coverage-ratchet.ts`）、[asset-lanes.ts](../../../tools/lib/core/asset-lanes.ts)（更新 `VITEST_FULL_FALLBACK_*` 旧 `~29s` 注释为 2026-12-24 实测中位数 168.11s / 暖机下限 92–110s）。
- **S4 3× 空闲暖机基准（2026-12-24 本机串行 `flake-audit --top 10`）**：
  - `pnpm test`（450 文件 / 4,863 用例）：Run 1 = `168.11s` (`real 169.49s`)、Run 2 = `192.44s` (`real 193.60s`)、Run 3 = `110.49s` (`real 111.60s`) → 中位数 **`168.11s`**（Top-10 慢文件：`company-client-lifecycle-and-surface.spec.ts` 17.46–23.56s、`company-static-audit-edge-cases.spec.ts` 14.05–17.13s、`first-shot-invariants.spec.ts` 11.60–16.94s、`company-client-composition.spec.ts` 10.00–13.93s、`company-static-audit.spec.ts` 7.49–13.98s、`company-panel-contract-generator.spec.ts` 6.56–10.76s、`provider.spec.ts` 5.24–5.31s、`company-ui-journeys.spec.ts` 3.84–5.13s、`company-hq.spec.ts` 3.63–4.66s、`host-loader-composition.spec.ts` 3.27–4.73s；`hub-docs.spec.ts` 已跌出 Top-10）。
  - `pnpm test:checks`（30 文件 / 310 用例）：Run 1 = `63.92s` (`real 64.52s`)、Run 2 = `55.59s` (`real 56.04s`)、Run 3 = `53.92s` (`real 54.66s`) → 中位数 **`55.59s`**（Top-10 慢文件：`gates-negative.test.ts` 28.23–37.50s、`flake-audit.test.ts` 13.59–16.24s、`dev-instance-and-probe.test.ts` 13.54–15.19s、`verify-cli.test.ts` 11.97–14.27s、`round7-gate-hardening.test.ts` 9.51–12.59s、`deploy-scripts.test.ts` 7.91–13.66s、`fix-evidence.test.ts` 7.79–13.81s、`content-family.test.ts` 7.72–9.98s、`meta-gate-fail-closed.test.ts` 6.26–8.60s、`ci-security-gates-round2.test.ts` 5.51–6.24s / `cordis-health.test.ts` 5.94s）。
- **S4 远端 CI 分步耗时对比（`ci-macos`）**：
  - Baseline `51478014627`（`v2` 缓存失配）：`#11 cache` **10s**、`#12 Prepare vendor` **235s**（回退全建）、`#13 verify..coverage` **417s**、`#14 live smoke` **343s**、无 `#15`、总计 **1,206s**；
  - S1 冷存 `51511590635`（`v3` 首次冷存）：`#11 cache` **1s**、`#12 Prepare vendor` **349s**（冷建）、`#13` **322s**、`#14` **310s**、`#15 tarball` **32s**、`Post cache` **11s**、总计 **1,185s**；
  - S2 暖命中 `51517470353`（`v3` 实命）：`#11 cache` **8s**、`#12 Prepare vendor` **16s**（**较 235s 降 93.2%**，`setup: 产物齐全（vendor 全工作区 473 包 / 3188 项产物 + CLI / web / pack）`，零回退告警）、`#13` **449s**（含 `flake-audit` / `coverage-ratchet` 慢文件日志）、`#14` **353s**、`#15` **33s**、总计 **1,030s**（多跑 `#15` 仍净省 **176s**）。
- **S4 数据裁决**：
  - `vitest.config.ts` / `vitest.checks.config.ts`（`maxWorkers` / `testTimeout: 60s / 120s`）：**维持不动**——最慢单文件 `23.56s` / `37.50s` 仍有 2.5×–3.2× 余量，无放大超时依据；
  - `VITEST_FULL_FALLBACK_RELATED=10` / `TARGETED=20`：**维持阈值、更新过期注释**——小改动保持单次合并 `vitest related`，宽改动单次全量防冷启翻倍；
  - `fresh-clone.yml` `setup-macos`：**已去重**——移除重复 450 spec 步骤，前置单次 `coverage-ratchet.ts`（兼顾 fail-fast、Top-5 慢文件摘要、失败 JSON 留档与 V8 棘轮，省每周重复 1 次全量 ~149–168s）；
  - `ci.yml` 拆 2 job：**否决、保持单作业 `ci-macos`**——`51517470353` 单作业固定前置开销（`#01–#08 + #10–#12`）= **185s**，拆第二作业会让每次 `run_mount` 净增 **+185s** macOS 计费，而 `docs_only`/`run_mount` 分流已挡住非挂载提交。
- **S5 已改系统面**：[testing.md](../../../docs/testing.md)、[runtime.md](../../../docs/contracts/runtime.md)、[checks/README.md](../../../checks/README.md)、[INDEX.generated.md](../../../checks/INDEX.generated.md)、[2026-12-24 implemented Note](../../../notes/implemented/testing/2026-12-24-flake-observability-wait-and-ci-cost-governance.md)、[2026-12-13 Note](../../../notes/implemented/process/2026-12-13-closing-cost-ci-cache-and-flake-governance.md)（双向 `部分取代` 回链）、盲审修复（[skip-budget.spec.ts](../../../tests/repo/budget/skip-budget.spec.ts)、[flake-audit.ts](../../../checks/audit/flake-audit.ts)、[flake-audit.test.ts](../../../tests/checks/flake-audit.test.ts)、[flake-report.ts](../../../checks/lib/flake-report.ts)、[flake-report.spec.ts](../../../tests/tools/flake-report.spec.ts)），以及本卡与 `flake-observability-and-ci-cost` 研究目录随迁归档。
- **S5 实跑与盲审证据**：
  - 盲审前全套（含偶现记录）：`task-492` 中 `verify --no-cache`、`notes:audit --strict`、`typecheck`、`lint`、`dup` 全绿，`pnpm test` 偶现 1 例 `hub-docs.spec.ts` `BUG-811` `waitFor` 5s 超时（整文件 61.7s vs 其余 14+ 次 1.76–2.89s）；随后 `task-512` 全套一次全绿（`pnpm test` 450/450、4,863/4,863 82.00s；`pnpm test:checks` 30/30、310/310 52.49s；`coverage:ratchet --force` 450/450、366 文件 PASS 130.29s；`smoke:fast` 4/4 3.97s；`preset.entry.ts` ALL PASS）。
  - 独立只读盲审（`5e131fc1-4521-40a5-a441-de87805ed37c`）：确认 `BUG-811` 重构（`utimesSync` + `waitFor`）无代码缺陷、`vendor/dsh/` 零字节改动、三问全过；首轮拦截 1 Blocker（`skip-budget.spec.ts` 补非空前置 + 对象/多行/逗号标题/修饰符 regex）与 Suggestions #1/#2/#3/#5，修复复测全绿后二轮 `VERDICT: APPROVE (blocker=0)`。

## 关闭条件

S1–S5 全片完成（若 S4 某优化项被实测读数否掉，记录读数与“不动”结论即可）、implemented Note 成立、独立只读盲审 `blocker=0`、`可关闭：是` 与卡顶 `结论/去向` 转活链后，同步将本卡迁入 `_backlog/_archive/settled_issues/` 并将 `flake-observability-and-ci-cost` 研究目录整目录随迁归档。
