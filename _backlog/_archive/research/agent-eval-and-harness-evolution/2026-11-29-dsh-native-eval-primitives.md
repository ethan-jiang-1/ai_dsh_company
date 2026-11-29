---
topic: agent-eval-and-harness-evolution
intent: 逐包核查 vendor/dsh（dsh-v0.2.1-rc.5）原生测试、隔离、观测与反馈能力，建立零造轮子复用清单与反面警示
---

# `vendor/dsh`（`dsh-v0.2.1-rc.5`）原生 Agent 评估与演化能力核查清单

> 铁律：`vendor/dsh/` 绝对只读零字节改动（[docs/policy.md §P0](../../../../docs/policy.md)）。以下全部能力均经直读 `vendor/dsh/packages/` 对应 `README.md` 与源码确认存在。

## 1. 可直接复用的 DSH 原生积木

| 能力域 | `vendor/dsh` 原生包 | 已核实的关键导出 / 机制 | 在 Eval Wave 1–4 中的落位 |
|---|---|---|---|
| **多跑进程驱动（替代手写 Web HTTP 轮询）** | `@deepseek-ai/dsh-sdk-client`（`vendor/dsh/packages/sdk/client/`） | `DeepSeekHarness`（`await using` 梯度收尸：stdin EOF → SIGTERM → SIGKILL）、显式 `provider / model / reasoningEffort / maxTokens / patches`、`RunResult { sessionId, finalResponse, events, notifications }`、`HarnessClient.subscribeSessionTree(id)` 自动聚合父子血缘 | **Eval Wave 2**：薄真模型行为评估 Runner 底座，支持 `repeat >= 3` 且显式钉死路由参数 |
| **工作区只读快照与全树终态差分** | `@deepseek-ai/dsh-session-snapshot`（`src/workspace.ts`） | `captureWorkspaceSnapshot` / `captureExpectedWorkspaceSnapshot`（覆盖 text / binary / symlink / empty-directory，按字节序稳定排序，`ignoredRootEntries` 过滤）；上游支持 `workspaceParent: 'outside-temp'` | **Eval Wave 2**：每 `(case_id, trial)` 独立克隆基线并拆算正向 `Rc` 与旁文件零污染 `Mb = 0`（复用/对齐 `tools/lib/core/workspace-oracle.mjs`） |
| **OS 级写边界沙箱与隔离 Worktree** | `@deepseek-ai/dsh-sandbox` / `sandbox-local`；`@deepseek-ai/dsh-experimental-worktree` | `workspace-write` / `read-only`（Linux bwrap/Landlock、macOS Seatbelt、Windows ACL）；`ctx.worktrees.create` 隔离检出 | **Eval Wave 2**：评估 trial 强制 `workspace-write` 防越界写污染 |
| **工具面硬守卫、观察与按角色裁剪** | `@deepseek-ai/dsh-tools`（`vendor/dsh/packages/core/tools/`） | `ctx.tools.guard(guard)`（单调不可推翻同步拦截）；工具管道 `pre-execute` / `post-execute` / `result` 完整事件；`ctx.tools.restrict(filter)`（按 agent 作用域求交集裁剪可见工具）；`mode: 'ptc'` | **Eval Wave 1 / 4**：高危合规红线下沉为 `ctx.tools.guard()`；50+ 僵尸工具用 preset 行或 `ctx.tools.restrict()` 保依赖静态瘦身 |
| **统一多会话血缘与规范事件读取** | `@deepseek-ai/dsh-session-query`（`vendor/dsh/packages/session-query/session-query/`） | `readSession(id)`、`filterEvents(id, filters)`、`traceSession(id)`（完整祖先链 + 递归子会话树）、`readSurface(id)`（精确区分 `current` / `shadowed` / `log-only`） | **Eval Wave 1 / 4**：离线 Minefield 判分与角色工具频次统计对齐规范事件面（与 `session-diagnose.mjs` 同源，不建第二套日志解析） |
| **全日志步数/Token 折叠与首次失败穿透** | `@deepseek-ai/dsh-session-stats`；`@deepseek-ai/dsh-session-telemetry` | `sessionStats` 折叠 `turns / steps / llmMs / toolMs / ttftMs / decodeTokens`（含失败/取消/max-tokens step）；`session-telemetry` 捕获完整 `assistant/attempt`（含失败重试）+ fail-closed 脱敏 waterfall `sessionTelemetry/record` | **Eval Wave 1 / 2 / 3**：穿透 Retry-Masking 算 `first-attempt`、记录步数与 Token 成本账单、复用脱敏链路导出 Trace |
| **人工读 Trace 与错误编码标注入口** | `@deepseek-ai/dsh-feedback`（`command-feedback` + `message-feedback`）；`@deepseek-ai/dsh-experimental-session-inspector` | `/feedback` 会话评注 + `messageFeedback` 逐消息打分/分类/备注（持久保存、**永不进入模型上下文**）；`session-inspector` 提供 Raw Log ↔ Chat Group 双向拾取定位 | **Eval Wave 3**：零前端造轮子跑通「试用标踩/分类 → 脱敏导出 → 真实失败行为集」回流飞轮 |
| **故障注入（Sabotage）与多子会话回放** | `@deepseek-ai/dsh-llm-mock-server`；`@deepseek-ai/dsh-llm-replay` | `startMockLlmServer`（20+ 协议/流/空返/超时/限流故障 + seeded `random`）；`dsh-llm-replay` 支持 `replay.override.json` 与 `assertConsumed()` | **Eval Wave 1 / 2 / 3**：对 Minefield 判分器与薄 Runner 做 keyless 全链路闭环与 sabotage 红→绿自证 |
| **循环卫生守卫** | `@deepseek-ai/dsh-guard`（`repeat-tool-reminder` / `timeout-policy`） | 重复同参工具调用提醒 + 单工具超时强制报错 | **Eval Wave 4**：核对公司 preset 阈值，防止长动议步数二次方失控 |
| **CI 漂移探针与性能基准规范** | `vendor/dsh/.agents/notes/implemented/testing/2026-06-19-real-api-e2e-ci.zh.md`；`vendor/dsh/benchmarks/AGENTS.md` | 有密钥 `e2e.yml` 与无密钥 `ci.yml` 隔离 + `preflight` 防自跳过假绿 + 每日 `schedule` 抓 API 漂移；纯 Node worker 性能基准范式 | **Eval Wave 4**：夜间漂移探针 workflow 模板与未来性能层参考 |

## 2. 明确不采用的 DSH 载体与反面警示

1. **不拿 `@deepseek-ai/dsh-experimental-auto-review` 替代公司硬合规守卫**：
   - 上游 README 明确披露其默认使用**当前 agent 自身模型**做 per-call 审阅、无确定性白名单且分类可能出错（每调用多烧一次无缓存请求）。
   - 对照 `RE-04 03`（同源裁判盲区与无外部确定性 Oracle 时误杀/条件误放双高），公司高危写操作与签核红线必须走确定性 `ctx.tools.guard()` + `request_signoff`。
2. **不把 `dsh-sdk-client` 用于真浏览器 UI 验证**：
   - DOM/CSS/多视口/SSE 断连验证继续归 `SlotTestRuntime` / `createClientTest` 与薄真页面 `ui-scene.entry.mjs`，按层分治不混线。
3. **不在 Eval 侧绕过 `vendor/dsh` 源面规则**：
   - 若 Eval 脚本以 TS/Vitest 形式引用 `vendor/dsh` 源码，继续严守 `tsconfig.test-vendor-bridge.json` 与 `vitest.config.ts` 源码面约定（绝不混载 `lib/` 单例）。
