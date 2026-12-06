# Agent Note: DSH 0.2.2 Slice 4 —— 升 Pin 毕业、5 组 Replay 重录与 0.12.0 发布收口

Status: implemented

> Owns: tools/lib/core/pin.mjs
> Pin: tests/repo/pack/pack-engines.spec.ts
> Supersedes: 无

## 问题

在 Slice 1–3 完成工具链委托、委派脊柱合流与 Client `subagentCatalog` v3 迁移后，仍需完成四项收口动作才能合法毕业 `vendor/dsh` 至 `dsh-v0.2.2-rc.5` 并发布 `dsh-company-pack@0.12.0`：

1. 评测驱动与诊断脚本仍残留 `options.parentAgent`、`spawn_teammate` 桩调用与未读 `subagent/catalog` v3 `data.name`；
2. DSH `0.2.2` 将 `session/page` 越界错误文案从 `past cursor N` 改为 `session history cut ... exceeds N`，会直接打断跨会话待办扫描（`attention-history.ts`）、共享日志读取（`session-log.mjs`）与回放车道（`replay.e2e.mjs`/`probe.entry.mjs`）；
3. 5 组 runnable `snapshots/replay/` 预期日志与 sidecar 仍钉在 `0.2.1`，需重录并逐项审核零 `skill-office` 泄漏、零退役工具与 D2-Host 精确隔离；
4. 升 pin 四处簿记（`pin.mjs`、`AGENTS.md`、`compat-tags.json`、`vendor/dsh`）、人审过程证据 JSON、`engines.dsh >=0.2.2-rc.5 <0.3.0` 与全部 64 条 DSH `peerDependencies`（`^0.2.2-rc.5`）及 `0.12.0` 发布物需一次性原子对齐。

## 决定

1. **工具链、诊断与游标协议收口**：
   - 更新 `tools/drivers/sdk-eval-preset-bridge.mjs` 改判 `options.meta?.origin === 'subagent' || options.meta?.parentSession !== undefined`，更新 `tools/drivers/sdk-eval-driver.mjs` 使用命名 VP 工具（`vp_cmo`/`vp_eng`），更新 `tools/lib/session/session-diagnose.mjs` 读取 `subagent/catalog` v3 `data.name`，更新 `tools/lib/session/tool-usage-audit.mjs` 补齐 `schedule_view`/`schedule_edit`/`subagent_fork` 并标注退役旧名，更新 `checks/lib/replay-logic.mjs` `presence` 模式纳入 `subagent/catalog`；
   - 在 `packages/company-pack/src/client/presence/attention-history.ts`、`tools/lib/session/session-log.mjs`、`checks/lanes/replay.e2e.mjs` 与 `checks/lanes/probe.entry.mjs` 统一兼容 `0.2.1` `past cursor M` 与 `0.2.2` `session history cut N exceeds M`（含空会话 `-1`）；
   - 在 `tools/lib/release/shipped-shape.mjs` 的 `DEV_DIR_ALLOW` 放行 Cordis 宿主工具变更事件字面量（与相邻预执行事件同口径）。
2. **5 组 Replay 重录与人工审核**：以 `replay.e2e.mjs --refresh` 刷新 5 组 runnable 场景并逐项审计 sidecar，确认零 `office-*` 泄漏、零已退役 0.2.1 工具、CEO/VP/support/`standard` 工具面精确匹配设计。
3. **升 Pin 毕业与 `0.12.0` 发布对齐**：
   - 落盘并封存人审过程证据 `notes/archived/process/2026-12-06-pin-review-dsh-v0.2.2-rc.5.json`；
   - 四方同步至 `dsh-v0.2.2-rc.5`（`9c2670d3bce5275e0d1610272958121af87787bb`），`vendor/dsh` 工作树保持零字节改动；
   - 推进包版本至 `0.12.0`、`engines.dsh` 至 `>=0.2.2-rc.5 <0.3.0`、64 条 DSH `peerDependencies` 至 `^0.2.2-rc.5` 并同步 `pnpm-lock.yaml`、全量文档/测试/手册模板、`CHANGELOG.md`、`docs/guides/run-ops.md`（补 `0.2.2-rc.4` `web_search` 网关说明）、`_dist/` 发布物，并在将新模块 `company-team-mode.ts` 覆盖率拉升至 91.48%/86.53% 后，按 Node 24 V8 覆盖率插桩口径重锚 `checks/lib/coverage-baseline.json`（保留全部既有豁免）。

## 备选方案

- **维持 `engines.dsh >=0.2.1-rc.2 <0.3.0` 声称双 minor 兼容**：DSH `0.2.2` 已删除 `spawn_teammate`、`agentTeam.members`、`ctx.agentTeams.tryMembership`、`modelSelectionSettings` 与 `/list-agents`，双 minor 运行时无法兼容，必须通过 `0.12.0` + `>=0.2.2-rc.5 <0.3.0` 诚实切窗。
- **跳过人审 JSON 或拆分提交 `vendor/dsh`**：违反 `docs/contracts/release.md` 升 pin 合同与 `.githooks/pre-commit` 四方原子对齐守卫，故否决。

## 后果

- **正面**：`dsh-company-pack@0.12.0` 与 `dsh-v0.2.2-rc.5` 完成全链路端到端对齐，所有机械门禁、回放快照、发布冒烟与真实全局 `0.2.2-rc.5` CLI 通道全部贯通；旧版 `0.2.1` 用户在包版本门处获得明确拦截与留守 `0.11.13` 指引。
- **约束**：后续任何发版或合流 `master` 前仍须保持 `vendor/dsh` 绝对零改动（P0），公网 `npm publish` 仍归人类手工执行。

## 验证

- 版本窗口与发布形状：`tests/repo/pack/pack-engines.spec.ts`、`tests/repo/release/shipped-shape.spec.ts`、`tests/client/presence/attention-history.spec.ts`、`tests/checks/gates-negative.test.mjs`。
- 全量门禁与回放：`checks/run-gates.mjs`、`checks/lanes/replay.e2e.mjs`。
- 发布验包、真实全局通道与观察窗：`tools/release/release.mjs`、`checks/lanes/channel-matrix.entry.mjs`、`tools/dev/window.mjs`。
