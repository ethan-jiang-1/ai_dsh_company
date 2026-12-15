---
status: 已结
opened: 2026-12-15
---

# 升级 `vendor/dsh` 至 `0.3.0` 并完成全仓适配与交付验收

> 状态：已结（2026-12-15） ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（无历史上下文独立盲审 — APPROVE (BLOCKERS: 0)）
> **结论/去向**：note — [2026-12-15-dsh-030-pin-graduation-and-release](../../../notes/implemented/process/2026-12-15-dsh-030-pin-graduation-and-release.md)
> **说明/来源**：本卡由已定性研究 [dsh-030-migration-readiness](../research/dsh-030-migration-readiness/README.md) 产出。`待落地` 不构成执行或升 pin 授权；涉及调整 `vendor/dsh` 钉版（当时钉版 `dsh-v0.2.2-rc.5` @ `9c2670d3bce5275e0d1610272958121af87787bb`）必须等待人类明确拍板目标 tag 与授权，方可通过 [sync-dsh.ts](../../../tools/repo/sync-dsh.ts) 启动 `/goal` 按 Slice 0–4 推进。

---

## 范围与排除项

- **目标范围**：
  1. 将 `vendor/dsh` 通过官方上游同步升至目标 `0.3.0` tag（以 `0.3.0-rc.2` 核查基线或人类指定的正式 `0.3.0` tag 为准），同步更新 `tools/lib/core/compat-tags.json` 与锁文件；
  2. 完成 Host 侧 `@deepseek-ai/dsh-session-store` 拆包迁移、`SessionOrigin` 新增 `'side'` 语义适配与 Preset `tool-fs` `applyPatch` 显式收敛；
  3. 完成 Client 侧 75+3 处 `@deepseek-ai/dsh-client-ui-{slots,primitives,dockkit}` `/client` 子路径迁移、React 18 单例与 classic-script 桥接验证，以及 V6.5 界面净化面插件收敛与真实观察窗验证；
  4. 收敛版本契约（`engines.dsh`、打包形态、`README` / 合同文档）、产出 `0.3.0` 毕业 Note 与 pin 审阅 JSON，并实跑全套交付门禁。
- **明确排除**：
  1. **绝不修改 `vendor/dsh/` 内任何文件**（`policy §P0` 最高宪章）：如在升级过程中发现上游自身缺陷，只允许在 `_backlog/bugs/` 登记并暂停，不得私自打补丁或分叉；
  2. 不顺手改造无关业务逻辑，不重评估已暂缓至 `0.3.0` 后重评的其他课题（如 `remote-agent-file-collaboration` 留待本卡毕业后再单独重启）；
  3. 不污染日用 `~/.dsh` 与端口，开发验证全程通过 `source tools/dev/env.sh` 锁入 `runtime/harness-home`。

---

## 已知与未决

### 上游输入与 ADR 核查摘要

- **上游与外部基线**：对照 `0.3.0-rc.2`（`3c8592f5417a5cb74e52832ac656260f3a3b58ee`）与外部参考仓 `deepseek-harness` 的 `_misc/plugin-migration-0.2.2-to-0.3.0/00..08.md`，逐面盘点见 [2026-12-15-dsh-022-to-030-impact-audit.md](../research/dsh-030-migration-readiness/2026-12-15-dsh-022-to-030-impact-audit.md)，文件级行动计划见 [2026-12-15-dsh-030-migration-plan.md](../research/dsh-030-migration-readiness/2026-12-15-dsh-030-migration-plan.md)。
- **ADR 与历史先例核查**：已核查 `pnpm notes:for tools/lib/core/pin.ts` 与 `notes/rejected/`（5 份均零冲突），主要延续先例为 [2026-12-06-dsh-022-slice1-toolchain-and-baseline.md](../../../notes/implemented/process/2026-12-06-dsh-022-slice1-toolchain-and-baseline.md)、[2026-12-06-dsh-022-pin-graduation-and-release.md](../../../notes/implemented/process/2026-12-06-dsh-022-pin-graduation-and-release.md)、[2026-12-05-vendor-charter-and-upstream-sync-only.md](../../../notes/implemented/process/2026-12-05-vendor-charter-and-upstream-sync-only.md) 与样本 [2026-12-06-pin-review-dsh-v0.2.2-rc.5.json](../../../notes/archived/process/2026-12-06-pin-review-dsh-v0.2.2-rc.5.json)。

### 启动 `/goal` 前待人类确认的授权与 D1–D4 默认拍板

| 编号 | 事项 | 推荐默认值（确认或覆盖） | 备注 |
|---|---|---|---|
| **Auth** | 目标 tag 与 `vendor/dsh` 升 pin 显式授权 | 人类指定 `<target-tag>`（当前可验 `0.3.0-rc.2`，或等正式版 `0.3.0`）并显式授权执行 `sync-dsh` | `docs/policy.md` §P0 硬要求 |
| **D1** | 包版本与 `engines.dsh` | `@deepseek-ai/dsh-company-pack`（及同源发布口径）minor 升至 **`0.14.0`**，`engines.dsh` 设为 `>=0.3.0-rc.2 <0.4.0`（正式版用 `>=0.3.0 <0.4.0`），同步 `compat-tags.json` | 不保留虚假的 `>=0.2.2` 向后兼容声明 |
| **D2** | `tool-fs` `applyPatch` 权限 | 对 9 个可写预设（`ceo`/`cfo`/`cmo`/`coo`/`vp-eng`/`vp-sales`/`worker`/`worker-orchestrator`/`quality-loop-producer`）**显式配置 `applyPatch: false`** | 与只读预设（`worker-researcher`/`quality-loop-verifier`）对齐收敛工具面 |
| **D3** | V6.5 界面净化面插件开关 | 在 `cordis.patch.yml` 中**显式禁用 `ui-session-panel`、`action-cards`+recommendations、`deepseek-chat-import`**；保留 `device-hub`/`remote-connection`；实测 `ui-connector-account` `shell.overlay` | 防止上游新增 UI 打破极简工作台与启动屏 |
| **D4** | Client UI 导入路径切换 | 将 `packages/company-pack/src/client/`（75 处）及 `tests/`（3 处）的 `@deepseek-ai/dsh-client-ui-{slots,primitives,dockkit}` 根导入**全量迁至 `/client`** | 包根导出在 `0.3.0` 已收口移除 |

---

## 方案与取舍

采用**孤立分支 + Slice 0–4 分阶段渐进收敛**方案（详表见 [2026-12-15-dsh-030-migration-plan.md](../research/dsh-030-migration-readiness/2026-12-15-dsh-030-migration-plan.md)）：

- **Slice 0（隔离与授权基线）**：记录人类确认的 `<target-tag>`、`D1`–`D4` 与升 pin 授权；备份隔离当前 `runtime/harness-home` 与 `company-workspace/.dsh-company/`（规避 `SESSION_FORMAT_VERSION=4` / SQLite `SCHEMA_VERSION=3` 下新增 16 项持久化变更引起的不可逆退回问题）。
- **Slice 1（上游同步与工具链基线）**：仅经 `pnpm sync-dsh -- --tag <target-tag> --confirm-human-sync` 升 pin，更新 [compat-tags.json](../../../tools/lib/core/compat-tags.json)，跑通 `pnpm run setup`（`tools/dev/setup.ts` 委托的 `typecheck`/`build:artifacts`/`build:native-system`/`build:web`），按 [release.md](../../../docs/contracts/release.md) 完成 4 项上游审阅并落盘 `notes/archived/process/<YYYY-MM-DD>-pin-review-<tag>.json`。
- **Slice 2（Host / Session Store / Preset 适配）**：
  - 将 1 处宿主源码（[host-observability.ts](../../../packages/company-pack/src/host/logging/host-observability.ts)）与 9 处测试/lane（[workflow-contract.e2e.ts](../../../checks/lanes/workflow-contract.e2e.ts)、[host-observability-real-persistence.spec.ts](../../../tests/host/logging/host-observability-real-persistence.spec.ts)、[host-observability.spec.ts](../../../tests/host/logging/host-observability.spec.ts)、[host-loader-composition.spec.ts](../../../tests/host/index/host-loader-composition.spec.ts)、[no-progress-gate.spec.ts](../../../tests/host/delegation/no-progress-gate.spec.ts)、[compliance-guards.spec.ts](../../../tests/host/delegation/compliance-guards.spec.ts)、[host-world-matrix.spec.ts](../../../tests/host/contract/host-world-matrix.spec.ts)、[guard-fail-closed-pipeline.spec.ts](../../../tests/host/contract/guard-fail-closed-pipeline.spec.ts)、[dsh-producer-consumer-contract.spec.ts](../../../tests/host/contract/dsh-producer-consumer-contract.spec.ts)）的存储符号切至 `@deepseek-ai/dsh-session-store`；
  - 审查并适配 [packages/company-pack/src/index.ts](../../../packages/company-pack/src/index.ts) 的 `'api-session/added'`（`SessionOrigin` 新增 `'side'`）及 [sdk-eval-preset-bridge.ts](../../../tools/drivers/sdk-eval-preset-bridge.ts)、[compliance-guards.ts](../../../packages/company-pack/src/host/delegation/compliance-guards.ts)、[no-progress-gate.ts](../../../packages/company-pack/src/host/delegation/no-progress-gate.ts)、[workspace-fence.ts](../../../packages/company-pack/src/host/fs/workspace-fence.ts)、[tool-diet.ts](../../../packages/company-pack/src/host/delegation/tool-diet.ts)；
  - 按 D2 对 9 个可写预设补齐 `applyPatch: false` 并校准 [tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts) 与 `tsconfig*.json` / [vitest.config.ts](../../../vitest.config.ts)。
- **Slice 3（Client 导入迁移与 V6.5 界面净化）**：按 D4 切换 75 处 [packages/company-pack/src/client/](../../../packages/company-pack/src/client/) 与 3 处 `tests/`（`curated-preset-picker.spec.ts`、`company-panel-contract-generator.spec.ts`、`company-triggers-shortcuts.spec.ts`）导入路径；按 D3 收敛 [cordis.patch.yml](../../../packages/company-pack/cordis.patch.yml) 与 [surface-purification.ts](../../../packages/company-pack/src/client/ux/surface-purification.ts)、[dom-anchors.ts](../../../packages/company-pack/src/client/contract/dom-anchors.ts)、[global.css](../../../packages/company-pack/src/client/ui/global.css)，验证 [single-react.spec.ts](../../../tests/repo/structure/single-react.spec.ts) 与真实 `pnpm window --detach` 观察窗渲染。
- **Slice 4（版本契约、文档收口、毕业 Note 与全量交付）**：按 D1 更新 [package.json](../../../packages/company-pack/package.json)、[shipped-shape.ts](../../../tools/lib/release/shipped-shape.ts)、[README.shipped.md](../../../packages/company-pack/README.shipped.md)、[README.md](../../../README.md)、[release.md](../../../docs/contracts/release.md)、[presets.md](../../../docs/contracts/presets.md)、[profile.md](../../../docs/contracts/profile.md)、[cordis-health.ts](../../../checks/gates/cordis-health.ts)、[.github/workflows/ci.yml](../../../.github/workflows/ci.yml) 与 [.github/workflows/fresh-clone.yml](../../../.github/workflows/fresh-clone.yml)；撰写毕业 Note 并跑齐全部交付门禁。

---

## 目标与正确性自证协议（Goal & Proof-of-Correctness）

面向 `/goal` 自动推进时，除通过既有静态门禁外，必须完成以下 5 项独立正确性自证，**不得只凭单测全绿或静态字符串匹配即宣称升级完成**：

1. **Proof 1（上游边界与工具链干净自证）**：`vendor/dsh` 指向人类授权的 `<target-tag>` 且 `git -C vendor/dsh status --short` 为空；`pnpm run setup`、`pnpm build` 与 `pnpm verify` 中的 `vendor-pin` / `vendor-clean` / `vendor-charter` 全部通过（证明零侵入改动 `vendor/dsh/`）。
2. **Proof 2（Host 运行时与 `'side'` 会话行为自证）**：除现有 Host 测试全绿外，必须存在针对 `SessionOrigin === 'side'` 的双面测试（正例：sidechat 会话不会误触发根角色会话专用的开场/护栏逻辑；反例：正常角色根会话仍受原有护栏与观测持久化约束），并通过真实挂载 `tsx checks/lanes/preset.entry.ts`。
3. **Proof 3（预设工具面与 `applyPatch` 收敛自证）**：[tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts) 验证全部 11 个预设均不包含未授权工具（含 9 个显式 `applyPatch: false` 的可写预设与 2 个只读预设），确保不会因 `0.3.0` 默认新增工具而静默扩容。
4. **Proof 4（Client 构建产物理想态与真实渲染自证）**：`pnpm build` 产出浏览器端 `IIFE` 无重打包 React（`single-react.spec.ts` 通过），[company-slot-runtime.ts](../../../tests/support/company-slot-runtime.ts)、[company-client-lifecycle-and-surface.spec.ts](../../../tests/client/company-client-lifecycle-and-surface.spec.ts)、[surface-purification.spec.ts](../../../tests/client/ux/surface-purification.spec.ts) 与 [ui-surface.spec.ts](../../../tests/ui/ui-surface.spec.ts) 全绿；并在 `source tools/dev/env.sh && pnpm window --detach` 实测观察窗中验证被禁插件（`ui-session-panel` / `action-cards` / `deepseek-chat-import`）未渲染、`ui-connector-account` 的 `shell.overlay` 无异常遮挡或控制台/Toast 错误。
5. **Proof 5（全仓交付门禁与可重复打包自证）**：在干净态顺序执行 `pnpm verify`、`pnpm test`、`pnpm test:checks`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm coverage:ratchet`、`pnpm release --verify`、`source tools/dev/env.sh && pnpm orient`，全部退回 exit 0，且不存在未登记的跳过项或 `dist-freshness` 外新增阻塞告警。

---

## 事实与读者

| 事实面 | 读者 / 消费方 | 承载文档 / 代码 |
|---|---|---|
| 逐面影响审计与零命中清单 | 升级实施者、架构审阅者 | [2026-12-15-dsh-022-to-030-impact-audit.md](../research/dsh-030-migration-readiness/2026-12-15-dsh-022-to-030-impact-audit.md) |
| Slice 0–4 文件级蓝图与回滚预案 | `/goal` 代理、人类授权者 | [2026-12-15-dsh-030-migration-plan.md](../research/dsh-030-migration-readiness/2026-12-15-dsh-030-migration-plan.md) |
| 上游 pin 审阅与毕业决策记忆 | 后续升级与发布维护者 | `notes/archived/process/<YYYY-MM-DD>-pin-review-<tag>.json` 与 `notes/implemented/process/<YYYY-MM-DD>-dsh-030-pin-graduation-and-release.md`（Slice 1/4 产出） |
| 现行包发布契约、兼容下界与人读指引 | 插件安装用户与维护者 | [release.md](../../../docs/contracts/release.md)、[presets.md](../../../docs/contracts/presets.md)、[README.md](../../../README.md)、[README.shipped.md](../../../packages/company-pack/README.shipped.md) |

---

## 验收标准

| 阶段 / 行为 | 证据级别 | 执行命令与关键断言 | 通过条件与负例控制 |
|---|---|---|---|
| **Slice 0：基线隔离与人类拍板确认** | 操作前提 + 状态对照 | 人类在对话中明确确认 `<target-tag>`、`D1`–`D4` 与升 pin 授权；执行 `git -C vendor/dsh status --short` 并备份隔离 `runtime/harness-home` 与 `company-workspace/.dsh-company/` | `vendor/dsh` 零脏文件；隔离副本已落盘且不触及 `~/.dsh` |
| **Slice 1：官方上游同步与工具链建基** | 构建与治理门禁（L1） | `pnpm sync-dsh -- --tag <target-tag> --confirm-human-sync && pnpm run setup && pnpm verify` | `vendor-pin` / `vendor-clean` / `vendor-charter` 全绿；`notes/archived/process/<YYYY-MM-DD>-pin-review-<tag>.json` 完成 4 项审阅记录 |
| **Slice 2：Session Store 拆包、`'side'` 会话与 `applyPatch` 收敛** | 单元 / 契约 / 真挂载（L0–L2） | `pnpm typecheck && pnpm test && tsx checks/lanes/preset.entry.ts`（含 `origin === 'side'` 正反单测与 [tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts)） | Host/Preset 全测试与真实 preset 挂载零失败；负例确认若漏配 `applyPatch: false` 或 `'side'` 误走根会话逻辑则断言失败 |
| **Slice 3：Client `/client` 导入迁移、V6.5 界面净化与观察窗验真** | 构建 + 客户端单测 + 真实浏览器窗口（L1–L3） | `pnpm build && pnpm test && pnpm typecheck && source tools/dev/env.sh && pnpm window --detach` | `single-react.spec.ts` 与全部 Client/UI 单测全绿；真实浏览器窗口渲染无未受控弹窗/侧栏污染与 `shell.overlay` 遮挡 |
| **Slice 4：版本契约、CI 流程与毕业全量验收** | 全仓阻塞门禁与发布验包 | `pnpm verify && pnpm test && pnpm test:checks && pnpm typecheck && pnpm lint && pnpm dup && pnpm coverage:ratchet && pnpm release --verify && source tools/dev/env.sh && pnpm orient` | 全链 exit 0 且无跳过断言；毕业 Note 已落盘并由 [release.md](../../../docs/contracts/release.md) 原地入链 |

---

## 关闭条件

1. 人类已明确确认 `<target-tag>`、`D1`–`D4` 并完成 Slice 0–4 全量落地；
2. 下方 `## 落地证据` 已全部替换为真实运行的命令、时间、关键摘要输出与产物链接，无 `待执行` 占位；
3. `notes/archived/process/<YYYY-MM-DD>-pin-review-<tag>.json` 与 `notes/implemented/process/<YYYY-MM-DD>-dsh-030-pin-graduation-and-release.md` 已落盘且由 [release.md](../../../docs/contracts/release.md) 原地挂链；
4. 全部 `## 验收标准` 实跑全绿后，将本卡与研究主题 [dsh-030-migration-readiness](../research/dsh-030-migration-readiness/README.md) 同步归档结案。

---

## 执行记录

### Slice 0 · 授权、拍板与基线隔离（2026-12-15）

- **用户授权（原文）**：「基于 `_backlog/issues/2026-12-15-dsh-030-upgrade-and-adaptation.md` 自动推进记者静默自主推进，遇到困难自行克服, 一路需要你把控质量，做完的东西一定要有证据证明你做的东西是对的」（2026-12-15 本会话直接下达的 `/goal` 目标）。用户授予的是按本卡自动推进的授权，未另行点名覆盖 D1–D4；因此按本卡与迁移计划的推荐默认值执行。
- **目标 tag**：`dsh-v0.3.0-rc.2` @ `3c8592f5417a5cb74e52832ac656260f3a3b58ee`。当时上游远端可用 `dsh-v0.3.0*` tag 只有 `alpha.1`/`rc.1`/`rc.2` 三个；`alpha` 渠道被 `sync-dsh` 政策禁止，采用已完成核查的 `rc.2` 基线，正式 `0.3.0` 尚未发布。
- **D1**：`dsh-company-pack` minor 升至 `0.14.0`，`engines.dsh` 设为 `>=0.3.0-rc.2 <0.4.0`，同步 `compat-tags.json` 与 DSH peers。
- **D2**：9 个可写预设显式 `applyPatch: false`（与 2 个只读预设统一工具面）。
- **D3**：`cordis.patch.yml` 显式禁用 `ui-session-panel`、`action-cards`+recommendations、`deepseek-chat-import`；保留 `device-hub`/`remote-connection`；实测 `ui-connector-account` 的 `shell.overlay`。
- **D4**：`packages/company-pack/src/client/` 与 `tests/` 的 `@deepseek-ai/dsh-client-ui-{slots,primitives,dockkit}` 根导入全量迁至 `/client`。
- **工作分支**：`feat/dsh-0.3.0-upgrade`（基线 `master` @ `18621f05`）。
- **基线隔离**：备份已落盘 `runtime/backups/pre-dsh-0.3.0-2026-12-15/{harness-home,dsh-company}`（438M + 255M，2026-12-15T20:03:45+08:00）；`vendor/dsh` 升 pin 前 `status --short` 为空。
- **基线门禁**：`pnpm verify` 在旧 pin 上 `EXIT:0`（`verify: ALL PASS`，仅既有 `dist-freshness` 警告：`_dist` 源码指纹落后，属发版前预期），日志 `runtime/dsh-030-baseline-verify.log`。

## 落地证据

> 全部为 2026-12-15 本机实跑；日志住 gitignored `runtime/`（命令可重放，出报告时可查），发布回执由 `_dist/release-manifest.json` 重写。
>
> **命令勘误**：卡内早期写的 `pnpm sync-dsh -- --tag <target-tag> --confirm-human-sync` 已随 [sync-dsh.ts](../../../tools/repo/sync-dsh.ts) 参数演进作废；实际入口为 `sync-dsh.ts --pin <target-tag> --process-review <json> [--staged]`，本次实际执行的命令见下方 Slice 1。

- **Slice 0 — 已执行**：备份 `runtime/backups/pre-dsh-0.3.0-2026-12-15/{harness-home,dsh-company}`（438M + 255M，2026-12-15T20:03:45+08:00）；旧 pin 基线 `pnpm verify` EXIT:0（`runtime/dsh-030-baseline-verify.log`，仅既有 `dist-freshness` 警告）；目标 tag、D1–D4、工作分支与本会话 `/goal` 授权原文见上方执行记录。
- **Slice 1 — 已执行**：`source tools/dev/env.sh && CI=true DEVELOPER_DIR=/nonexistent PATH="$PWD/runtime/toolchain-bin:$PATH" node --import tsx/esm tools/repo/sync-dsh.ts --pin dsh-v0.3.0-rc.2 --process-review notes/archived/process/2026-12-15-pin-review-dsh-v0.3.0-rc.2.json --staged` → `SYNC_EXIT:0`（`runtime/dsh-030-sync-staged-4.log`）；该日志含 vendor 自有 lock 重装、vendor build、`release-smoke: ALL PASS`；脚本在写入簿记后的最终 `verify` 通过后退出 0（独立 `verify` 证据见 `runtime/dsh-030-verify-final.log`），结尾 `sync-dsh: 升 pin 验证完成 dsh-v0.3.0-rc.2 @ 3c8592f5...`。独立复核 `pnpm -C vendor/dsh run build` → 10/10 gate pass、`BUILD_EXIT:0`（`runtime/dsh-030-vendor-build-test-3.log`）；`pnpm run setup` → `SETUP_EXIT:0`（`runtime/dsh-030-setup-after-sync.log`）；人审证据 JSON 已封存进 `notes/archived/manifest.json`。`--staged` 使用原因与 vendor 重装步骤记入毕业 Note 与 `notes/implemented/process/2026-12-15-sync-dsh-staged-cross-major-sync.md`。卡面 Proof 1 的根级 `pnpm build` 在本仓 `package.json` 无此脚本（`command-refs` 也刻意不列）；同一构建面由 `pnpm -C vendor/dsh run build`（10/10）与 `pnpm run setup`（EXIT:0）覆盖。
- **Slice 2 — 已执行**：`pnpm typecheck` → `TYPECHECK_EXIT:0`（`runtime/dsh-030-typecheck-final-2.log`）；`pnpm test` → **372 files / 3922 tests passed**（`runtime/dsh-030-test-final-2.log`）；`pnpm exec tsx checks/lanes/preset.entry.ts` → `preset-smoke: ALL PASS（6 个角色 + 5 个非角色 preset 全部可挂载）`（`runtime/dsh-030-preset-smoke-3.log`）。`@deepseek-ai/dsh-session-store` 迁移覆盖 10 处导入、8 个源/测试文件（host-observability 与 7 支 host 合同/日志/护栏 spec）；`'side'` 正反例在 `tests/host/index/host-loader-composition.spec.ts`、`tests/host/workspace/workspace-doors.spec.ts`、`tests/host/delegation/company-team-mode.spec.ts` 全绿；9 个可写 preset 显式 `applyPatch: false` 由 `tests/presets/tool-surface-consistency.spec.ts` 钉住。
- **Slice 3 — 已执行**：75+3 处 `/client` 导入迁移由 typecheck/test 与 `checks/lanes/client-load.entry.ts` 核验（`client-load-smoke: ALL PASS`，`runtime/dsh-030-client-load.log`）；`checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` → `ALL PASS`（`runtime/dsh-030-ui-scene-2.log`，4 张 light/dark/1440/960 截图在 `runtime/dsh-030-ui-evidence/`）；真实观察窗 `pnpm window --fresh --detach` → `window: PASS roster 11/11`、`window: PASS 真页面（品牌 · composer · 2 公司页签 · console 0 · error-ring 已装）`、输出 `READY`（`runtime/dsh-030-window-fresh.log`）。随后 `cdp-probe` verdict：`consoleProblems: []`、`exceptions: []`、`clientErrors: []`、`errorRingInstalled: true`（`runtime/dsh-030-window-verdict.json`、`runtime/dsh-030-window.png`、`runtime/dsh-030-window-body.txt`）。D3 核验：`pnpm dsh --profile company --dump-config` 对 `action-cards/client-ui-action-cards/creation-recommendations/client-ui-creation-recommendations/plugin-recommendations/client-ui-plugin-recommendations/ui-session-panel/deepseek-chat-import` 全列 `disabled: true`，`device-hub`/`ui-device-info`/`remote-connection`/`ui-connector-account` 保持启用（`runtime/dsh-030-company-dump-config.yml`）；真实页面 `innerText`/HTML 中 `会话面板`/`操作卡片`/`个性化页面`/`插件推荐`/`DeepSeek 会话导入` 命中均为 0，`shell.overlay` 含原生零散节点但无 `connector-account` 可见 notice/异常遮挡，且 console/Toast 错误为空（保留的远程连接设置页签为“远程连接”）。
- **Slice 4 — 已执行**：`pnpm verify` → `verify: ALL PASS`（`runtime/dsh-030-verify-final.log`）；`pnpm test` 372/3922、`pnpm test:checks` 24 files/227 tests pass（`runtime/dsh-030-test-checks-final-2.log`）、`pnpm typecheck` exit 0、`pnpm lint` 0 warnings/0 errors（`runtime/dsh-030-lint-final.log`）、`pnpm dup` 0 clones（`runtime/dsh-030-dup-final-2.log`）、`pnpm coverage:ratchet` PASS（`runtime/dsh-030-release-verify-final.log` 内含，316 文件；本轮 5 组边界用例后不回退）、`pnpm release --verify --allow-stale-manifest` → `RELEASE_VERIFY_EXIT:0`（`runtime/dsh-030-release-verify-final.log`）、`pnpm release --check --allow-pre-publish-index` → `release: READY 0.14.0 @ 816f10ee（tgz 136 条目；8 项检查 pass）`（`runtime/dsh-030-release-check-final.log`）、`source tools/dev/env.sh && pnpm orient` → `ORIENT_EXIT:0`（`runtime/dsh-030-orient.log`）。毕业 Note [2026-12-15-dsh-030-pin-graduation-and-release](../../../notes/implemented/process/2026-12-15-dsh-030-pin-graduation-and-release.md) 已落盘，[release 合同](../../../docs/contracts/release.md) 顶部“最新升 pin”已原地挂链；`pnpm notes:audit --strict` 零硬项（`runtime/dsh-030-notes-audit.log`）；`pnpm smoke:surface` ALL PASS（`runtime/dsh-030-smoke-surface.log`）、`replay-smoke` 五组 ALL PASS（`runtime/dsh-030-replay-final.log`）、`behavior-eval --mock` ALL PASS（`runtime/dsh-030-behavior-eval-final.log`）。
