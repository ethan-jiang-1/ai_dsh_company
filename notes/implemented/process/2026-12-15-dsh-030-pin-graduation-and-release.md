# Agent Note: 升至 dsh-v0.3.0-rc.2 并完成 Host/Client/Preset 全仓适配毕业（历史）

Status: implemented

> Owns: tools/lib/core/compat-tags.json
> Pin: tests/repo/pack/pack-engines.spec.ts
> Supersedes: 无

## 问题

`vendor/dsh` 从历史旧钉版 `dsh-v0.2.2-rc.5` 到 `dsh-v0.3.0-rc.2` 的跨度为破坏性升级：`@deepseek-ai/dsh-session` 拆成
library 与 `dsh-session-store`/`dsh-session-data`，工具执行器改名为 root tool registry，React 升到 19，
`ui-slots`/`ui-primitives`/`ui-dockkit` 变成 dynamic plugin 且包根导出收敛到 `/client`，CSS Modules 改由模块
`meta.stylesheets` 注册，Node 门槛升到 `^24.22.3 || >=26.13.1`，`tool-fs.applyPatch` 默认跟随 `edit`，
`SessionOrigin` 新增 `side`/`rewind`，上游默认新增多组 UI 行。若不逐面适配并抬高版本窗口，旧 `engines.dsh`
会被 0.3.0 启动预检拒绝，且 UI/会话/工具面会出现静默行为漂移。上一轮 0.2.2 的升 pin 决策与收口见
[2026-12-06-dsh-022-pin-graduation-and-release](2026-12-06-dsh-022-pin-graduation-and-release.md)。

## 决定

1. **基线**：人类 `/goal` 明确指示按 DSH 0.3.0 升级问题卡 `settled_issue: 2026-12-15-dsh-030-upgrade-and-adaptation` 自动推进；
   当时目标取可比对且已验证的 RC 基线 `dsh-v0.3.0-rc.2`（`3c8592f5417a5cb74e52832ac656260f3a3b58ee`；0.3.0
   正式 tag 尚未发布，alpha 渠道被政策禁止）。`vendor/dsh` 受控内容零改动，只走官方上游 tag。
2. **Host 与 Preset**：`host-observability` 与测试改从 `@deepseek-ai/dsh-session-store` 导入 `Session`/
   `appendPluginRecord`；`side` 会话不触发根角色初始化（`api-session/added`、workspace doors、team mode、
   eval bridge 均跳过）；9 个可写 preset 显式 `applyPatch: false`；`cordis_inspect_list/query` 收敛为
   `cordis_inspect`；工具面改用 `tools.getAll()` 并保持 restrict/fail-closed guard 语义。
3. **Client 与 UI 净化**：75+ 处 UI 包根导入全量切 `/client`（含测试夹具），CSS Modules 正文进入模块
   `meta.stylesheets`，样式节点统一为 `style[data-plugin][data-path]`；`surface-purification` 的
   developer-tools 遮蔽迁至 `settings.general.group.display.item`；`cordis.patch.yml` 移除已删的
   `ui-settings-plugins*` 行、显式禁用 `ui-session-panel`/`action-cards`+推荐/`deepseek-chat-import`，
   保留设备与远程连接核心能力。
4. **版本契约（D1）**：`@deepseek-ai/dsh-company-pack` minor 升至 `0.14.0`；`engines.dsh` 设为
   `>=0.3.0-rc.2 <0.4.0`；`engines.node` 与 README/手册/CI 同步到 `^24.22.3 || >=26.13.1`；所有 DSH peers
   对齐 `^0.3.0-rc.2`（cordis peer 跟 vendor `4.2.0`），`compat-tags.json` 增列目标 tag；market index、
   package catalog、安装手册与 CHANGELOG 同步重生成。
5. **升级程序**：跨破坏性版本下旧 pin 的静态门禁与候选适配互斥，普通 `sync-dsh` 的旧 pin 预检无法通过；
   经用户显式授权采用显式 `--staged` 模式：先提交人审证据，候选验证前暂存簿记（失败按原字节回滚），
   候选 checkout、vendor 自有 lockfile 重装/构建、test/release-smoke 与最终 `verify` 一个不省。模式与边界记入
   [release 合同](../../../docs/contracts/release.md) 及同批 [staged 模式 Note](2026-12-15-sync-dsh-staged-cross-major-sync.md)。

### 货架过账

| 能力 | 判收 | 本仓处置 |
|---|---|---|
| session-store/session-data 拆包 | 采纳 | Host 与测试切包；peer/devDeps 声明 |
| tool-registry-native/ptc、React 19、Node 门槛 | 采纳 | 构建/依赖/测试面随迁；旧 pin 不再宣称兼容 |
| `/client` 子路径与 `meta.stylesheets` | 采纳 | Client 导入、tsdown 与样式生命周期全量切换 |
| `settings.general.group.display.item` | 采纳 | developer-tools 零 CSS 遮蔽迁槽 |
| `ui-session-panel`、`action-cards`+推荐、`deepseek-chat-import` | 禁用 | `cordis.patch.yml` 显式整行 disabled（D3） |
| `device-hub`/`ui-device-info`/`remote-connection`/`ui-connector-account`/`mcp-account` | 保留 | 不加入禁用清单；观察窗核验 `shell.overlay` |
| `tool-fs.applyPatch` 默认跟随 `edit` | 禁用 | 9 个可写 preset 显式 `applyPatch: false`（D2） |
| sidechat、连接器、IM、语音、远端执行宿主 | 暂不采纳 | 不进入公司发行组合；保留上游默认边界 |
| `tool-executor-*`、`ui-settings-plugins*`、`working_directory` 工具 | 退役 | 代码/测试/快照随迁；不保留旧名兼容层 |

## 备选方案

- **留在 `0.2.2-rc.5`，只做零散兼容补丁**：无法获得 0.3.0 的 session 拆包与安全修复，且新 DSH 会按
  `engines.dsh` 拒绝加载，故否决。
- **继续保留包根 UI 导入/旧式 `<style data-plugin-css>` 注入**：上游 0.3.0 已收口包根导出且不再回收旧式
  模块样式，会在 HMR/替换时留下孤儿样式，故否决。
- **放任 0.3.0 新默认 UI 全部启用**：与 V6.5 极简工作台和自定义启动/导航锚点冲突，故按 D3 显式禁用。
- **直接改 `vendor/dsh/` 修上游缺陷或快速对齐**：违反 policy §P0 绝对铁律；只登记反哺、不改一字节，故否决。
- **在旧 pin 上硬跑普通 `sync-dsh`**：旧 pin 静态门禁与候选适配互斥；改为显式 `--staged`，保留候选侧全部
  验证与回滚，避免绕过闸门，故采用。

## 后果

- **买到**：一条可复验的 0.3.0 基线、明确的兼容下界与用户可见 Release Note；Host/Client/Preset 的工具面、
  side 会话语义、样式所有权和 UI 净化都有可执行的检查与真实回放证据。
- **代价与边界**：0.3.0 是 RC，正式版发布后需按同一配方复核；真模型行为与全局 CLI `channel-matrix`
  未在本轮重新认证，不能把 keyless 绿灯当作模型行为承诺；`ui-connector-account` 的 `shell.overlay` 只在
  隔离观察窗实测，未承诺所有平台呈现一致。`--staged` 仍是人工显式入口，不自动判断旧 pin 是否可验证。

## 验证

- 兼容窗口与版本：`tests/repo/pack/pack-engines.spec.ts`、`checks/gates/pack-shape.ts`、`checks/gates/release-ready.ts`；
  旧 `0.2.2-rc.5` 通过窗口会红，当前 pin 不覆盖会红。
- Host/会话/工具面：`tests/host/logging/host-observability*.spec.ts`、`tests/host/contract/host-world-matrix.spec.ts`、
  `tests/host/contract/dsh-producer-consumer-contract.spec.ts`、`tests/host/delegation/company-team-mode.spec.ts`、
  `tests/host/workspace/workspace-doors.spec.ts`、`tests/host/index/host-loader-composition.spec.ts`、
  `tests/presets/tool-surface-consistency.spec.ts`。
- Client/UI/样式：`tests/client/ux/surface-purification.spec.ts`、`tests/client/ui/style-lifecycle.spec.ts`、
  `tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/ui/ui-surface.spec.ts`、`tests/repo/structure/single-react.spec.ts`；
  `checks/lanes/client-load.entry.ts`、`checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` 与真实观察窗。
- 真挂载与发布：`checks/lanes/preset.entry.ts`（0.3.0 的 `--dump-config-schema` 超过默认 maxBuffer、上游 CUA
  runtime-group 的已知嵌套 carrier 诊断已适配）、`checks/lanes/replay.e2e.ts`（五组 authored 场景）、
  `checks/lanes/behavior-eval.entry.ts --mock`、`checks/lanes/release.entry.ts`、`pnpm release --verify`。
- 覆盖率与边界：`checks/audit/coverage-ratchet.ts`（本轮补齐 host/client/测试边界的 5 组用例后基线下界不回退）、
  `tests/client/wiring/attention-observers.spec.ts`、`tests/host/commands/client-diagnostics.spec.ts`、
  `tests/host/delegation/compliance-guards.spec.ts`、`tests/host/logging/host-observability.spec.ts`、`tests/tools/behavior-eval.spec.ts`。
- 升 pin 程序：`tests/repo/release/release-foundation.spec.ts` 的 staged 交易用例、`tests/repo/release/hooks-wiring.spec.ts`、
  `checks/gates/vendor-pin.ts` 与 `notes-archived` 证据封存。

## 补记（2026-12-15）

本轮 Web 准入盘点漏了 0.3.0 的页面级来源准入（`webserver/authorize` + Connection 来源策略）；观察窗 READY URL 的交付与自检未随升级对齐，曾导致交付链接点开只见 `forbidden`。后续规则与取舍见 [window-handoff-source-gate](2026-12-15-window-handoff-source-gate.md)，升级复核时按该 Note 与 [web-window-ops skill](../../../.agents/skills/web-window-ops/SKILL.md) 核对交付面。

## 补记（2026-12-18）

rc.2→rc.4 的升 pin、Computer Use 新默认的显式回退与过程证据见 [2026-12-18-dsh-030-rc4-pin-upgrade](2026-12-18-dsh-030-rc4-pin-upgrade.md)。
