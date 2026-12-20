---
topic: 远端多角色协作方案（v2.0 底座 + v3.0 常驻分身两档自主）十路内部红队格物、本地实证与内审基线记录
intent: 完整留存两轮内部格物与内审历史——第一轮 v2.0 五路红队（42 项）与 5 组本地实证底座、第二轮 v3.0 五路红队（RT-V3-A..E 共 25 P0 + 22 P1 + 13 P2 = 60 项）与 Probe V3-1..3、内审基线 PASS 结论及外审前自审一致性修订，供外部独立架构师复核对照
---

# 内部红队格物、本地实证与内审基线记录（v2.0 底座 + v3.0 候选架构）

> **历史证据（已被定稿取代）**：本文保留内部两轮红队与探针的原始记录，不作为最终结论；与定稿的差异（如 `tools.restrict` 隐藏工具、gateway 永久挂起、晨报空白等项）见 [v4.0 定稿 §9](2026-12-17-final-unified-node-architecture.md) 与 [独立评审 R1](2026-12-17-independent-review-r1.md)。

> **关联材料**：[调研题名页与冷启动简报](README.md) · [v3.0 候选架构方案（推敲打磨版）](2026-12-16-dsh-030-unified-node-architecture.md) · [离线交互全景图解（HTML + SVG）](ux/unified-architecture-explainer.html)
> **审计总纲（供外部评审对照，当前仍为候选推敲态）**：
> - **第一轮（v2.0 地基收口，已承继）**：5 路内部独立红队（`24 P0 + 15 P1 + 1 P1/P2 + 2 P2 = 42` 项）+ 5 组本地探针（`Probe 1A / 1B / 2 / 3 / 4`）+ **内部三轮黑盒盲审（Round-1 `REJECT` → Round-2 `REJECT` → Round-3 `PASS`）**，实证推翻共享 Git 仓（`X-07`）并确立 Node 24 单文件 `node:sqlite` + HTTP/SSE `Sync Hub` 与 M0 安全地基；
> - **第二轮（v3.0 范式升级专项死磕，内审自洽基线 `PASS`）**：针对「**个人 PC 仅作遥控器 + 云端常驻独立分身 + 合盖两档自主响应 + Mac 单机舒适同构开发**」候选范式，再拉起 **5 路内部独立只读红队（`RT-V3-A` ~ `RT-V3-E`，共 `25 P0 + 22 P1 + 13 P2 = 60` 项）+ 3 组 Mac/DSH 本地探针与模拟（`Probe V3-1..3`）**；经 **v3 内部黑盒盲审（Round-1 `REJECT` → Round-2 `REJECT` → Round-3 `PASS`）** 达成**内部自洽基线**（0 未解内审 P0 / 3 份材料口径一致 / `vendor/dsh` 零修改），**但尚未最终定案**，现连同 `§6` 自审显露的 `2A vs 2B` 路径张力一并提交外部强评审合议。

---

## 1. v3.0 五路独立红队对抗总览（共 `25 P0 + 22 P1 + 13 P2 = 60` 项）

| 独立红队 | 发现统计 | 最致命击穿点（真实源码实锤） | 当前对策与候选正本落点 |
|---|---|---|---|
| **RT-V3-A**<br>无浏览器唤醒 & 生命周期 | **6 P0 + 5 P1 + 4 P2** | ① 生产 `web-app` 挂载 `api-remotes` 后 `TypertGatewayService.startRemoteEvent`（`gateway/src/index.ts:666-673`）在 0 浏览器时不检 `hasLiveClient()` **永久扣押死锁** `request_signoff`/`ask_user_question(timeout:-1)`/`exit_plan_mode` 及 `write/edit` 的 `sandbox_permissions` 提权；② `resolveAgent` 对已归档会话被 `ArchivedSessionGate` 以 `blocked` 清空收件静默吞信；③ `createSession` 非幂等会分叉 UUID；④ `/cultivation` `chokidar` 热刷踩踏运行中值班 turn；⑤ 人类随时可 `steer`/`cancel` 抢占值班会话；⑥ `workspace_doors` 误报重复警告 | **全面采纳**：① 建 `privateCoaching` vs `dutyCollab` 双会话隔离；② 标准唤醒链 `withoutInitiator → archivedSessionIds → resolveAgent → followup + whenIdle() + flush()`；③ 注册 `{ prepend: true }` 瀑布拦截（含封 `write/edit` 的 `sandbox_permissions`/`justification` 参数）并禁用值班会话交互阻塞工具，改走非阻塞落盘工具 **`defer_for_approval`**；④ `/cultivation` 与 `dutyCollab` 加串行写屏障；⑤ 排除 `dutyCollab` 出 `workspace_doors` 重复计数（[候选架构 §2.1 / §5.2](2026-12-16-dsh-030-unified-node-architecture.md)） |
| **RT-V3-B**<br>无人值守隐私防泄 & 提示注入 | **5 P0 + 3 P1** | ① 现行 `workspace-fence-rules.ts:289-290` `paths.length===0` 致 `grep/glob` 省略 `path` 时 fail-open + `--hidden` 扫全盘、`~/` 0-Day 未修、`allowedRoots` 放行跨角色 `methods/` 与 `<DSH_HOME>/attachments/`、同工作区无子路径隔离；② `schedule_create/list/view/edit` 与 `web_fetch/search` 打开实时外泄口与定时后门；③ 唤醒若误用 `source.kind = 'user'` 直接触发 `/skill` 与 `@session:` 跨工作区预注入；④ `MarkdownText`（`render.tsx:74-80,113-119,695-717` / `MarkdownDelegate.tsx:34-64`）无远端 `http(s)` 图片钩子，即便流式期也发 GET 偷渡；⑤ 若高敏做法进入 `customSkillDirs`，`<available_skills>` 与同义改写必泄底价（且 `excludedSkills` 不支持目录/`tool-skill:245-258` 不挡目录注入） | **全面采纳（全套零改 `vendor/dsh`）**：① 修 `~/`、`glob/grep` 强制显式 `path`、`headerCwd===undefined` fail-closed；② 不可变 `UnattendedEnvelope` + 会话树单调继承 + `tools.restrict({ allow })` 裁剪继承工具为 `read/glob/grep/write/edit/skill`，`ctx.on('tools/pre-execute')` 放行该基础集与 `dutyCollab` 专属 `company_mailbox`[信封锁]/`defer_for_approval`/草稿态 `company_publish`（禁 `subagent`/`subagent_research`/高管委托工具、`schedule_create..edit`/`web_fetch`/`web_search`/浏览器工具/`team_task_create..update`/`todo_write`/`present`/`workspace_doors`/`apply_patch` 等）+ 封 `write/edit` 提权参数，禁 `subagent/fork`；③ 强制自定义 `source: { kind: 'company-unattended-wake' }` + nonce 边界标签；④ 物理双一级独立根目录拆分：**`methods/<role>/<slug>/SKILL.md`（通用值班可用）vs `methods-confidential/<role>/<slug>/SKILL.md`（不挂 `customSkillDirs`，仅 `privateCoaching` 条件注入，`<available_skills>` 零暴露）**；⑤ 出站/入站/本地 `dutyCollab` 落库与摘要三层统一 mdast 剥图 + `dutyCollab` 观测隔离不直挂原生 `AssistantMarkdown`（并登记上游 `MarkdownDelegate` 缺口）（[候选架构 §3.1 / §3.2 / §5.2](2026-12-16-dsh-030-unified-node-architecture.md)） |
| **RT-V3-C**<br>多分身自主编排、防死循环 & 晨报 | **7 P0 + 4 P1 + 2 P2** | ① 红线与治理底座文件（`policy-lines.*`/`owners.md`/`company.md`/`rates.md`/`roster.md`/`review-protocol.md`/`process-docs.md`/`kb/<role>/CHARTER.md`）未完整列入 `HOST_OWNED_WRITE_FILES`（现行仅有 `bundle.json`/`startup.json`/`deliverables-index.json`）；② 模型可通过 Tier 1 口头放行绕过签字；③ `no-progress-gate` 遇 `turn/end` 与收件即归零（`:266-295`），叠加 `send_message` 与定时工具引发 `O(N^2)` 夜间风暴；④ `agent.cancel(cause, { keepInbox: true })`（`manager.ts:248`）且不停子代理导致僵尸回复；⑤ `ceo` 余 **0B**、`vp-eng` 真实常驻仅剩 **399B**（`handbook-budget` 漏计 908B `GOVERNANCE_INVARIANTS_CONTEXT`）；⑥ `attention-source.ts` 仅扫本机 20 会话，换新 Mac 晨报空白 | **全面采纳**：① 精准补全 `HOST_OWNED_WRITE_FILES`（去废弃文件、补 `kb/<role>/CHARTER.md` 与 `roster/review-protocol/process-docs`，区分 `v1` 单机写流与 `v2` 锁死）；② 宿主 `ctx.on('tools/pre-execute')` 机械 Tier 2 分流 + 承诺特征扫描自动转挂起 + 协议非约束水印 `binding: false`；③ 对齐 `budget.ts` Token 首要原则，建 Hub+Host 因果链 DAG `(chainRootId, maxDepth=2, maxFanout=6, maxTokensCap)`（部署自配单价再选配 USD 阈值）+ 星型收敛 + `no-progress-gate` 跨轮 `autonomousChainCounters` 不清零；④ `motionEpoch` CAS + 级联 `agent.cancel(cause, { keepInbox: false })`；⑤ 零人设字节占用，以 **HQ `MorningBriefingBoard`**（零 Token 聚合）+ `Retract & Supersede` + 预填 `InlineCoachingOverlay` 跨节点同步 `/cultivation enact`（[候选架构 §2.2 / §2.3 / §3.3 / §5.2](2026-12-16-dsh-030-unified-node-architecture.md)） |
| **RT-V3-D**<br>Mac 单机体验 & 本地↔云端差异 | **4 P0 + 6 P1 + 4 P2** | ① 严禁多节点共享 `.credentials.yaml`（`chokidar` 锁与登出连坐）且 `scrubbedParentEnv` 会清 Key；② **严禁使用 `*.localhost`**（`loopback-hostname.ts:12-18` 不认，禁用 `remote-connection` 与本地设置）；③ 固定端口 `127.0.0.1:3101~3103` 可避开 17 端口 Cookie 淘汰与 Node 16KiB 431 死锁，但 `--reset` 留 `localStorage` `subagentAddress` 残留、需 PGID 清场与防 `lease.ts` 120s 锁死；④ `DSH_COMPANY_BROWSER=on` 默认会给每个节点拉起 Playwright Chromium 拖垮 Mac；⑤ 揭出 **5 项上云隐藏差异**（WS 4–6s 心跳 / SSE `X-Accel-Buffering`、`browser-auth` 不认 `X-Forwarded-Proto` 且写死 `Path=/`、Docker 禁 `0.0.0.0`、QR 与 OAuth 对称限制、盖 Mac 会睡眠 vs 关 CFO 标签页） | **全面采纳**：① `<150` 行 `pnpm dev:team` 复用 `tools/dev/company.ts`，落在已登记 `RUNTIME_SLOTS` 槽位 `runtime/e2e/team-sim/`，串行打包 1 次，各节点独立 `.env` 注入 Key，强制 `DSH_COMPANY_BROWSER=off`，PGID 清理 + 清本地遗留 lock；② 统一用 `127.0.0.1:3101~3103` 新标签打开并清残余 `subagentAddress`；③ M3 反代明确每角色独立子域名（保 `Path=/`）+ Caddy 补 `; Secure` + 固定 `logoutRealm` + 禁缓冲 + WS/SSE keepalive + 容器 NIC 动态 `--host`（[候选架构 §1 / §4](2026-12-16-dsh-030-unified-node-architecture.md)） |
| **RT-V3-E**<br>容灾、丢 Mac 换机 & 反过度设计 | **3 P0 + 4 P1 + 3 P2** | ① `agent-loop` `step/start` 清空 `claim.pending` 致半崩溃丢唤醒，需确定性 `wake_ledger`；② `DeviceHub.rows` 是纯内存表（`device-hub/src/index.ts:169`），容器重启后丢机不在列表中但旧 Cookie 仍有效 30 天！且单设备丢机无第 2 Owner 时无法自助扫码；③ 容器快速重启撞 `lease.ts` 120s 低 PID 复用误锁；④ 节点侧过多分散 JSON/domain 存储应合一，独立后台晨报调度属重复造轮子（Host `dsh-schedule` 本已 active） | **核心采纳并做强剪枝**：① 将端侧 `sync_cursor`/`motion_thread`/`wake_ledger`/`outbox`/`parked_decisions` 合并进**单一 `<DSH_HOME>/company/node-state.sqlite`（WAL + `synchronous=FULL`）**；② `wake_ledger` 用确定性 `reply_tx_id = sha256(companyId + ":" + wakeId + ":outbound-0")` + 先对账 `outbox_dedup` 再重跑 + `attempts>=3` 进 `dead_letter`；③ 丢 Mac 踢出统一走 **旋转容器 `.credentials.yaml` 双签名私钥记录 + 重启容器**，容器启动前清卷内遗留 lock；④ 晨报首推零 Token 实时查询（M3 可选复用 `dsh-schedule`），按用户需求保留两档自主并在 M0→M3 有序收敛（[候选架构 §3.4 / §4.2 / §5](2026-12-16-dsh-030-unified-node-architecture.md)） |

---

## 2. v3.0 本地实证探针与独立模拟记录（`runtime/tmp/v3-probes/v3-probe-summary.json` · gitignored 临时区，核心数值见下）

| 探针（证据分级） | 真实执行动作与对象 | 实测观测结果 | 裁决锁定意义与边界 |
|---|---|---|---|
| **Probe V3-1（真实模块）**<br>无浏览器审批 & 双会话（`probe-v3-1-headless-wake-and-approval.ts`） | 挂载真实 `@deepseek-ai/dsh-user-approval`（`ApprovalService`）+ `SessionStore` + 0 个交互答复器；分测 open turn 与 turn 外调用，并共创 `cfo-duty-m1` 与 `cfo-private-coaching` | **`zeroBrowserApprovalOutcome: 'unavailable'`**（`0 ms`），审计对 `[asked, decided=['unavailable']]` 落盘；turn 外调用确定抛 `/outside an open turn/`；两根会话共存互不干扰 | 实锤验证 0 浏览器下传统交互审批不可用（加上 `RT-V3-A` 揭示 `web-app` `api-remotes` 滞留 `pendingRemoteEvents` 死锁），锁定值班态必须 `{ prepend: true }` 拦截 + `defer_for_approval` 持久化待办 |
| **Probe V3-2（真实模块 + 空载进程）**<br>多端口 Cookie 隔离 & Mac 多进程（`probe-v3-2-mac-multiport-and-cookies.ts`） | 调用真实 [`browser-auth.ts`](../../../vendor/dsh/packages/host/authentication-token/src/browser-auth.ts) 为 `127.0.0.1:3101/3102/3103` 签发 Cookie 并用单 Header 混传验签，测试 18 Cookie 驱逐上限；在 Mac 并发拉起 1 `node:sqlite` Hub + 3 空载 Node 24 进程并 `SIGTERM` 收尾 | **3 个独立 `dsh-auth-*` Cookie**（合并 `997 B`）；**3 端口同浏览器同时放行 `[true, true, true]`**，跨端口错传 **`100%` 返 `401`**；18 Cookie 超限时精确驱逐最旧 2 个；Mac 4 基础进程全就绪 **`50 ms`**、基础总 RSS **`233 MB`**（`59+58+58+58`）、`SIGTERM` 零孤儿 | 铁证「单浏览器多标签页打开 `127.0.0.1:3101~3103` 零串号」成立；进程内存仅为空载底数（加载完整 `company-pack` 后内存待 M2 实测，且须关闭 `DSH_COMPANY_BROWSER`） |
| **Probe V3-3（独立行为模拟 · 非 DSH 运行时 E2E）**<br>无人读墙 & 两档 & 断路器 & 崩盘恢复（`probe-v3-3-unattended-wall-and-tiers.mjs`） | 独立 Node `v24.23.0`（`node:sqlite WAL`）模拟 0 浏览器状态机：读私密日记/培养/他案 vs 共享区、静态 DLP 拦泄漏、Tier 1 发送、20% 折扣红线挂起 Tier 2 并新机审批、写库前崩盘重跑两次、以及 `hopCount=1` 断路 | `journalBlocked: true`、`cultivationBlocked: true`、`otherMotionBlocked: true`、`sharedAllowed: true`、`staticDlpBlockedLeakAttempt: true`；**Tier 2 无阻塞挂起并在模拟新机晨报一次核批（`morningBriefCount: 1, parkedPendingCountBeforeApproval: 1`）**；**`hopCount=1` 即熔断**；两次崩溃重启严格落库 **`1` 条回复（`crashRecoveryIdempotentExactOneRow: true`）** | 验证两档状态机与幂等逻辑自洽；**不替代真实 `dsh --profile web` + `company-pack` 运行时全链路 E2E**（待 M1/M2 落地实测） |

---

## 3. v3.0 全部 60 条红队指控逐条裁决矩阵（`RT-V3-A-P0-1` ~ `RT-V3-E-P2-3`）

| 编号 | 级别 | 指控与真实源码证据摘要 | v3.0 应对与候选正本落点 |
|---|---|---|---|
| `RT-V3-A-P0-1` | P0 | `resolveAgent` 对已归档会话使 `ArchivedSessionGate` 返回 `blocked` 并从 `inbox.ts:108-112` 静默吞信 | 唤醒先验 `workspaceRegistry.archivedSessionIds`，命中即轮转新建 `duty` 会话（§2.1） |
| `RT-V3-A-P0-2` | P0 | `web-app` `api-remotes` 截走审批/提问交 `TypertGatewayService.startRemoteEvent`（`gateway/src/index.ts:666-673`）在 0 浏览器时不检 `hasLiveClient()` 永久死锁 | 注册 `{ prepend: true }` 短路守卫挂在 `api-remotes` 之前（§2.1 / §5.2） |
| `RT-V3-A-P0-3` | P0 | `request_signoff`（`signoff-tool.ts:66`）无超时且技能要求触发，0 浏览器调即永久卡死 | `dutyCollab` 禁用 `request_signoff` 并改用非阻塞落盘工具 `defer_for_approval`（§2.2） |
| `RT-V3-A-P0-4` | P0 | `ask_user_question` 默认卡 120s 或 `timeout: -1` 永久挂死（`timed.ts:197-209`） | `dutyCollab` 用 `tools.restrict` + `pre-execute` 禁 `ask_user_question`/`exit_plan_mode`（§2.1 / §3.1） |
| `RT-V3-A-P0-5` | P0 | 私人 `/cultivation` 写 `methods/` 经 `chokidar`（`skill-filesystem/src/index.ts:616-620`）实时踩踏运行中值班 turn 与 `.pending-revoke.json` | 增加 `/cultivation` 与活跃 `dutyCollab` turn 的按角色串行写屏障与队列（§2.1） |
| `RT-V3-A-P0-6` | P0 | 浏览器会话列表（`session-controller/src/list.ts:110-120`）暴露全量根会话，人类随时可 `steer`/`cancel` 抢占 `duty` | `dutyCollab` 在界面定为「自动值班只读观察流」，抢占须先显式暂停接管（§2.1） |
| `RT-V3-A-P1-1` | P1 | `createSession({ sessionId })`（`agent.ts:231-235`）对已开回合 ID 会铸造新 UUID 会话分裂上下文 | 严禁当 get-or-create，严格先 `resolveAgent` 仅 `not-found` 时 `create` + 串行锁（§2.1） |
| `RT-V3-A-P1-2` | P1 | `storageDomain` 同 `name` 二次 `open()` 抛 `already-open`（`storage-domain/src/index.ts:103-107`） | M0 修 `presented-domain` 关闭；端侧统一收口单句柄 `node-state.sqlite`（§3.4 / §5.1） |
| `RT-V3-A-P1-3` | P1 | `write`/`edit` 上的 `sandbox_permissions` / `justification` 升级参数与 `ctx.on('tools/pre-execute')` `{ kind: 'ask' }` 在 `tools.guard()` 前触发阻塞 | 值班 `pre-execute({ prepend: true })` 强检 `write`/`edit` 入参含 `sandbox_permissions`/`justification` 即拒，并禁 `exit_plan_mode`/`request_signoff`/`ask_user_question`（§2.1 / §3.1） |
| `RT-V3-A-P1-4` | P1 | 私聊与值班同工作区写 `drafts/cfo.md` & Host 直调 `node:fs` 竞争踩踏 | `privateCoaching` 禁写正式 `deliverables/<slug>/drafts/`；Host 写收口 `node-state.sqlite`（§2.1 / §5.1） |
| `RT-V3-A-P1-5` | P1 | `workspace-doors.ts:76-94` 将双 CFO 会话误判为重复开门警告 | `workspace-doors.ts` 排除 `dutyCollab` 后台会话或按用途分桶（§2.1） |
| `RT-V3-A-P2-1` | P2 | Host 从不驱逐空闲 `AgentHandle` 致长期内存增长 | 高管节点长期复用单条活跃 `dutyCollabSession` 并按需归档上限控量（§2.1） |
| `RT-V3-A-P2-2` | P2 | 第二外部进程写同 `$DSH_HOME` 引发 `lease.ts` 停写 | 强制每 `$DSH_HOME` 单 Host 进程唯一持锁拓扑（§1.2 / §4.1） |
| `RT-V3-A-P2-3` | P2 | `company-team-mode.ts:111-137` 在后台值班态自动启用 `agentTeams` | `dutyCollab` 默认保持 `agentTeams` 关闭，禁盲目自开团队（§3.1） |
| `RT-V3-A-P2-4` | P2 | 未来误对高管值班 preset 开 `tool-bash` 将触发 `danger-full-access` 死锁 | 静态门禁永久锁死无人可唤醒 preset 零 `tool-bash`（§5.2） |
| `RT-V3-B-P0-1` | P0 | `workspace-fence` 四漏洞：`~/` 0-Day（`R2`）、`paths.length===0` 使 `glob/grep` 省略 `path` 时 fail-open（`R1`）、未锚定放行（`R8`）与扩展工具旁路 | M0 全盘修 `~/`、`glob/grep` 禁无 `path`、未锚定 fail-closed、无人态禁浏览器工具与 `apply_patch`（§3.1 / §5.2） |
| `RT-V3-B-P0-2` | P0 | `allowedRoots` 放行全角色 `methods/` 与全节点 `attachments/`（`R3`）、同工作区私密区无子路径隔离（`R4`）与 `subagent/fork` 脱钩（`R7`） | Host 不可变 `UnattendedEnvelope` + 祖先链单调继承 + 两层精确白名单（`tools.restrict({ allow })` 缩减继承集为 `read/glob/grep/write/edit/skill`，`pre-execute` 放行基础集与 `dutyCollab` 自有 `company_mailbox`[信封锁]/`defer_for_approval`/草稿态 `company_publish`，禁 `subagent*`/`vp_*`/`team_task_*`/`todo_write`/`workspace_doors`/`present`/`apply_patch` 等）+ 封 `write/edit` `sandbox_permissions` 入参 + 极窄路径白名单（§3.1 / §5.1） |
| `RT-V3-B-P0-3` | P0 | `followup()` 若用 `source.kind = 'user'` 将在 `tools.guard()` 前触发 `/skill` 与 `@session:` 跨工作区预注入（`R6`） | 唤醒消息强制自定义 `source: { kind: 'company-unattended-wake', wakeId }` + 随机 nonce 隔离边界（§3.1） |
| `RT-V3-B-P0-4` | P0 | `visibility/toRole` 误广播、`MarkdownText` 远端 `<img>` 零点击外泄（`render.tsx:74-80,113-119,695-717` / `MarkdownDelegate.tsx:34-64` 无远端拦截点）、`tool-web` 与 `tool-schedule` 穿透 | Host 能力信封锁定路由/可见性（禁 `'company'`/附件）、出站/入站/本地 `dutyCollab` 落库摘要三层 mdast 剥图 + `dutyCollab` 观测流不直挂未净化 `AssistantMarkdown`（登记上游缺口）、无人态精确移除 `web_fetch`/`web_search` 与 4 个 `schedule_*` 工具（§3.1 / §3.2） |
| `RT-V3-B-P0-5` | P0 | `<available_skills>` 与 `skill()` 泄露私密做法 + `governance-export.ts:116` 自动镜像全员 `methods/`（实查 `skill-filesystem` 只扫一层、`excludedSkills` 禁传目录且 `tool-skill:245-258` 不挡目录注入） | M0 停写 `methods/` 镜像；物理拆双一级独立目录 **`methods/<role>/<slug>/SKILL.md`（通用值班可读）vs `methods-confidential/<role>/<slug>/SKILL.md`（不挂 `customSkillDirs`，仅 `privateCoaching` 条件注入）**（§3.1 / §5.2） |
| `RT-V3-B-P1-1` | P1 | 如何让不进上下文的高敏数字底线仍能在夜间起校验作用 | 宿主后置确定性 rubric 核验器仅回传脱敏 `[触发内部红线待拍板]` 标签并转 Tier 2，永不吐阈值原值（§3.1） |
| `RT-V3-B-P1-2` | P1 | 私有日记/敏感专名指纹纵深审计 | 出站命中本节点私密关键词指纹即自动降级挂起转人工，只回无内容占位通知（§3.1） |
| `RT-V3-B-P1-3` | P1 | 注入试探触发连续拒拦后未立即熔断 | 无人值班单回合内连续 `tools.guard()` `deny >= 2` 立即中止回合并隔离挂起（§2.2 / §3.1） |
| `RT-V3-C-P0-1` | P0 | 0 浏览器 `ctx.approval.request()` 返回 `'unavailable'`（与 `gateway` 滞留叠加）致 Tier 2 失效 | Tier 2 统一走非阻塞落盘工具 `defer_for_approval` + `parked_decisions`（§2.2 / §5.2） |
| `RT-V3-C-P0-2` | P0 | `pipeline.ts:314-328` 中 `ctx.on('tools/pre-execute')` 位于 `:314`（早于 `:319 serviceAsk` 与 `:328 checkGuards`），而 `prd-gate` 仅拦 `present` 且豁免无 `numbering:` 动议 | 扩展全谱系校验并统一提前至 `ctx.on('tools/pre-execute')`（`:314`）拦截；`policy-lines.json` 结构化硬判定无豁免（§2.2 / §5.2） |
| `RT-V3-C-P0-3` | P0 | 治理规则底座 `kb/{policy-lines.*,owners.md,company.md,rates.md,roster.md,review-protocol.md,process-docs.md}`、`.dsh-company/README.md` 与 `kb/<role>/CHARTER.md` 未全进 `HOST_OWNED_WRITE_FILES`（现行仅有 `bundle/startup/deliverables-index`） | 按全量 `seed.json`（17 项）补全 `HOST_OWNED_WRITE_FILES`、`.dsh-company/README.md` 与高管宪章模式（剔除已废弃的 `deliverables-presented.json`，区分 `v1` `org/motion-ledger` 写流与 `v2` 锁死）（§3.2 / §5.2） |
| `RT-V3-C-P0-4` | P0 | `no-progress-gate.ts:266-295` 遇 `turn/end` 与收件清零 + `send_message('steer')` + 定时工具引发 `O(N^2)` 夜间风暴 | 对齐 `budget.ts` Token 首要原则，建 Hub+Host 全局 DAG 因果链 `(chainRootId, depth<=2, fanout<=6, maxTokensCap)` + 星型收敛 + 跨轮不清零自主计数（§3.3） |
| `RT-V3-C-P0-5` | P0 | `agent.cancel(cause, { keepInbox: true })`（`manager.ts:248` / `agent.ts:189-198`）且不级联停子代理 + 离线重连发僵尸过时回复 | `motionEpoch` + Hub CAS（返 `MOTION_CANCELLED`）+ 级联清空 `{ keepInbox: false }`（§3.3） |
| `RT-V3-C-P0-6` | P0 | `ceo` 仅余 `0 B`、`vp-eng` 仅余 `9 B / 52 B` 击穿 `handbook-budget` | 自主/晨报规则 **0 字节进 persona/catalog**，全走 Host 结构化信封 + Client UI + 2 核心 + 1 值班协作工具（§2.3 / §5.2） |
| `RT-V3-C-P0-7` | P0 | `attention-source.ts:29` 只扫本机 20 会话、`/cultivation` 绑死本机 `session.header.cwd` / `workingDirectory` / `companyHome` / `cultivationRoot`，跨 Mac 晨报与纠偏全断链 | HQ 接 Hub `MorningBriefing` 零 Token 读模型 + `Retract & Supersede` + 预填纠偏下发目标节点 `/cultivation enact cfo`（位置参数）（§2.3） |
| `RT-V3-C-P1-1` | P1 | `handbook-budget.ts:208-214` 漏计 `908 B` 常驻 `GOVERNANCE_INVARIANTS_CONTEXT` 致 `vp-eng` 真实余量仅 `399 B` | M0 修正 `handbook-budget.ts` 纳入 `908 B` 统计，诚实显露余量红线（§5.2 / §5.3） |
| `RT-V3-C-P1-2` | P1 | `cordis-health.ts` 强卡工具 `timeoutMs`、禁 `sidebar.toggle.badge` 等 3 槽，新阻塞工具必挂门禁 | `defer_for_approval` 秒级落盘返回合规耗时；晨报挂入既有 HQ 视图，全避禁区槽位（§2.3 / §5.2） |
| `RT-V3-C-P1-3` | P1 | `cultivation` 与远端规则错答后缺少撤回澄清+一键生效+防误触撤销闭环 | 客户端 1-Click 同步发更正与远端 `/cultivation enact` 并保留 8 秒 `revokeLine`（§2.3） |
| `RT-V3-C-P1-4` | P1 | 夜间 `browser-use` / `tool-web` 外部副作用未与自主档位联动阻断 | 无人值守态按精确工具白名单（`tools.restrict({ allow })` + `pre-execute`）物理移除所有外部抓取与浏览器工具（§3.1 / §5.2） |
| `RT-V3-C-P2-1` | P2 | `budget.ts` 只做令牌不编假美元单价，须按真实 `tokenUsage` 实时熔断单次长上下文多轮消耗 | 因果链账本先按 `maxTokensCap`（源自 `tokenUsage` 投影）硬熔断，若部署自配本地单价表可加选配预算阈值并在晨报展示消耗归因（§2.3 / §3.3） |
| `RT-V3-C-P2-2` | P2 | 晨报硬塞 `live-matter-desk` 右栏会破坏高密度几何与滚动规则 | 晨报独立进入 HQ 面板 `MorningBriefingBoard`，不挤占动议右栏（§2.3） |
| `RT-V3-D-P0-1` | P0 | `e2e-runtime.ts` 多节点共享 `.credentials.yaml` 引发 `chokidar` 锁竞争与连坐 + `scrubbedParentEnv` 清 Key | `dev:team` 严禁共享 `.credentials.yaml`，仅按节点提取 API Key 进独立 `.env (0600)` / 进程 env（§1.2） |
| `RT-V3-D-P0-2` | P0 | 「× 掉 CFO 标签页测合盖自主唤醒」与原 v2 `autoWake=false` 及挂死审批冲突 | 本 v3 架构正面升级 Tier 1 自动唤醒 + Tier 2 `defer_for_approval` 解决；明示关标签 vs 合物理 Mac 盖差异（§1.2 / §2.2） |
| `RT-V3-D-P0-3` | P0 | Docker 禁绑 `0.0.0.0`、`browser-auth.ts` 忽略 `X-Forwarded-Proto` 且写死 `Path=/`、缺少固定 `logoutRealm` | M3 云端统一 per-role 独立子域名（保 `Path=/`）+ Caddy 补 `; Secure` + 网卡 IP 动态 `--host` + 固定 `logoutRealm`（§4.2） |
| `RT-V3-D-P0-4` | P0 | DSH `/api/remote.mux` WS 心跳极敏 4–6s 强断 & Sync Hub SSE 经反代被缓冲超时 | M3 反代模板关闭缓冲、`X-Accel-Buffering: no`、SSE `<30s` `: keepalive`、放宽 WS 反代超时（§4.2） |
| `RT-V3-D-P1-1` | P1 | `tools/dev/env.sh:109` 导出 `DSH_COMPANY_BROWSER=on` 且 preset 默认探测启用多套 Chromium | `pnpm dev:team` 默认强设 `DSH_COMPANY_BROWSER=off` 保护 Mac 内存与 CPU（§1.2） |
| `RT-V3-D-P1-2` | P1 | 包装器异常退出遗留孤儿占用端口与 `lease.ts` 120s 只读停写 | 进程组 PGID `SIGTERM→SIGKILL` 清理，启固定端口本地节点前清理模拟盘遗留 lock（§1.2） |
| `RT-V3-D-P1-3` | P1 | 禁止使用 `*.localhost`（`loopback-hostname.ts` 不认）与 `127.0.0.1` 17 端口/431 上限坑 | 固定使用 `127.0.0.1:3101~3103` 新标签页直开，避免乱开 `--port 0` 耗尽 17 端口限额（§1.2） |
| `RT-V3-D-P1-4` | P1 | `--reset` 清空节点盘后 `navigation.ts:510-513` 读旧 `localStorage.subagentAddress` 还原失败 | `--reset` 清理服务端盘同时提供重置页面校验或清理 `dsh.sessions.current`（§1.2） |
| `RT-V3-D-P1-5` | P1 | 多节点 4× 重复 `npm pack` 且 `@deepseek-ai/dsh-hmr` 不热更 Host 核心 | 先共享构建/打 1 次包再并发拉起，配 `--restart=<role>` 热启单一节点 Host（§1.2） |
| `RT-V3-D-P1-6` | P1 | `docs/contracts/runtime.md` `RUNTIME_SLOTS` 封闭八槽门禁（无 `workspaces/`）阻拦未登记新目录 | 仿真盘直接落入已登记槽位 `runtime/e2e/team-sim/`（守住封闭八槽，确保 `runtime-layout.spec.ts` 全绿）（§1.1） |
| `RT-V3-D-P2-1` | P2 | 日志分散在 `runtime/web-logs/` 与各 `$DSH_HOME/logs/` | `dev:team` 聚合彩色前缀日志与单节点独立日志文件查看（§1.2） |
| `RT-V3-D-P2-2` | P2 | `remote-connection`（QR + 无淘汰 `dsh-remote-*` Cookie）127.0.0.1 不可端到端全测 | 在 `§4.1/M3` 正式登记并在 M3 云端域名专项验收扫码配对与 Cookie 生命周期（§4.2 / §5.3） |
| `RT-V3-D-P2-3` | P2 | `deepseek-account` OAuth 拒反代域名（`protocol.ts:314-324`） | 明确云端容器走 `DEEPSEEK_API_KEY` 环境变量（§4.1 / §4.2） |
| `RT-V3-D-P2-4` | P2 | 非 loopback 访问下 `directory-picker-auto` 与 `isLoopback` UI 切换 | 正式写入 `§4.1` 允许差异对齐 `dev-product-parity.md`（§4.1） |
| `RT-V3-E-P0-1` | P0 | `DeviceHub.rows` 仅驻内存（`device-hub/src/index.ts:169`），容器重启后失窃 Mac 不可见但旧 Cookie 仍有效 30 天 | 丢 Mac 踢除改走运维轮换容器 `$DSH_HOME/.credentials.yaml` 双签名私钥 + 重启容器，彻底作废旧 Cookie 与历史 `?token=`（§4.2 / §5.2） |
| `RT-V3-E-P0-2` | P0 | `agent-loop` `step/start` 清空 `claim.pending` 致半崩溃丢自主任务，`no-progress-gate` 重启归零引爆崩溃循环 | `node-state.sqlite` 建独立 `wake_ledger`（确定性 `reply_tx_id` + 先核 `outbox_dedup` 再重跑 + `attempts>=3` 进 `dead_letter`）（§3.4） |
| `RT-V3-E-P0-3` | P0 | 允许无人值守自动发信若无隔离围栏与两档硬截断将违背 D2 重开 `RT4-04`/`RT3-06` | 引入 **D6** 显式演进替代 `X-09`：全套 `RT-V3-A..C` 硬墙 + 能力信封 + DAG 熔断兜底；M0/M1 按顺序先打稳地基再于 M2 上线（§5.3 / §6 / §7） |
| `RT-V3-E-P1-1` | P1 | 云端容器快速重启遇 PID 复用误撞 `lease.ts` 120s 停写窗口 | M3 容器 entrypoint 启动 DSH 前清理本专属卷内遗留 `company-pack.lock`（§4.2） |
| `RT-V3-E-P1-2` | P1 | 未设稳定 `logoutRealm` 时换端口致吊销存储目录哈希偏移 | M3 生产 `cordis` 配置钉死固定 `logoutRealm`（§4.2） |
| `RT-V3-E-P1-3` | P1 | 端侧状态分散多套 JSON/domain 文件增加半崩溃裂脑风险 | 合并收口进单一 `<DSH_HOME>/company/node-state.sqlite`（`WAL + synchronous=FULL`）（§3.4 / §5.1） |
| `RT-V3-E-P1-4` | P1 | 无痕浏览器/禁 IndexedDB 下 `deviceHub.requestLogout` 报 `device-required` | 文档与运维 SOP 明确以 `.credentials.yaml` 私钥轮换作为主踢除手段（§4.2） |
| `RT-V3-E-P2-1` | P2 | 为“晨报”再造一套独立后台定时/LLM 持久化引擎属重复造轮子 | 默认使用零 Token 实时聚合 `MorningBriefingBoard`，M3 如有定时简报再复用 Active 态 `dsh-schedule`（§2.3） |
| `RT-V3-E-P2-2` | P2 | 重型自研多进程管理脚本触发 `dev-product-parity` 违规 | 收敛为 `<150` 行调用 `tools/dev/company.ts` 的 `pnpm dev:team` 薄启动器并归入 M2（§1.1 / §5.3） |
| `RT-V3-E-P2-3` | P2 | `presented-domain` 与新 SQLite 句柄须保证 HMR 卸载等待关闭 | `ctx.effect` 清理等待 `await close()`（§5.2 / §5.3 M0） |

---

## 4. 前序基线：v2.0 五路红队（42 项）与三轮内审 `PASS` 承继摘要

> 本方案完整保留 v2.0 格物确立的所有底层安全、数据模型与并发不变量，详情对照 [候选架构 §5、§6、§8.2](2026-12-16-dsh-030-unified-node-architecture.md) 与 `runtime/tmp/stress-probes/probe-summary.json`（gitignored 临时区，关键数值已全文摘录）：
- **v2.0 五路红队（`24 P0 + 15 P1 + 1 P1/P2 + 2 P2 = 42`）**：用 `Probe 1A`（无 Hook 裸仓接受伪造 `Dsh-Role: cfo` 提交 `e27ced5c`、毒头锁死、`index.lock`、`ahead` 卡死、CRLF 哈希失真）实证淘汰 Git 共享仓（`X-07`）；用 `Probe 1B`（`node:sqlite` Hub 5/5 首轮 `200 OK`、`5 ms` SSE、`[200, 409]` CAS、`403`/`409 stale-seat-epoch`、`cmoVisible: 0`、PNG 字节一致）实证切换至 `Sync Hub`；用 `Probe 2` 验证 `~/` 0-Day 实锤与 `TypertRemoteService` 零改 `vendor/dsh` 通路；用 `Probe 3/4` 实测 `31/32 node:fs`、`240/1,712` `.dsh-company` 耦合、`ceo 0B / vp-eng 9B / 52B` 预算边界及双 Home 并发 `38` 文件零串台。
- **v2.0 三轮内审闭合（Round-1 `REJECT` → Round-2 `REJECT` → Round-3 `PASS`）**：全部 6 项闭环要求（禁 `web-fetch-http` + 覆写 `web.config.fetchProvider: 'deepseek-fetch-api'`、停 `browser-use` / Egress Proxy、`outbox/` 与 `unsent/` 迁入 `<DSH_HOME>/company/`、`previewManifestSha256` + `lstat` + `callId`、`companyNode` 替代无法违律拦截 `/api` 的 `workspaceFiles.list`、`walGeneration` 触发 `resync-required`、`asset_refs` 联合主键防 Hash Oracle、`motion-revoke` 必达）均已在 v3.0 `§5` 全盘继承、零回退。

---

## 5. v3.0 内部黑盒盲审基线记录（供外部独立架构师复核对照）

> **基线状态**：**`内部自洽基线 PASS（供外部复核）；非最终定案，待外部独立评审合议后由用户拍板`**。前三轮由内部只读黑盒 **Blind Final Architecture Auditor V3** 逐文件对照 `vendor/dsh` `3c8592f5417`、`packages/company-pack/`、探针底账及三份材料完成一致性检查；下步将叠加第二位外部独立评审意见并合议收敛。

| 审计轮次 | 审査结论 | 暴露并已根除的阻断 / 精度问题 | 复审闭合情况 |
|---|---|---|---|
| **Round 1**<br>Blind Auditor V3 | **`REJECT`**（3 阻断 + 4 源码清单项） | ① 纠正 `methods/<role>/{public,confidential}/` + `excludedSkills` 与 `skill-filesystem` 单层扫描/`tool-skill` 目录限制冲突；② 补齐 `MarkdownText` 在本地 `dutyCollab` 观测流与摘要视图的边界并登记上游缺口；③ 将 `runtime/workspaces/team-sim/` 迁入已登记 `RUNTIME_SLOTS` 槽位 `runtime/e2e/team-sim/`；④ 修正 `HOST_OWNED_WRITE_FILES`（剔除 `deliverables-presented.json`、补 `kb/<role>/CHARTER.md` 等）、精确列出 `tools.restrict` 白名单（无通配符）、对齐 `budget.ts` Token 首要原则、修正 `agent.cancel(cause, { keepInbox: false })` 与 `seed.json` 17 项计数 | **全部修平**<br>并增补《DSH 0.3.0 原生 4.5 项 + 80% 存量资产留用 / 4 关节迁移》对照 |
| **Round 2**<br>Blind Auditor V3-R2 | **`REJECT`**（3 精细源码阻断 + 2 精度项） | ① 清除 `verdict.md:70` 残留的 `session.cwd`，统一为 `session.header.cwd` / `workingDirectory`；② 修正 `/cultivation enact cfo` 位置参数写法（区分 `--role=`）；③ 明晰 `sandbox_permissions`/`justification` 为 `write`/`edit` 入参并于 `pre-execute` 检查拦截，修正 `vendor/dsh/packages/core/tools/src/index.ts` 与 `gateway/src/index.ts:666-673` 路径、删已退役 `spawn_teammate` 与 `team_task_*` 通配符并补齐 `todo_write`/`list_agents`/`wait_agent`/`interrupt_agent`/`workspace_doors`；④ 校正 `storage-sqlite` 可选挂载表述并补齐 `seed.json` `.dsh-company/README.md` / `kb/AGENTS.md`（17/17） | **全部修平**<br>并清零非阻塞措辞残留 |
| **Round 3**<br>Blind Auditor V3-R3 | **`内部自洽基线 PASS`** | 0 未解内审 P0 / 0 新引 P0；全部 60 条 v3.0 指控 + 42 条 v2.0 基线 = 102 项逐条闭环；三份候选材料（`dsh-030` / `verdict.md` / `explainer.html`）对齐；`vendor/dsh` 严守零字节只读 | **进入外部复核前自审**（见 §6） |

---

## 6. 提交外部复核前的自审一致性修订（2026-12-17）

在交付给第二位外部独立评审之前，结合真实仓库扫描对 5 份研究文档做了一致性自检与诚实披露修平：

1. **生命周期回归「推敲打磨中（`调研中`）」并补齐冷启动上下文**：移除过早定案的锁死表述，在 [题名页](README.md) 与 [候选架构 §0.1 / §7.1](2026-12-16-dsh-030-unified-node-architecture.md) 显式交代起点资产、演化脉络、`6` 条核心诉求、`C1–C6` 硬约束与待挑战的 `R1–R6` 真问题。
2. **显性标出 `layoutVersion: 2` 路径映射张力（`方案 2A` vs `方案 2B`）**：实查 `presets/`（`28` 文件 / `143` 处）与 `content/`（`26` 文件 / `113` 处）直接写了 `.dsh-company/kb/...` 与 `.dsh-company/deliverables/...`，且 `ceo` 余 `0 B`；诚实拆出 `2A`（物理 `private/shared`）vs `2B`（原位路径 + 宿主路径归属清单）供外部评审裁决 `R2` / `D1`。
3. **修齐两处细节口径**：① 明确 `dutyCollab` 白名单为「继承裁剪集（`read/glob/grep/write/edit/skill`）+ `dutyCollab` 自有受控协作工具（`company_mailbox`[信封锁]、`defer_for_approval`、草稿态 `company_publish`）」；② 将 §5.2 的工具计数由误写「2 个（A+B+C）」更正为「`2` 核心协作工具 + `1` 值班专用 `defer_for_approval`（共 `3` 个）」。
4. **明确四级证据边界（防止模拟外推成全量实跑）**：在各文档与正本 `§8.3` 显式区分「源码事实」「真实模块本地探针（`Probe 1A–4`、`Probe V3-1`、`Probe V3-2`）」「独立模拟脚本（`Probe V3-3` 非完整 DSH 运行时 E2E）」与「尚未实跑的 M3 云端 / 完整 3 节点真机项」。
