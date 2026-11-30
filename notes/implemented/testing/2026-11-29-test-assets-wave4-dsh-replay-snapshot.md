# Agent Note: 测试资产整备 Wave 4 — 基于 DSH `session-snapshot` / `llm-replay` 彻底关闭失败类 #5

Status: implemented

> Owns: `checks/gates/replay-scene-liveness.mjs`
> Pin: `replay-scene-liveness`
> Supersedes: 无

> （2026-11-29）

> 关联：承接 [Wave 1 实施 Note](../../archived/testing/2026-11-29-test-assets-wave1-probe-diet-and-speedup.md)、[Wave 2 实施 Note](2026-11-29-test-assets-wave2-client-slot-runtime.md) 与 [Wave 3 实施 Note](2026-11-29-test-assets-wave3-host-testkit-and-lanes.md)，完成测试资产 4 波次整备的收官波 Wave 4。

## 决定

拆除 `.v3.jsonl` 文件名与 `"version": 4` 首行错配暗雷，将回放驱动瘦身并接回 DSH 原生 `@deepseek-ai/dsh-session-snapshot` / `@deepseek-ai/dsh-llm-replay` 原语，建成覆盖 4 类角色原型 + 工具调用 / `prd-gate` 拒绝 / 独立 `workspace.expected/` / support 零泄漏隔离的 100% keyless 组装回放矩阵，正式把 [tests/failure-classes.md](../../../tests/failure-classes.md) 第 5 行由「缺」翻「有」：

1. **规范 `.v4.jsonl` 世代命名与双门禁真校验（Slice 4A）**：
   - 使用 `git mv` 将 [foundation-workspace](../../../snapshots/replay/foundation-workspace/replay/session.v4.jsonl) 与 [company-handbook-smoke](../../../snapshots/replay/company-handbook-smoke/replay/session.v4.jsonl) 统一迁为 `session.v4.jsonl`（并用 `--refresh` 对齐 `foundation-workspace` 的 Wave 0 技能目录，保持其独立 `workspace.expected/` 不变）；
   - 在 [checks/lib/replay-logic.mjs](../../../checks/lib/replay-logic.mjs) 新增 `parseReplayFixtureName`、`verifyReplayFixtureVersion`、`parseJsonlRecords`、`headerOfSessionLog`、`runSessionCtx`、`modelFromSessionLog`、`tasksFromSessionLog`、`webUrlFromPrompt`、`tokenizeDeliveryBarrier`、`splitDeliveryPlumbing`、`firstTextDiff`、`charTextDiff`，并在 `normalizeReplayTimeContext` 增加 `plugin:company/*` 控制面审计事件 `durationMs` 时长归一化（保留 `outcome`、`slug`、`reason`、`errorsCount` 全量断言）；
   - 加固 [replay-scene-liveness](../../../checks/gates/replay-scene-liveness.mjs)（强制磁盘 `.v<N>.jsonl` 文件名世代号 === 首行 `version` 字段）、[replay-fixture-freshness](../../../checks/gates/replay-fixture-freshness.mjs)（识别任意 `.v<N>.jsonl`，并依据 `agentPreset` 与 `COMPANY_SUPPORT_PRESET_IDS` 静态守卫 support preset **零公司手册泄漏**）与 `replay-ui-freshness`（已于 2026-11-30 退役）；在 [asset-lanes.mjs](../../../tools/lib/core/asset-lanes.mjs) 为 `replay` 车道补齐 `nodeArgs: ['--import', 'tsx/esm']`。

2. **瘦身 `checks/lanes/replay.e2e.mjs` 驱动（793 → 512 行，Slice 4A）**：
   - 将 [replay.e2e.mjs](../../../checks/lanes/replay.e2e.mjs) 从 793 行压缩至 **512 行**（< 600 行），直接复用 `vendor/dsh` 原生 `@deepseek-ai/dsh-session-snapshot/src/{normalize,identity,launcher,session-files}.ts`、`@deepseek-ai/dsh-llm-replay` 及 [presence.ts](../../../packages/company-pack/src/lib/presence/presence.ts)；
   - 为子进程启动传递 `metadata.agentPreset ?? 'ceo'`，当带独立 `workspace.expected/` 时隔离 `DSH_COMPANY_HOME` 至独立临时目录（防止 `bundle.json` 随机 UUID 污染 oracle），使用 `realpathSync(tmpdir())` 规避 macOS `/var -> /private/var` 符号链接误拒，并仅过滤 `company-pack` 启动派生缓存 `.dsh-company/startup-options.json`（含本机绝对路径）；把短轮询/收尾等待收敛到 250ms/300ms，全套 5 场景墙钟压在 **~14.6s**（≤ 30s）。

3. **4 类角色原型 + 真实 `prd-gate` + support 隔离 keyless 组装矩阵（Slice 4B & 4C）**：
   - 新增 [company-vp-eng-prd-gate](../../../snapshots/replay/company-vp-eng-prd-gate/snapshot.yml)：`vp-eng` 预设 + 独立预写 `workspace.before/` 与 `workspace.expected/`，第 1 步真实调用 `present` 触发宿主机 `prd-gate` pre-execute 钩子（实时落盘 `plugin:company/present-gate` deny 与 `"isError": true`：`REQ-001.source 指向不存在的 MR：MR-999`），第 2 步 `write` 写出 `review-blocked.txt` 与独立 `workspace.expected/` 零 diff（sidecar 钉死 54 个 VP-Eng 工具 schema 与注入 prompt）；
   - 新增 [company-cfo-signoff-surface](../../../snapshots/replay/company-cfo-signoff-surface/snapshot.yml)：`cfo` 预设 + 公司手册注入 + sidecar 钉死 49 个 CFO 工具 schema（含 `request_signoff`、`present`、`subagent` 等）；
   - 新增 [company-support-isolation](../../../snapshots/replay/company-support-isolation/snapshot.yml)：`worker-researcher` 预设，在 `system-prompt.expected.md` 与 `tool-schemas.expected.json` 同时验证「仅含委派短注、零公司手册注入」与「26 个受限工具 schema（`write`/`edit`/`subagent`/`bash`/`workflow` 均不在场；会话内含 `present`/`request_signoff`/`cultivation_propose`/`spawn_teammate` 等受 `team-seat-guard` 运行时约束的公共/协作工具）」，并受 `replay-fixture-freshness` 静态防漏；
   - 同步更新 [tests/failure-classes.md](../../../tests/failure-classes.md) 第 4 行（tool schema sidecar）、第 5 行（**缺 → 有**）与第 6 档 Keyless 组装回放武器表，在 [snapshots/README.md](../../../snapshots/README.md) 注册全部 3 个新场景，并对齐 [tests/README.md](../../../tests/README.md) 与 [checks/README.md](../../../checks/README.md)。

## 备选方案

- **在 `replay.e2e.mjs` 顶部直接导入 `@deepseek-ai/dsh-session-snapshot` 根入口**：上游 `index.ts` 重导出依赖 `vitest` 的 `./suite.ts`，脱离 Vitest 在纯 Node/tsx 车道运行会立即报错；改用清晰的 `dsh-session-snapshot/src/{normalize,identity,launcher,session-files}.ts` 原语子入口 + 本仓 [replay-logic.mjs](../../../checks/lib/replay-logic.mjs) 纯 Node 辅助函数。
- **为 11 个 preset 各建一条回放场景**：4 类原型（`ceo` 52 工具、`vp-eng` 54 工具 + `prd-gate` + `workspace.expected/`、`cfo` 49 工具、`worker-researcher` 26 个受限工具 schema + 零手册隔离）已覆盖全部 4 条不同的注入、门禁与隔离分支，兼顾 [snapshots-budget.mjs](../../../checks/gates/snapshots-budget.mjs) 与全套 `≤ 30s` 预算。
- **把 `web` 场景临时目录放到 `runtime/` 仓库目录树内解决 macOS `/var` 符号链接**：放在仓库树内会让 `dsh-agent-instructions` 沿目录向上捡到开发仓自身的 `.agents/skills/`；继续使用 `realpathSync(tmpdir())` 隔离临时目录即可既消 `/var` 符号链接又保目录隔离。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| 规范 `.v4.jsonl` 解析/版本校验/时间归一化 | [replay-logic.mjs](../../../checks/lib/replay-logic.mjs)、[replay-logic.spec.ts](../../../tests/session/replay-logic.spec.ts) | `durationMs` 仅对 `plugin:company/*` 事件归一化为 `0`，不吞其他字段 |
| 世代一致与 support 零泄漏静态门禁 | [replay-scene-liveness.mjs](../../../checks/gates/replay-scene-liveness.mjs)、[replay-fixture-freshness.mjs](../../../checks/gates/replay-fixture-freshness.mjs) | 覆盖 `runnable` + `full` 场景；`baseline`/`presence`/`headless` 按原合同跳过或分派 |
| 5 场景 keyless 组装回放与 4 角色矩阵 | [replay.e2e.mjs](../../../checks/lanes/replay.e2e.mjs)、[snapshots/README.md](../../../snapshots/README.md) | 墙钟总计 ~14.6s（512 行 < 600 行），全程无 API key |
| 失败类 #5 闭环账本 | [tests/failure-classes.md](../../../tests/failure-classes.md) | 状态翻「有」，覆盖第 4、5 行与第 6 档 Keyless 组装回放工具台 |

## 验证

| 层 | 失败类 | 命令与负控（见过红） |
|---|---|---|
| 5 场景 keyless 全量回放 | 模型可见文本 / 工具定义 / `prd-gate` | `source tools/dev/env.sh && node --import tsx/esm checks/lanes/replay.e2e.mjs` → `company-cfo-signoff-surface` (3s)、`company-handbook-smoke` (3s)、`company-support-isolation` (3s)、`company-vp-eng-prd-gate` (3s，含独立 `workspace.expected/` 与真实 `plugin:company/present-gate` deny `MR-999`)、`foundation-workspace` (1s) **5/5 ALL PASS**（总墙钟 `14.578s ≤ 30s`） |
| 三组 Wave 4 真红反证 | sidecar / 手册与 support 隔离 / 世代错配 | ① 篡改 `company-vp-eng-prd-gate/replay/system-prompt.expected.md` 末尾 → `replay.e2e.mjs` 实红（`FAIL sidecar system-prompt#0 零 diff（第 208 行…）`）→ 还原绿；② 向 `company-support-isolation/replay/system-prompt.expected.md` 注入 `prefer the override for templates/charters/handbook.` → `replay-fixture-freshness` 实红（`support 预设 worker-researcher 禁止注入公司手册`），并篡改 [packages/company-pack/content/AGENTS.md](../../../packages/company-pack/content/AGENTS.md) 末尾 → 3 角色场景同时实红 → 还原绿；③ 把 `foundation-workspace` 首行改为 `"version":3` → `replay-scene-liveness` 实红（`世代名与内容错配`）→ 还原绿 |
| 全量结构与回归链 | 全部 | `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit && pnpm test && pnpm coverage:ratchet` → ALL PASS（`pnpm test` 286/286 文件、2,905/2,905 用例 62.66s，`checks/lib/replay-logic.mjs` 覆率由 `96.42/93.93 → 100/96.09`，`vendor/dsh/` 0 字节改动，`link-debt` `4/0/0`） |

## 语义审阅

- **Wave 4 独立只读盲审两轮（`5efa6311-2e19-4225-b6f7-307a88ccb74b` → `2dac95c9-cf56-4134-9af1-68d89ac2b8b1`）**：
  - 首轮（`5efa6311-2e19-4225-b6f7-307a88ccb74b`）独立复跑全部 5 场景 keyless 回放（13.703s）、`pnpm verify`、`pnpm test`（286/2,905）等全链路并核查所有产物与真红证据，裁定 1 项文档口径 Blocker（[tests/README.md](../../../tests/README.md) 第 69 行仍保留旧 `现行场景 ~8s / foundation-workspace + company-handbook-smoke` 描述）与 3 项 Suggestion（补齐收口占位、在 `replay-fixture-freshness` 加检 `# Company handbook`、把 `worker-researcher` 工具表措辞精确为「26 个受限工具 schema，无 `write`/`edit`/`subagent`/`bash`/`workflow`」）；已全量修复并交二轮复核。
  - 二轮独立只读复审（`2dac95c9-cf56-4134-9af1-68d89ac2b8b1`）：实跑 5 场景 keyless 回放（15.699s ≤ 30s）、`pnpm verify`、`pnpm typecheck`、`pnpm test:checks`、`pnpm notes:audit` 与 `tests/session/`（2/2 files, 15/15），逐项核查 `tests/README.md`、4 角色矩阵与 `vendor/dsh` 零改动，正式裁决 **PASS（0 Blocker）**，仅提示 [tests/failure-classes.md](../../../tests/failure-classes.md) 末行编号顺调为 `8`（已同步修正）。

## 未覆盖轴

- [covered] `.v3.jsonl` 装 `v4` 错配消除 + 512 行 `replay.e2e.mjs` 瘦身与 `dsh-session-snapshot` / `llm-replay` 原语复用 → [replay-logic.mjs](../../../checks/lib/replay-logic.mjs) / [replay.e2e.mjs](../../../checks/lanes/replay.e2e.mjs) / [replay-scene-liveness.mjs](../../../checks/gates/replay-scene-liveness.mjs)
- [covered] 4 类角色原型（CEO / VP-Eng+`prd-gate`+独立 `workspace.expected/` / CFO / support `worker-researcher` 隔离）100% keyless 回放与 [tests/failure-classes.md](../../../tests/failure-classes.md) #5 翻「有」 → [snapshots/README.md](../../../snapshots/README.md) / [tests/failure-classes.md](../../../tests/failure-classes.md)
- [policy] 全 11 preset 其余 7 个岗位（CMO / VP-Sales / VP-Ops / VP-HR 及其余 worker/quality-loop 变体）未再各建独立 fixture（4 类原型已覆盖全部注入/门禁/隔离代码分支）；真实模型端到端语用质量仍属第 7 档真模型手动冒烟范围 → [snapshots/README.md](../../../snapshots/README.md) / [docs/testing.md](../../../docs/testing.md)
