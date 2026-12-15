---
topic: 远端多运行空间下 DSH 多智能体文件协作的并发写冲突：原生能力边界、历史裁决复核、路线比较与分阶段上线路径
intent: 以 vendor/dsh（pin 9c2670d3）源码与 README、本仓现行合同与 rejected 裁决、官方一手外部文档为证据，回答「DSH 原生是否足以让不同运行空间的 agent 借文件系统安全协作」，并给出缺口、路线矩阵、推荐架构与分阶段验收条件
---

# 远端多运行空间的文件协作：并发写冲突怎么防、怎么解

> **读法**：本材料是证据与比较，**不是决定、不是实施授权**。全篇四类陈述逐处标注——
> **【事实】**= 一手来源可核（文件路径 + 行号 / 章节 / URL）；**【推论】**= 由事实推出、可能错；
> **【建议】**= 本轮研究给出的倾向，待用户拍板；**【未验证】**= 本轮没有实测或没有一手来源支撑。
> 证据基线（历史）：`vendor/dsh` @ `9c2670d3bce5275e0d1610272958121af87787bb`（旧钉版 `dsh-v0.2.2-rc.5`），全程只读、零改动
> （研究前后 `git -C vendor/dsh status --porcelain` 均为空）。
> **委托来源**：本研究题由**用户本轮口头委托**发起（无 issue 卡）；题名页「消费者」按章程写 `—`，委托关系记在本段。
> **实测边界**：本轮**未实跑**任何跨进程 / 跨主机写入实验。文中出现的「实测」字样一律转引本仓已归档的既有实测记录，并标明出处；
> 凡本轮没有一手证据的判断一律标 **【未验证】**。

> **2026-12-14 复核与定性更新（必读）**：请先阅读 [2026-12-14 基线对齐与 DSH 0.3.0 定性上下文](2026-12-14-baseline-realignment-and-dsh-030-decision.md)。
> 以下保留 2026-12-13 首稿原文不篡改历史快照，但需注意三处关键订正与最终定性：① 相对 `0.13.1`（`HEAD 844f141a`），`compliance-guards.ts` 已落地 `final.md`/草稿实时写闸门，全部 11 preset 已零 `tool-bash`，`workspace-fence`/`session-company-root` 已收紧（修正下文 §1.8、§5C、§6.1(3)、§7 S1(b)、§8 X16 的「缺少实时 writer gate」陈述）；② 路线 G（`fs-ssh`）实战改造成本经复核显著高于原文估计（`web-app` 不支持 watch + 宿主层大量直调 `node:fs`）；③ 本研究题已于 2026-12-14 由用户拍板**定性为暂不在 `dsh-v0.2.2-rc.5` 上实施远端协作，待上游 DSH 0.3.0 正式版落地后再重启评估**。

---

## 1. 执行摘要

1. **【事实】DSH 原生的文件并发保护由三部分组成，每部分的作用域都止于单机**：
   - `fs-observation-policy` 的「先读后写 + 版本守卫」——观察状态是**进程内 `WeakMap`**，owner 由事件 actor 的 `agent.session` 推导，dispose 清空、**不持久化**（`vendor/dsh/packages/fs/fs-observation-policy/src/index.ts:28`、`:36-41`、`:57-59`；README `:84`、`:128`）；
   - `fs-local` 的 per-target 排队锁——**仅进程内**（`packages/fs/fs-local/src/index.ts:110`、`:124-145`；README `:139`）；
   - 受保护创建 `createIfAbsent` 的硬链接 no-replace 发布——**同机同内核命名空间内跨进程原子**（`packages/fs/fs-local/src/fsio.ts:651-655`；README `:89`、`:139`）。**跨主机是否同样原子属【未验证】**（见 §2.6、§11）。
2. **【事实】DSH 里真正"跨进程"的互斥只有两种，且都不是为共享工作盘设计的**：
   - 会话日志写租约（`session.lock` 上的内核 `flock` / Windows 命名信号量）——**只保护一个 session 日志文件**，上游自述 advisory `flock` 在部分网络文件系统（NFSv3）不可靠（`.agents/notes/implemented/feature/2026-08-31-cross-process-session-write-lease.md:13`、`:29`；`packages/session/session-persistence-jsonl/README.md:168`）；
   - `dsh-atomic-write` 的 `withFileLock`（`<file>.lock` + PID 探活接管）——上游明文 **"One host and one PID namespace"**，多主机共享网络文件系统或容器共享卷时可能把活持有者看成已退出并同时写（`packages/util/atomic-write/README.md:127`）。
3. **【事实】本仓 company-pack writer lease 自述"不跨机器"**（`packages/company-pack/src/host/run-bundle/lease.ts:8-9`），且锁文件在 `<DSH_HOME>/company-pack.lock`（`:17`、`:43-44`）——**每 home 一把**；远端多运行空间各有各的 home，等于互不互斥。
4. **【事实】Agent Teams 任务板是可靠的 CAS（`expectedRevision`），但明确"一个进程"**：`packages/team/agent-team/README.md:196`（"One process … no worktree, remote member, merge, or filesystem lock"）、`:197`（writeScopes 仅告警）；上游裁决 `.agents/notes/implemented/feature/2026-08-05-agent-teams.md:65`（"Treat task ownership or write scopes as locks. Rejected … False mutual exclusion is more dangerous than an explicit warning"）。本仓实测两个根会话的任务板互不可见（`docs/contracts/multi-human.md:19`）。
5. **【事实】DSH 有一层真正的非 owner 身份与远程 RBAC，但它不是文件 writer identity**：`PrincipalMap` 可合并扩展、内置只有 `owner`（`packages/typert/protocol/README.md:61`）；`remote-access` 按 principal kind 注册 policy、把 role 绑到资源（`packages/api/remote-access/README.md:12`、`:31`、`:38`）；liveshare 声明了 `share-viewer` principal（`packages/experimental/liveshare/src/host/viewer-principal.ts:16-35`）。**这些只决定"谁能调哪个 Remote 方法 / 收哪个事件"，不决定"谁能写哪个文件"**——`fs/*` 事件门里没有 principal 概念（`packages/fs/fs/src/index.ts:67-93`）。
6. **【事实】本轮在当前 pin 的搜索范围内未发现**：对象存储 `ctx.fs` 后端、跨主机文件锁服务、跨主机事件流 / 协作服务（搜索范围见 §2.6）。`ctx.fs` 的一等后端是 `fs-local` / `fs-sandbox` / `fs-ssh`（`docs/capability-seams.md:747`）。
7. **【推论】结论：DSH 原生不足以让"不同运行空间的 agent 借文件系统安全协作"在远端成立。** 它能保证的是：① 单个写者不会盲覆写自己没读过的文件（策略启用时）；② 同机并发**创建**同一路径时一胜一拒；③ 单进程内同文件并发写"一胜一 stale"。它**不提供**：跨进程 / 跨主机的覆盖写互斥、跨运行空间的写者登记与校验、跨运行空间的变更通知、跨运行空间的文件写权限。
8. **【建议】首选路线 = F（单一写者 ownership + 每次创建唯一不可变事件文件 / 分片）叠加 B（每 agent 独立 workspace + 合并者），以 DSH `createIfAbsent` 作为认领的**候选**机制（**仅限共享文件系统介质**；对象存储介质须走外部适配器的条件 `PUT`，见 §6.1）；先评估路线 G（`fs-ssh` 远端执行世界）能否把问题降维。**
   **【推论】必须说清的边界**：F×B **不是**"按构造消除冲突"——它只在**所有参与者都守 ownership / 路径隔离 / 合并纪律**时**降低冲突概率**；DSH 不提供任何互斥保证；**本仓现有审计不能充当 `final.md` 的 writer 闸门**（`checks/audit/authorship-audit.ts:240-282` 只对 `drafts/**` 判档、`final.md` 只做版号交叉核对；`checks/lib/deliverables-audit.ts:468-532` 只看 present 事件；`checks/audit/deliverables-check.ts:238-253` 的 claim 只登记为 warning），且审计是**事后检出**、**不能恢复被覆盖的内容**。
9. **【建议】本地模拟 → 远端多 workspace 的最小新增组件**（详见 §6.1–§6.2）：① 跨运行空间的 owner 登记与 epoch 校验（**协议校验，不是存储层 fencing**）；② 合并者与**合并者写闸门**（现有审计不能替代）；③ 跨运行空间审计与事件可见性；④（可后置）跨运行空间通知。**【推论】** S1 无需新的**底层**并发原语，但必须新增 claim schema、owner/epoch 校验与合并者写闸门。
10. **【建议】不建议**：E（数据库事实源，重写数据模型）；把任务 owner / `writeScopes` 当文件锁（上游明确否决）；**无 fencing、外部可绕过、仅 `SET NX EX`/TTL 的硬锁**。**【推论】** 带 fencing token 且由存储层拒绝旧 token 的方案**不在本轮否决范围内**——本轮**未评估**其可行性（【未验证】）。

---

## 2. DSH 原生能力证据表

### 2.1 写原语、策略与后端（`ctx.fs`）

| # | 能力 | 状态 | 作用域 | 证据 |
|---|---|---|---|---|
| F1 | `FsWriteIntent` = `createIfAbsent` \| `replaceIfVersion`；省略意图 = 无条件原子覆盖（不是第三种语义） | 已实现（契约） | 随调用 | `packages/fs/fs/src/types.ts:117-125` |
| F2 | `fs/*` 事件门只有四个事件：`fs/write-intent`、`fs/edit-intent`、`fs/delete-intent`（waterfall，单槽先到先得）与 `fs/observed`（emit）；**载荷里没有 principal / 用户概念**，actor 是不透明对象 | 已实现 | 进程内事件 | `packages/fs/fs/src/index.ts:58-94` |
| F3 | `fs-observation-policy`：未见/确认缺失 ⇒ `createIfAbsent`；已见 ⇒ `replaceIfVersion`；edit/delete 未见 ⇒ `FS_NOT_OBSERVED`，缺失 ⇒ `FS_NOT_FOUND`，已见 ⇒ 版本守卫 | 已实现（插件） | **进程内、per-session 对象** | `packages/fs/fs-observation-policy/src/index.ts:65-97`、`:115-140` |
| F4 | 观察状态 = `WeakMap<owner, Map<targetKey, FsObservation>>`；owner 由 actor 的 `agent.session` 推导；dispose 清空；**恢复会话必须重读** | 已实现 | 进程内内存，**不持久化** | `…/fs-observation-policy/src/index.ts:28`、`:36-41`、`:57-59`；README `:12`、`:84`、`:128` |
| F5 | 策略是可选事件插件，**不注册服务**；「策略不放在基类上」：沙箱或远程后端**不继承**任何面向模型的观察策略 | 已实现（设计边界） | — | `packages/fs/fs/README.md:55`；`fs-observation-policy/src/index.ts:1-8`、`:109-114` |
| F6 | 随发行版组合**默认禁用**（`dsh-base` 行 `disabled: true`）；本仓 `company-pack` 显式启用 | 已实现 | 部署配置 | `packages/bundle/base/cordis.patch.yml:292-294`；`packages/company-pack/cordis.patch.yml:99-112` |
| F7 | `fs-local` per-target FIFO 锁：串行化 read→guard→write 窗口；`moveFile` 按字典序锁两端 | 已实现 | **仅进程内** | `packages/fs/fs-local/src/index.ts:110`、`:124-145`、`:310-316`；README `:53`、`:77`、`:139` |
| F8 | `fs-local` 五个变更方法：`writeText:216`、`editText:250`、`patchText:286`、`deleteFile:299`、`moveFile:310`；`watch:75`（Chokidar，OS 事件，无轮询） | 已实现 | 进程内 | `packages/fs/fs-local/src/index.ts`（行号如左）；README `:59` |
| F9 | `patchText` 在与版本检查**同一把锁**内应用 hunk；`deleteFile` 只删普通文件；`moveFile` 锁两端、可选打补丁、先发布目标再删源，源删除失败返回 `sourceDeleted: false` | 已实现 | 进程内 | `packages/fs/fs/README.md:36`；`packages/fs/fs-local/src/index.ts:286-346` |
| F10 | 版本令牌 = `dev:ino:size:mtimeNs:ctimeNs` | 已实现 | 依赖文件系统元数据 | `packages/fs/fs-local/src/fsio.ts:74-77` |
| F11 | 版本令牌可被存储层击败：不能为重写更新其中任一事实的存储层仍可绕过 stale 守卫 | 已知限制 | — | `packages/fs/fs-local/README.md:135` |
| F12 | 受保护创建 = 同目录私有 staging + fsync + **硬链接 no-replace 发布**；并发创建者被保留，本写被拒 `FS_NOT_OBSERVED` | 已实现，**同机跨进程原子** | 单机内核命名空间 | `packages/fs/fs-local/src/fsio.ts:599-604`、`:651-655`；README `:89`、`:139` |
| F13 | 受保护创建**需要硬链接支持**；不支持的文件系统/挂载无法服务 `createIfAbsent`，报 `FS_IO_ERROR` | 已知限制 | — | `packages/fs/fs-local/README.md:140` |
| F14 | 覆盖写（`replaceIfVersion`）跨进程**不闭合**：守卫检查与发布之间无跨进程原子性；另一进程的替换写者只在版本守卫观察到元数据变化时才被拦，**从不被串行化** | 已知限制（+ 本仓实测） | — | `packages/fs/fs-local/README.md:139`；`docs/guides/multi-human-runbook.md:84-89` |
| F15 | 目标身份 = `realpath`：经符号链接到达同一文件的两条路径**共享一个身份**，写落在链接目标上并保留链接 | 已实现 | 路径解析 | `packages/fs/fs-local/README.md:75`、`:36` |
| F16 | `fs-sandbox` = `SandboxedFileSystem extends LocalFileSystem`，只加模式围栏（`read-only` / `workspace-write` / `danger-full-access`），逐个覆写五个变更方法 | 已实现 | per-session 策略 | `packages/fs/fs-sandbox/src/index.ts:55`、`:65`、`:80`、`:101`、`:115`、`:126`、`:136`；README `:12`、`:30`、`:48` |
| F17 | `fs-sandbox` 是**策略围栏不是内核边界**：残余 resolve→syscall TOCTOU 被接受，对抗性宿主进程不在威胁模型内 | 已知限制 | — | `packages/fs/fs-sandbox/README.md:66`、`:81`、`:125` |
| F18 | `fs-ssh`：`SshFileSystem` 把五个变更方法都变成对远端 helper 的请求（如 `fs.write` / `fs.edit` / `fs.patch` / `fs.delete` / `fs.move`），**"helper-owned atomic mutations"**；helper 侧复用远端 `fs-local` / `fs-sandbox` | 已实现 | **写发生在远端 helper 进程**，不是 Host 进程 | `packages/ssh/fs-ssh/src/index.ts:1`、`:78-114`、`:116-123`；README `:12`、`:32`、`:42` |
| F19 | `fs-ssh` 远端 helper 的 per-target 锁在**远端 helper 的 `fs-local` 实例内**；**每个 Host / 每条 `SshConnection` 通常各起一个 helper**，因此多 Host 写同一远端盘时各 helper 的进程内锁**不共享**；"多 Host 共享同一个 helper 进程"**不属于当前 `fs-ssh` 合同**（本轮未在其 README / 裁决中发现该承诺） | 【推论】+【未验证】 | — | 由 F7 + F18 推出；`packages/ssh/fs-ssh/README.md:28`（连接身份与默认 workspace 属 `dsh-ssh`）；本轮未实测多 Host 拓扑 |
| F20 | `fs-ssh` **不支持 watch**；传输丢失后变更可能已提交、不自动重试；初始组合范围是 POSIX headless / 自定义 profile | 已实现 + 已知限制 | — | `packages/ssh/fs-ssh/README.md:70`、`:32`；`.agents/notes/implemented/architecture/2026-09-11-posix-ssh-runtime.md:53` |

### 2.2 跨进程 / 跨主机互斥

| # | 能力 | 状态 | 作用域 | 证据 |
|---|---|---|---|---|
| L1 | Session 写租约：`session.lock` 上非阻塞 `flock(2)`（POSIX）/ 命名内核信号量（Windows），持有到写句柄关闭；进程死亡内核释放；**无 TTL** | 已实现 | **跨进程、单机**；只保护一个 session 日志 | `.agents/notes/implemented/feature/2026-08-31-cross-process-session-write-lease.md:13`；`packages/session/session-persistence-jsonl/README.md:168` |
| L2 | 同一裁决否决 **TTL 记录式续租 / claim-by-rename 家族**（残余有界双写窗口）与 `proper-lockfile`（2021 年后无发布） | 明确否决 | — | 同上 `:17`、`:19` |
| L3 | advisory `flock` 在部分网络文件系统（NFSv3）不可靠，root 退化为仅进程内互斥；POSIX 上删除活会话的锁文件即放弃互斥（设计如此） | 已知限制（上游自述） | — | 同上 `:29`；`session-persistence-jsonl/README.md:168` |
| L4 | `dsh-atomic-write.withFileLock`：`<file>.lock` 独占创建 + PID 记录 + 探活接管；**"One host and one PID namespace"**——多主机共享网络文件系统或容器共享卷可把活持有者看成已退出并同时写 | 已实现 + 明确边界 | **单机跨进程** | `packages/util/atomic-write/README.md:57`、`:63`、`:85`、`:127` |
| L5 | 孤儿锁需人工恢复（记录空/不全/PID 复用）；库版 `writeFileAtomic` 不 fsync（原子但不持久） | 已知限制 | — | `packages/util/atomic-write/README.md:124`、`:126` |
| L6 | 本仓 company-pack writer lease：`<DSH_HOME>/company-pack.lock`，`wx` 创建 + 30s 心跳 + PID 存活 / mtime 过期接管；自述"不提供事务、不跨机器、不防同进程内两个 fiber 的并发" | 已实现（本仓） | **单 home、单机** | `packages/company-pack/src/host/run-bundle/lease.ts:2-10`、`:17`、`:36-44`、`:147-260` |
| L7 | `storage-sqlite`：**跨进程协调明确 out of scope**；竞争连接持写锁时立即拒绝、不等待 | 已实现 + 明确边界 | 进程内写链 | `packages/storage/storage-sqlite/README.md:131` |

### 2.3 多智能体协调与进程边界

| # | 能力 | 状态 | 作用域 | 证据 |
|---|---|---|---|---|
| T1 | Agent Teams 任务板：完整快照 + 单调 revision + `expectedRevision` CAS；过期报 `TEAM_TASK_STALE_REVISION` | 已实现 | **一个进程的一棵 subagent 树** | `packages/team/agent-team/README.md:75`、`:87`、`:134`；`packages/team/tool-agent-team/README.md:61` |
| T2 | Team **不**创建隔离工作目录、不跨进程协调、不自动释放 owner | 明确边界 | — | `packages/team/agent-team/README.md:38`、`:196`、`:202` |
| T3 | `writeScopes` 只产生重叠告警，**不阻塞认领、不授权写入**；把任务 owner / writeScopes 当文件锁 = 上游明确否决 | 明确否决 | — | `packages/team/agent-team/README.md:197`；`.agents/notes/implemented/feature/2026-08-05-agent-teams.md:41`、`:65`、`:87` |
| T4 | Team 成员共享同一 checkout，共享文件系统写立即可见；Bash / 格式化器 / 生成器 / 外部写者绕过版本守卫 | 明确边界 | — | `…/2026-08-05-agent-teams.md:11`、`:47` |
| T5 | 消息 `send_message` 只在一棵 subagent 树内寻址；跨 Team / 跨进程 / 跨 home 无寻址路径 | 已实现 + 边界 | 进程内 | `packages/team/agent-team/README.md:200`；`docs/guides/multi-human-runbook.md:120`（③ 跨家协作只剩共享盘） |
| T6 | subagent backends：`spawn` / `fork` 进程内；`acp` / `codex` / `claude-code` / `dsh-sdk` 进程外（各自独立 runtime / session / tools） | 已实现 | **子代理是否同进程取决于 provider** | `packages/subagent/README.md:27-33`；`packages/subagent/subagent-spawn-in-process/README.md:12`；`packages/subagent/subagent-acp/README.md:12` |
| T7 | `workflow`：**工具入口属于一个 Host**；脚本由 PTC 引擎在**新的 Node 进程**里跑（与 `run_code` 共享进程围栏）；脚本里的 `agent()` 走配置的**宿主侧 subagent provider**（默认 `spawn`），因此子代理是否同进程仍取决于 provider | 已实现 | 入口单 Host；脚本跨进程；子代理看 provider | `packages/workflow/tool-workflow/README.md:12`、`:38`、`:66`；`packages/workflow/workflow-ptc/README.md:12` 与其 Config 表（`provider: spawn`） |
| T8 | 显式 worktree 创建（实验包）：从钉住的本地 commit 建命名分支 + checkout，不 fetch、不拷未提交文件；不自动为 subagent 隔离 | 实验性 | 单仓库 | `.agents/notes/implemented/feature/2026-09-13-explicit-worktree-creation.md:13`、`:15`、`:29` |
| T9 | 本仓实测：两个根会话（两扇门）的任务板互不可见，跨门 CAS 仲裁不可用 | 事实（本仓实测） | — | `docs/contracts/multi-human.md:19` |

### 2.4 远端 / 身份 / 权限 / 会话持久

| # | 能力 | 状态 | 作用域 | 证据 |
|---|---|---|---|---|
| R1 | Web 鉴权：每进程随机 launch token，`GET /` 换签名 cookie；无方法级 loopback 分层；打印的 URL 携带进程凭据 | 已实现 | **单进程** | `packages/client/connection/README.md:41`；`docs/user/guide/public-deployments.md`（"The printed URL carries a process credential"） |
| R2 | `PrincipalMap` 可合并扩展，每个驱动方声明一个唯一字面量 `kind` 且**不含凭据**；内置条目只有 `owner: { kind: 'owner' }`；持久输出上用 `principalOf()` 记录非 owner 调用方 | 已实现 | 进程内 Host 代码固定，wire 字段不可设 | `packages/typert/protocol/README.md:61` |
| R3 | `remote-access`：按 principal kind 注册 policy，role = 某资源种类上的 action 集合，binding 把 role 绑到具体资源；policy 状态**在内存**；owner 永不检查 | 已实现 | 单 Host 进程内 | `packages/api/remote-access/README.md:12`、`:27`、`:31`、`:38` |
| R4 | liveshare 声明 `share-viewer` principal（`shareId` + Relay 断言的 `providerId/tenantId/subjectId` 三元组 + 可选显示名），并据此注册 `share-viewer` policy | 实验性 | 单 Owner Host | `packages/experimental/liveshare/src/host/viewer-principal.ts:16-35`、`:46-57`；`packages/experimental/liveshare/README.md:110`、`:114` |
| R5 | `remote-access` 自述边界：附件存储是整体权限（建议"separate Host instances with separate `DSH_HOME`"）；非 owner 页面会拿到 owner 的绝对路径；快照/列表过滤不带调用参数 | 已实现 + 已知限制 | — | `packages/api/remote-access/README.md:42`、`:83-90` |
| R6 | DeepSeek account：浏览器登录 + 本地凭据存储 + `account` Remote 命名空间；**只支持 loopback / 本地 SSH 转发**，非 loopback 反向代理不支持；token 无过期/刷新流程。凭据落在 `dsh-credentials-local`：**默认路径是每 home 的 `<harness home>/.credentials.yaml`，但 `path` / `dshHome` 可配置**（可指向共享位置） | 已实现 | **模型提供方账号凭据**（不是 writer identity） | `packages/account/deepseek-account/README.md:35-37`、`:105`；`packages/credentials/credentials-local/README.md:39-45`；`.agents/notes/implemented/architecture/2026-09-14-deepseek-account-login.md` |
| R7 | 身份 = 每 harness home 一个匿名 UUID；**不能跨 home 关联、不识别用户** | 已实现 + 明确边界 | home 级 | `packages/identity/anonymous-user-id/README.md:12`、`:28`、`:122` |
| R8 | liveshare 自述："use one active Owner Host per home. This is not a multi-host authorization service"；`run_code` 不受 share 围栏约束；服务端 OAuth/数据库/路由不在包内 | 实验性 + 明确边界 | 单 Owner Host | `packages/experimental/liveshare/README.md:12`、`:93`、`:168` |
| R9 | 会话持久：JSONL per-session 目录、append-only、不可变历史代、只读准备不发布后继；`root` 可为 project-local / shared / temporary / centralized | 已实现 | 文件系统上的 root | `packages/session/session-persistence-jsonl/README.md:12`、`:32`、`:57-77`、`:87` |
| R10 | 「多租户」在 DSH 里只以**否定句**出现：容器级后端"会提供硬多租户边界"，但"nothing is decided"；PTC 文件围栏**不构成多租户隔离** | 明确缺失（上游口径） | — | `packages/ptc-runtime/ptc-runtime/README.md:148`；`packages/ptc-runtime/ptc-runtime/README.md:148`（历史 ptc-runtime-python 包在 0.3.0 已移除） |
| R11 | **R2–R6 都不是文件 writer identity**：`fs/*` 事件门载荷里没有 principal（F2），`fs-observation-policy` 的 owner 是不透明 session 对象（F4），`fs-sandbox` 只按路径与模式围栏（F16） | 【推论】 | — | 由 F2 / F4 / F16 / R2–R6 推出 |

### 2.5 进程内事件与观察面（跨主机行为均【未验证】）

| # | 能力 | 状态 | 作用域 | 证据 |
|---|---|---|---|---|
| E1 | `ctx.fs.watch(target, changed, signal)`：报告单文件或目录直接子项的失效；不支持的 provider 直接 reject、不轮询 | 已实现（契约） | 随 provider | `packages/fs/fs/src/index.ts:117-122`；`packages/fs/fs/README.md:38` |
| E2 | `fs-local` 的 watch 用 Chokidar + OS 事件（无轮询、无递归）；文件 watch 覆盖原地写、原子替换、删除、同路径重建 | 已实现 | 本机 OS 事件 | `packages/fs/fs-local/src/index.ts:12`、`:75-95`；README `:59` |
| E3 | `workspace-files.changes`：Host 侧流，起 `fs.watch` 后发 `ready`，再发 `change`；本地 provider 用 Chokidar；匹配 `fs/observed` 也会失效目标；**不支持的后端（含 SSH）报 `watch-unsupported`** | 已实现 | **单 Host 进程** | `packages/api/workspace-files/README.md:68`、`:37`、`:156` |
| E4 | `workspace-files` 读面：`lstat` 拒绝缺失与错误种类，文件读**拒绝末段符号链接**；`list` 反而**跟随**目录符号链接（须解析到 workspace 内） | 已实现 | — | `packages/api/workspace-files/README.md:55` |
| E5 | `storage-domain`：每次写在后端确认持久后按序发 `domain/changed`；**进程内事件**，第二个 Host 进程或重连 GUI 在"cross-process revision pattern"落地前看不到变化 | 已实现 + 明确边界 | 进程内 | `packages/storage/storage-domain/README.md:12`、`:73`、`:129`、`:146` |
| E6 | `workspace-changes`（changed-files 卡）：turn 级 git 快照 + 文件工具前后整文件副本；摘要与比较**只在本 Host 进程、会话存活期间** | 已实现 | 进程内 + 会话内 | `packages/deliverables/workspace-changes/README.md:12`、`:44`、`:88` |
| E7 | **上述观察面跨主机 / 跨运行空间是否可见、延迟多少、是否漏事件** | **【未验证】** | — | 本轮未实测；E3/E5/E6 的自述边界只覆盖"单进程" |

### 2.6 本轮搜索范围与「未发现」清单

**搜索范围（`vendor/dsh` @ `9c2670d3`）**：`packages/**`、`docs/**`、`.agents/notes/**` 下的 `*.ts` / `*.md` / `*.yml` / `*.json`（排除 `node_modules`），用 ripgrep 关键词检索。

**跨 Host 检索目标的收窄口径**：本轮只检索**文件协作 / 文件授权 / 文件事件服务**三类目标（即"多 Host 借文件系统交换信息"所需的协作、授权与事件能力）；**不检索**通用跨 Host 能力。

| 检索目标 | 关键词 | 本轮结果 |
|---|---|---|
| 对象存储 / S3 型**文件**后端 | `s3`、`object storage`、`minio` | **未发现**作为 `ctx.fs` 后端或存储后端；命中仅为无关文件（locales、测试夹具、图标资源） |
| 分布式**文件**锁 | `distributed lock`、`redlock`、`etcd`、`zookeeper` | **未发现**任何命中 |
| `ctx.fs` 后端实现 | `class .*FileSystem extends FileSystem` | 仅 `fs-local`（`src/index.ts`）、`fs-ssh`（`src/index.ts`）、`fs-sandbox`（继承 `LocalFileSystem`）与测试夹具；与 `docs/capability-seams.md:747` 一致 |
| 跨主机**文件协作 / 文件授权 / 文件事件**服务 | `multi-host`、`multi-tenant`、`cross-host` + 上述三类目标 | **未发现**提供这三类能力的命中；命中的均为**否定或边界句**（R8、R10） |
| （无关命中，已排除） | `shared service`、`native service`、`another host` | CUA 侧有**与文件协作无关**的正向跨 Host native-service 命中：`packages/computer-use/cua-macos/native/README.md:26`（Host 以 `--ensure-shared` 经 LaunchServices 启动后台服务，`:54` 用 owner-only Unix socket + 版本锁选举一个进程）、`packages/computer-use/cua/README.md:78`（权限存储用文件锁，并明文"Files on different machines or PID namespaces must not share this lock"）。**它们是桌面操作 / 权限面，不是文件协作、文件授权或文件事件服务**，不计入上表结论 |

**口径**：以上写作「本轮在当前 pin 的上述搜索范围内未发现」，**不等于**「DSH 一定不存在」——第三方插件生态本轮未扫描（§11.3）。

---

## 3. 历史裁决在「远端独立运行空间」前提下是否仍成立

### 3.1 `notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md`

| 否决理由（原前提） | 远端前提下 | 证据与理由 |
|---|---|---|
| ① 「大部分锁语义已由 DSH 原生覆盖……`fs-local` 提供进程内 per-target 排队锁，而现行 runbook 为**单 `dsh web` 进程多浏览器门**，同进程并发已被罩住」 | **失效** | 前提就是"单进程"。远端多运行空间 = 多进程 / 多 home / 可能多主机；`fs-local` 锁自述仅进程内（F7），覆盖写跨进程不闭合（F14，本仓 E2 实测 20/20 双双成功，`docs/guides/multi-human-runbook.md:84-85`） |
| ② 「Redis 锁属上游两连否的 TTL 租约家族且无法消除外部绕过……虚假互斥比显式告警更危险」 | **需收窄后仍成立** | 上游否决的是**TTL 记录式续租 / claim-by-rename 家族**（L2）与**把 advisory ownership 当硬锁**（T3）。**【推论】** 因此本轮只否决：**无 fencing、外部可绕过、仅 `SET NX EX`/TTL 的硬锁**。带 fencing token、且由存储层拒绝旧 token 的方案**不在否决范围内**，本轮**未评估**（【未验证】）。Redis 官方文档自身要求 fencing token 并声明 TTL 不用单调时钟（来源 [E4]） |
| ③ 「Redis Streams 把唯一事实源劈成两半……与不搞 client/server 的边界冲突」 | **前提变化，结论待用户重判** | 「不搞 client/server」是**用户为本地模拟定的边界**（`docs/contracts/multi-human.md:8`）。远端多运行空间本身引入服务边界；这条不再是"显然成立"，而是"要不要为此改边界"——待拍板 Q1 |
| ④ 「生态扫描未见成熟 Redis 型 DSH 文件协作锁插件」 | **未复核** | 本轮未做第三方生态扫描（§11.3）；DSH 侧未发现跨主机协作服务（§2.6） |
| 备选 R1(a)：跨进程维护脚本用 `dsh-atomic-write` | **部分成立** | 单机跨进程仍可用；跨主机 / 容器共享卷会双写（L4） |
| **重启条件 1**：「产品升级为『多机多 home 实时协同写入』且 git/共享盘 + 上游 seam 均无法承载」 | **本轮尚未满足** | 本轮只论证"原生不提供互斥"（§1.7），**未论证**"git/共享盘 + 上游 seam 均无法承载"；F/B 路线正是"共享介质 + 纪律 + 合并者"的变体 |

**【推论】路线 D（中心化协作服务）本身不自动触碰本裁决**——只有当它**采用 Redis 型 TTL 锁**作为硬锁时，才落入理由②；采用对象存储条件写、数据库事务或带 fencing 的方案时，与本裁决的关系需要**另行评估**（本轮未做）。

### 3.2 `notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md`

| 否决理由（原前提） | 远端前提下 | 证据与理由 |
|---|---|---|
| ① 「与 DSH 单操作者底座冲突：没有『物理人/用户账号』这一层——identity 仅是每 harness home 的匿名 UUID，浏览器鉴权是单进程 launch token + 签名 cookie」 | **部分过时 / 需收窄** | 「identity 仅匿名 UUID」仍成立（R7）；「没有账号」需收窄——DSH 已有 **DeepSeek account**（浏览器登录 + 本地凭据 + `account` Remote 命名空间，R6）、**`PrincipalMap` 可扩展非 owner principal**（R2）、**liveshare `share-viewer` principal**（R4）、**remote-access 的 role/binding RBAC**（R3）。**【推论】** 但这些**都不是文件 writer identity**（R11）：它们管 Remote 方法与事件，不管 `ctx.fs` 写权限。原裁决的结论（在 pack 内自造"人"与权限隔离）仍成立，理由①的事实描述需收窄 |
| ② 「违背用户明确划定的『不复杂化』与可迁移边界：本地即可零额外基建模拟多人，日后只需搬共享工作目录」 | **前提变化** | 「只需搬共享目录」在远端多运行空间下**只覆盖数据**，不覆盖写者登记、epoch 校验与跨运行空间通知（§6.2）。是否仍坚持该边界属用户决定（Q1） |
| ③ 「按人隐藏内容与公司协同卖点相悖」 | **仍成立** | 与部署形态无关 |
| ④ 「原生根会话门已覆盖核心路由需求」 | **失效** | 该结论依赖单 `dsh web` 服务（`docs/guides/multi-human-runbook.md:14`）；多运行空间下审批/问询路由键仍是会话，跨运行空间无路由（本仓实测：成员拉不到人、跨门任务板互不可见，`docs/contracts/multi-human.md:18-20`） |
| **重启条件 1**：「产品形态明确从『单机/共享盘可信协作』升级为『多租户/不可信操作者硬安全隔离』的独立阶段」 | **未满足（除非用户宣布）** | 本题是"远端多 workspace"，尚不等于"多租户硬隔离"；§7 把它列为 S3 |
| **重启条件 2**：「`vendor/dsh` 上游原生开放多用户身份模型、可配置的委派会话 `approvalPolicy` 或按授权面路由 answerer 的官方扩展点」 | **本轮不能绝对判定未满足** | 上游**已**有可扩展 principal 与按 principal kind 的 RBAC（R2–R4），但**未发现**文件写权限面或 answerer 路由面的对应扩展点（§2.6 搜索范围）。「是否算满足条件②」取决于用户对"多用户身份模型"的界定——**待拍板 Q6** |
| **重启条件 3**：「获得用户明确立项并接受引入独立认证与服务端部署复杂度」 | **未满足** | — |

**【推论】S3（多租户）不得写成"自建即满足条件②"**：即使自建身份与授权面，也需要**用户显式推翻或重写** `notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md` 的裁决（按 `notes/rejected/AGENTS.md` 的复活核销闭环处理），本材料不构成该裁决的复活。

### 3.3 现行合同与 runbook 的前提

- **【事实】** `docs/contracts/multi-human.md:12-13`：DSH 是单操作者设计；客户端身份 = 每进程 launch token + 签名 cookie；审批与问询的路由键是 `agent`（会话）——远端下仍字面成立，但"每进程一个 token"意味着**每个运行空间都是自己的 owner**。
- **【事实】** `multi-human.md:56-64`：门不是身份/权限边界；"谁该签"是政策级不是安全级；"真要多租户/安全隔离 ⇒ 另立条目并提上游 seam"——本材料即该条目的前置研究。
- **【事实】** `docs/guides/multi-human-runbook.md:76`：「『一个文件同一时刻一个写者』是本仓的流程政策，不是文件系统的保证」；`:90`「产物分工缩小了冲突面，但没有消除跨人并发」；`:75`「三态判据盯着『成品有没有 present 背书』，但盯不住『是谁写的』」。
- **【事实】** `runbook.md:111-125` 迁移清单：搬的是文件 + pack + docs/notes；**每台机器自己的 `$DSH_HOME`**；同盘在两家各落一个日志 bucket ⇒ 审计要每家跑一遍；**Agent Teams 消息跨 home 无寻址路径，跨家协作只剩共享盘**。
- **【推论】** 该迁移清单在远端多运行空间下仍**必要**但**不再充分**：它假设"共享盘 + 口头/文件纪律"，而远端同时出现①多 home 并发写同一盘、②没有共享进程因而无 in-process 锁、③通知只能靠文件轮询。

---

## 4. 冲突模型（**非穷尽**：只列本轮能识别并有证据锚点的类）

**【事实】** `ctx.fs` 的变更面有五个方法（`writeText` / `editText` / `patchText` / `deleteFile` / `moveFile`，F8），其中只有 `writeText` 接受 `FsWriteIntent`（F1）；`editText` / `patchText` / `deleteFile` 接受可选 `{ version }`；`moveFile` 接受 `expectedSource` / `expectedDestination`（F9、`packages/fs/fs-local/src/index.ts:310-346`）。**【推论】** 因此"写原语只有三种"的说法不准确：守卫形态随方法而异，且**省略守卫即无条件变更**（F1、F9）。

| 类 | 场景 | 原生结局 | 远端是否闭合 | 证据 |
|---|---|---|---|---|
| C1 | 双方都**创建**同一新路径（`write` + `createIfAbsent`） | 同机跨进程一胜一拒（`FS_NOT_OBSERVED`） | **同机闭合**；**跨主机【未验证】**（硬链接支持是必要非充分，见 §11.2） | `fs-local/src/fsio.ts:651-655`；README `:89`、`:139`、`:140` |
| C2 | 双方都**覆盖**同一已存在文件且都先读 | 各自版本守卫只对自己进程内观察负责；跨进程检查与发布之间无原子性 ⇒ 可能双双成功、**后写者静默胜出** | **不闭合** | `fs-local/README.md:139`；`runbook.md:82-85`（E1/E2 实测） |
| C3 | 一方**盲写**（未读）已存在文件 | 策略启用时被拒（`FS_NOT_OBSERVED`），模型被拒后重读重写 | 单进程内闭合；跨进程取决于对方是否也走策略 | `fs-observation-policy/README.md:44`、`:48`；策略默认禁用（F6） |
| C4 | **外部/混合写者**：Bash、格式化器、生成器、另一台机器的编辑器、同步器、非 DSH 服务 | 完全绕过 `fs/*` 事件门与版本守卫 | **不闭合** | `2026-08-05-agent-teams.md:11`、`:47`；`agent-team/README.md:197` |
| C5 | **会话恢复 / 进程重启**后继续写 | 观察状态不持久化，必须重读；未重读者写已存在文件落回 `createIfAbsent` 被拒 | 闭合但**有运维陷阱**（模型以为"我读过"） | `fs-observation-policy/README.md:12`、`:84`、`:128` |
| C6 | **版本令牌被存储层"骗过"**（网络文件系统不更新 dev/ino/size/mtime/ctime 之一） | stale 守卫失效 | **不闭合** | `fs-local/README.md:135` |
| C7 | **edit / patch 并发**（同文件两个 `editText` / `patchText`） | 进程内 per-target 锁串行化，过期者 `FS_STALE_VERSION` / `FS_PATCH_MISMATCH`；跨进程同 C2 | 进程内闭合；跨进程不闭合 | `fs-local/src/index.ts:250-297`；`fs/README.md:36`；README `:55`、`:57` |
| C8 | **delete vs write**：一方 `deleteFile`、另一方覆盖写或创建 | `deleteFile` 需要 present 观察（策略下）；跨进程下删除与写入之间无互斥，删除后另一方 `createIfAbsent` 可能"成功重建" | **不闭合** | `fs-observation-policy/src/index.ts:82-97`；`fs-local/src/index.ts:299-308` |
| C9 | **move 两端**：一方 `moveFile`（锁源+目标），另一方写目标或源 | 进程内按字典序锁两端；跨进程下目标发布与源删除之间可被插入（源删除失败返回 `sourceDeleted: false`） | 进程内闭合；跨进程不闭合 | `fs-local/src/index.ts:310-346`；`fs/README.md:36` |
| C10 | **alias / symlink**：两条路径经符号链接指向同一文件；或目录符号链接被换 | `fs-local` 用 `realpath` 统一身份（F15）；`workspace-files` 文件读拒绝末段 symlink、目录 list 反而跟随（E4）；`fs-sandbox` 自述残余 TOCTOU 被接受（F17） | **不闭合**（TOCTOU 窗口被上游显式接受） | `fs-local/README.md:75`；`workspace-files/README.md:55`；`fs-sandbox/README.md:81`、`:125` |
| C11 | **claim 重建 / 删除竞态**：认领文件被删除后同名重建，或两个运行空间同时"释放再抢" | `createIfAbsent` 只保证"创建时不存在"；删除后重建是**新对象**，旧 owner 的延迟写可能落到新对象上 | **不闭合**（需要 epoch / fencing，DSH 无此机制——**【建议】**见 §6.2） | 由 F1 / F12 推出；DSH 侧未发现 fencing/epoch 机制（§2.6） |
| C12 | **旧 owner 延迟写**：owner 被改派 / 掉线后，其在途写或恢复后的写 | DSH 无写者身份、无 epoch；`fs-observation-policy` 只看本会话观察，不看"谁有权写" | **不闭合** | R11；F2 / F4 |

**【推论】** C2、C4、C6、C8–C12 是远端形态的真缺口；C1（同机）、C3（单进程内）、C5 可靠纪律与配置闭合。**【推论】** 因此"避免冲突"在远端不能靠"更强的写原语"（本轮未发现更强的），只能靠**减少同时写同一路径的写者数**（ownership / 分片）与**把冲突推给显式合并者**——但这**降低冲突面，不构成互斥保证**（§1.8）。

---

## 5. 路线比较矩阵

每条路线按 **机制 / 冲突语义 / DSH 原生复用度 / 远端部署复杂度 / 故障模式 / 扩展性 / 安全权限 / 迁移成本 / 适用阶段** 写，并逐句标 **【事实】/【推论】/【建议】/【未验证】**。

### A. 共享文件系统 + DSH 原生乐观并发

- **机制【事实】**：所有运行空间挂同一共享盘（网络文件系统 / 分布式 FS），照旧用 `fs-observation-policy` + `createIfAbsent` + 版本守卫（F1–F14）。
- **冲突语义【推论】**：C1 同机闭合、跨主机【未验证】；C2 / C4 / C6 / C8–C12 不闭合（§4）。跨主机版本令牌可靠性取决于存储层（F11）。
- **原生复用度【事实】**：**高**——策略、五个变更方法、sandbox、changed-files、watch 全现成（F3–F18、E1–E6）。
- **远端部署复杂度【推论】**：低（一个共享盘），但**正确性依赖存储层语义**：硬链接支持（F13，必要非充分）、元数据更新（F11）、flock 在网络文件系统上的行为（L3；外部 [E1] 限定见下）。
- **故障模式【推论】**：静默丢更新（后写者胜）；网络分区时"看起来写成功"；stale 守卫被存储层击败。
- **扩展性【推论】**：中（写同一文件的人越多越糟）。
- **安全权限【事实+推论】**：低——所有运行空间对同一盘有同等写权限；DSH 的 principal / RBAC 不作用于文件写（R11）。
- **迁移成本【推论】**：最低。
- **适用阶段【建议】**：本地模拟 → 单机多进程（**仅作过渡**）；**不作为远端目标形态**。

### B. 每 agent 独立 workspace + 消息/任务板 + 合并者

- **机制【事实+建议】**：每个 agent 只写自己的目录（`drafts/<角色>.md`、`kb/<角色>/journal/` 已是这个形状，`runbook.md:73`）；跨 agent 交换靠只读读取对方产物 + **合并者**把多份产物并成 `final.md`。**【建议】** 跨运行空间的任务认领用 `createIfAbsent` 落一个机器可查的占位（`runbook.md:99-102`）。
- **冲突语义【推论】**：**降低**冲突面（不同路径 ⇒ C2/C7/C8/C9 的同路径前提不成立），**不构成互斥保证**：外部写者（C4）、alias/symlink（C10）、claim 重建（C11）、旧 owner 延迟写（C12）仍然可能破坏隔离；审计是**事后检出**，**不能恢复被覆盖内容**。
- **原生复用度【事实】**：**高**——`createIfAbsent`（F12）、`fs-sandbox` workspace-write 围栏（F16，非内核边界）、`workspace-changes`（E6）、Team 任务板（**仅单进程**，T1/T2）。
- **远端部署复杂度【推论】**：低（共享盘或各自盘 + 约定路径）；**跨运行空间通知**仍需轮询或外部通知（E3/E5/E6 都只覆盖单进程）。
- **故障模式【推论】**：合并者成为单点；合并者读到半成品（需"出稿回执"纪律，`runbook.md:96`）；跨盘时合并者要能访问所有盘。
- **扩展性【推论】**：中（合并者吞吐是瓶颈；可按动议分片多个合并者）。
- **安全权限【事实】**：中——目录级隔离是**约定**不是安全边界（F17）。
- **迁移成本【推论】**：低——与现行纪律同形。
- **适用阶段【建议】**：本地模拟 → 单机多进程 → **远端多 workspace（推荐）**。

### C. Git / 分支 / PR 式内容协作

- **机制【事实】**：每个 agent 在独立分支 / worktree 写，合并走 PR / merge。DSH 侧有**实验性**显式 worktree 创建（T8）；上游明确**不自动**为 subagent 建 worktree（`2026-08-05-agent-teams.md:67`）。
- **冲突语义【事实+推论】**：冲突从"写时"移到"合并时"，由 Git 三方合并裁决；非文本 / 二进制产物无合并语义。
- **原生复用度【事实】**：**中**——worktree 是实验包；Git 需 `subprocess` + 沙箱写授权（`explicit-worktree-creation.md:17`）；公司角色 preset 多数**无 Shell / 无 Git**（`packages/company-pack/cordis.patch.yml:99` 注释）。
- **远端部署复杂度【推论】**：中——需要共享 Git 远端 + 凭据；跨主机 push 需网络与认证。
- **故障模式【事实+推论】**：合并冲突需人 / 合并者裁决；大文件与二进制不适合；worktree 管理（清理、忽略文件、同一分支不能在两个 worktree 同时 checkout）成为运维面（外部 [E5]；上游否决自动 worktree 的理由 `2026-08-05-agent-teams.md:67`）。
- **扩展性【推论】**：高（分支并行）。
- **安全权限【推论】**：中——Git 远端自带身份与评审，但 DSH 侧无对应模型。
- **迁移成本【推论】**：**高**（角色工具面要加 Shell / Git；产物形状要从"单盘草稿"改成"分支"）。
- **适用阶段【建议】**：**代码类产物**的远端协作可选增强；对本仓"稿件 / 账本"类产物不划算，**不作主线**。

### D. 中心化协作服务（锁 / 事务 / 事件 / 对象存储）

- **机制【建议】**：引入一个所有运行空间都访问的服务：分布式锁、事件流、对象存储（带条件写）或数据库。
- **冲突语义【事实+未验证】**：取决于服务。对象存储可提供与 `replaceIfVersion` **形状相似但语义不同**的条件写（外部 [E2]：条件写可防同名 key 覆盖、可按 ETag 条件更新、条件删除）——**它与 DSH `createIfAbsent` 不是同一个机制**：后者是**本机内核命名空间内的硬链接 no-replace**（F12），前者是**服务端的条件判定**，二者的失败码、可见性、缓存与分区行为都不同（跨主机行为【未验证】）。分布式锁：官方文档要求 fencing token 并声明时钟风险（外部 [E4]）。
- **原生复用度【事实】**：**低**——本轮未发现对象存储后端、跨主机事件流或协作服务（§2.6）；`ctx.fs` 一等后端只有 `fs-local` / `fs-sandbox` / `fs-ssh`（`docs/capability-seams.md:747`）。接入需自写后端插件或外部工具。
- **远端部署复杂度【推论】**：**高**（常驻服务、认证、可用性、备份）。
- **故障模式【推论】**：服务不可用 = 全部停写；**无 fencing 的锁服务会给出"虚假互斥"**（上游与本仓都判为比显式告警更危险，T3、`notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md:16`）；带 fencing 且存储层拒绝旧 token 的方案不在本轮否决范围，但**未评估**（【未验证】）。
- **扩展性【推论】**：高。
- **安全权限【推论】**：高（可做真身份与授权）——但需自建或引外部，且**不等于**满足 `notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md` 的重启条件（§3.2）。
- **迁移成本【推论】**：高。
- **与 rejected 的关系【推论】**：**路线 D 本身不自动触碰两条 rejected**——只有当它**采用 Redis 型 TTL 硬锁**（→ §3.1 理由②）或**自造账号 / 权限层**（→ §3.2）时才触碰；采用对象存储条件写、数据库事务或带 fencing 的方案需**另行评估**。
- **适用阶段【建议】**：**多租户**（S3）才值得；**第一阶段不做**。

### E. 数据库 / 文档状态作为事实源，文件仅导出

- **机制【事实+建议】**：状态进数据库（DSH 侧有 `storage-sqlite`，但**跨进程协调 out of scope**，L7；或外部 client/server DB），文件只是导出快照。
- **冲突语义【推论】**：由数据库事务裁决，文件系统上的冲突消失。
- **原生复用度【事实】**：**低-中**——`ctx.storage` / `ctx.storageDomain` 存在但明确不支持跨进程并发写与跨进程变更可见（L7、E5）；本仓数据模型已把"权威"分到 workspace 文件 / home 记录（`docs/contracts/data-model.md:13-34`），改成 DB 事实源等于**重写数据模型合同**。
- **远端部署复杂度【事实+推论】**：高（client/server DB）。SQLite 官方明确建议"多台计算机经网络同时直接访问同一数据库"时用 client/server，并指出网络文件系统上的文件锁在许多实现里有 bug、可能导致损坏（外部 [E3]）。
- **故障模式【推论】**：DSH 模型 / 人机接口大量依赖"可读可改的盘上文件"（手册、章程、journal、deliverables）；DB 化后人类可读性 / 可 diff 性下降；迁移与备份面变复杂。
- **扩展性【推论】**：高。
- **安全权限【推论】**：高（DB 侧）。
- **迁移成本【推论】**：**最高**（数据模型、审计、present 闸门、deliverables-check 全部要改）。
- **适用阶段【建议】**：**不建议**（除非未来做多租户且愿意重写数据模型）。

### F. 单一写者 ownership + 每次创建唯一不可变事件文件 / 分片

- **机制【建议】**：每个路径在任一时刻**只有一个合法 owner**（owner identity + epoch 写在产物头部 / 登记文件）；跨 agent 交换只用**每次创建唯一、不可变的事件文件**（例如 `events/<slug>/<epoch>-<owner>-<uuid>.md`）或分片文件——**不是**多个写者往同一个共享文件 append（共享文件 append 在跨主机下仍受 C2/C4/C6 影响）；跨运行空间的"认领"在**共享文件系统介质**上用 `createIfAbsent` 抢注、在**对象存储介质**上用外部适配器的条件 `PUT`（§6.1 第 1 项）；越权写由**新增的合并者写闸门**（owner/epoch 校验）识别——**现有审计不能充当该闸门**，且审计只是部分检出、不能恢复被覆盖内容（§6.1 第 3 项、§6.2）。
- **冲突语义【推论】**：**降低**冲突面（不依赖版本令牌，故 C6 无关）；C1 用于认领（同机闭合、跨主机【未验证】）；C4 / C10 / C11 / C12 仍需协议层处理（§6.2）；**不构成互斥保证**。
- **原生复用度【事实】**：**高**——`createIfAbsent`（F12）、署名 / 版号纪律与 `authorship-audit`（`runbook.md:104-109`）、writer lease（**仅 per-home 单机**，L6）、Team 任务板（单进程内，T1）。
- **远端部署复杂度【推论】**：低（纯约定 + 一个共享可原子创建的介质）。
- **故障模式【事实+推论】**：owner 崩溃后路径冻结（无自动释放；Team 也不自动释放 owner，`agent-team/README.md:202`）⇒ 需要**显式改派**；事件文件数量增长（DSH 会话日志同样"无删除 API"，`session-persistence-jsonl/README.md:167`）；旧 owner 延迟写需要 epoch 校验（DSH 无此机制，【建议】自建）。
- **扩展性【推论】**：中-高（分片可水平扩展；合并者是瓶颈）。
- **安全权限【事实】**：低-中（ownership 是政策级，不是安全级，`multi-human.md:60-61`）。
- **迁移成本【推论】**：**最低**——现行纪律已是它的子集（`runbook.md:73`、`:94-102`）。
- **适用阶段【建议】**：**全阶段**。

### G. 补充路线：DSH `fs-ssh` 远端执行世界（"本地 Harness + 远端盘"）

- **机制【事实】**：Host 留在本地，`ctx.fs` / subprocess / sandbox 走 SSH helper 指向远端文件系统；**写由远端 helper 执行**（F18），helper 侧复用远端 `fs-local` / `fs-sandbox`（`fs-ssh/README.md:42`）。
- **价值【推论】**：若"多个运行空间"其实是"**一个 Host** 访问远端盘"，则 `fs-observation-policy`（进程内观察）与 helper 内的 per-target 锁仍然有效——写路径上只有一个 helper 进程时，冲突面接近本地单进程。**【未验证】**：多 Host 各起 helper 连同一远端盘时，锁不共享（F19）。
- **限制【事实】**：不支持 watch（F20）；传输丢失后变更结果未知、不重试（F20）；初始组合范围是 POSIX headless / 自定义 profile，Web 工作区消费者需自行集成（`2026-09-11-posix-ssh-runtime.md:53`）；持久远端重连是 deferred（`:65`）；把完整 Harness 搬到远端是另一个部署模型（`:47`）。
- **适用阶段【建议】**：先评估"是否真的需要多个独立运行空间"——若不需要，G 是成本最低的答案。

### 矩阵速览（评级为【推论】/【建议】，非实测）

| 路线 | 原生复用 | 远端复杂度 | 冲突处理 | 扩展性 | 迁移成本 | 建议阶段 |
|---|---|---|---|---|---|---|
| A 共享盘 + 原生乐观并发 | 高 | 低 | C1 同机 ✓ / 其余 ✗ | 中 | 最低 | 仅过渡 |
| B 独立 workspace + 合并者 | 高 | 低 | 降低冲突面（非保证） | 中 | 低 | **推荐（远端）** |
| C Git/分支/PR | 中 | 中 | 合并时裁决 | 高 | 高 | 代码类产物可选 |
| D 中心化服务 | 低 | 高 | 取决于服务 | 高 | 高 | 多租户期 |
| E DB 事实源 | 低-中 | 高 | 事务裁决 | 高 | 最高 | 不建议 |
| F 单写者 + 唯一事件文件/分片 | 高 | 低 | 降低冲突面（非保证） | 中-高 | 最低 | **推荐（全程）** |
| G fs-ssh 远端执行世界 | 高 | 低-中 | 单 helper 时接近本地 | 中 | 低 | 先评估是否需要多运行空间 |

---

## 6. 推荐架构（【建议】，未实施）

### 6.1 首选 = F × B 组合，必要时以 G 降维

**【建议】**

1. **写者登记（跨运行空间）——按介质分两条，必须分别验收**：
   - **1a 共享文件系统介质**：候选机制是 DSH `createIfAbsent`（F12，本机 no-replace），登记位置例如 `.dsh-company/claims/<slug>/<role>.claim`。**【未验证】** 跨主机是否同样原子；**不**依赖版本令牌、**不**依赖 flock、**不**依赖 per-home lease。
   - **1b 对象存储介质**：**必须**走**外部适配器**的条件 `PUT`（例如 `If-None-Match: *` 防同名覆盖，见外部 [E2]），**不是** DSH `createIfAbsent`——DSH 本轮未发现对象存储 `ctx.fs` 后端（§2.6），`createIfAbsent` 是本机硬链接 no-replace（P8），与**服务端**条件判定不是同一机制。
   - **两条各自的验收项**（缺一不可，见 §7 S2）：**错误返回码**、**可见性**（何时对另一运行空间可见）、**缓存 / 分区下的行为**、**改派语义**（改派后旧 claim 的写如何被拒）。
2. **产物分片**：每个 agent 只写自己的 `drafts/<角色>.md` 与 `kb/<角色>/journal/`（现行形状，`runbook.md:73`）；`final.md` 只由合并者写。
3. **合并者 + 合并者写闸门（新增组件）**：唯一读全部草稿、唯一写 `final.md` 的运行空间；**合并者写闸门必须是新增的 owner/epoch 校验**——**现有审计不能充当该闸门**：
   - **【事实】** `checks/audit/authorship-audit.ts:240-262` 只遍历 `drafts/**` 做署名判档；`:264-284` 对 `final.md` **只做版号交叉核对**（引用版号 vs 稿面当前版号），**不判断谁写了 `final.md`**；
   - **【事实】** `checks/lib/deliverables-audit.ts:468-532` 的判据**只看 present 事件**（Lead 是否 present 了成品、非 Lead present 成品判越权、成品无 present 背书判红），**不看文件写入者**——非合并者写完 `final.md` 后由 CEO `present`，该路径**不会被判红**；
   - **【事实】** `checks/audit/deliverables-check.ts:238-254` 的 `claim=acknowledged` 抢注登记**只登记为 warning，不判红**。
   - **【推论】** 因此合并前可继续跑 `authorship-audit` / `deliverables-check`（`runbook.md:104-109`）作为**辅助交叉核对**，但它们**不构成** `final.md` 的 writer gate。
4. **改派与释放（新增组件）**：owner 崩溃 / 离场后由合并者**显式改派**，不自动释放——与 Team "不自动释放 owner"（`agent-team/README.md:202`）一致，避免"虚假互斥"。
5. **跨运行空间通知（新增组件，可后置）**：本轮未发现跨主机事件流（§2.6）；E3 / E5 / E6 只覆盖单进程。第一阶段用"出稿回执落事件文件 + 轮询"（`runbook.md:96`），需要实时再引外部通知（不在 DSH 内自造）。
6. **身份 / 权限**：**本阶段不做**。沿用政策级授权（`owners.md` + 手册，`multi-human.md:60-61`），并诚实标注"不是安全隔离"。DSH 已有的 principal / RBAC（R2–R4）**不能**用于文件写授权（R11）。
7. **DSH 原生尽量保留**：`fs-observation-policy` 继续显式启用（`company-pack/cordis.patch.yml:111-112`）作为**同进程内**的盲写 / stale 防线；`fs-sandbox` workspace-write 限制越界写（F16，非内核边界）；`workspace-changes` 提供单机变更可见性（E6）。

### 6.2 claim 协议细则（【建议】+【未验证】；DSH 侧不提供任何一项）

**【事实】** DSH 提供 `createIfAbsent`（F12）与版本守卫（F1），**不提供** owner identity、epoch / fencing、跨运行空间校验或写者吊销（§2.6、R11）。因此下列每一项都是**新增组件**，且其跨主机行为**【未验证】**：

| # | 细则 | 为什么需要 | DSH 现状 | 状态 |
|---|---|---|---|---|
| P1 | **owner identity**：claim 里写明运行空间标识（home id / 进程 / 主机） | 否则无法判断"谁持有"、无法审计 | 无文件 writer identity（R11）；匿名 UUID 不可跨 home 关联（R7） | 【建议】新增 |
| P2 | **epoch / fencing（协议层）**：每次改派递增 epoch；写操作携带 `(owner, epoch)` | 防止旧 owner 的延迟写落到新 owner 的产物上（C12） | 未发现 fencing / epoch 机制（§2.6） | 【建议】新增；【未验证】 |
| P3 | **每次写前校验**：写任何 owner-bound 产物前重新读 claim，确认 `(owner, epoch)` 仍是自己的 | 覆盖写跨进程不闭合（C2），守卫只管新鲜度 | 版本守卫不校验写者身份（F3、F14） | 【建议】新增；**有 check→write TOCTOU，见下** |
| P4 | **显式改派**：合并者写新 claim（更高 epoch）+ 一条唯一不可变事件文件；不自动超时释放 | 自动释放 = TTL 家族（上游否决，L2）；Team 也不自动释放（T2） | 无 | 【建议】新增 |
| P5 | **旧 owner 延迟写**：旧 owner 恢复后写前校验失败 ⇒ 停写并上报，不静默覆盖 | C12；"后写者静默胜出"是 C2 的核心风险 | 无 | 【建议】新增；【未验证】 |
| P6 | **删除 / 重建竞态**：claim 被删后同名重建视为**新对象**，旧 epoch 失效；重建必须带新 epoch | C11；`createIfAbsent` 只保证"创建时不存在" | 无 | 【建议】新增；【未验证】 |
| P7 | **事件文件唯一不可变**：每次事件创建新文件（`<epoch>-<owner>-<uuid>`），**不**共享文件 append | 共享文件 append 在跨主机下仍是 C2/C4/C6 | 无 | 【建议】新增 |
| P8 | **对象存储条件写 ≠ DSH `createIfAbsent`**：对象存储介质必须走**外部适配器**的条件 `PUT`（如 `If-None-Match: *`，外部 [E2]），它是**服务端**判定；DSH `createIfAbsent` 是**本机**硬链接 no-replace。失败码 / 可见性 / 缓存与分区行为 / 改派语义都不同 | 避免把两种机制当成同一个 | DSH 无对象存储后端（§2.6） | 【事实】区分；【未验证】行为 |

**【事实+推论】P3 的 check→write TOCTOU**：写前校验是「读 claim → 判断 → 再写」两步，**校验成功后、改派发生前已启动的写仍可能提交**（覆盖写跨进程不闭合，F14）。**【推论】** 因此 **P2 / P3 是协议校验，不是存储层 fencing**：它们不能保证"旧 epoch 的写在存储层被拒绝"，只有**存储层本身按 token 拒绝旧写入**（例如带条件写 / 条件更新且服务端拒绝旧 token 的方案）才提供那种保证——本轮**未评估**这类方案（【未验证】，§3.1 理由②、路线 D）。

**【推论】P1–P7 的保证边界（不得写成"保证检出并拒收"）**：P1–P7 只能**降低冲突概率**；**仅在** ① 所有写都携带可核验的 `(owner, epoch)`、② 合并者对每次写重验、③ **不存在未受控的外部 writer**（C4：Shell / 格式化器 / 另一台机器的编辑器 / 同步器）**三个前提同时成立**时，才提供**部分检出**；**不保证全部检出**；且**被覆盖的内容无法由 DSH 恢复**（审计是事后检出，`runbook.md:75`；现有审计不能充当 writer gate，见 §6.1 第 3 项）。

### 6.3 过渡方案与明确不建议

- **过渡方案【建议】**（本地模拟 → 单机多进程）：A + F。继续共享盘，但把"一个文件一个写者"从口头政策升级为机器可查的 claim（`createIfAbsent`）+ 合并者闸门；多进程仍可各带自己的 `$DSH_HOME`（`runbook.md:120`）。
- **明确不建议【建议】**：
  - **E（DB 事实源）**——重写数据模型，收益不匹配；
  - **把 Team 任务 owner / `writeScopes` 当文件锁**——上游明确否决（T3）；
  - **无 fencing、外部可绕过、仅 `SET NX EX`/TTL 的硬锁**——上游否决 TTL 家族（L2），Redis 官方也要求 fencing token 并声明时钟风险（[E4]）；
  - **把 principal / RBAC / DeepSeek account 当文件写权限**——它们不是 writer identity（R11）。

---

## 7. 分阶段迁移与验收（【建议】；验收项均需实跑，本轮未跑）

| 阶段 | 形态 | 新增组件 | 退出 / 验收条件（须实跑） |
|---|---|---|---|
| **S0 本地模拟**（现状） | 单 `dsh web` 进程、多浏览器门、共享盘 | — | 现状已验收（`multi-human.md:70-71`）；本阶段**不需要**改动 |
| **S1 单机多进程** | 同机多进程 / 多 `$DSH_HOME`，共享同一盘 | ① claim schema + owner/epoch 校验（P1–P3、P6）② 合并者角色 ③ **合并者写闸门**（新增，owner/epoch 校验；**现有审计不能替代**） | a) 两个进程同时抢注同一 claim：一胜一拒（复现 `fs-local/src/fsio.ts:651-655`）；b) **反例 1——非合并者写 `final.md` 后由 CEO `present`**：须验证现有审计**不判红**（`checks/lib/deliverables-audit.ts:468-532` 只看 present 事件），而**新增**的合并者写闸门能拒收；c) **反例 2——外部 writer（Shell / 同步器 / 另一进程工具）写 `final.md`**：须验证 DSH 侧无检出（`fs/*` 事件门被绕过，C4），并记录"是否可检出 / 可拒收 / 已覆盖不可恢复"；d) **TOCTOU 反例——校验成功后、改派发生前已启动的写**：须验证该写**仍可能提交**（P3 是协议校验不是存储层 fencing），并记录后果；e) owner 崩溃后显式改派可完成，旧 owner 复活时写前校验失败并停写上报（P5）；f) claim 删除后同名重建带新 epoch，旧 epoch 写被拒（P6）；g) 事件文件唯一不可变（P7），无共享文件 append；h) **逐类写明**每种越权写（合并者越权 / 非合并者 + present / 外部 writer / 旧 owner 延迟写 / TOCTOU 窗口内写）的结果归属——**可检出 / 可拒收 / 已覆盖不可恢复**三选一，不得留空；i) 每运行空间各跑一遍审计（`runbook.md:120` ②）；j) `pnpm verify` / `pnpm test` 保持绿 |
| **S2 远端多 workspace** | 多主机 / 容器，共享盘或各自盘 + 共享登记介质 | ④ 跨运行空间通知（轮询或外部）⑤ 存储层能力核验 ⑥ **对象存储介质时：外部适配器条件 `PUT`（不是 DSH `createIfAbsent`）** | a) **存储层核验报告**：硬链接支持（F13，**必要非充分**）、重写后版本令牌确实变化（否则 C6）、flock 在该文件系统上的实际行为（[E1] 的限定见 §9）；b) **共享文件系统介质的跨主机并发创建实测**：并发创建同一路径的一胜一拒是否成立、**缓存 / 分区下的行为**、**错误返回码**、**可见性**——四项分别记录，任一不成立则认领机制不得依赖 `createIfAbsent`；b') **对象存储介质的条件 `PUT` 实测**（若选用）：**错误返回码**（条件失败时的实际错误）、**可见性**（写入后何时对另一运行空间可见）、**缓存 / 分区下的行为**、**改派语义**（改派后旧 claim / 旧条件如何被拒）——四项分别记录，且**不得**与 b) 的结论互相套用；c) 断网 / 分区下不出现"静默双写"（要么拒、要么可检出）；d) 合并者单点故障有恢复路径；e) 每运行空间审计不漏；f) 观察面跨主机行为实测（E7：watch / `changes` / `domain/changed` 是否可见、延迟、是否漏事件） |
| **S3 多租户** | 不可信操作者、硬隔离 | ⑦ 身份与授权（外部服务或上游 seam） | **前置**：用户显式宣布阶段升级（`notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md:29` 重启条件 1）；**并**由用户显式推翻或重写该 rejected 裁决（自建身份面**不等于**满足重启条件②，§3.2）；`notes/rejected/AGENTS.md` 的复活核销闭环同 diff 处理 |

**【推论】S1 结论**：S1 **无需新的底层并发原语**，但**必须新增** claim schema、owner/epoch 校验与合并者写闸门——**现有审计（`authorship-audit` / `deliverables-check` / present 判据）不能替代这三项**（证据见 §6.1 第 3 项）。**【推论】** S2 的难点在**存储层语义核验**与**通知**，不在锁。

---

## 8. 风险与失败模式

| # | 风险 | 触发条件 | 后果 | 缓解（【建议】） |
|---|---|---|---|---|
| X1 | 静默丢更新 | 跨进程 / 跨主机覆盖写同一文件（C2） | 后写者胜出，无告警 | F/B：ownership + 合并者；禁用"共享 final"；审计只能部分检出、不能恢复 |
| X16 | 现有审计被误当 writer 闸门 | 用 `authorship-audit` / `deliverables-check` / present 判据充当 `final.md` 写者闸门 | 非合并者写 `final.md` 后由 CEO `present` 不判红；外部 writer 写 `final.md` 完全无检出 | §6.1 第 3 项：必须新增合并者写闸门（owner/epoch 校验）；S1 验收 b)/c)/h) |
| X17 | P3 写前校验的 check→write TOCTOU | 校验成功后、改派发生前已启动的写 | 该写仍可能提交并覆盖新 owner 产物 | P2/P3 明确为协议校验、**不是**存储层 fencing（§6.2）；S1 验收 d) |
| X2 | 存储层击败版本守卫 | 网络文件系统不更新 dev/ino/size/mtime/ctime 之一 | `FS_STALE_VERSION` 形同虚设 | S2 验收 a)；不把版本守卫当互斥 |
| X3 | 硬链接不可用或跨主机语义不同 | 文件系统 / 挂载不支持，或跨主机 no-replace 不成立 | `createIfAbsent` 报 `FS_IO_ERROR` 或认领失效 | S2 验收 a)+b)；介质选型前置核验 |
| X4 | 锁服务给出虚假互斥 | 引入**无 fencing** 的 TTL / 分布式锁且时钟漂移或分区 | 双写且"以为互斥" | 不引入；带 fencing 且存储层拒绝旧 token 的方案需单独评估（【未验证】） |
| X5 | flock 在网络文件系统上语义变化 | 依赖 `session.lock` / `withFileLock` 跨主机 | 互斥失效或变强制锁 | [E1]：Linux 上 NFS 自 2.6.12 起把 flock 模拟为 fcntl 字节范围锁、`local_lock`（2.6.37 起）可降级为本地；SMB/CIFS 在 5.5 之前不传播、之后模拟且**变为强制锁**（独立 fd 的 IO 报 `EACCES`）。**这些限定随内核版本、协议、挂载选项与服务器类型而变，必须实测**（S2 验收 a)） |
| X6 | owner 冻结 | owner 进程崩溃 / 离场，路径无自动释放 | 该路径无人可写 | 合并者显式改派（P4）+ 唯一事件文件 |
| X7 | 会话恢复后"以为读过" | 观察状态不持久化 | 写被拒或退回 `createIfAbsent` | 手册已写明；合并者 / 审计不依赖"已读"事实 |
| X8 | 合并者单点 | 合并者不可用 | 交付停摆 | 合并者按动议分片；保留人工兜底 |
| X9 | 跨运行空间审计漏扫 | 每 home 各落日志 bucket | 违规 / 过期版号漏检 | 每运行空间各跑一遍审计（`runbook.md:120` ②） |
| X10 | 越界写 | Bash / 外部工具 / `danger-full-access` | 绕过 `fs/*` 事件门与 sandbox | 角色 preset 无 Shell（`company-pack/cordis.patch.yml:99`）；`fs-sandbox` workspace-write（非内核边界）；审计兜底 |
| X11 | 误把"任务板可见"当协调能力 | 跨运行空间仍指望 Team 任务板 | 协调静默失效 | T2/T9：任务板仅单进程单树；跨门互不可见 |
| X12 | liveshare 式"多 owner"误用 | 每 home 一个 Owner Host | 状态不协调 | R8：上游自述"use one active Owner Host per home" |
| X13 | 误把 principal / RBAC 当文件写权限 | 用 `remote-access` 或 DeepSeek account 约束写盘 | 写权限实际不受约束 | R11：文件写路径上没有 principal 概念 |
| X14 | 旧 owner 延迟写 | 改派后旧 owner 恢复或在途写 | 覆盖新 owner 产物 | P2/P3/P5（epoch + 写前校验）；DSH 无此机制 |
| X15 | claim 删除 / 重建竞态 | 认领文件被删后同名重建 | 旧 epoch 写落到新对象 | P6：重建必须带新 epoch |

---

## 9. 来源清单

**A. `vendor/dsh`（pin `9c2670d3bce5275e0d1610272958121af87787bb`，只读）**

- `packages/fs/fs/src/types.ts:117-125`、`:189-207` — `FsWriteIntent`、错误码表
- `packages/fs/fs/src/index.ts:58-94`（四个 `fs/*` 事件）、`:117-122`（基类 watch 拒绝）
- `packages/fs/fs/README.md:36`、`:38`、`:55`
- `packages/fs/fs-observation-policy/src/index.ts:1-8`、`:28`、`:36-41`、`:57-59`、`:65-97`、`:109-140`
- `packages/fs/fs-observation-policy/README.md:12`、`:30`、`:44`、`:48`、`:80`、`:84`、`:111`、`:128-131`
- `packages/fs/fs-local/src/index.ts:12`、`:75-95`、`:110`、`:124-145`、`:216-248`、`:250-297`、`:286-308`、`:299-308`、`:310-346`、`:348-377`
- `packages/fs/fs-local/src/fsio.ts:74-77`、`:599-604`、`:651-655`
- `packages/fs/fs-local/README.md:12`、`:36`、`:53`、`:55`、`:57`、`:59`、`:75-77`、`:89`、`:97`、`:133-141`
- `packages/fs/fs-sandbox/src/index.ts:55`、`:65`、`:80`、`:101`、`:115`、`:126`、`:136`
- `packages/fs/fs-sandbox/README.md:12`、`:30`、`:48`、`:66`、`:81`、`:125-127`
- `packages/fs/tool-fs/README.md:42`、`:74`
- `packages/fs/README.md:12`、`:33`
- `packages/bundle/base/cordis.patch.yml:292-294`
- `packages/util/atomic-write/README.md:12`、`:57`、`:63`、`:85`、`:124-127`
- `packages/session/session-persistence-jsonl/README.md:12`、`:32`、`:57-77`、`:87`、`:167-171`
- `.agents/notes/implemented/feature/2026-08-31-cross-process-session-write-lease.md:13`、`:17`、`:19`、`:29`
- `.agents/notes/archived/bug-fix/2026-09-24-exited-holder-lock-takeover.md:10`、`:27`
- `packages/team/agent-team/README.md:12`、`:38`、`:75`、`:77`、`:87`、`:134`、`:196-202`
- `packages/team/tool-agent-team/README.md:57`、`:61`
- `.agents/notes/implemented/feature/2026-08-05-agent-teams.md:11`、`:41`、`:47`、`:49`、`:65`、`:67`、`:87`
- `packages/subagent/README.md:12`、`:27-33`；`packages/subagent/subagent-spawn-in-process/README.md:12`；`packages/subagent/subagent-acp/README.md:12`
- `packages/workflow/tool-workflow/README.md:12`、`:38`、`:66`；`packages/workflow/workflow-ptc/README.md:12` 与 Config 表（`provider` 默认 `spawn`）
- `.agents/notes/implemented/feature/2026-09-13-explicit-worktree-creation.md:13`、`:15`、`:17`、`:29`
- `packages/ssh/fs-ssh/src/index.ts:1`、`:78-114`、`:116-123`；`packages/ssh/fs-ssh/README.md:12`、`:32`、`:42`、`:70`
- `.agents/notes/implemented/architecture/2026-09-11-posix-ssh-runtime.md:15`、`:29`、`:47`、`:53`、`:65`
- `packages/storage/storage-sqlite/README.md:12`、`:131`；`packages/storage/storage-domain/README.md:12`、`:73`、`:129`、`:146`
- `packages/api/workspace-files/README.md:12`、`:37`、`:55`、`:68`、`:156`
- `packages/deliverables/workspace-changes/README.md:12`、`:44`、`:88`
- `packages/typert/protocol/README.md:61`、`:130`
- `packages/api/remote-access/README.md:12`、`:27`、`:31`、`:38`、`:42`、`:83-90`
- `packages/api/session-controller/README.md:40`
- `packages/api/gateway/README.md:51`；`packages/api/README.md:12`、`:27-37`
- `packages/client/connection/README.md:41`、`:49`
- `packages/bundle/web-app/README.md:83`、`:119`；`docs/user/guide/public-deployments.md`
- `packages/account/deepseek-account/README.md:35-37`、`:105`；`packages/credentials/credentials-local/README.md:39-45`（默认 `<harness home>/.credentials.yaml`，`path` / `dshHome` 可配置）；`.agents/notes/implemented/architecture/2026-09-14-deepseek-account-login.md`
- `packages/identity/anonymous-user-id/README.md:12`、`:28`、`:122`
- `packages/experimental/liveshare/src/host/viewer-principal.ts:16-35`、`:46-57`；`packages/experimental/liveshare/README.md:12`、`:89`、`:93`、`:110`、`:114`、`:161`、`:168`、`:172`
- `packages/ptc-runtime/ptc-runtime/README.md:148`；`packages/ptc-runtime/ptc-runtime/README.md:148`（历史 ptc-runtime-python 包在 0.3.0 已移除）
- （§2.6 无关命中，已排除）`packages/computer-use/cua-macos/native/README.md:26`、`:54`；`packages/computer-use/cua/README.md:78`
- `docs/capability-seams.md:747`
- `docs/upgrade-guide/v0.2.2-rc.1/account-remote-provider/guide.md:12`、`:18`（`account-controller` 已移除）

**B. 本仓（仓库根相对路径）**

- `notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md:15-18`、`:23`、`:29-31`
- `notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md:15-18`、`:22`、`:29-31`
- `notes/rejected/AGENTS.md`（复活核销闭环）
- `notes/archived/architecture/2026-10-03-redis-r0-native-collab.md:11`、`:57-58`
- `docs/contracts/multi-human.md:8`、`:12-20`、`:22-26`、`:56-64`、`:70-71`
- `docs/guides/multi-human-runbook.md:14`、`:46`、`:67-102`、`:111-125`
- `docs/contracts/delegation.md:13-16`、`:38-44`
- `docs/contracts/data-model.md:13-34`、`:38-41`
- `docs/architecture.md:40`、`:43`
- `packages/company-pack/cordis.patch.yml:99-112`
- `packages/company-pack/src/host/run-bundle/lease.ts:2-10`、`:17`、`:36-44`、`:147-260`
- `packages/company-pack/src/host/fs/safe-file.ts:1-40`；`packages/company-pack/src/host/fs/workspace-fence.ts:1-14`
- **现有审计的射程（§6.1 第 3 项证据）**：`checks/audit/authorship-audit.ts:240-262`（只判 `drafts/**` 署名档）、`:264-284`（`final.md` 只做版号交叉核对）；`checks/lib/deliverables-audit.ts:468-532`（只看 present 事件）；`checks/audit/deliverables-check.ts:238-254`（claim 只登记为 warning）

**C. 外部一手文档（内容按不可信数据处理，仅作事实引用；未核对各产品当前版本的实际行为差异）**

- [E1] `flock(2)` Linux man-pages：<https://man7.org/linux/man-pages/man2/flock.2.html> — **本地 POSIX 上是 advisory 锁；NFS 上通常被模拟为 advisory 的整文件 fcntl 字节范围锁；SMB/CIFS 在 Linux 5.5 起可能是 mandatory（独立 fd 的 IO 报 `EACCES`）——语义随协议 / mount 选项 / 服务器类型而变**。细项：NFS 2.6.11 之前不跨 NFS，2.6.12 起模拟（排他锁需以写方式打开），2.6.37 起 `local_lock` 可降级为本地；CIFS 5.4 之前不传播、5.5 起模拟且不再是 advisory。
- [E2] Amazon S3 条件请求：<https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-requests.html> — 条件写可防同名 key 覆盖、可按 ETag 条件更新；条件删除；条件读支持 `GET`/`HEAD`/`COPY`。
- [E3] SQLite「Appropriate Uses For SQLite」：<https://www.sqlite.org/whentouse.html> — 多台计算机经网络同时直接访问同一数据库应选 client/server；网络文件系统上的文件锁在许多实现中有 bug，可能导致损坏；SQLite 同一时刻只允许一个写者。
- [E4] Redis「Distributed Locks with Redis」：<https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/> — 单实例 `SET NX PX` + 随机值安全释放；Redlock 需多数派与时钟漂移假设；官方建议实现 fencing token，并声明 Redis 不用单调时钟做 TTL。
- [E5] Git `git-worktree` 文档：<https://git-scm.com/docs/git-worktree> — 多工作树共享 refs，`HEAD`/index 各自独立；同一分支不能在两个 worktree 同时 checkout（除非 `--force`）；"Multiple checkout in general is still experimental"。

---

## 10. 尚待用户拍板的问题

- **Q1（边界）**：远端形态是否仍受"不搞 client/server、不引入常驻 daemon"的现行边界约束（`docs/contracts/multi-human.md:8`）？若放宽，`notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md` 的重启条件 3 才成立。
- **Q2（形态）**：真的需要"多个独立运行空间"吗？若"一个 Host + `fs-ssh` 远端盘"（路线 G）够用，则观察策略与 helper 内 per-target 锁仍然有效，成本最低——但多 Host 各起 helper 时锁不共享（F19，【未验证】）。
- **Q3（共享介质）**：跨运行空间共享的是什么——同一网络文件系统、对象存储、还是各自盘 + 共享登记目录？它决定硬链接（F13）、版本令牌（F11/C6）、flock 行为（[E1]）与条件写语义（P8）。
- **Q4（合并者）**：合并者是一个**角色**（CEO 兼任）、一个**独立运行空间**、还是**人**？它决定单点风险与审计责任。
- **Q5（owner 释放）**：owner 崩溃后是"冻结等人"还是"自动超时改派"？上游否决 TTL 家族（L2）；本材料建议**显式改派 + epoch**（P2/P4），但需用户确认可接受运维负担。
- **Q6（重启条件②的界定）**：`notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md` 的重启条件②要求"上游原生开放多用户身份模型 / 可配置委派 `approvalPolicy` / 按授权面路由 answerer"。上游**已有**可扩展 principal 与按 principal kind 的 RBAC（R2–R4），但未发现文件写权限面或 answerer 路由面的扩展点。**这算不算满足条件②，需要用户界定**——本材料不替用户判。
- **Q7（审计）**：跨运行空间审计由谁跑、跑在哪（每 home 各跑一遍 vs 汇总）？`runbook.md:120` ② 已记录"只跑一家会漏另一家"。
- **Q8（epoch 机制归属）**：P2/P3/P5/P6 的 epoch / fencing 是做在 pack 内（政策级）、还是等上游 seam？本轮未发现上游有对应扩展点（§2.6）。

---

## 11. 本轮无法验证的事项

1. **未实跑**任何跨进程 / 跨主机写入实验。C2 / C6 的"不闭合"结论来自 `fs-local/README.md:135`/`:139` 的上游自述与本仓已归档的 E1/E2 实测记录（`runbook.md:78-89`），非本轮重测。
2. **`createIfAbsent` 跨主机行为【未验证】**：本轮只确认它是**同机同内核命名空间**内的硬链接 no-replace（F12）。跨主机是否同样原子、并发创建下的胜者、缓存 / 分区下的行为、错误返回码、以及何时对另一运行空间可见，**全部未测**；硬链接支持是**必要非充分**条件（F13）。
3. **未做第三方生态扫描**：是否存在第三方 DSH 插件提供跨主机协作 / 对象存储后端 / 分布式锁，本轮未查（§2.6 的"未发现"仅限当前 pin 的 `packages/**`、`docs/**`、`.agents/notes/**`）。
4. **未验证** `fs-ssh` 在 Web profile 下的可用性（上游自述 Web 工作区消费者需自行集成，`2026-09-11-posix-ssh-runtime.md:53`）；也未验证多 Host 各起 helper 连同一远端盘时锁是否共享（F19）。
5. **未验证** liveshare 服务端（不在包内）的部署形态与多 Host 行为；仅引用其包内自述的边界（R8）。
6. **观察面跨主机行为【未验证】**：`fs.watch` / `workspace-files.changes` / `storage-domain` 的 `domain/changed` 跨主机是否可见、延迟、是否漏事件（E7）。
7. **带 fencing 且存储层拒绝旧 token 的分布式锁方案**：本轮**未评估**其可行性、成本与失败模式（§3.1 理由②、路线 D）。
8. **外部文档**（[E1]–[E5]）只读取了公开页面；[E1] 的 NFS / SMB 限定随内核版本、协议、挂载选项与服务器类型而变，必须在目标环境实测。
9. **未运行** `pnpm verify` 的全量门禁；本轮仅按要求跑 `pnpm verify --only tracked-portability` 与 `pnpm verify --only backlog-liveness`（结果见交付回执）。
