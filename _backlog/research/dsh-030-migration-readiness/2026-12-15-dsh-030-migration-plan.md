---
topic: dsh-030-migration-readiness
intent: 给出 vendor/dsh 从历史 dsh-v0.2.2-rc.5 升至 0.3.0（对齐 0.3.0-rc.2 与外部迁移手册）的决策收敛方案、Slice 0–4 分阶段改动蓝图、验证阶梯与回滚预案
---

# DSH 0.2.2 → 0.3.0 升级迁移实施计划（Slice 0–4）

> **权威基线（历史快照）**：当时钉版 `dsh-v0.2.2-rc.5`（`9c2670d3bce5275e0d1610272958121af87787bb`）；目标参考 `0.3.0-rc.2`（`3c8592f5417a5cb74e52832ac656260f3a3b58ee`）及外部参考仓 `deepseek-harness` 的 `_misc/plugin-migration-0.2.2-to-0.3.0/00..08.md`；P0/P1/P2 逐面核查事实见 [2026-12-15-dsh-022-to-030-impact-audit.md](2026-12-15-dsh-022-to-030-impact-audit.md)。
> **铁律与前置授权（`policy §P0`）**：`vendor/dsh/` 严格只读零修改；任何调整 `vendor/dsh/` 钉版的操作必须且只能由人类显式授权后，通过 [sync-dsh.ts](../../../tools/repo/sync-dsh.ts) 同步官方上游 tag。本计划与衍生 `待落地` 问题卡仅作工程准备，不构成执行或升 pin 授权。
> **执行勘误（2026-12-15）**：本计划早期引用的 `pnpm sync-dsh -- --tag … --confirm-human-sync` 已随脚本参数演进作废；实际入口为 `tools/repo/sync-dsh.ts --pin <tag> --process-review <json> [--staged]`，本次执行命令与结果见问题卡 `dsh-030-upgrade-and-adaptation` 的落地证据。

---

## §1 升级策略与推荐默认拍板（D1–D4）

### 1.1 分片分支推进策略（原子升 pin + 单向存储隔离）

1. **先分支后升 pin，孤立验证**：在独立集成/迁移分支推进，严禁污染日用 `~/.dsh`；Dev/验证全程锁定 `DSH_HOME=runtime/harness-home`（先以 `source tools/dev/env.sh` 注入）。
2. **原子落地 Slice 0–4**：`vendor/dsh` 升级会触发 `@deepseek-ai/dsh-session` 拆分、`@deepseek-ai/dsh-client-ui-*` 根导入收敛、`0.3.0` 默认新增工具与 UI 表面等联动变更；因此将“同步钉版 + 工具链构建验证”作为前置锚点（Slice 1），在**未提交污染构建物且不留半成品**的前提下依次推进 Slice 2（Host/Preset/测试适配）、Slice 3（Client 导入迁移与 V6.5 界面净化）与 Slice 4（发布契约、文档、毕业 Note 与全量验证）。
3. **存储单向兼容红线**：`0.3.0-rc.2` 中 `SESSION_FORMAT_VERSION` 仍为 `4`、SQLite `SCHEMA_VERSION` 仍为 `3`，但新增了 16 项持久化事件/字段变更；一旦用 `0.3.0` 运行过某个 `DSH_HOME`，新写入的会话事件将被 `0.2.2` 拒读。**迁移前必须备份或隔离 `runtime/harness-home` 与 `company-workspace/.dsh-company/`**。

### 1.2 动手前 4 项推荐默认拍板（D1–D4）

启动 `/goal` 前，人类需确认目标 tag（直接使用当前验证基线 `0.3.0-rc.2`，或等待正式版 `0.3.0` 发布后以同一配方重跑）以及以下 4 项推荐默认取舍：

| 决策项 | 涉及面 | 推荐默认方案 | 备选方案 | 不这么做的风险/理由 |
|---|---|---|---|---|
| **D1：包版本与兼容区间** | [package.json](../../../packages/company-pack/package.json)、[compat-tags.json](../../../tools/lib/core/compat-tags.json)、[shipped-shape.ts](../../../tools/lib/release/shipped-shape.ts)、[release.md](../../../docs/contracts/release.md) | `@deepseek-ai/dsh-company-pack`（及同源发布口径）**minor 升至 `0.14.0`**，`engines.dsh` 设为 `>=0.3.0-rc.2 <0.4.0`（若等正式版则为 `>=0.3.0 <0.4.0`）；`compat-tags.json` 记录对应目标 tag 为兼容下界 | 仅补丁号递增但继续放宽为 `>=0.2.2` | 强跨 `@deepseek-ai/dsh-session-store` 与 `/client` 子路径导出后无法向后兼容 `0.2.2`，若不抬高 `engines.dsh` 与 minor 版本会导致旧宿主静默加载崩溃 |
| **D2：`tool-fs` `applyPatch` 工具权限收敛** | [packages/company-pack/presets/](../../../packages/company-pack/presets/) 下 9 个可写角色预设与 [tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts) | 延续“只开确定需要的工具”原则：**对 `ceo`、`cfo`、`cmo`、`coo`、`vp-eng`、`vp-sales`、`worker`、`worker-orchestrator`、`quality-loop-producer` 共 9 个预设显式配置 `applyPatch: false`**（与 `worker-researcher`、`quality-loop-verifier` 的只读约束保持统一工具面口径） | 默认放行上游新增的 `applyPatch` 并更新预算基线与提示词 | 若不显式关闭，`0.3.0` 自动暴露的新工具会破坏工具面预算基线与提示词行为预期，引发不可控编辑方式漂移 |
| **D3：V6.5 界面净化面插件开关** | [cordis.patch.yml](../../../packages/company-pack/cordis.patch.yml)、[surface-purification.ts](../../../packages/company-pack/src/client/ux/surface-purification.ts)、[dom-anchors.ts](../../../packages/company-pack/src/client/contract/dom-anchors.ts)、[global.css](../../../packages/company-pack/src/client/ui/global.css) | 保持梦之队工作台极简认知负荷：在 `cordis.patch.yml` 中**显式禁用 `ui-session-panel`、`action-cards` 及其 recommendations、`deepseek-chat-import`**；保留 `device-hub` / `remote-connection` 以免破坏远程能力；**重点实测 `ui-connector-account` 挂载的 `shell.overlay`**，若与策略开屏或导航锚点冲突则评估调整或覆写 | 全部默认放开或全部一刀切禁用 | `0.3.0` 新增多个默认前端插件与浮层，既不显式禁用也不核验真实挂载会导致侧边栏/会话顶栏被无关入口挤占，或与自定义开屏/DOM 锚点打架 |
| **D4：客户端 UI 导入路径收敛** | [packages/company-pack/src/client/](../../../packages/company-pack/src/client/)（75 处）与 `tests/` 中 3 个单测 | **全量将 `@deepseek-ai/dsh-client-ui-slots`、`@deepseek-ai/dsh-client-ui-primitives`、`@deepseek-ai/dsh-client-ui-dockkit` 的包根导入切换为对应 `/client` 子路径导出**，不保留混合过渡导入 | 保留部分包根导入试探别名兼容 | 包根导出在 `0.3.0` 已收口移除，保留混合导入会导致 typecheck / tsdown 浏览器打包与客户端测试直接失败 |

---

## §2 分阶段改动蓝图（Slice 0–4）

> 目标工作流与 [2026-12-06-dsh-022-slice1-toolchain-and-baseline.md](../../../notes/implemented/process/2026-12-06-dsh-022-slice1-toolchain-and-baseline.md) 及 [2026-12-06-dsh-022-pin-graduation-and-release.md](../../../notes/implemented/process/2026-12-06-dsh-022-pin-graduation-and-release.md) 一脉相承，同时适配 `0.3.0` 的具体断口。

### Slice 0：人类拍板、工作区隔离与基线冻结（不可跳过）

- **前置输入**：人类确认目标 tag（`<target-tag>`：`0.3.0-rc.2` 或正式 `0.3.0`）与 `D1`–`D4` 选择，并明确授权执行 `sync-dsh`。
- **关键动作**：
  1. 确认当前分支干净（仅预期变更），校验 `vendor/dsh` 无本地脏文件。
  2. 备份并隔离当前 `runtime/harness-home` 与 `company-workspace/.dsh-company/`（防单向存储事件写入后无法回退 `0.2.2-rc.5`）。
  3. 对当时 `dsh-v0.2.2-rc.5` 基线留存状态参照（确保仅凭目标升级引起的问题与旧基线问题可清晰归因）。
- **退出门槛**：确认目标 `<target-tag>`、`D1`–`D4` 口径及显式升 pin 授权已写入问题卡执行记录；隔离 home 已就位。

### Slice 1：上游钉版同步与工具链基线重建

- **主要修改文件**：
  - `vendor/dsh` gitlink（**唯一合法入口**：`pnpm sync-dsh -- --tag <target-tag> --confirm-human-sync`）
  - [tools/lib/core/compat-tags.json](../../../tools/lib/core/compat-tags.json)（同步登记新 pin 的 compat 口径）
  - 根锁文件与必要构建脚本核对（如 [tsdown.config.ts](../../../packages/company-pack/tsdown.config.ts)、[tools/dev/setup.ts](../../../tools/dev/setup.ts)）
- **关键动作**：
  1. 执行 `pnpm sync-dsh -- --tag <target-tag> --confirm-human-sync` 拉取官方上游 tag（遵循 [policy.md](../../../docs/policy.md) §P0 与 [2026-12-05-vendor-charter-and-upstream-sync-only.md](../../../notes/implemented/process/2026-12-05-vendor-charter-and-upstream-sync-only.md)）。
  2. 在 `vendor/dsh` 上级与本仓根按顺序重装依赖并跑通 `pnpm run setup`（`tools/dev/setup.ts` 委托 `vendor/dsh` 的 `typecheck`、`build:artifacts`、`build:native-system`、`build:web`，已在核查阶段确认 `0.3.0-rc.2` 仍保留这 4 条脚本）。
  3. 对照 [release.md](../../../docs/contracts/release.md) 4 项人审要求核查上游新 pin 的 4 个关键面（协议/IPC、存储/会话、Cordis/插件槽位、CLI/工具与安全边界），产出 `notes/archived/process/<YYYY-MM-DD>-pin-review-<tag>.json`（参考历史样本 [2026-12-06-pin-review-dsh-v0.2.2-rc.5.json](../../../notes/archived/process/2026-12-06-pin-review-dsh-v0.2.2-rc.5.json)）。
  4. 记录此刻 `pnpm typecheck`、`pnpm build`、`pnpm test`、`pnpm verify` 的精确红灯清单（归因为 Slice 2 / Slice 3 / Slice 4 待修复项）。
- **退出门槛**：`vendor/dsh` 指向官方目标 tag 且工作树零修改；`pnpm run setup` 与 `pnpm verify` 中的 `vendor-pin` / `vendor-clean` / `vendor-charter` 全绿；所有编译/测试红灯已 100% 映射至 Slice 2–4。

### Slice 2：Host、Session Store、Preset 与门禁适配

- **主要修改文件**：
  1. **Session 拆包迁移（1 源码 + 9 测试/lane）**：
     - [packages/company-pack/src/host/logging/host-observability.ts](../../../packages/company-pack/src/host/logging/host-observability.ts)
     - [checks/lanes/workflow-contract.e2e.ts](../../../checks/lanes/workflow-contract.e2e.ts)
     - [tests/host/logging/host-observability-real-persistence.spec.ts](../../../tests/host/logging/host-observability-real-persistence.spec.ts)
     - [tests/host/logging/host-observability.spec.ts](../../../tests/host/logging/host-observability.spec.ts)
     - [tests/host/index/host-loader-composition.spec.ts](../../../tests/host/index/host-loader-composition.spec.ts)
     - [tests/host/delegation/no-progress-gate.spec.ts](../../../tests/host/delegation/no-progress-gate.spec.ts)
     - [tests/host/delegation/compliance-guards.spec.ts](../../../tests/host/delegation/compliance-guards.spec.ts)
     - [tests/host/contract/host-world-matrix.spec.ts](../../../tests/host/contract/host-world-matrix.spec.ts)
     - [tests/host/contract/guard-fail-closed-pipeline.spec.ts](../../../tests/host/contract/guard-fail-closed-pipeline.spec.ts)
     - [tests/host/contract/dsh-producer-consumer-contract.spec.ts](../../../tests/host/contract/dsh-producer-consumer-contract.spec.ts)
     → 以上 10 处凡从 `@deepseek-ai/dsh-session` 导入已迁至 `@deepseek-ai/dsh-session-store` 的存储/持久化符号（含 `packages/company-pack/package.json` 依赖声明与 `tsconfig*.json` 映射）统一切换至 `@deepseek-ai/dsh-session-store`（或核实其 `src/index.ts` 导出边界）。
  2. **`SessionOrigin` 新增 `'side'` 语义检查与适配**：
     - [packages/company-pack/src/index.ts](../../../packages/company-pack/src/index.ts) 中的 `'api-session/added'` 监听逻辑（当前仅 `if (summary.origin === 'subagent') return`）：逐一审查 sidechat 会话创建时宿主是否应跳过根会话初始化/通知注入/观测绑定，并同步核查 [tools/drivers/sdk-eval-preset-bridge.ts](../../../tools/drivers/sdk-eval-preset-bridge.ts) 及 [compliance-guards.ts](../../../packages/company-pack/src/host/delegation/compliance-guards.ts) / [no-progress-gate.ts](../../../packages/company-pack/src/host/delegation/no-progress-gate.ts) / [workspace-fence.ts](../../../packages/company-pack/src/host/fs/workspace-fence.ts) / [tool-diet.ts](../../../packages/company-pack/src/host/delegation/tool-diet.ts)；为 `'side'` 补齐正反用例测试。
  3. **Preset 工具面与提示词一致性收敛（按 D2）**：
     - 更新 `ceo`、`cfo`、`cmo`、`coo`、`vp-eng`、`vp-sales`、`worker`、`worker-orchestrator`、`quality-loop-producer` 共 9 个预设文件，显式配置 `applyPatch: false`（与 `worker-researcher`、`quality-loop-verifier` 对齐）；
     - 核查上游默认模型/路由/工具定义变动是否影响 [tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts) 与真实预设挂载测试。
  4. **TypeScript / Vitest 配置与 Node/SDK 行为核查**：
     - 核查 [vitest.config.ts](../../../vitest.config.ts) 与 `tsconfig*.json`（[tsconfig.test-client.json](../../../tsconfig.test-client.json)、[tsconfig.test-company.json](../../../tsconfig.test-company.json)、[tsconfig.test-harness.json](../../../tsconfig.test-harness.json)、[tsconfig.test-vendor-bridge.json](../../../tsconfig.test-vendor-bridge.json)）路径别名是否对齐 `0.3.0` 新子包目录。
- **退出门槛**：Host 编译与打包通过；所有 Host 单测、Contract 测试、Preset 挂载与工具面一致性测试全部转绿；`origin === 'side'` 行为已覆盖验证。

### Slice 3：Client 导入迁移、构建产物与 V6.5 界面净化适配

- **主要修改文件**：
  1. **UI 包导入全量切换为 `/client`（按 D4）**：
     - [packages/company-pack/src/client/](../../../packages/company-pack/src/client/) 下全部 75 处 `@deepseek-ai/dsh-client-ui-{slots,primitives,dockkit}` 根导入改为 `/client` 子路径；
     - `tests/` 中 3 处相关单测同步改写（`curated-preset-picker.spec.ts`、`company-panel-contract-generator.spec.ts`、`company-triggers-shortcuts.spec.ts`），并检查 [company-slot-runtime.ts](../../../tests/support/company-slot-runtime.ts) 与 [single-react.spec.ts](../../../tests/repo/structure/single-react.spec.ts)（确认 React 18 单例与 classic-script IIFE `React` 全局桥接不破）。
  2. **Cordis Patch 与 V6.5 界面净化面收口（按 D3）**：
     - [packages/company-pack/cordis.patch.yml](../../../packages/company-pack/cordis.patch.yml)（及 dev overlay [company.overlay.yml](../../../tools/dev/overlays/company.overlay.yml)）中：
       - 显式禁用 `ui-session-panel`、`action-cards`（含 recommendations）与 `deepseek-chat-import`；
       - 保留 `device-hub` / `remote-connection` 并验证组件行为；
       - 实测 `ui-connector-account` 挂载的 `shell.overlay` 对 [StrategyPanel.tsx](../../../packages/company-pack/src/client/startup/StrategyPanel.tsx)、[surface-purification.ts](../../../packages/company-pack/src/client/ux/surface-purification.ts)、[dom-anchors.ts](../../../packages/company-pack/src/client/contract/dom-anchors.ts) 与 [global.css](../../../packages/company-pack/src/client/ui/global.css) 的影响，必要时调整选择器/覆盖策略。
  3. **Client 生命周期与视觉回归验证**：
     - 核查 [company-client-lifecycle-and-surface.spec.ts](../../../tests/client/company-client-lifecycle-and-surface.spec.ts)、[surface-purification.spec.ts](../../../tests/client/ux/surface-purification.spec.ts) 与 [ui-surface.spec.ts](../../../tests/ui/ui-surface.spec.ts)；
     - 跑真实隔离观察窗与浏览器真挂载取证（`source tools/dev/env.sh && pnpm window --detach`），核验侧边栏、右侧栏、会话卡片、启动屏与无无关浮层挡路。
- **退出门槛**：`pnpm build`、`pnpm typecheck` 与全部 Client / UI 测试全绿；真实观察窗无报错 toast、无插件加载卡滞、无布局遮挡。

### Slice 4：版本契约、文档收口、毕业 Note 与全量交付验收

- **主要修改文件**：
  1. **发布与版本口径收敛（按 D1）**：
     - [packages/company-pack/package.json](../../../packages/company-pack/package.json)（版本号、依赖范围与 `engines.dsh`）；
     - 根 [package.json](../../../package.json) / [pnpm-workspace.yaml](../../../pnpm-workspace.yaml)（若需同步 `engines`/版本引用）；
     - [tools/lib/release/shipped-shape.ts](../../../tools/lib/release/shipped-shape.ts) 与 [tools/lib/core/compat-tags.json](../../../tools/lib/core/compat-tags.json) 打包形态与兼容矩阵校验；
     - [packages/company-pack/README.shipped.md](../../../packages/company-pack/README.shipped.md) 与 [README.md](../../../README.md) 中面对用户的新版本要求说明。
  2. **现态文档与门禁对齐**：
     - 更新 `AGENTS.md` 中的 pin 记录（遵循文档预算）与 [docs/contracts/release.md](../../../docs/contracts/release.md)、[docs/contracts/presets.md](../../../docs/contracts/presets.md)、[docs/contracts/profile.md](../../../docs/contracts/profile.md) 中与 `0.3.0` 变化相关的现态事实；
     - 核对 [checks/gates/cordis-health.ts](../../../checks/gates/cordis-health.ts) 等门禁是否存在旧包名/旧插件名残留断言；
     - 核查 [.github/workflows/ci.yml](../../../.github/workflows/ci.yml) 与 [.github/workflows/fresh-clone.yml](../../../.github/workflows/fresh-clone.yml) 在新 pin 下的 CI 安装、构建与检查步骤。
  3. **毕业 Note 与关闭**：
     - 撰写 `notes/implemented/process/<YYYY-MM-DD>-dsh-030-pin-graduation-and-release.md`（汇总决策理由、实测证据路径与兼容下界），由 [release.md](../../../docs/contracts/release.md) 原地入链；
     - 将问题卡 [2026-12-15-dsh-030-upgrade-and-adaptation](../../issues/2026-12-15-dsh-030-upgrade-and-adaptation.md) 填满实跑证据后按归档流程收口。
- **退出门槛**：全套交付门禁实跑全绿（`pnpm verify`、`pnpm test`、`pnpm test:checks`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm coverage:ratchet`、`pnpm release --verify`、`tsx checks/lanes/preset.entry.ts`、`pnpm orient` 等均通过且无未授权跳项）。

---

## §3 风险矩阵、诊断手段与回滚预案

### 3.1 重点风险与防线

| 风险项 | 等级 | 触发条件 / 症状 | 防线与快速诊断手段 |
|---|---|---|---|
| **R1：存储单向升级误写日用或 dev 数据** | 高 | 用 `0.3.0` 打开过 `0.2.2` 的 `DSH_HOME` 后退回 `0.2.2`，旧版拒读新事件导致会话加载失败 | Slice 0 先备份 `runtime/harness-home` 与 `company-workspace/.dsh-company/`；`source tools/dev/env.sh` 锁死双 home；排查会话读盘失败时使用 `pnpm diagnose --session <slug>/<id>` |
| **R2：Sidechat (`origin === 'side'`) 触发误注入或护栏误判** | 高 | 用户在侧边对话打开 `side` 会话时，`api-session/added` 触发了角色根会话专用的开场/委派/围栏逻辑 | Slice 2 在 `packages/company-pack/src/index.ts` 与 delegation 护栏显式识别 `'side'`，并补充单元与真实宿主断言 |
| **R3：上游新增默认插件打破 V6.5 极简工作台** | 中 | `0.3.0` 启用 `ui-session-panel` / `action-cards` / `deepseek-chat-import` / `ui-connector-account` 的 `shell.overlay` 后侧栏或蒙层异常 | Slice 3 按 D3 在 `cordis.patch.yml` 显式收敛，并以 `source tools/dev/env.sh && pnpm window --detach` 实测渲染树与交互 |
| **R4：浏览器端 classic-script 与 React 全局单例冲突** | 中 | UI 包改为 `/client` 后，`tsdown` IIFE 产物重复打入 React 或缺少全局桥接导致运行时白屏 | Slice 3 跑 `pnpm build` + `single-react.spec.ts` + `company-slot-runtime.ts` + 真浏览器窗口自检 |
| **R5：CI / fresh-clone 链路漏改构建或包形态检查** | 中 | 本地缓存命中假绿，但干净克隆后 `vendor/dsh` 安装构建或发布产物结构检查失败 | Slice 4 对照 `.github/workflows/fresh-clone.yml` 与 `pnpm release --verify` 在干净态校验 |

### 3.2 分段回滚预案

1. **Slice 1 失败（未进入适配）**：直接执行 `git checkout -- .` 清理根锁文件/配置改动，确认 `vendor/dsh` 恢复至历史 `dsh-v0.2.2-rc.5`（`9c2670d3bce5275e0d1610272958121af87787bb`）且树内无未跟踪构建残留。
2. **Slice 2 / Slice 3 中途遇到不可解上游阻塞**：若问题出在上游 DSH 本身而非本仓适配，依据 `policy §P0` **禁止修改 `vendor/dsh/` 绕路**，应立即回退迁移分支工作区或保留只读故障诊断记录，并在 `_backlog/bugs/` 按规登记缺陷报告，待上游修复后再重启迁移。
3. **Slice 4 发布验收回退**：若已写入新版事件至隔离 `runtime/harness-home`，回滚代码后须同时从 Slice 0 的快照备份恢复 `runtime/harness-home` 与 `company-workspace/.dsh-company/`，切勿混用新旧会话存储文件。
