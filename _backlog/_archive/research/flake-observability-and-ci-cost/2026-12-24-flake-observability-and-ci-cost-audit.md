---
topic: Flake 可观测性、等待面与 CI 成本治理
intent: 对照兄弟仓 flake 治理方案与本仓测试/车道/CI 实测盘面，界定直接吸纳、改形吸纳、明确不抄与本仓新发现缺口
---

# Flake 可观测性、等待面与 CI 成本治理调研（2026-12-24）

> 对照源：`ai_dsh_assitant/_backlog/issues/261224-flake-observability-and-quarantine.md` 与 `ai_dsh_assitant/_backlog/research/261224-test-asset-flakiness-cost/261224-test-asset-assessment.md`（均为外部兄弟仓路径，非本仓文件，不建 Markdown 链接）。
> 本材料严格区分**实测事实**、**推论与取舍**、**待决问题**。

## 1. 一句话结论与分流建议

**为何先开 research 而非直出单一 `待落地` issue**：

- 兄弟仓的核心方法论（先观测不洗绿、按簇修等待、无数据不建 quarantine、用暖机中位数裁预算、确定性 flake 与概率 eval 分轨）高度值得吸纳；但本仓结构与硬约束显著不同，不能照搬自定义跑器或单作业思路。
- 实测同时抓出 **3 个证据确凿的高 ROI 确定项**（可直接独立拆卡或快修）与 **4 个需要拍板的架构选型问题**（观测入口形态、双层现场留档粒度、预算与工作流切分、worker 环境卫生边界）。

三项已实证高 ROI 确定项（事实）：

1. **CI `vendor-full-v2` 缓存命中后 100% 静默失效回退**：今日成功 run `51478014627`（`9330dc26`）里 `actions/cache@v4` 10s 恢复 48 MB，紧接着 `setup.ts --check` 报缺 30 项产物并被 `||` 回退全量构建，白烧 **235s**（同病见 `51463509229` 166s、`50955851974` 128s），且因命中缓存 `Post actions/cache@v4` 不回写，形成永久失效死循环。
2. **四条 CI 工作流零 `actions/upload-artifact`**：本地已建诊断目录体系，但 `.github/workflows/{ci,fresh-clone,drift-eval,docker-smoke}.yml` 全部没有上传失败现场，导致 `50955851974` 与 `50939049103` 的 `diagnosis/` 全部随 runner 销毁。
3. **本地并发压测现场抓到 2 条活体并发 flake**：`tests/host/company-node/hub-docs.spec.ts` 与 `tests/host/company-node/hub-duty.spec.ts` 在 `pnpm test` 与 `pnpm test:checks` 并发下各失败 1 条；紧接着隔离复跑 46/46 全绿（8.55s）。

## 2. 双仓结构对照与本仓独特性

| 维度 | `ai_dsh_assitant`（对照源） | `ai_dsh_company`（本仓，2026-12-24 实测） |
|---|---|---|
| 测试体量 | 202 文件 / 1,494 用例 / 73,478 行 | 449 spec / 4,855 用例 + 29 checks / 307 用例 = 478 文件 / 5,162 用例（`tests/` 含支撑共 496 文件 / 134,285 行） |
| 独立车道 / 门禁 | 统一跑器 `ai_dsh_assitant/checks/test/run.ts` | 20 条独立 `checks/lanes/` 冒烟（`8,526` 行，26 文件含 lib）+ 58 门禁 + 6 探针 |
| `pnpm test` 契约 | 可自改 `ai_dsh_assitant/checks/test/run.ts` | [layering.spec.ts](../../../../tests/repo/structure/layering.spec.ts) 硬锁 `"test": "vitest run"` |
| 资产封顶 | 无同款硬顶 | [policy.md §P2](../../../../docs/policy.md) 与 [test-census.spec.ts](../../../../tests/repo/budget/test-census.spec.ts) 硬顶 `MAX_GATES=58 / MAX_SMOKES=20 / MAX_PROBES=6`（均已贴顶） |
| 全量墙钟 | 436.56s（7.3m，`maxWorkers: 2`） | `pnpm test` 134.47s + `pnpm test:checks` 83.69s（两者并发实测） |
| CI 形态 | 单作业 6.9–9.0m（含 CDP/release） | 4 条 workflow；主 `ci-macos` 实测 `51478014627` 约 25m（1,509s） |

关键约束（事实）：本仓的 flake 面是**双层的**——不仅在 478 个 Vitest 文件内，还在 20 条独立 `checks/lanes/` 真进程/真浏览器脚本内（近期真实 CI 失败恰好出在 `ui-scene` 与 `shipped-shape`）。

## 3. 本仓实测盘面（2026-12-24 实跑证据）

### 3.1 本地并发压测与活体 flake

本机并发运行 `pnpm test`（JSON reporter）与 `pnpm test:checks`（JSON reporter）：

- **`pnpm test`**（`vitest.config.ts`）：449 文件 / 4,855 用例，**墙钟 134.47s**，4,853 passed / **2 failed** / 0 skipped / 0 todo。
  - 分布极度重尾：文件耗时中位数 **25ms**，≥1s 有 33 文件，≥5s 有 9 文件，≥10s 有 4 文件；**Top 5 占全部文件耗时 42.5%，Top 10 占 57.7%，Top 20 占 69.2%**（总文件累计 189,583ms）。
  - Top 5 慢文件：
    1. `tests/client/company-client-lifecycle-and-surface.spec.ts` — 24.2s（12 例）
    2. `tests/tools/company-static-audit-edge-cases.spec.ts` — 17.6s（16 例）
    3. `tests/lib/company/first-shot-invariants.spec.ts` — 15.3s（7 例）
    4. `tests/client/company-client-composition.spec.ts` — 14.7s（8 例）
    5. `tests/host/company-node/hub-docs.spec.ts` — 8.7s（25 例，**失败 1 例**）
- **现场抓到的 2 条并发 flake**：
  - `tests/host/company-node/hub-docs.spec.ts`（并发失败 1 例）与 `tests/host/company-node/hub-duty.spec.ts`（并发失败 1 例，2.3s）。
  - 紧接着隔离复跑 `pnpm exec vitest run tests/host/company-node/hub-docs.spec.ts tests/host/company-node/hub-duty.spec.ts`：**2 文件 / 46/46 全绿（8.55s）**。
  - 代码级根因（事实）：
    - [hub-duty.spec.ts](../../../../tests/host/company-node/hub-duty.spec.ts) 的 `BUG-763` 用例直接用真实时钟 `Date.now()` 断言退避间隔差值（如 `>= fail1to2 + 15`、`< fail3toOk4 - 30`）并断言 `worker.stop()` 墙钟 `< 300ms`，同时多处 `waitFor` 默认 2,000ms。
    - [hub-docs.spec.ts](../../../../tests/host/company-node/hub-docs.spec.ts) 含 17 处固定 `sleep()` / `setTimeout`（合计 1,215ms，如 `await sleep(120)` 后断言双根 `dutyWs` 同步完成、`await sleep(80)` 后断言墓碑/409 状态）及 `waitFor(..., 2000)`。
- **`pnpm test:checks`**（`vitest.checks.config.ts`）：29 文件 / 307 用例，**墙钟 83.69s**，0 failed。
  - Top 3：`tests/checks/gates-negative.test.ts`（50.9s，38 例）、`tests/checks/verify-cli.test.ts`（24.4s，9 例）、`tests/checks/dev-instance-and-probe.test.ts`（22.5s，8 例）。

局限：以上为单机一次并发采样，用于排序治理优先级，不能当作长期 flake 率。此外本次运行在并发负载下进行，因此单跑暖机墙钟中位数仍待独立测量。

### 3.2 等待面静态普查（双层风险面）

- **`tests/`（449 spec + 29 checks）**：
  - 总量：196 处 `setTimeout(`（49 文件）、25 处 `sleep(`（3 文件）、104 处 `waitFor*(`、26 处 `useFakeTimers(`（15 文件）、45 处 `timeout` 选项（8 文件）、0 处 `.only`、0 处 `networkidle`、0 处 `waitForTimeout`；`skip`/`todo` 仅落在 [skip-budget.spec.ts](../../../../tests/repo/budget/skip-budget.spec.ts) 登记的受控文件与该守卫自身。
  - 字面量 `await sleep/setTimeout`：**47 文件 / 200 处 / 合计计划睡眠 6,297ms**。明显分成三簇：
    1. **Host 轮询 / 真实时钟簇**：`tests/host/company-node/hub-docs.spec.ts`（17 处 / 1,215ms）、`tests/host/company-node/duty-shell.spec.ts`（9 处 / 290ms）、`tests/host/hub/hub-server.spec.ts`（7 处 / 520ms）、`tests/host/index/host-loader-composition.spec.ts`（6 处 / 225ms）、`tests/host/company-node/hub-duty.spec.ts`（4 处 / 280ms）。
    2. **Client React `act` 刷新簇**：`tests/client/cultivation/cultivation-data.spec.ts`（24 处 / 505ms，`fake=true`）、`tests/client/ux/company-hq.spec.ts`（22 处 / 80ms，混有 `setTimeout(0)` 与 `10ms`）、`tests/client/tabs/attention-tab.spec.ts`（18 处 / 575ms，`fake=true`）、`tests/client/wiring/attention-source.spec.ts`（14 处 / 290ms，`fake=true`）、`tests/client/tabs/company-tabs-body.spec.ts`（7 处 / 70ms）、`tests/client/cultivation/cultivation-board-actions.spec.ts`（6 处 / 340ms）、`tests/client/tabs/attention-tab-edge-paths.spec.ts`（6 处 / 100ms）。其中 `setTimeout(0)` 微任务冲刷与 20–200ms 固定等待须逐处区分，不能一刀切替换。
    3. **子进程 / 真入口簇**：`tests/checks/dev-instance-and-probe.test.ts`（6 处 `sleep()` / 960ms + 17 处 `timeout`）。
- **`checks/lanes/`（26 文件含 lib）**：
  - 另有 25 处 `setTimeout(`（15 文件）、31 处 `sleep(`（12 文件）、52 处 `timeout` 选项（12 文件）；热点包括 `checks/lanes/ui-scene.entry.ts`（25 `timeout` + 2 `setTimeout`）、`checks/lanes/isolation-matrix.entry.ts`（7 `setTimeout` + 1 `timeout`）、`checks/lanes/company-entry.entry.ts`（`stop()` 固定 `sleep(1200)` 后 `SIGKILL`，共 3 `sleep`）、`checks/lanes/human-loop-e2e.entry.ts`（6 `sleep` + 4 `timeout`）、`checks/lanes/replay.e2e.ts`（4 `sleep` + 3 `timeout`）。

### 3.3 GitHub Actions 真实运行取证

检查近期 `ci` 与 `fresh-clone` run：

- **实证缺陷 #1 — `vendor-full-v2` 缓存路径漏网导致永久失效死循环**：
  - Run `51478014627`（`ci` success，`9330dc26`）：`actions/cache@v4` 10s 命中恢复 48 MB，随后 `tools/dev/setup.ts --check` 打印：
    `setup: 缺 30 项 vendor 工作区产物（已扫 473 包）；跑 pnpm exec tsx tools/dev/setup.ts --skip-install 补齐`
    首项缺失为 `adapter-lark` / `adapter-qq` / `adapter-telegram` / `core`（均在二级 `vendor/dsh/vendor/im/*` 下）。于是 `||` 静默回退全量 `setup.ts --skip-install`，白烧 **235s**；且因缓存 key 命中，`Post actions/cache@v4` 不回写新缓存，下次 push 继续命中残缺缓存 → 永久回退。
  - 同病复现：`51463509229`（166s）、`50955851974`（128s）。
  - 实盘扫描 `vendor/dsh` 共 513 个 `lib`/`dist`/`bin` 目录，对账 `.github/workflows/ci.yml` 的定深白名单，精确找出 **7 个漏网目录**：
    - 6 个二级 IM 包（`vendor/dsh/vendor/im/*/lib`）：`adapter-lark`、`adapter-qq`、`adapter-telegram`、`core`、`element`、`markdown`（升至 `dsh-v0.3.0-rc.4` 后新增层级）；
    - 1 个 native 二进制目录：`vendor/dsh/packages/*/*/native/bin`（computer-use `cua-animations`）。
  - 门禁盲区：[ci-cache-hygiene.spec.ts](../../../../tests/repo/release/ci-cache-hygiene.spec.ts) 只校验无 `**` 与固定 key 格式，**未与** [vendor-artifacts.ts](../../../../tools/lib/release/vendor-artifacts.ts) 的真实扫描集合做闭环对账。
- **实证缺陷 #2 — 四条 workflow 零 `actions/upload-artifact` 现场黑洞**：
  - `rg` 扫描 `.github/workflows/` 全部零 `upload-artifact`。
  - 本地已有 [diagnosis.ts](../../../../tools/lib/probe/diagnosis.ts) 统一落点 `runtime/harness-home/diagnosis/`（浏览器截图、`web.log`、`scene.json`）、`runtime/reports/eval/` 与 `runtime/cache/coverage-ratchet/`。
  - 近期真实 CI 失败证据随 runner 消失：`50955851974`（`ui-scene` 冷读 `seeded-cold-badge(BUG-581)` 失败）打印 `evidenceDir` 后直接结束；`50939049103`（`fresh-clone` `setup-macos` `ui-scene` teardown `ENOTEMPTY`，后由提交 `e4f1e896` 修复）同样零 artifact 留存。
- **单作业耗时与重复执行观测**：
  - `51478014627` 单 `ci-macos` 耗时分布：`pnpm install` 56s + `vendor/dsh install` 67s + 失效缓存重建 **235s** + `verify/checks/typecheck/lint/dup/coverage:ratchet` **417s** + `preset/client-load/ui-scene ×3` **343s**（总 ~25m，远高于兄弟仓的 7–9m）。注：`ci.yml` 自 `110263dd`（当前 HEAD，领先 `9330dc26` 1 个提交）起已再追加 `export-dist` → `company-entry` 一步，实际 `run_mount` 墙钟还会继续上涨。
  - `fresh-clone.yml` `setup-macos` 先跑 `pnpm test`（`50939049103` 实测 149s），之后又跑 `checks/audit/coverage-ratchet.ts`（再次全量运行全部 449 spec 并叠加 V8 插桩），存在全量双跑成本。

## 4. 借鉴矩阵（直接吸纳 / 改形吸纳 / 明确不抄 / 新启发议题）

### 4.1 直接吸纳

1. **失败留 JSON + 成功输出 Top-N 慢文件**：不建数据库、不引入重型平台；只沉淀失败现场 JSON 与成功 run 的 Top-N 耗时基线。
2. **显式 opt-in `--repeat N` 诊断，统一使用 L4 既有术语**：报 `first-attempt`、`pass^k`、`flaky`、`always-failed`；任何一轮失败均不能被总判定洗绿；绝不进默认 PR 门。
3. **本阶段不建 quarantine 白名单**：继续守住 [testing.md §3.5/§3.6](../../../../docs/testing.md) 与 [skip-budget.spec.ts](../../../../tests/repo/budget/skip-budget.spec.ts)。推论：将来若确有无法即时根治的外部 flake，应复用 [coverage-baseline.json](../../../../checks/lib/coverage-baseline.json) 的豁免到期 fail-closed 范式（强制 owner + 数量上限 + 到期日），绝不放行裸 `.skip`。
4. **按簇条件化等待**：只按实际热点簇收口（Host 轮询/真实时钟、Client React 冲刷、子进程退出静默），不一键扫改全仓 `setTimeout`。
5. **用 3 次暖机中位数复测预算**：先有读数再裁 `maxWorkers` / `testTimeout`，禁止靠单次事故拍脑袋放大超时。
6. **确定性 flake 与 L4 概率评估严格分轨**：[behavior-eval.entry.ts](../../../../checks/lanes/behavior-eval.entry.ts) / `.github/workflows/drift-eval.yml` 的概率方差不能用于合理化确定性测试随机红。

### 4.2 改形吸纳（适配本仓硬约束）

1. **不把 `pnpm test` 改成自定义封装跑器**：[layering.spec.ts](../../../../tests/repo/structure/layering.spec.ts) 硬锁 `"test": "vitest run"`，且 `pre-push` 要求秒级热路径。应通过 Vitest 原生 `--reporter` / `--outputFile` CLI 参数 + `checks/audit/` 下只读诊断脚本（如扩展既有 `checks/audit/` 而不碰封顶）承载。
2. **零新增 gate / smoke / probe**：`MAX_GATES=58 / MAX_SMOKES=20 / MAX_PROBES=6` 均已贴顶，新增检查必须并入既有载体（如把缓存路径闭环并入 [ci-cache-hygiene.spec.ts](../../../../tests/repo/release/ci-cache-hygiene.spec.ts)，把 `retry: 0` 运行时检查并入 [skip-budget.spec.ts](../../../../tests/repo/budget/skip-budget.spec.ts)）。
3. **双层失败 artifact 上传**：不仅上传 Vitest JSON（失败时），还必须上传 `runtime/harness-home/diagnosis/`（真浏览器截图/DOM/`web.log`/`scene.json`）与 `runtime/reports/`，覆盖真正频繁出事的 `checks/lanes/` 层。
4. **预算复测同时覆盖 3 处配置面**：[vitest.config.ts](../../../../vitest.config.ts)（`testTimeout: 60_000`、`maxWorkers`）、[vitest.checks.config.ts](../../../../vitest.checks.config.ts)（`testTimeout: 120_000`、`maxWorkers <= 3`）以及 [asset-lanes.ts](../../../../tools/lib/core/asset-lanes.ts) 中的 `VITEST_FULL_FALLBACK_RELATED=10` / `VITEST_FULL_FALLBACK_TARGETED=20`（注释仍引用旧 305 spec / ~29s 时代基线，现已扩至 449 spec / 134s+）。

### 4.3 明确不抄

- Vitest / Playwright `retry`（违 [testing.md §3.5](../../../../docs/testing.md) 掩盖黑名单；本仓刚在 `BUG-665` 拆除串行降级重试）。
- 覆盖率百分比或用例数 KPI。
- PTS / DeFlaker / PFS 等预测选测模型（无干净历史执行序列前提）。
- 无真实长期 flake 条目前预先发明 `.skip` quarantine 表。
- 重提已被否决的 `pre-push` diff-mutation（见 [2026-12-21 否决 Note](../../../../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)）。

### 4.4 启发出的本仓独有议题（超出兄弟仓原卡）

1. **`vendor-full-v2` 缓存闭环与非静默回退**：修正 `.github/workflows/{ci,drift-eval}.yml` 的定深路径（补 `vendor/dsh/vendor/im/*/lib` 与 `vendor/dsh/packages/*/*/native/bin` 并 bump cache key 版本如 `v3` 以避免旧残缺缓存继续命中）；在 [ci-cache-hygiene.spec.ts](../../../../tests/repo/release/ci-cache-hygiene.spec.ts) 增加与 [vendor-artifacts.ts](../../../../tools/lib/release/vendor-artifacts.ts) 实际产出路径集合的对账断言；当 precheck 触发回退时写 `::warning::` 或 `GITHUB_STEP_SUMMARY`，消除静默白烧 3–4 分钟的盲区。
2. **`checks/lanes/` 独立车道的 repeat 与 teardown quiescence 审计**：特别是 `ui-scene`、`client-load`、`preset`、`company-entry` 的退出等待（避免 `sleep(1200)` 竞态与 `ENOTEMPTY` 复发）。
3. **Vitest worker 环境卫生审视**：[test-proxy-env.ts](../../../../tests/support/test-proxy-env.ts) 已清代理环境变量，但未像兄弟仓一样隔离外层 `DSH_HOME` / `DSH_COMPANY_HOME` 与固定 `TZ`（本机 `+08:00` vs CI `UTC`）。须先核查 [ledger.spec.ts](../../../../tests/lib/accounting/ledger.spec.ts)（依赖 dev-only live 台账）与 [workspace-fence.spec.ts](../../../../tests/host/fs/workspace-fence.spec.ts) 等读外层 env 的 spec，再决定是否加显式隔离或仅固定 `TZ`。
4. **`skip-budget.spec.ts` 扩展运行时 `retry: 0` 断言**：现有守卫扫 `.skip`/`.todo`/`.only`/`.runIf`，但未守卫 `vitest.config.ts` / `vitest.checks.config.ts` 与 spec 里的 `retry` 选项。
5. **`ci.yml` 作业切分与 `fresh-clone.yml` 双跑去重算账**：`ci-macos` 在补回 cache 后预期回到 ~18–20m；需用修好 cache 后的实际分步耗时重新算「拆 2 job（静态+单测 vs 真浏览器+tarball）的多余 checkout/install 成本 vs 失败重跑节省」，并评估 `fresh-clone.yml` `setup-macos` 是否可由单次带覆盖率的执行替代「先 `pnpm test` 再 `coverage:ratchet`」。

## 5. 历史 ADR 与禁区核对

- 政策与宪法：[testing.md](../../../../docs/testing.md)（§3.5 禁 retry/sleep/放大超时凑绿、§3.6 零 skip 假绿）、[policy.md](../../../../docs/policy.md)（§P0 `vendor/dsh` 绝对只读、§P2 门禁/冒烟/探针封顶）。
- 否决护栏：[pre-push diff-mutation 与归档回退门否决 Note](../../../../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)（保持秒级 `pre-push`，不塞重型变异检查）。
- 核心现行决定：
  - [关闭成本、CI 缓存与 flake 治理 Note](../../../../notes/implemented/process/2026-12-13-closing-cost-ci-cache-and-flake-governance.md)（定深白名单缓存 + 拆除 `BUG-665` 串行重试 + happy-dom `:3000` 守卫）
  - [E2E 测试盘隔离 Note](../../../../notes/implemented/testing/2026-12-16-e2e-artifact-isolation.md)（失败现场保留到显式清理）
  - [preset-smoke keep-alive 与 coverage-ratchet Note](../../../../notes/implemented/testing/2026-12-22-preset-smoke-keepalive-econnreset-and-coverage-ratchet.md)（传输根因修，不加 transport retry）
  - [L4 行为评测净化与隔离 Note](../../../../notes/implemented/testing/2026-12-23-l4-behavior-eval-decontamination-and-baseline.md)（`DSH_HOME`/`DSH_COMPANY_HOME` 污染真事故与 `session/wait` 修复）

## 6. 待决问题与建议下一步

### 待拍板的 4 个选型问题

1. **拆卡节奏**：
   - **推荐选项 A（先止血再定规范）**：先拆一张确定性止血卡（修复 `vendor-full-v2` 缓存漏网 + 闭环守卫 + 非静默告警；4 条 workflow 补 `if: failure()` artifact 上传；收敛今日抓到的 `hub-duty.spec.ts` / `hub-docs.spec.ts` 活体并发 flake），同时继续本调研完成 3× 暖机复测与其余选型。
   - **选项 B（一卡全收）**：等下方第 2–4 题拍板后，仿兄弟仓合收为一张多切片 `待落地` issue 推进。
2. **flake 观测与 `--repeat N` 落点**：不改 `"test": "vitest run"` 前提下，选「`checks/audit/` 下独立只读诊断脚本（不占门禁/冒烟/探针 cap）」还是「仅写入 `package.json` 的 Vitest 原生 JSON + CI step summary 脚本」？
3. **Vitest worker 环境隔离边界**：仅固定 `TZ`（如 `Asia/Shanghai`），还是同时隔离外层 `DSH_HOME` / `DSH_COMPANY_HOME` 并显式迁走 [ledger.spec.ts](../../../../tests/lib/accounting/ledger.spec.ts) 等 dev-only 读取？
4. **CI 成本深水区动作范围**：修完 `vendor-full-v2` 缓存后，是否顺手评估 `fresh-clone.yml` 的 `pnpm test` + `coverage:ratchet` 双跑去重、以及 `asset-lanes.ts` `VITEST_FULL_FALLBACK_*` 重标定？`ci.yml` 拆 2 job 是否留待修完 cache 拿新读数后再裁？
