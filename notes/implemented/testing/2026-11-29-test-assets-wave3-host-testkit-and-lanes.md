# Agent Note: 测试资产整备 Wave 3 — Host 接入 DSH 原生 Testkit 与重车道瘦身合并

Status: implemented

> Owns: `tools/lib/core/asset-lanes.mjs#ASSETS`
> Pin: `surface-coverage`
> Supersedes: 无

> （2026-11-29）

> 关联：承接 [Wave 1 实施 Note](../../archived/testing/2026-11-29-test-assets-wave1-probe-diet-and-speedup.md) 与 [Wave 2 实施 Note](2026-11-29-test-assets-wave2-client-slot-runtime.md)，完成测试资产 4 波次整备的 Wave 3（Host DSH 原生 Testkit 迁移 + 4 条 `ciSafe: false` 重车道下沉 + 重车道 30 → 21 合并瘦身）。

## 决定

将 Host 侧测试底座接通 `vendor/dsh/packages/` 上游原生测试套件与真 Cordis `Context`，补齐 `BUG-030` v4 zstd 真持久化对账，把 4 条可下沉的重安装/浏览器周跑车道沉为 `ciSafe: true` 秒级资产，并将剩余重叠重安装/浏览器车道合并收敛为 21 条（受 `MAX_SMOKES = 21` 棘轮约束）：

1. **接通 DSH 原生 Host Testkit 并迁移核心假 `ctx` 测试（Slice 3A）**：
   - 在 [vitest.config.ts](../../../vitest.config.ts) 与 [tsconfig.test-vendor-bridge.json](../../../tsconfig.test-vendor-bridge.json)（并从 [tsconfig.test-company.json](../../../tsconfig.test-company.json) `exclude` 排除以保四套 `tsconfig` 并集不重不漏）按源码面铁律接通 `@deepseek-ai/dsh-agent-loop-testkit`、`@deepseek-ai/dsh-llm-mock-server`、`@deepseek-ai/dsh-loader-smoke`、`@deepseek-ai/cordis-plugin-include`、`@deepseek-ai/dsh-tools`、`@deepseek-ai/dsh-llm-replay` 与 `@deepseek-ai/dsh-session-snapshot`；
   - 新增 [host-loader-and-testkit.spec.ts](../../../tests/host/index/host-loader-and-testkit.spec.ts)，一举验证四根 DSH 原生支柱：① `dsh-agent-loop-testkit` 挂载真 `ToolRuntime` 执行真实 `prd-gate` pre-execute 钩子（拒 `MR-999`、放行合法 `MRD+StRS+PRD`）；② `dsh-llm-mock-server` 真 HTTP/SSE 429 → 200 断流恢复驱动 `subagent_retry`；③ `cordis-plugin-loader`（`Loader.prototype.unwrapExports`）+ `cordis-plugin-include`（`applyEntryPatches` 叠加 `base + web-app + company-pack/cordis.patch.yml + presets/ceo/agent.cordis.yml`）+ `dsh-loader-smoke`；④ 真 `SessionStore` + `JsonlSessionPersistence`（v4 zstd）+ `scanZstdFrames` ↔ `tools/lib/session/session-evidence.mjs` 生产者↔消费者对账，堵死 `BUG-030` 影子契约；
   - 升级 [cultivation-harness.ts](../../../tests/support/cultivation-harness.ts) 至真 Cordis `new Context()` + `ctx.provide(...)` + `ctx.fiber.dispose()`，扩展 [cordis-agent-harness.ts](../../../tests/support/cordis-agent-harness.ts)（`runtimeDepth` / `ownEvents`）；将 `prd-gate`、`prd-command`、`req-command`、`deliverables-command`、`signoff-tool`、`signoff-language`、`delegation-control`、`subagent-retry`、`workflow-runs`、`team-seat-guard`、`delegation-terminal`、`company-session-pulse`、`seat`、`client-diagnostics`、`command-language`、`preset-health`、`contracts`、`language-policy`、`handbook`、`delegation-contracts`、`company-language`、`catalog-wiring`、`presented-domain`、`runtime-guard`、`workspace-doors` 与 `cultivation/` 中全部 6 支非纯 FS spec（`method-migration.spec.ts` 保持纯 FS/schema）迁至真 Cordis `Context`，连同下沉进 `revoke-journal` 与 `bootstrap` 的 `apply()` 用例，`tests/host/` 72 支中真 `Context` 10 → **40**（34 支全真 + 6 支仅在防御隔离孤立子用例中保留空对象/throw-stub 检验）、主要/混合手写假 `ctx` 从 33 降至 **6**（即使把含防御性缺服务兜底/throw-stub 子用例的 `for-each-agent`/`workflow-runs`/`prd-gate` 并计也仅 **9** 支，仍满足 ≤ 12）、纯 FS/store 26 支；
   - 同步更新 [tests/failure-classes.md](../../../tests/failure-classes.md) 第 5 档 Host 武器梯队表接通状态。

2. **4 条 `ciSafe: false` 重车道下沉为 `ciSafe: true` 秒级资产（Slice 3B）**：

| 原重车道（已 `git rm`） | 下沉落点（`ciSafe: true`） | 保留/等效核心断言 |
|---|---|---|
| `multi-window-banner.entry.mjs`（已下沉并删档） | [instance-guard.spec.ts](../../../tests/client/wiring/instance-guard.spec.ts) | 同源双 `HTMLDocument` 共享 `window`/`localStorage` 心跳，实测横幅文案 `/观察窗实例\|多实例同写共享盘\|静默互踩/` 显隐与 `dispose()` 清理（10/10，28ms） |
| `revoke-recovery.entry.mjs`（已下沉并删档） | [revoke-journal.spec.ts](../../../tests/host/cultivation/revoke-journal.spec.ts) | 真 Cordis `Context` + `apply(ctx, { cultivationRoot })` 启动期同时覆盖 State A 未完成回滚与 State B 已删补完并清理 journal（5/5） |
| `permissions-recovery.entry.mjs`（已下沉并删档） | [bootstrap.spec.ts](../../../tests/host/run-bundle/bootstrap.spec.ts) | 真 `Context` + `apply(ctx, {})` 覆盖 `chmod 0o555` 只读 workspace 不崩且不破坏 `company.md`、缺 `kb/ceo` 补建与坏 catalog 重建 schema 1（25/25） |
| `concurrent-home.entry.mjs`（已下沉并删档） | [company-root-process.e2e.mjs](../../../checks/lanes/company-root-process.e2e.mjs) + [lease-probe.mjs](../../../checks/lanes/lib/lease-probe.mjs) | 节 ⑦ 起 2 个真实并发子进程抢同一 home writer lease：恰 1 胜 1 拒绝（`'另一个 writer'`），正常释放后第 3 进程接管并读写公司文件（`smoke:fast` 内执行） |

3. **重叠浏览器/安装重车道合并瘦身与棘轮收紧（30 → 21，Slice 3C）**：
   - 将 `client-error-chain.entry.mjs` 合并进 [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs) `--isolated` 内的 `runClientErrorChainSubcheck`（共享隔离实例与 Chromium，覆盖早于首消息与会话内两段 `console.error` → `__DSH_COMPANY_ERRORS__` → `logs/company-client-errors.log` 落盘）；
   - 将 `external-workspace.entry.mjs` 并入 [isolation-matrix.entry.mjs](../../../checks/lanes/isolation-matrix.entry.mjs)（保留空格与中文路径 `外部 公司盘`、`Acme` 解析、搬家 RPC 恢复与 `agentPresets/list` 含 `ceo` + `bundle.id` 不漂）；
   - 将 `multi-install.entry.mjs`、`profile-row.entry.mjs`、`interrupted-install.entry.mjs` 与 `upgrade-while-running.entry.mjs` 合并为统一 [install-lifecycle.entry.mjs](../../../checks/lanes/install-lifecycle.entry.mjs)（保留 `BUG-285` 与全部多 home / profile patch / 坏包中断后 `!profileBundles` 保数据 / 运行中 `vp-eng` 建会话与 `V2_VERSION` + `agentPresets/list` 含 `ceo` 断言，共享预装模板）；
   - 在 [asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs) 收敛 `ASSETS`（30 → 21）与 `FAILURE_CLASS_BY_NAME` / `SURFACE_RULES`，在 [test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts) 新增 `MAX_SMOKES = 21` 棘轮（仅降不升），同步重定向活跃文档、`BUG-285`、已合并归档 Note 链接路径（正文冻结不动，维持 `link-debt` `4/0/0` 零上调）并重生成 [checks/INDEX.generated.md](../../../checks/INDEX.generated.md)、[tests/CENSUS.generated.md](../../../tests/CENSUS.generated.md)、[tests/BUG-COVERAGE.generated.md](../../../tests/BUG-COVERAGE.generated.md)。

## 备选方案

- **在 `tests/host/run-bundle/lease.spec.ts` 里直接用 `node:child_process` 测双进程并发竞争**：[layering.spec.ts](../../../tests/repo/structure/layering.spec.ts) 硬禁止 `tests/**` 导入 `node:child_process`；按防踩坑契约把真多进程竞争归入已在 `fast` lane（`ciSafe: true`）执行的 [company-root-process.e2e.mjs](../../../checks/lanes/company-root-process.e2e.mjs) 节 ⑦ + [lease-probe.mjs](../../../checks/lanes/lib/lease-probe.mjs)，同时保住双进程真实性与分层守卫。
- **仅停在 22 条冒烟（只合 `profile-row` 入 `multi-install`、`interrupted+upgrade` 合为 `install-lifecycle`）**：会超出卡内 `≤ 21` 验收线；四合一合并进 [install-lifecycle.entry.mjs](../../../checks/lanes/install-lifecycle.entry.mjs) 后既保留每一项多 home、profile patch、坏 add 保数据与运行中升级断言，又把总冒烟车道精准压到 `21` 条并钉入 `MAX_SMOKES = 21`。
- **强行迁完剩余 6 支主要/混合假 `ctx`（`delivery-command`、`delivery-mode-scenarios`、`product-type-scenarios`、`settings-command`、`startup-prompt`、`host-observability`）及 3 支孤立防御性 stub**：当前 72 支中已有 40 支走真 Cordis `Context`、26 支为纯 FS/store、主要/混合假 `ctx` 仅余 6 支（即使含防御兜底子用例也仅 9 支，低于 ≤ 12 验收目标）；剩余几支仅测命令串拼装、分段历史或非 Cordis 缺省防御分支，无需为凑 0 过度重构。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| DSH Host Testkit / Mock Server / Loader / BUG-030 对账 | [host-loader-and-testkit.spec.ts](../../../tests/host/index/host-loader-and-testkit.spec.ts) | 纳入 [tsconfig.test-vendor-bridge.json](../../../tsconfig.test-vendor-bridge.json) 并从 `tsconfig.test-company.json` 排除 |
| Host 真 Cordis 辅助底座 | [cultivation-harness.ts](../../../tests/support/cultivation-harness.ts)、[cordis-agent-harness.ts](../../../tests/support/cordis-agent-harness.ts) | 统一 `new Context()` + `ctx.fiber.dispose()`，核心控制面与全部 7 支培养 spec 走真 Context |
| 四条下沉后的 `ciSafe: true` 快资产 | [instance-guard.spec.ts](../../../tests/client/wiring/instance-guard.spec.ts)、[revoke-journal.spec.ts](../../../tests/host/cultivation/revoke-journal.spec.ts)、[bootstrap.spec.ts](../../../tests/host/run-bundle/bootstrap.spec.ts)、[company-root-process.e2e.mjs](../../../checks/lanes/company-root-process.e2e.mjs) | 多进程租约竞争留在 `fast` lane（遵守 `layering.spec.ts`） |
| 安装与浏览器合并重车道 | [install-lifecycle.entry.mjs](../../../checks/lanes/install-lifecycle.entry.mjs)、[ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs)、[isolation-matrix.entry.mjs](../../../checks/lanes/isolation-matrix.entry.mjs) | 注册总量由 `MAX_SMOKES = 21` 在 [test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts) 棘轮封顶 |

## 验证

| 层 | 失败类 | 命令与负控（见过红） |
|---|---|---|
| Host testkit 与 BUG-030 负控 | 会话持久化 / 工具定义 | ① 把 [host-loader-and-testkit.spec.ts](../../../tests/host/index/host-loader-and-testkit.spec.ts) 的 `parseSessionRecords(decodeV4Zstd(parentId))` 篡改为空串 `''` → `BUG-030 闭环` 用例实红（`missing: true, preset: 'unavailable'`）；还原后 `4/4 PASS`；② 全量 `pnpm vitest run tests/host/ tests/session/` → **83/83 文件、944/944 用例 PASS**（`tests/host/` 主要/混合假 `ctx` 33 → 6，真 `Context` 10 → 40） |
| 合并浏览器错误链负控与真页面布局 | client UI | ① 篡改 [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs) `runClientErrorChainSubcheck` `earlyMarker` 断言 → `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated` 实红（`ERROR CHAIN FAIL 加载即报错未落盘`）；② 还原后实跑 `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout` → 42 项布局审核 + `PASS client-error-chain` + `logs/company-host.log` 校验 **ALL PASS** |
| 全量结构与回归链 | 全部 | `set -o pipefail && pnpm verify`（ALL PASS，`link-debt` 4/0/0、`guard-red-record` 408 条、`fix-evidence` 263 张、`vendor-pin`/`vendor-clean` 0 字节改动）、`pnpm typecheck`（5 套 tsconfig 0 errors）、`pnpm lint`（0/0，静态审计 `scanned=179 violations=0`）、`pnpm dup`（No duplicates found）、`pnpm test:checks`（12 PASS / 0 FAIL）、`pnpm notes:audit`（死路径/取代缺回链/状态行全 0）、`pnpm smoke:fast`（4 条 2.33–2.85s ALL PASS，含 `company-root-process` 节 ⑦ 双进程抢锁）、`pnpm test`（286/286 文件，2,903/2,903 用例 PASS，48.85s）、`pnpm coverage:ratchet`（242 文件 PASS，且 `index.ts` `64.41/59.86 → 68.46/64.47`、`prd-gate.ts` `96.15/86.85 → 96.63/87.32` 等 5 文件提升） |

## 语义审阅

- **Wave 3 独立只读盲审两轮（`ef2ce3a1-dbb2-41c7-b961-ee131cf82e8c` → `4ada1607-c99f-4839-a13d-ec366fd9e0b6`）**：
  - 首轮（`ef2ce3a1-dbb2-41c7-b961-ee131cf82e8c`）发现 1 项 Blocker + 4 项 Suggestion：① 盘点全量 72 支 `tests/host/` 时，部分文件使用 `{ ... } as never` 而非 `as unknown as Context`，实际假 `ctx` 为 14 支（高于 ≤ 12 阈值）且 Note 误记为 5；② `install-lifecycle.entry.mjs` 第 ③/④ 节比被合并的旧车道少 4 条细粒度断言（坏 add 后 `!profileBundles`、旧实例建 `vp-eng` 会话、升级后 `package.json` 含 `V2_VERSION` 与 `agentPresets/list` 含 `ceo`）；③ `cultivation/` 7 支中有 1 支 `method-migration` 为纯 FS、`failure-classes.md` 行 48 措辞需区分 `dsh-loader-smoke` 与 `cordis-plugin-include`、`delegation-contracts.spec.ts` 保留冗余 `h.ctx as never`。
  - 修复处置：额外将 8 支 Host spec（`runtime-guard`、`presented-domain`、`workspace-doors`、`signoff-language`、`seat`、`deliverables-command`、`prd-command`、`req-command`）迁入真 Cordis `new Context()`，补全 `signoff-tool.ts` `effect` 分支覆核（100%）、补全 `install-lifecycle.entry.mjs` 4 条断言与 `host-loader-and-testkit.spec.ts` `preset-ceo`/`warnings` 断言，消除 `delegation-contracts.spec.ts` 冗余 `as never` 并对齐 `failure-classes.md` 与 Note 精确口径。
  - 二轮独立只读复审（`4ada1607-c99f-4839-a13d-ec366fd9e0b6`）：实跑全套验证命令并逐项对账 72 支 Host 文件及 10 条被删车道断言，正式裁决 **PASS（0 Blocker）**，并提示将 2 支含 `apply()` 测试的 `revoke-journal`/`bootstrap` 一并计入真 `Context` 总计（`40` 真 `Context` / `6` 主要或混合假 `ctx` / `26` 纯 FS）与 `944/944` 用例数——已在本最终定稿同步对齐。

## 未覆盖轴

- [covered] Host DSH 原生 testkit/mock server/loader/v4 zstd 对账接入与核心 Host 测试真 Cordis 迁移 → [host-loader-and-testkit.spec.ts](../../../tests/host/index/host-loader-and-testkit.spec.ts) / [cultivation-harness.ts](../../../tests/support/cultivation-harness.ts) / [delegation-control.spec.ts](../../../tests/host/delegation/delegation-control.spec.ts)
- [covered] 4 条 `ciSafe: false` 车道下沉至 `ciSafe: true` 秒级资产 + 10 车道合并收敛至 21 条并受 `MAX_SMOKES = 21` 封顶 → [instance-guard.spec.ts](../../../tests/client/wiring/instance-guard.spec.ts) / [revoke-journal.spec.ts](../../../tests/host/cultivation/revoke-journal.spec.ts) / [bootstrap.spec.ts](../../../tests/host/run-bundle/bootstrap.spec.ts) / [company-root-process.e2e.mjs](../../../checks/lanes/company-root-process.e2e.mjs) / [install-lifecycle.entry.mjs](../../../checks/lanes/install-lifecycle.entry.mjs) / [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs)
- [policy] 安装形态整合车道 [install-lifecycle.entry.mjs](../../../checks/lanes/install-lifecycle.entry.mjs) 与 [isolation-matrix.entry.mjs](../../../checks/lanes/isolation-matrix.entry.mjs) 仍依赖 `_dist` tarball 与 dev home（保留 `ciSafe: false` 并由手动/发版周跑承担），[replay.e2e.mjs](../../../checks/lanes/replay.e2e.mjs) 与 `.v4.jsonl` 多角色回放归 Wave 4 独立实施 → [asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs) / [_backlog/issues/README.md](../../../_backlog/issues/README.md)
