---
status: 已结
opened: 2026-11-28
settled: 2026-11-28
---

# 推敲：运行态结构化留痕补齐与多角色动议诊断探针体系（DSH 原生优先）

> 立卡：2026-11-28 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立只读子代理三轮盲审：首轮 3 blocker + 二轮 2 blocker 全清，三轮 PASS 0 blocker）
>
> **结论/去向**：note — [DSH 原生优先运行态可观测与多角色诊断探针体系实现 Note](../../../notes/implemented/process/2026-11-28-native-runtime-observability-and-diagnostics.md)

**问题与期望结果：** 2026-11-28 复盘一场 25 分钟、3 角色（CEO + CMO + VP-Eng）、189 步、248 次工具调用的真实立项跑测（`smart-power-monitoring`）时发现：整场跑测期间 Web 日志仅有 1 条启动告警 + 4 条模型列表拉取，**company-pack host 运行期留痕几乎为零**；事后排查必须手写一次性解压脚本、人工追子会话 UUID、人工算 token/耗时/重试浪费。期望在**充分继承 DSH 原生能力、不造第二事实源**的前提下，补齐运行态「该留的痕迹都留」（命令、会话决策、进程跃迁三层留痕），并建立「现场自检 + 实时原生观察 + 一键离线多角色体检」的三档可观测闭环，让任何真实跑测在出问题或结束后 10 秒内定位卡点、成本浪费、闸门决策与越界行为。
**当前情况：** 已于 2026-11-28 按三切片全部实施落地并通过全量门禁、真实 3 角色长会话验证与独立只读子代理三轮盲审（0 blocker），实现 rationale 与红→绿证据已落 [实现 Note](../../../notes/implemented/process/2026-11-28-native-runtime-observability-and-diagnostics.md)。关联的 4 项基础代码缺陷 [BUG-420](../fixed_bugs/BUG-420-req-prd-nogo-deadlock-chinese-separator-and-defer-rule.md)–[BUG-423](../fixed_bugs/BUG-423-session-diagnose-shadow-question-event-and-teammate-identity-blind.md) 已先期修复归档。
**未决问题：** 无。
**下一步：** 已结归档；后续若在连续 3–5 场真实立项跑测中发现高频可量化反模式，另立新卡评估是否需要运行期干预。

## 范围与排除项

- **在范围内**：
  1. **Host 运行态原生三层留痕**（该留的痕迹都留，零重复造轮子）：
     - **命令层**：直接复用 DSH 原生 `command/run` + `command/done`（零新增命令日志代码）；
     - **会话级决策层**：封装 fail-safe helper，经 `@deepseek-ai/dsh-session` 原生 `appendPluginRecord(session, 'plugin:company/...', data)` 把关键控制点写进会话 JSONL（`ignorable: true`，零模型可见、零 KV cache 影响、随 `/export` 与 Session Inspector 自动可见）；
     - **进程级状态层**：业务模块统一调用标准 `ctx.logger('company:...').info/warn/error(...)`，在 Host 启动时注册**唯一一个**常驻 Cordis exporter（`ctx.logger.exporter({ levels: { default: 2 }, ... })`），同时喂内存环形缓冲与有界轮转文件 `<DSH_HOME>/logs/company-host.log`（复用 [rotating-log.ts](../../../packages/company-pack/src/host/logging/rotating-log.ts)，256 KiB 上限 + token 脱敏，与 `company-client-errors.log` 对称）；
  2. **实时自检面（`/company-diagnostics`）扩展**：在 [client-diagnostics.ts](../../../packages/company-pack/src/host/commands/client-diagnostics.ts) 的 `status` 输出中补充常驻 exporter 捕获的最近 `company:*` 宿主关键事件摘要、租约/写闸实时状态，便于产品态与开发态现场排障；
  3. **开发态原生观测直通车与排障手册**：在 `run/` 下新增 dev-only 调试 overlay（`debug.overlay.yml`，通过 `--patch` 一键恢复原生 `ui-trajectory` 并挂载官方 `inspector-profile`），并在 [run-ops.md](../../../docs/guides/run-ops.md) 补齐「现场自检 → 原生实时可视化 → 离线多角色复盘」三档排障用法；
  4. **多角色动议诊断探针（扩 `pnpm diagnose --tree`）**：在 [BUG-423](../fixed_bugs/BUG-423-session-diagnose-shadow-question-event-and-teammate-identity-blind.md) 已落地的基础之上，扩展 `tools/lib/session/session-diagnose.mjs` 与 `probes/analyze/diagnose-probe.mjs`，支持 `--tree` 从单条 Lead 会话穿透同 workspace bucket 下的整棵团队/子代理树，产出分角色与整场指标总账（对齐 `dsh-session-stats` 口径）、`command/*` + `plugin:company/*` 决策摘要、反模式体检（Diagnostic Smells）以及同时间窗 `company-host.log` / `company-client-errors.log` 关联。
- **不在范围内**：
  - 严禁修改 `vendor/dsh/` 任何受版本控制字节（上游 `FS_NOT_OBSERVED` 跨轮 `WeakMap` 复位、重复 `subagent-settled` 通知、`wait_agent` 匿名唤醒、Cordis 内建 `buffer` exporter 默认阈值等均只在 `company-pack` 与探针侧承接或登记反哺，不改上游）；
  - 不自建独立 `company-host-events.jsonl` 写盘 API、不自建单会话时间轴/原始事件 Web UI、不自建会话树打包脚本（分别由原生 `appendPluginRecord` + Cordis exporter、`ui-trajectory` + `inspector-profile`、原生 `/export` 承担）；
  - 本阶段不往模型 `additionalContexts` 注入运行期反模式软提醒（避免在单场样本下污染 prompt 与 KV cache；待连续跑测 3–5 场量化后再评估）；
  - 不把业务权威状态（如签字、成品账本）放进 `ignorable: true` 插件记录（该通道仅承载可丢失的诊断/审计留痕）；
  - 既有代码缺陷修复已由 [BUG-420](../fixed_bugs/BUG-420-req-prd-nogo-deadlock-chinese-separator-and-defer-rule.md)–[BUG-423](../fixed_bugs/BUG-423-session-diagnose-shadow-question-event-and-teammate-identity-blind.md) 完成归档，不与本卡重复。

## 已知与未决

### 已知事实（来自 2026-11-28 实跑、仓内清点与 `vendor/dsh` 源码核验）

1. **运行期 `warn` 丢失的真实根因**：
   - Cordis [logger.ts](../../../vendor/dsh/vendor/cordis/src/logger.ts#L22-L27) 定义 `LoggerLevel { ERROR = 0, INFO = 1, WARN = 2, DEBUG = 3 }`，且比较逻辑为 `if (targetLevel < level) continue`（[L155-L156](../../../vendor/dsh/vendor/cordis/src/logger.ts#L155-L156)）；
   - Cordis 内建 `ctx.logger.buffer` exporter 未配置 `levels`，默认 `targetLevel = INFO (1)`，导致所有 `warn (2)` 被静默过滤；
   - `app-boot` 启动期注册的 `levels: { default: 2 }` exporter 在 `boot()` 结束时即 `dispose()`（[app-boot/src/index.ts](../../../vendor/dsh/packages/boot/app-boot/src/index.ts#L1212-L1265)），运行期无常驻 `level >= 2` exporter；
   - 同时 `packages/company-pack/src/host/` 关键运行路径（`prd-gate`、`write-gate`、`lease`、`team-seat-guard`、`subagent-retry`、`delegation-control`）本身也缺运行期结构化留痕。
2. **DSH 原生已提供的可直接继承能力**：
   - **命令审计**：`dsh-commands` 自动在会话日志写入 `command/run` 与 `command/done`（含时间与结果，[commands.md](../../../vendor/dsh/docs/subsystems/commands.md)）；
   - **插件留痕**：`@deepseek-ai/dsh-session` 公开导出 `appendPluginRecord` / `pluginRecordOf`，写 `plugin:<ns>/<name>` + `ignorable: true` 纯 log-only 事件（[session/src/index.ts](../../../vendor/dsh/packages/core/session/src/index.ts#L469-L512)）；
   - **整树打包**：`dsh-session-log-export`（`web-app` 默认挂载）的 `/export` 原生调用 `ctx.sessionQuery.traceSession()` 导出 Lead + 全部后代会话明文 JSONL + 附件 ZIP；
   - **指标与可视化**：`dsh-session-stats`（whole-log 统计 fold）、`dsh-client-ui-trajectory`（时间轴与 token 面板，产品包为简洁在 `cordis.patch.yml` 禁用）、`dsh-experimental-inspector-profile`（Session Log 虚拟表 + 内嵌 NodeJS Inspector / Host Fetch 抓包）。
3. **多角色轨迹分析现状**：
   - 2026-11-28 实测合计 353.9K 未缓存输入 / 184.7K 输出 / 19.22M 缓存命中（缓存率 ~98%），VP-Eng 因跨轮 `FS_NOT_OBSERVED` 白白重写 482 行 PRD 消耗 16,490 输出 token / ~52 秒，CEO 因缺只读校验工具花 13 步翻源码仓并往 `/tmp` 写 15MB 残留——亟需一键只读体检而非人工解包。

### 2026-11-28 用户拍板决定（已结清全部未决项）

1. **日志与留痕载体**：采用**混合原生方案**——命令级复用原生 `command/*`；会话级决策走原生 `appendPluginRecord('plugin:company/...')`；进程级状态与告警统一走 `ctx.logger('company:...')` + 1 个常驻 Cordis exporter（`levels: { default: 2 }`）同时写内存环与 `<DSH_HOME>/logs/company-host.log`（256 KiB 轮转 + 脱敏）。
2. **探针入口形态**：不新增 `pnpm probe:motion`；保留 `pnpm diagnose` 默认单会话轻量摘要，扩 `--tree` 展开整棵多角色树 + 成本总账 + 反模式体检 + 日志关联；同步补 `run/` 下的 dev-only 调试 overlay（`debug.overlay.yml`）与排障 runbook。
3. **反模式观察边界**：本阶段做**纯事后只读探针告警**，不加运行期 prompt 软提醒，避免污染模型上下文与 KV cache。

## 方案与取舍

### 1. 运行态三层留痕清单（「该留的痕迹都留」，低噪、零热路径爆炸）

| 归属层 | 载体 | 覆盖点与留痕字段 | 硬约束 |
|---|---|---|---|
| **命令层** | DSH 原生 `command/run` + `command/done` | `/prd`、`/req`、`/delivery`、`/company-diagnostics`、`/company-settings` 等所有斜杠命令的入参、耗时、成败 | 零新代码；探针直接配对消费 |
| **会话决策层** | `appendPluginRecord(session, 'plugin:company/...', data)`（`ignorable: true`） | • `plugin:company/present-gate`：`{ outcome: 'allow'\|'deny'\|'skip'\|'error', reason?, slug?, errorsCount?, durationMs }`<br>• `plugin:company/seat-guard`：`{ tool, role, reason }`<br>• `plugin:company/delegation-retry`：`{ attempt, maxAttempts, errorCode, childId? }`<br>• `plugin:company/delegation-control`：`{ action, outcome, fallback?, childId? }` | 严禁在 `session/event` 监听器内同步调用（防重入抛错）；无真实 `Session` 时 fail-safe 退化到 `ctx.logger`；只记可丢弃诊断留痕，不存业务状态 |
| **进程状态层** | `ctx.logger('company:<subsys>')` + 单一常驻 Cordis exporter（`levels: { default: 2 }`） | • `company:workspace`：workspace 解析结果与切换<br>• `company:write-gate`：`blockCompanyWrites` / `unblockCompanyWrites` 切换与原因<br>• `company:lease`：取锁、冲突、心跳续期失败、掉锁、释放<br>• `company:preset`：preset 健康检查异常<br>• `company:cultivation` / `company:settings`：方法层迁移、设置变更、异常降级<br>• 会话层 `deny`/`error` 同步打一条 `warn` 便于进程视角可见 | exporter 绑定 Host fiber 自动 dispose；内存环保留最近 200 条给 `/company-diagnostics`；文件落 `<DSH_HOME>/logs/company-host.log`（256 KiB 轮转，写前脱敏 token URL 与凭据）；绝不记模型 token 流或普通文件读写 |

### 2. 今后怎么利用这套原生 + 薄探针工具链（三档排障路径，同步写进 `docs/guides/run-ops.md`）

1. **第一档 · 现场秒查（产品态 & 开发态通用，5 秒）**：
   - 会话内敲 `/company-diagnostics`：一眼看 `workspace`、写闸与租约状态、preset 健康、派生索引、客户端错误环、以及常驻 exporter 捕获的最近 `company:*` 宿主关键事件；
   - 原生 **Settings → Plugins → Plugin Inventory** 核对实际挂载行与各 preset 拼装结果。
2. **第二档 · 实时深度观察（开发态 / 排障态，零脚本）**：
   - 启动时附带 `run/` 下的调试 overlay（`--patch ./run/debug.overlay.yml`，或在 Web Plugins 页勾选官方 **Developer Tools**）：
     - 原生 **Trajectory** 页签看每步 TTFT / Decode / Tool 耗时泳道与累计 Token；
     - 原生侧栏 **Session Log（Session Inspector）** 过滤 `plugin:company` / `command/` / `tool/result`，并与聊天气泡双向定位；
     - `Ctrl/Cmd+Shift+.` 打开内嵌 **NodeJS Inspector** 查 Host/Client Console、Cordis Fiber 树与 Host Fetch 抓包。
3. **第三档 · 整场多角色复盘与留档（10 秒）**：
   - Lead 会话敲原生 **`/export`** 下载含 Lead + 全部后代会话明文 JSONL + 附件的 ZIP；
   - 终端跑 `source run/env.sh && pnpm diagnose --tree [--session <slug>/<id>]`：
     - **精准拓扑发现**：按 Lead 所在 workspace bucket 建 `parentSession` 树（严禁扫全 `$DSH_HOME`），结合 Lead 的 `team/member` 与 `subagent/catalog` 映射真实角色名与 `delegationDepth`；
     - **整场指标总账**：按角色 + 汇总输出 `turns / steps / llmMs / toolMs / wallClock / toolCalls / toolErrors / bashNonZero / inTok / outTok / cacheRead / cacheHitRate / maxContext`（核心口径对齐 `dsh-session-stats`）；
     - **反模式体检（Diagnostic Smells）**：① `FS_NOT_OBSERVED` 后同文件大体积重写浪费估算；② 触及 `/tmp/`、`packages/`、`vendor/dsh/` 的越界写盘；③ `bash` 改写 `.dsh-company/deliverables/` 的旁路告警；④ `Team message` / `subagent-settled` 重复投递膨胀统计；⑤ `command/*` 与 `plugin:company/present-gate` 留痕汇总；
     - **日志时间窗切片**：按 `[leadCreatedAt, lastEventAt]` 关联 `<DSH_HOME>/logs/company-host.log` 与 `company-client-errors.log`，输出「轨迹 + 会话决策 + Host 进程日志 + Client 报错」统一视图。

### 3. 备选方案与取舍记录

- **备选 1：自建独立 `company-host-events.jsonl` 与专有事件写入 API** → 放弃。命令日志和会话决策在 DSH 里已有原生载体（`command/*`、`appendPluginRecord`），自建文件会导致第二事实源、时间戳对齐脆弱且无法随 `/export` 与 Session Inspector 流转。
- **备选 2：进程日志纯放内存环、不落盘** → 放弃。产品态 `dsh --profile company` 无外部 stdout 重定向，进程崩溃或重启后 `write-gate` / `lease` 现场会丢失；用 Cordis 单一 `exporter` 复用既有 256 KiB 轮转日志即可低成本闭环。
- **备选 3：单开 `pnpm probe:motion` 并加运行期反模式软提醒** → 放弃。复用 `pnpm diagnose --tree` 避免脚本膨胀；反模式先做只读体检收集多场数据，不贸然污染模型上下文。

## 事实与读者

- 事实（新增/修改）：新增会话级诊断留痕（`plugin:company/*` via `appendPluginRecord`）、进程级常驻 Cordis logger exporter（内存环 + `<DSH_HOME>/logs/company-host.log`）、`run/` 下 dev 调试 overlay（`debug.overlay.yml`）、以及 `pnpm diagnose --tree` 只读多角色诊断视图。
- 唯一入口：
  - 会话留痕 helper：`packages/company-pack/src/host/logging/`（薄封装 `appendPluginRecord`，fail-safe）；
  - 进程留痕 exporter：`packages/company-pack/src/host/logging/`（注册 `ctx.logger.exporter({ levels: { default: 2 } })` + 复用 `rotating-log.ts`）；
  - 现场自检：`packages/company-pack/src/host/commands/client-diagnostics.ts`；
  - 离线聚合与体检：`tools/lib/session/session-diagnose.mjs`（纯函数）+ `probes/analyze/diagnose-probe.mjs`（CLI `--tree`）。
- 读载体 / 写载体：host 写入原生 Session log（`ignorable: true`）与受限旋转 `company-host.log`（写前脱敏）；探针与 `/company-diagnostics` 纯只读。
- 环境坏法：
  - **生命周期**：Cordis 插件卸载/重载时 exporter 必须随 fiber 自动 dispose（不泄漏重复监听）；`appendPluginRecord` 不得在 `session/event` 回调栈重入；
  - **级别过滤**：exporter 必须显式设 `levels: { default: 2 }` 防止 Cordis 吞掉 `warn`；
  - **来源与隔离**：多 workspace 共享 `$DSH_HOME` 时，日志带 `workspace`/`sessionId` 字段便于切片不串台；
  - **性能/规模**：`pnpm diagnose --tree` 严格按 Lead 所在 workspace bucket 寻址，严禁全盘遍历 `$DSH_HOME/sessions/`。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm test`（新增 host 观测单测 spec） | ① `ctx.logger('company:lease').warn(...)`（`level=2`）被常驻 exporter 捕获进入内存环与 `company-host.log`（含 token 脱敏与 256 KiB 轮转），fiber dispose 后停止写入；② `prd-gate` / `team-seat-guard` / `subagent-retry` / `delegation-control` 触发时通过 `appendPluginRecord` 写入 `plugin:company/*`（`ignorable: true`），且不进入 `session.deriveMessages()`；无真实 `Session` 时 fail-safe 不抛错；③ `/company-diagnostics status` 输出包含最近宿主事件摘要与租约/写闸状态 | 任一 `warn` 被 Cordis 默认 `INFO(1)` 阈值吞掉、token 未脱敏、插件记录污染模型消息、或重入/缺 session 抛未捕获异常 |
| `pnpm test tests/session/session-diagnose.spec.ts` | ① `--tree` 纯逻辑从 Lead + 同 bucket 子会话还原完整角色树（`ceo` / `cmo` / `vp-eng` / subagent label）、分角色与整场 token/缓存/耗时总账（对齐 `session-stats` 口径）；② 正确配对提取原生 `command/run`↔`command/done` 与 `plugin:company/*` 记录；③ 准确检出 4 类反模式夹具（`FS_NOT_OBSERVED` 重写浪费、`/tmp` 或源码仓越界、`bash` 写 `.dsh-company/deliverables/`、重复通知膨胀）及时间窗日志切片 | 树展开漏子节点或错标 `ceo`、命令耗时/闸门记录丢失、任一反模式漏报或正常夹具误报 |
| `source run/env.sh && pnpm diagnose --tree --home ~/.dsh --session <实跑Lead会话> --json`（或 dev home 实跑会话） | 在 5 秒内只读完成，不扫描无关 bucket，输出合法 JSON 且含完整多角色总账、命令/闸门摘要与已知反模式命中 | 超时/全盘扫描卡顿、zstd v3/v4 解码失败、或关键角色/浪费项缺失 |
| `source run/env.sh && pnpm dsh --profile company --patch <debug-overlay> --dump-config` | 组合输出中 `ui-trajectory` 为 `disabled: false` 且包含官方 `inspector-profile` 对应插件行；不加 `--patch` 时产品默认仍保持 `ui-trajectory` 关闭 | overlay 语法无效、未覆写 `disabled: true`、或污染产品默认组合 |
| `pnpm verify && pnpm typecheck && pnpm test` | 全部结构门禁（含 `vendor-clean` / `vendor-pin` / `md-links` / `doc-budgets`）、四面类型检查与全量 keyless 单测全绿 | 任一门禁红、类型报错、或触碰 `vendor/dsh/` |

## 关闭条件

- 按上述 `## 验收标准` 完成全部实现、红→绿回归测试、真实会话验证与 `docs/guides/run-ops.md` 排障文档同步；
- 在 `notes/implemented/` 产出本次原生可观测与诊断实现 Note（记录原生选型、Cordis `LoggerLevel` 坑实证与验收证据），经独立只读子代理盲审无 blocker；
- 更新卡顶 `结论/去向` 为 live Note 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档。

## 落地证据

- **改动面（零改 `vendor/dsh/`）**：
  - Host 原生观测与控制面埋点：[host-observability.ts](../../../packages/company-pack/src/host/logging/host-observability.ts)、[index.ts](../../../packages/company-pack/src/index.ts)、[lease.ts](../../../packages/company-pack/src/host/run-bundle/lease.ts)、[write-gate.ts](../../../packages/company-pack/src/host/run-bundle/write-gate.ts)、[runtime-guard.ts](../../../packages/company-pack/src/host/run-bundle/runtime-guard.ts)、[prd-gate.ts](../../../packages/company-pack/src/host/commands/prd-gate.ts)、[team-seat-guard.ts](../../../packages/company-pack/src/host/delegation/team-seat-guard.ts)、[subagent-retry.ts](../../../packages/company-pack/src/host/delegation/subagent-retry.ts)、[delegation-control.ts](../../../packages/company-pack/src/host/delegation/delegation-control.ts)、[client-diagnostics.ts](../../../packages/company-pack/src/host/commands/client-diagnostics.ts)、[host/README.md](../../../packages/company-pack/src/host/README.md)
  - Dev 调试 overlay、启动器透传、门禁与排障手册：[debug.overlay.yml](../../../tools/dev/overlays/debug.overlay.yml)、[run/README.md](../../../tools/README.md)、[run-ops.md](../../../docs/guides/run-ops.md)、[dev-install.mjs](../../../tools/lib/core/dev-install.mjs)、[company.mjs](../../../tools/dev/company.mjs)、[dev-product-parity.mjs](../../../checks/gates/dev-product-parity.mjs)
  - 多角色离线诊断探针：[session-diagnose.mjs](../../../tools/lib/session/session-diagnose.mjs)、[diagnose-probe.mjs](../../../probes/analyze/diagnose-probe.mjs)
  - 回归测试与配置：[host-observability.spec.ts](../../../tests/host/logging/host-observability.spec.ts)、[session-diagnose.spec.ts](../../../tests/session/session-diagnose.spec.ts)、[dev-install.spec.ts](../../../tests/repo/release/dev-install.spec.ts)、[runtime-layout.spec.ts](../../../tests/repo/structure/runtime-layout.spec.ts)、[vitest.config.ts](../../../vitest.config.ts)
- **实跑验证**：
  - `pnpm exec vitest run tests/host/logging/host-observability.spec.ts tests/host/delegation/subagent-retry.spec.ts tests/session/session-diagnose.spec.ts tests/repo/release/dev-install.spec.ts tests/repo/structure/runtime-layout.spec.ts` → 5 files / 63 tests PASS
  - `pnpm test:checks` → 12 PASS / 0 FAIL；`dev-product-parity` 真树反证红→绿通过
  - `source run/env.sh && pnpm dsh --profile company --patch run/debug.overlay.yml --dump-config` → `ui-trajectory: disabled: false` + `experimental-inspector` / `session-inspector` 挂载；默认不加 `--patch` 仍保持 `disabled: true`
  - `source run/env.sh && pnpm diagnose --tree --session --Users-bowhead-ai_dsh_company-runtime-rehearsal-workspace--/8c9a7da7` → `0.65s` 完成（`ROLES=3`、`steps=189`、`tools=248`、`cacheHit=98.2%`、3 项反模式 0 误报）
  - `pnpm verify && pnpm notes:audit && pnpm typecheck && pnpm lint && pnpm dup && pnpm test` → 全绿；`git -C vendor/dsh status --porcelain` 为空
  - 独立只读子代理三轮盲审（首轮 3 blocker + 二轮 2 blocker 全清，三轮 `PASS (0 blockers)`）
- **实现 Note**：[2026-11-28-native-runtime-observability-and-diagnostics.md](../../../notes/implemented/process/2026-11-28-native-runtime-observability-and-diagnostics.md)
