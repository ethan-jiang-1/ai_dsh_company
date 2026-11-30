# Agent Note: DSH 原生优先运行态可观测与多角色诊断探针体系

Status: implemented

> （2026-11-28）
> 取代：无（与既定 Note 共存）
> 上游卡：[运行态结构化留痕补齐与多角色动议诊断探针体系](../../../_backlog/_archive/settled_issues/2026-11-28-runtime-logging-and-diagnostic-probes.md)

## 决定

（自 2026-11-28 起生效）在**零修改 `vendor/dsh/`**、**不建第二事实源**的前提下，全面继承 DSH 原生可观测载体，落地「Host 三层原生留痕 + 开发态原生观察直通车 + 多角色离线体检探针」闭环：

1. **Slice 1 · Host 原生三层留痕与 `/company-diagnostics` 实时自检**
   - **命令层**：直接复用 DSH 原生 `dsh-commands` 自动落盘的 `command/run` 与 `command/done`（零新增命令日志代码）。
   - **会话级决策层**：在 [host-observability.ts](../../../packages/company-pack/src/host/logging/host-observability.ts) 封装 `recordCompanySessionTrace`（底层调用 `@deepseek-ai/dsh-session` 原生 `appendPluginRecord`，写入 `ignorable: true` 的纯 log-only 事件，零模型上下文/KV cache 污染、自动随 `/export` 与 Session Inspector 流转），并通过 `declare module '@deepseek-ai/dsh-session'` 补齐 `PluginRecordMap` 类型；发生重入（`session/event` 同步栈）或无真实 `Session` 时 fail-safe 退化到 `ctx.logger` 绝不抛错。接入四处关键控制面：
     - [prd-gate.ts](../../../packages/company-pack/src/host/commands/prd-gate.ts) → `plugin:company/present-gate`（`allow`/`deny`/`skip`/`error`）；
     - [team-seat-guard.ts](../../../packages/company-pack/src/host/delegation/team-seat-guard.ts) → `plugin:company/seat-guard`；
     - [subagent-retry.ts](../../../packages/company-pack/src/host/delegation/subagent-retry.ts) → `plugin:company/delegation-retry`（经统一 `emitRetryTrace` 覆盖入口前取消、深度拒绝、启动期取消、等待期取消与终态）；
     - [delegation-control.ts](../../../packages/company-pack/src/host/delegation/delegation-control.ts) → `plugin:company/delegation-control`。
   - **进程级状态层（根治 Cordis `LoggerLevel.WARN` 静默丢失）**：查实 `vendor/dsh/vendor/cordis/src/logger.ts` 定义 `ERROR=0, INFO=1, WARN=2, DEBUG=3` 且过滤判据为 `targetLevel < level`，内建 `ctx.logger.buffer` 未设 `levels`（默认 `INFO=1`）而 `app-boot` 的 `levels: { default: 2 }` exporter 在 `boot()` 结束即 dispose。为此在 [index.ts](../../../packages/company-pack/src/index.ts) 启动期注册**唯一一个**随 Host fiber 自动 dispose 的常驻 Cordis exporter（`levels: { default: 2 }`），只收 `company:*` 子系统日志，自定义安全 `o/O` 格式化器防循环引用 `Error` 崩溃、全量 `try/catch` fail-safe，同步写入 200 条内存环与 256 KiB 轮转文件 `logs/company-host.log`（复用 [rotating-log.ts](../../../packages/company-pack/src/host/logging/rotating-log.ts)，写前 `redactLogText` 脱敏 `token=`/`Bearer`/`sk-`）。
   - **租约掉锁闭环与实时自检**：[lease.ts](../../../packages/company-pack/src/host/run-bundle/lease.ts) 在心跳检测到掉锁后立刻 `clearInterval`、`held.delete`、`blockCompanyWrites`（附双语原因 [write-gate.ts](../../../packages/company-pack/src/host/run-bundle/write-gate.ts)）并单次触发 `onLost`，`readCompanyLeaseStatus` 实时校验盘上 token；[runtime-guard.ts](../../../packages/company-pack/src/host/run-bundle/runtime-guard.ts) 记 `company:lease` / `company:write-gate` 跃迁；[client-diagnostics.ts](../../../packages/company-pack/src/host/commands/client-diagnostics.ts) 的 `/company-diagnostics status` 实时输出写闸、租约状态与最近宿主事件（内存环 + 盘上回退，英文输出遵守 `assertEnglishUiClean` 与 R2 CJK 棘轮）。
2. **Slice 2 · 开发态原生观察直通车与三档排障手册**
   - 新增 dev-only 调试 overlay [debug.overlay.yml](../../../tools/dev/overlays/debug.overlay.yml)，按需通过 `--patch ./tools/dev/overlays/debug.overlay.yml` 恢复原生 `ui-trajectory`（`disabled: false`）并挂载官方 `experimental-inspector`（`captureFetch: true`）与 `session-inspector`；产品默认 [cordis.patch.yml](../../../packages/company-pack/cordis.patch.yml) 保持 `ui-trajectory: disabled: true` 不变。
   - [dev-install.mjs](../../../tools/lib/core/dev-install.mjs) 新增 `splitLauncherPatchArgs`，使 [company.mjs](../../../tools/dev/company.mjs) 将 `--patch` 相对路径按调用方 cwd 归一为绝对路径并置于 `--` 前透传给 DSH CLI；同步更新 [dev-product-parity.mjs](../../../checks/gates/dev-product-parity.mjs) 启动次序正则放行 `'company'` 与 `'--'` 之间的可选 `...launcherArgs,` 并完成真树红→绿反证；同步更新 [run-ops.md](../../../docs/guides/run-ops.md) 三档排障指南。
3. **Slice 3 · 多角色动议诊断探针（`pnpm diagnose --tree`）**
   - 扩展 [session-diagnose.mjs](../../../tools/lib/session/session-diagnose.mjs) 与 [diagnose-probe.mjs](../../../probes/analyze/diagnose-probe.mjs) 支持 `--tree`：严格限定在 Lead 所在 workspace bucket 内沿 `team/member` 与 `subagent/catalog` 递归展开后代树（绝不全盘扫描），对 `fork` 子会话跳过 `session/end-seed { inherited: true }` 继承前缀防重复计费，对齐 `dsh-session-stats` / `token-meter` 口径输出分角色与整场统计总账（`turns/steps/llmMs/toolMs/wallMs/tokens/cacheHit/maxCtx`）、配对原生 `command/run`↔`command/done` 与 `plugin:company/*`、内置 4 类纯事后反模式体检（`fs-not-observed-rewrite`、`workspace-escape`、`bash-deliverables-bypass`、`duplicate-notifications`），并按整场时间窗切片关联 `company-host.log` 与 `company-client-errors.log`。

## 备选方案

- **自建独立 `company-host-events.jsonl` 与专有写入 API**：命令审计和会话决策在 DSH 里已有原生载体（`command/*`、`appendPluginRecord`），自建文件会引入第二事实源、时间戳对齐脆弱且无法随 `/export` 与 Session Inspector 流转。
- **进程级日志只放内存环、不落盘**：产品态 `dsh --profile company` 无外部 stdout 重定向，进程崩溃或重启后 `write-gate`/`lease` 现场即失；用单一常驻 Cordis exporter 复用既有 256 KiB 轮转日志低成本闭环。
- **单开 `pnpm probe:motion` 脚本并向模型 `additionalContexts` 注入运行期反模式软提醒**：复用 `pnpm diagnose --tree` 避免脚本面膨胀；反模式先做纯事后只读体检收集多场数据，不贸然污染模型上下文与 KV cache。

## 状态事实与载体

| 面 | 载体 | 边界 |
|---|---|---|
| Host 原生留痕与常驻 exporter | [host-observability.ts](../../../packages/company-pack/src/host/logging/host-observability.ts) / [index.ts](../../../packages/company-pack/src/index.ts) | `levels: { default: 2 }` 仅收 `company:*`；`ignorable: true` 只写诊断留痕不存业务状态；全量 `try/catch` fail-safe |
| 控制面埋点与掉锁写闸 | [prd-gate.ts](../../../packages/company-pack/src/host/commands/prd-gate.ts) / [team-seat-guard.ts](../../../packages/company-pack/src/host/delegation/team-seat-guard.ts) / [subagent-retry.ts](../../../packages/company-pack/src/host/delegation/subagent-retry.ts) / [delegation-control.ts](../../../packages/company-pack/src/host/delegation/delegation-control.ts) / [lease.ts](../../../packages/company-pack/src/host/run-bundle/lease.ts) / [write-gate.ts](../../../packages/company-pack/src/host/run-bundle/write-gate.ts) / [runtime-guard.ts](../../../packages/company-pack/src/host/run-bundle/runtime-guard.ts) | 掉锁即停心跳定时器与实时停写；`subagent-retry` 五条出口统一走 `emitRetryTrace` |
| 现场自检命令 | [client-diagnostics.ts](../../../packages/company-pack/src/host/commands/client-diagnostics.ts) | 实时读 `companyWriteBlockReason()` 与 `readCompanyLeaseStatus()`；en 输出零 CJK 与零裸 ISO 戳 |
| Dev 调试 overlay 与排障文档 | [debug.overlay.yml](../../../tools/dev/overlays/debug.overlay.yml) / [dev-install.mjs](../../../tools/lib/core/dev-install.mjs) / [company.mjs](../../../tools/dev/company.mjs) / [dev-product-parity.mjs](../../../checks/gates/dev-product-parity.mjs) / [run-ops.md](../../../docs/guides/run-ops.md) | dev-only，不改变产品包 `cordis.patch.yml`；`--patch` 路径按 caller cwd 归一至 `--` 前 |
| 多角色离线诊断探针 | [session-diagnose.mjs](../../../tools/lib/session/session-diagnose.mjs) / [diagnose-probe.mjs](../../../probes/analyze/diagnose-probe.mjs) | 严格单 workspace bucket 寻址；`fork` 跳过继承前缀；纯事后只读体检，不改会话与模型上下文 |

## 验证

| 层 | 失败类 | 负控（见过红）与真绿命令/结果 |
|---|---|---|
| Host 观测与控制面单测 | Cordis `WARN` 吞日志 / 掉锁心跳刷屏 / 循环引用崩溃 / 重入抛错 / abort 漏痕 | [host-observability.spec.ts](../../../tests/host/logging/host-observability.spec.ts)（9 tests）：负控对照组实证未设 `levels` 的 Cordis exporter 丢失 `warn`，常驻 `levels:{default:2}` 捕获并脱敏+轮转+dispose；fake-timer 证明掉锁 3 周期仅触发 1 次 `onLost` 且 `/company-diagnostics status` 实时显停写；循环引用 `Error` + 真实 `SessionStore` 回调栈重入 fail-safe 不抛错；`subagent_retry` 启动/等待期双分支 abort 均写 `plugin:company/delegation-retry` 且零污染 `deriveMessages()`。 |
| 离线多角色诊断单测 | 跨角色漏节点 / `fork` 重复计费 / 反模式漏报或误报 | [session-diagnose.spec.ts](../../../tests/session/session-diagnose.spec.ts)（18 tests）：验证多角色树、token/缓存/耗时总账、`command/*` + `plugin:company/*`、4 类反模式正反夹具（含 `cp /tmp/src ./dst` 与分号串联不误报）、时间窗日志关联与 `fork` 继承前缀跳过。 |
| 启动器与门禁反证 | `--patch` 误落 `--` 后 / 门禁永绿或误杀 | [dev-install.spec.ts](../../../tests/repo/release/dev-install.spec.ts)（15 tests）验证 `splitLauncherPatchArgs`；[dev-product-parity.mjs](../../../checks/gates/dev-product-parity.mjs) 真树植入 `[cli, 'web', ...childArgs]` 实测报红 `FAIL dev-product-parity: dev 启动器没有经 DSH CLI 启动（缺 spawn [cli, --profile, company, (--patch...) --]）`，还原即绿；`pnpm test:checks` 12 PASS / 0 FAIL。 |
| 真实 DSH CLI 组合校验 | overlay 语法失效或污染产品默认 | `source tools/dev/env.sh && pnpm dsh --profile company --patch tools/dev/overlays/debug.overlay.yml --dump-config` 实证 `ui-trajectory: disabled: false` 且挂载 `experimental-inspector`（`captureFetch: true`）与 `session-inspector`；不加 `--patch` 保持 `ui-trajectory: disabled: true`。 |
| 真实 3 角色长会话探针 | 实盘解码失败 / 耗时过慢 / 误报 | `source tools/dev/env.sh && pnpm diagnose --tree --session --Users-bowhead-ai_dsh_company-runtime-rehearsal-workspace--/8c9a7da7` 在 `0.65s` 内完成（`ROLES=3`、`steps=189`、`tools=248`、`in=353.9K`、`out=184.7K`、`cacheRead=19.22M`、`cacheHit=98.2%`、`maxCtx=194.3K`），精准命中 3 项真实反模式且 0 误报。 |
| 全仓门禁与静态质量 | 类型/规则/克隆/结构/vendor 污染 | `pnpm verify`（ALL PASS，含 `vendor-clean`/`vendor-pin`/`dev-product-parity`）、`pnpm notes:audit`、`pnpm typecheck`（5 套 tsconfig 0 错）、`pnpm lint`（oxlint 0 告警 + `company-static-audit` 0 违规）、`pnpm dup`（0 克隆）、全量 `pnpm test` 均绿；`git -C vendor/dsh status --porcelain` 为空。 |
| 独立只读盲审 | 实现缺口/门禁回归 | 独立 `research` 子代理三轮盲审（`f660b1f7` 首轮报 3 blocker → 全部修复并补负控；`89afab95` 二轮报 2 blocker：`dev-product-parity` 门禁正则未同步、`subagent-retry` 运行期两处 abort 漏留痕 → 全部修复并补负控与真树反证；三轮复核 **PASS，0 blocker**）。 |

## 未覆盖轴

- [covered] Host 三层原生留痕、Cordis `levels:{default:2}` 负控、掉锁闭环、重入与循环引用 fail-safe、`--patch` 透传、4 类反模式体检与全仓 `verify`/`typecheck`/`lint`/`dup`/`test` 均已实跑通过 → 去向：[host-observability.spec.ts](../../../tests/host/logging/host-observability.spec.ts) / [session-diagnose.spec.ts](../../../tests/session/session-diagnose.spec.ts) / [dev-install.spec.ts](../../../tests/repo/release/dev-install.spec.ts)
- [environment-gap] 本轮未消耗真实 `DEEPSEEK_API_KEY` 新跑一轮含 `plugin:company/*` 与 `company-host.log` 的端到端立项会话，离线多角色探针已在既有真实 3 角色长会话（`8c9a7da7`）与合成事件全链夹具上验证；后续新一轮真模型演练可直接用 `pnpm diagnose --tree` 检验端到端落盘关联 → 去向：[diagnose-probe.mjs](../../../probes/analyze/diagnose-probe.mjs) / [run-ops.md](../../../docs/guides/run-ops.md)
- [policy] 运行期向模型 `additionalContexts` 注入反模式软提醒明确不在本阶段范围内，待连续 3–5 场真实立项跑测用 `pnpm diagnose --tree` 量化后再另行评估；`vendor/dsh/` 上游缺陷（如跨轮 `FS_NOT_OBSERVED`、`buffer` exporter 默认阈值）严守 vendor 铁律只在本仓承接不改上游 → 去向：[2026-11-28-runtime-logging-and-diagnostic-probes.md](../../../_backlog/_archive/settled_issues/2026-11-28-runtime-logging-and-diagnostic-probes.md)
