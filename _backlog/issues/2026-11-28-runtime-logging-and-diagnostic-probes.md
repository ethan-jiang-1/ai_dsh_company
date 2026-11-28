---
status: 推敲中
opened: 2026-11-28
---

# 推敲：运行态结构化日志补齐与多角色动议诊断探针体系

> 立卡：2026-11-28 ｜ 状态：推敲中 ｜ 类型：Task ｜ 毕业：未定 ｜ 可关闭：否
>
> **结论/去向**：（待推敲定性）

**问题与期望结果：** 2026-11-28 首次完整复盘一场 25 分钟、3 角色（CEO + CMO + VP-Eng）、189 步、248 次工具调用的真实立项跑测（`smart-power-monitoring`）时发现：整场跑测期间 Web 日志仅有 1 条启动告警 + 4 条模型列表拉取，**company-pack host 侧运行期日志几乎为零**；事后排查必须手写一次性解压脚本、人工追子会话 UUID、人工算 token/耗时/重试浪费，而仓内既有审计与诊断脚本又存在 v3 盲区/卡死/影子事件问题。期望建立「**轻量结构化宿主事件日志 + 多角色动议一键诊断探针 + 实时诊断面可见**」的可观测闭环，让任何真实跑测在出问题或结束后 10 秒内定位卡点、成本浪费、闸门决策与越界行为。
**当前情况：** 已完成全仓宿主日志清点（`packages/company-pack/src/host/` 仅 16 处 `logger.info/warn`，全部集中在启动/降级阶段；运行期闸门、斜杠命令、写闸、座位守卫、委派均零运行日志），并已将明确的代码缺陷另立缺陷卡 [BUG-420](../_archive/fixed_bugs/BUG-420-req-prd-nogo-deadlock-chinese-separator-and-defer-rule.md)–[BUG-423](../_archive/fixed_bugs/BUG-423-session-diagnose-shadow-question-event-and-teammate-identity-blind.md)（全部已修归档）。
**未决问题：** 待用户拍板日志落盘载体（独立 `logs/company-host-events.jsonl` vs 复用 `ctx.logger`）、敏感字段脱敏级别、以及多角色探针的定位（扩 `pnpm diagnose` 还是在 `probes/analyze/` 新增独立多角色轨迹探针）。
**下一步：** 用户确认未决分支后定性范围、补 `## 验收标准` 翻 `待落地`（或转 RFC）。

## 范围与排除项

- **在范围内**：
  1. **Host 运行态结构化事件日志**（基于既有 [rotating-log.ts](../../packages/company-pack/src/host/logging/rotating-log.ts)）：补齐闸门、命令、租约/写闸、座位守卫、委派控制、工作区切换等关键决策点的结构化 JSONL 留痕；
  2. **实时诊断面（`/company-diagnostics`）扩展**：在 [client-diagnostics.ts](../../packages/company-pack/src/host/commands/client-diagnostics.ts) 的 `status` 输出中补充最近 host 关键事件摘要、租约持有状态与最近一次动议校验结果，便于现场排障无需翻盘；
  3. **多角色动议全链路诊断探针**（`probes/analyze/` + `tools/lib/session/`）：从单条 Lead 会话自动穿透整棵团队/子代理树，一键产出时间线、分角色 Token/缓存/墙钟/步数、异常与浪费检测（如 `FS_NOT_OBSERVED` 重写浪费、`bash` 改写成品、`/tmp` 越界写盘、重复通知膨胀）及关联 host/client 日志片段。
- **不在范围内**：
  - 严禁修改 `vendor/dsh/` 任何受版本控制字节（上游 `FS_NOT_OBSERVED` 跨轮 `WeakMap` 复位、重复 `subagent-settled` 通知、`wait_agent` 匿名唤醒等只做探针显性告警与上游反哺记录，不改上游）；
  - 不自建外部 APM/Prometheus/监控面板服务（遵循本仓「不发明重基础设施、优先复用 DSH 与本地旋转日志」原则）；
  - 已明确属于现有缺陷的修补（`prd-check`/`requirements-check` 规则、三大审计脚本修复、`session-diagnose` 影子事件修复）归已修档 [BUG-420](../_archive/fixed_bugs/BUG-420-req-prd-nogo-deadlock-chinese-separator-and-defer-rule.md)–[BUG-423](../_archive/fixed_bugs/BUG-423-session-diagnose-shadow-question-event-and-teammate-identity-blind.md)，不与本推敲卡重复。

## 已知与未决

### 已知事实（来自 2026-11-28 实跑与源码清点）

1. **Host 运行期黑盒**：
   - `runtime/web-logs/company-*.log` 在整场 25 分钟多角色动议中**没有任何一条 company-pack 运行事件**；
   - 既有 [rotating-log.ts](../../packages/company-pack/src/host/logging/rotating-log.ts) 已具备容量封顶旋转与单行写入能力，目前仅被 `company-client-errors.log` 与 `company-pack-upgrade.log` 使用；
   - 关键运行路径完全静默：
     - [prd-gate.ts](../../packages/company-pack/src/host/commands/prd-gate.ts#L202-L278)：放行、拦截、因缺 `meta.md`/缺 `numbering`/缺草稿而跳过、甚至外层 `catch {}` 异常均零日志；
     - [prd-command.ts](../../packages/company-pack/src/host/commands/prd-command.ts)、[req-command.ts](../../packages/company-pack/src/host/commands/req-command.ts)、[delivery-command.ts](../../packages/company-pack/src/host/commands/delivery-command.ts)：命令调用、耗时、结果（pass/fail/skip/错误条数）均零日志；
     - [write-gate.ts](../../packages/company-pack/src/host/run-bundle/write-gate.ts) 与 `lease.ts`：`blockCompanyWrites`/`unblockCompanyWrites` 切换与租约续期/接管过程缺时间线留痕；
     - [team-seat-guard.ts](../../packages/company-pack/src/host/delegation/team-seat-guard.ts#L35-L53) 与 `subagent-retry.ts`：拒绝工具调用与重试触发无持久化计数/事件；
     - [delegation-control.ts](../../packages/company-pack/src/host/delegation/delegation-control.ts#L334-L442)：`list_subagents` / `send_to_subagent` 仅在 durable 读彻底失败时打 1 条 `warn`，正常调用与降级细节不可见。
2. **多角色轨迹分析成本过高**：
   - 一次真实动议分散在 1 个 Lead + N 个 teammate/subagent 压缩 JSONL（`.jsonl.zst`）中；
   - 仅靠 `pnpm diagnose` 只能看单会话，无法聚合整场成本（本次合计 353.9K 未缓存输入 / 184.7K 输出 / 19.22M 缓存命中，缓存率 ~98%）、无法自动识别高成本低效模式——例如本次 VP-Eng 因跨轮 `FS_NOT_OBSERVED` 白白重写 482 行 PRD 消耗 **16,490 输出 token / ~52 秒**，CEO 因缺只读校验工具花 **13 步** 翻源码仓并往 `/tmp` 写 15MB 残留文件，全靠人工逐行读轨迹才揪出。

### 待拍板的未决问题

1. **Host 事件日志载体**：
   - 选项 A（推荐）：在 `<DSH_HOME>/logs/company-host-events.jsonl` 独立落旋转 JSONL（复用 `rotating-log.ts`，默认 1–2 MB 上限 + 脱敏 token/密钥），与 `company-client-errors.log` 对称，便于 `/company-diagnostics` 和事后探针按时间窗直接关联；同时仅对异常/拦截级事件镜像一条 `ctx.logger.warn`。
   - 选项 B：全部仅打到 `ctx.logger`（依赖外部启动脚本重定向 `web-logs/`，产品态 `dsh --profile company` 下容易丢失且难机读）。
2. **多角色诊断探针入口形态**：
   - 选项 A（推荐）：保留 `pnpm diagnose --session <slug>/<id>` 单会话轻量摘要，新增 `--tree`（或在 `probes/analyze/` 新增独立多角色轨迹探针，拟配脚本如 `pnpm probe:motion`）一键展开整棵团队/子代理树 + 成本/浪费/越界体检 + 关联 `company-host-events.jsonl` 与 `company-client-errors.log`。
   - 选项 B：把树展开直接塞进默认 `pnpm diagnose`（可能导致单会话快速排障输出过长）。
3. **运行期告警探针边界（只观察 vs 软提醒）**：
   - 对于 `/tmp` 越界写盘、连续同文件 `FS_NOT_OBSERVED` 重写、或交付物经 `bash` 绕过 `write`/`edit` 改写，本阶段是**纯事后探针识别报告**，还是同时在 host 事件日志里落一条实时观察事件？

## 方案与取舍

### 建议补齐的 Host 结构化日志清单（低噪、零热路径 I/O 爆炸）

仅在**状态跃迁 / 闸门决策 / 命令执行 / 异常降级**处记一行 JSONL（`{ ts, kind, sessionId?, slug?, role?, outcome, detail }`），不记录模型 token 流或普通文件读写，单场动议预计仅 10–40 行（<10 KB）：

| 模块 | 记录事件 | 为什么需要 |
|---|---|---|
| `prd-gate.ts` | `gate.present`（`allow` / `deny` / `skip:no-meta` / `skip:no-numbering` / `skip:missing-drafts` / `error`） | 解决 `meta.md` 错位/空 `catch` 无声跳过的问题，一眼看清闸门到底跑了没 |
| `prd-command` / `req-command` / `delivery-command` | `cmd.check`（命令名、`slug`、`ok`、错误数、计数摘要、耗时 ms） | 核对操作员是否实跑及各轮红→绿收敛次数 |
| `write-gate.ts` / `lease.ts` | `bundle.lease` / `bundle.write_gate`（取锁、冲突停写、心跳掉锁、恢复） | 排查双实例/停写/多 profile 串盘 |
| `team-seat-guard.ts` / `delegation-control.ts` / `subagent-retry.ts` | `delegation.guard_deny` / `delegation.control` / `delegation.retry` | 量化座位违规、重试次数与 durable 读降级 |
| `cultivation` / `company-settings` / `workspace` | `cmd.settings` / `cultivation.op` / `workspace.resolve` | 定位运行盘切换（如 `rehearsal-workspace` vs `company-workspace`）与配置漂移 |

### 建议补齐的多角色诊断探针能力（`probes/analyze/` + `tools/lib/session/`）

以 Lead 会话（或动议 `slug` + `--workspace`）为入口，只读、keyless、秒级完成：

1. **自动拓扑发现**：从 Lead `subagent/catalog` + `team/member` 递归定位全部子会话 `.jsonl.zst`（直接按同 workspace bucket 查找，不扫全 `$DSH_HOME`），正确映射角色名（`ceo` / `cmo` / `vp-eng` / 子代理 label）与 `delegationDepth`。
2. **整场指标总账**：按角色与汇总输出 `turns / steps / wallClock / toolCalls / toolErrors / bashNonZero / inTok / outTok / cacheRead / cacheHitRate / maxContext`。
3. **已知反模式自动侦测器（Diagnostic Smells）**：
   - **跨轮重写浪费**：检测到 `FS_NOT_OBSERVED` 后同一文件大体积重生成（估算浪费输出 token 与耗时）；
   - **工作区越界 / 临时残留**：检测 `write`/`edit`/`bash` 触及 `/tmp/`、源码仓 `packages/` 或 `vendor/dsh/`；
   - **旁路编辑交付物**：检测 `bash` 命令写入 `.dsh-company/deliverables/`（提示 `authorship` 盲区）；
   - **重复通知膨胀**：统计 `Team message` 与 `subagent-settled` 重复投递次数及字符开销；
   - **闸门/校验一致性**：对动议目录直接调用只读 `validateProductDocs` + `checkRequirements` + `deliveryMode` 核对，并与 `company-host-events.jsonl` 中最近一次 `gate.present` / `cmd.check` 记录交叉印证。
4. **日志时间窗关联**：按 Lead 会话 `[createdAt, lastEventAt]` 切片摘出同一时间窗内的 `company-host-events.jsonl` 与 `company-client-errors.log`，实现「轨迹 + Host 决策 + Client 报错」三合一视图。

## 事实与读者

- 事实（新增/修改）：新增 host 运行态结构化事件日志（`<DSH_HOME>/logs/company-host-events.jsonl`）及多角色动议只读诊断视图。
- 唯一入口：日志写入收口到既有 `packages/company-pack/src/host/logging/`（复用 `rotating-log.ts`）；查询/聚合收口到 `tools/lib/session/`（纯函数，带 keyless 单测）+ `probes/analyze/` 入口；现场摘要接入 `/company-diagnostics status`。
- 读载体 / 写载体：host 写入旋转 JSONL（写前脱敏 token URL 与凭据）；探针与 `/company-diagnostics` 纯只读。
- 环境坏法：
  - **生命周期**：多实例并发写日志（复用 `rotating-log.ts` 原子追加与字节上限）；
  - **来源**：不同 workspace 共享同一 `$DSH_HOME`（每条事件带 `workspace`/`sessionId` 便于切片不串台）；
  - **性能/规模**：旧审计脚本全量扫 3,000+ 会话卡死——新探针必须按 Lead bucket 精准寻址，禁止全盘遍历。

## 关闭条件

- 用户对上述 3 个未决问题（日志载体、探针入口形态、观察边界）做出选择；
- 决定做 → 补充可执行的 `## 验收标准`（命令｜断言｜红形态），标定 `去向`（`rfc` 或 `note`/`implementation`），翻 `status: 待落地`；
- 若决定暂缓/不做 → 记明结论与原因，翻 `status: 已结` 并归档。
