---
topic: 远端多运行空间文件协作：0.13.1 基线对齐、历史停滞根因、DSH 原生能力深挖、上游 0.3.0-rc.1 核查与「待 0.3.0 落地后重评」定性上下文
intent: 留存 2026-12-14 讨论的全部证据、排雷、路线比较与用户拍板结论，使后续在 DSH 0.3.0 正式版落地后接手重评的人或 agent 拥有完整上下文，不重踩已排查的坑
---

# 远端多运行空间的文件协作：基线对齐、DSH 深挖与「待 0.3.0 落地后重评」上下文

> **性质**：2026-12-14 复核记录与**完整讨论上下文交接档**，接续并修正 [2026-12-13 首稿](2026-12-13-remote-agent-file-collaboration.md)。
> **事实标注口径**：**【事实】**= 本仓或上游源码/发布实证可核；**【推论】**= 由事实推导的工程判断；**【裁决】**= 2026-12-14 用户拍板定性结论；**【未验证】**= 本轮未实跑。
> **当前仓基线（历史快照）**：`HEAD 844f141a`（`0.13.1`），当时 `vendor/dsh` 钉住旧 pin `dsh-v0.2.2-rc.5`（`9c2670d3bce5275e0d1610272958121af87787bb`，只读零改动）。
> **政策声明（`docs/policy.md` §P0）**：本记录**不提议也不发起**升级 `vendor/dsh` pin；"等待 DSH 0.3.0 落地后再评估"是用户对**本研究议题重启窗口**的定性裁决。

---

## 0. 定性结论与交接摘要（2026-12-14 用户拍板）

- **【裁决】正式定性为 `已定性`——暂不在旧 pin `dsh-v0.2.2-rc.5` 基线上实施远端多运行空间文件协作改造；待上游 DSH 0.3.0 正式版落地并进入人类确认的评估窗口后，再重启评估。**
- **为什么此时按兵不动是最合理决策（三层理由合流）**：
  1. **上游版本跨度与重度破坏性重构**：外部核查确认上游的 `0.2.3-alpha` 线已直接演进为 `0.3.0-alpha.1` → `0.3.0-rc.1`（较当前 pin 推进 5,000+ commits，含 50+ 项升级破坏性变更：Node 24.22.3/26.13.1、React 19、Cordis 4.x、**移除 `working_directory` 工具与委派 `cwd` 参数**、`tool-executor` 与 Session 拆包）。此刻在 `0.2.2` 上硬搭重型远端/适配基础设施，会在 0.3.0 到来时整片返工。
  2. **0.3.0 没有补跨主机锁，但补齐了「单远端权威 Host」路线最缺的官方拼图**：`0.3.0-rc.1` 依然**没有**跨进程/跨主机文件互斥锁、对象存储 `ctx.fs`、跨进程 Agent Team 或多用户细粒度审批路由，但它官方落地了 **Web 远程连接与设备配对/吊销**（`@deepseek-ai/dsh-client-remote-connection`、`@deepseek-ai/dsh-device-hub`）和 **同一 Web 运行时内跨普通根会话唤醒传话**（`@deepseek-ai/dsh-tool-session-control` 的 `session_send_message`）——正中「远程多人类连同一权威公司盘」最痛的接入治理与手工交接盲区。
  3. **本仓单机协作护栏已大幅收紧，当前无紧迫并发故障倒逼抢跑**：相比早期裸跑，当前 `0.13.1` 已有 `compliance-guards.ts` 实时 `ctx.tools.guard()`、全 11 preset 零 Shell、严格读写分流与盘外 fail-closed 的 `workspace-fence`、唯一解析面 `session-company-root.ts` 与 `prd-gate.ts`。
- **与本项目正交、不依赖 0.3.0 且后续可随时单修的 3 个本仓小缺口（备忘，非本轮实施授权）**：
  1. **租约停写开关未接模型工具面**：`packages/company-pack/src/host/run-bundle/lease.ts` + `packages/company-pack/src/host/run-bundle/write-gate.ts` 的 `assertCompanyWritesAllowed()` 只挡宿主层主动写盘；`packages/company-pack/src/host/fs/workspace-fence.ts` 与 `packages/company-pack/src/host/delegation/compliance-guards.ts` 均未查 `write-gate`，因此同 home 第二进程失去 lease 后，模型侧 `ctx.fs` 工具写盘不会被它拦住。
  2. **作者审计的覆盖盲区**：`checks/audit/authorship-audit.ts:164`（`writesOf`）只扫 `write` 与 `edit` 工具调用、漏扫 `apply_patch`；且虽在 `:219-232` 索引 `final.md` 写入条目、`:264-284` 核对引用版号，却未校验 `final.md` 本身是否由非 CEO 会话越权写入。
  3. **多进程探针叙述偏宽**：`docs/guides/multi-human-runbook.md:86` 写称 `checks/lanes/company-root-process.e2e.ts` 替代了已退役的 `cross-process-fs-probe.mjs`，但前者实际只验证 `writeCompanyAtomic` 整包原子写与 `acquireCompanyLease`，未覆盖 `fs-local` 的 `createIfAbsent` / `replaceIfVersion` 跨进程竞态回归。

---

## 1. 相对 2026-12-13 首稿的基线漂移核对（`66757745` → `HEAD 844f141a` / `0.13.1`）

2026-12-13 首稿写于 `66757745`；截至 2026-12-14 `HEAD 844f141a` 已推进 46 个 commit（含多项同日合入的合规守卫与工作区锚定收敛）。首稿中以下关键判断必须按当前源码校正：

| # | 首稿（2026-12-13）判断 / 引文 | `HEAD 844f141a`（`0.13.1`）实况（**【事实】**） | 对架构判断的影响（**【推论】**） |
|---|---|---|---|
| 1 | §1.8、§6.1(3)、§7 S1(b)、§8 X16 称本仓只有事后审计（`authorship-audit.ts` / `deliverables-check.ts` / `present` 判据），缺 `final.md` 实时 writer gate | **`packages/company-pack/src/host/delegation/compliance-guards.ts`（`:1-16`、`:545-576`、`:651-695`）已落地实时同步闸门**：通过 `ctx.tools.guard()` 在 `write`/`edit`/`apply_patch` 落地前同步拒拦：① 非 CEO 写 `final.md`；② 跨角色代写 `ceo.md`、`cmo.md`、`mrd.md`、`strs.md`、`prd.md`、`vp-eng.md`、`cfo.md`、`coo.md`、`vp-sales.md` 与 `<role>-review.md`；③ 缺少 `drafts/mrd.md` 时直写 `drafts/prd.md`。已覆盖 `file_path`/`path`/`filePath` 全部候选与 `resolvePhysicalPath` 符号链接物理路径解析 | **重大修正**：单机同角色内已有实时角色闸门。**剩余缺口**变成：① `standard` 等非公司 preset 跳过；② 按「角色名」校验而非 `(hostId/sessionId, epoch)`（两个 `ceo` 根会话仍可互相覆盖 `final.md`）；③ 未入表 `drafts/*.md` 与 `meta.md` 未拦截；④ 外部进程（C4）绕过 |
| 2 | 仅提及早期 `workspace-fence.ts` 与 `safe-file.ts` | **工作区围栏与盘根锚定已三层收紧**：`packages/company-pack/src/host/fs/workspace-fence.ts:1-16` + `packages/company-pack/src/host/fs/workspace-fence-rules.ts:35-65, 232-248, 260-313` + `packages/company-pack/src/host/workspace/session-company-root.ts:1-20` 实现读写分流、盘外会话 `denyWhenUnanchored: true`（fail-closed），并在即便 `danger-full-access` 下禁止模型写 `AGENTS.md`/`CLAUDE.md`/`*.local.md`、任意深度 `.dsh-company/bundle.json`、`startup.json`、`deliverables-index.json`、`overrides/**` | 模型无法在公司会话内靠改写 `AGENTS.md` 或自造嵌套 `.dsh-company/bundle.json` 劫持配置与身份锚点 |
| 3 | 未展开 `prd-gate` 新近收敛 | **`packages/company-pack/src/host/commands/prd-gate.ts` 已随 BUG-702/703/704/707 收紧**（记录于 `notes/implemented/architecture/2026-12-14-deliverables-authority-and-present-gate.md`）：按 `companyRoot + slug` 去重、拒拦错放交付根目录的 `mrd.md`/`prd.md`/`meta.md`、有 `numbering:` 时空 `drafts/` 一样校验 | `present` 与操作员检查命令判据已拉齐，跨盘同 slug 不再漏检 |
| 4 | §5 C（L233）写「公司角色 preset 多数无 Shell / 无 Git」 | 自 2026-12-01（BUG-428）起，全部 11 个正式公司与 support preset（`ceo`/`cfo`/`cmo`/`coo`/`vp-eng`/`vp-sales`/`worker`/`worker-orchestrator`/`worker-researcher`/`quality-loop-producer`/`quality-loop-verifier`）**全部零 `tool-bash`**（其中 9 个 YAML 内留注 `# ... 不声明 tool-bash`，另 2 个只读支持 preset 亦无 `bash`） | **直接利好路线 3**：公司会话内所有写盘已天然收敛到 `ctx.fs` + `apply_patch`，为未来若需「独立本地盘 + 宿主层异步同步」省去了 Shell 任意写绕过问题 |
| 5 | 首稿 §5 G（路线 G，`fs-ssh`）把 SSH 远端运行世界列为「成本最低的降维答案」 | **实战阻力被严重低估**（详见 §3 排雷 #2）：`fs-ssh` 不支持 `web-app` Watch 且 `packages/company-pack/src/host/` 内有 31 个文件直调 `node:fs` 绕过 `ctx.fs` | 路线 G 不能开箱即用，在当前仓结构下改造成本接近重写半个宿主层 |
| 6 | 若干行号 / 引文细节漂移 | `docs/contracts/delegation.md:38-44` 已移至 `:40-46`；`workspace-fence.ts:1-14` 头注扩至 `:1-16`；`checks/audit/authorship-audit.ts` 漏扫 `apply_patch`；`multi-human-runbook.md:86` 对 `company-root-process.e2e.ts` 描述偏宽；`vendor/dsh` 中历史上存在的 e2b 包已退役（tracked 0 文件，仅本地残余空壳） | 当前 pin 下实际存在的 `FileSystem` 实现类只有 `LocalFileSystem`、`SandboxedFileSystem`、`SshFileSystem` 三个 |

---

## 2. 历史演进与「折腾许久却一直没推远端落地」的四个结构性根因

追溯仓库从 2026-09 至今的全部演进记录，可以帮助未来重评者看清**为什么这个问题从立项初就开始讨论，却始终停在调研与单机护栏阶段**：

### 2.1 关键时间线（【事实】来自仓内 `docs/`、`notes/` 与既有测试记录）

1. **2026-09-25 ~ 09-26｜多门根会话架构定调**：确立 `kb/owners.md` 政策级授权、每角色独立浏览器 profile 开各自根会话（`docs/contracts/multi-human.md:46`）、实验 D 多 home 活体测试与 `authorship-audit.ts`；在 [`notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md`](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md) 正式否决在 pack 上自造用户账号/权限/多服务与前端按身份过滤；用户明确划下「不许复杂化、不搞 client/server、不在 DSH 里造人层」（`docs/contracts/multi-human.md:8`），共享文件系统/S3 后端由此搁置。
2. **2026-09-29 ~ 10-03｜否决 Redis 分布式锁，走 R0 满载原生**：在 [`notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md`](../../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md) 否决 Redis `SET NX EX` + Streams 写作协作锁（属于上游两连否的 TTL 租约家族、且会把唯一事实源劈成两半）；E1/E2 活体实测（记于 `docs/guides/multi-human-runbook.md:78-85` 与 [`notes/archived/architecture/2026-10-03-redis-r0-native-collab.md`](../../../notes/archived/architecture/2026-10-03-redis-r0-native-collab.md)）证实：**守卫管新鲜度不管独占**，同版本跨进程 `replaceIfVersion` 实测 20/20 双双成功互踩；作为回应落地了 R0（`claim=acknowledged` 占位首行、`authorship-audit.ts` 合稿版本交叉核对）。
3. **2026-10-04 ~ 10-10｜硬链接边界与「禁止预建锁」裁决**：完成 `firstdeal-v-2026` 真盘三门首跑（`multi-human-runbook.md:63-65`）；确立同机单写者进程原则；T3/T4 实测确认同机 `createIfAbsent`（`fsio.ts` 硬链接 no-replace）20/20 原子；S5 探针确认跨根会话 Team 任务板互不可见（`multi-human.md:19`）；经过 BUG-007 诚实度纠偏，用户 `4 × A` 裁决冻结了所有推测性的后台服务/分布式锁开发——无真实故障触发不得预建。
4. **2026-10-27 ~ 12-14｜单机纵深护栏持续止痛**：陆续落地 `company-pack.lock` + `write-gate.ts`（per-home R2 护栏）、`company-root.ts` 原子安全读写、全员禁 `tool-bash`（BUG-428）、`compliance-guards.ts` 实时角色闸门、`workspace-fence` 读写分流与宿主文件独占、`session-company-root.ts` 不可劫持锚点、以及 `prd-gate.ts` 声明即校验。

### 2.2 四条结构性根因（【推论】）

1. **宪章级设计约束与分布式互斥方案天然互斥**：用户要求「不搞 client/server、不造人层、不引入独立常驻 daemon」，而强一致性跨机文件互斥恰恰要求独立锁/协调服务或服务端条件存储（如 S3/DB），导致两条路径均触发 `notes/rejected/` 重启条件，始终走「不增新基建、靠文件纪律」路线。
2. **单机护栏越补越稳，倒逼远端重架构的红线未被踩穿**：每次碰到协作串扰（代笔、覆盖、错根、盘外越权），用宿主层小切片补强即可当场止痛，于是远端多机协同始终没有压倒性的单日痛点触发立项。
3. **DSH `0.2.2` 的四层单主设计使任何「轻量接入」都撞天花板**：文件系统观测、Team 任务板、storage-domain、审批与问询全部内建为「单主机单操作者进程」，缺少中层可插拔协作底座（见 §3）。
4. **上游大版本演进在即，在旧 pin 上自建必成沉没成本**：上游直接跨入 0.3.0 重构期（见 §4），旧 pin 上的深度宿主适配一旦写出就要推倒重迁。

---

## 3. DSH 原生能力深挖：三个实雷与四个可用支点（历史基线 `dsh-v0.2.2-rc.5` @ `9c2670d3`）

本轮对 `vendor/dsh` 源码做了机制级深挖，识别出三个最容易误判的「看起来能直接用、实则走不通」陷阱，以及四个真正可靠的能力支点：

### 3.1 三个必须绕开的原生陷阱（排雷）

1. **陷阱 1：`LiveShare` 不能承载梦之队的多人角色协作（【事实】）**
   - 表面看 `vendor/dsh/packages/experimental/liveshare/README.md` 支持多位同事连入同一个 Owner Host、开启 `write` 档权限甚至分叉会话（fork），似乎能充当现成的远程多人方案。
   - 源码核验揭示三条硬阻断：
     1. **角色工具链被白名单完全阉割**：Viewer 发起的回合（含 fork 子会话）强制套用 `SHARED_TOOL_PROFILES`（`vendor/dsh/packages/experimental/liveshare/src/host/shared-tools.ts:162-177`），仅放行 `read`、`read_image`、`glob`、`grep`、`present`、`todo_write`、`skill`、`web_search`、`web_fetch`、`run_code` 与受限 `edit`/`write`——**`subagent`、委派 VP 工具、`send_message`、`team_task_*`、`ask_user`、`request_signoff`、`apply_patch` 全部被拒**；公司 CEO/VP 会话一旦交给 viewer 操作直接瘫痪；
     2. **审批权限写死 Owner-only**：`vendor/dsh/packages/api/gateway/src/index.ts:584` 对远程应答直接校验 `answers: peer.principal.kind === 'owner'`，viewer 无法应答任何审批卡；
     3. **依赖外部未随仓发布的 Relay 服务端**：`liveshare/README.md:12` 明文其认证、数据库、路由 Relay 服务端不在本包内，没有内置点对点 `direct` 模式。
2. **陷阱 2：`fs-ssh`（首稿路线 G）实战改造成本极高，不可开箱即用（【事实】）**
   - `vendor/dsh/packages/ssh/ssh/src/helper.ts:9, 32` 确认远端 SSH helper 运行 `SandboxedFileSystem`，单 helper 内确实保留 `createIfAbsent`、`replaceIfVersion` 与 per-target 锁。但落地到本仓会直接撞上三堵墙：
     1. **Web 工作区不支持**：`vendor/dsh/packages/ssh/fs-ssh/README.md:30, 70` 明文 `watch()` 始终抛 `FS_IO_ERROR`（不支持文件监听）、`processPathFromHostPath()` 返回 `undefined`，Web 端文件变化通知（`workspace-files.changes` 报 `watch-unsupported`）与相关搜索体验退化；
     2. **本仓宿主层大量直调 `node:fs`**：实搜确认 `packages/company-pack/src/host/` 下有 **31 个文件**直接 `import ... from 'node:fs'`（含 `company-root.ts`、`bootstrap.ts`、`compliance-guards.ts`、`workspace-fence.ts`、`prd-gate.ts`、`lease.ts`、`session-company-root.ts`），**完全不经过 `ctx.fs`**。只用 `cordis.patch.yml` 把模型 `ctx.fs` 切到 `fs-ssh` 会导致「模型读写远端盘、宿主读写本地盘」的状态撕裂；
     3. **多 Host 各自连同一远端盘仍不共享锁**：每个本地 DSH Host 各起一个远程 SSH helper 子进程，进程内的 per-target 排队锁与 `fs-observation-policy` 依然互不共享，覆盖写竞态并未消除。
3. **陷阱 3：其余多运行体/Team/存储原语均硬绑单机单进程（【事实】）**
   - `subagent-acp`（`vendor/dsh/packages/subagent/subagent-acp/src/index.ts:98`）、`subagent-dsh-sdk`（`vendor/dsh/packages/subagent/subagent-dsh-sdk/src/run.ts:242-331`）、`subagent-oar`（`vendor/dsh/packages/experimental/subagent-oar/src/run.ts:249`）全部依赖本地 `assertUsableCwd` / 本地目录创建与调度，无远端 worker 协议；
   - `agent-team`（`vendor/dsh/packages/team/agent-team/README.md:196`）明确「One process … no worktree, remote member, merge, or filesystem lock」，任务板生命周期硬绑单活根会话 JSONL；
   - `storage-domain`（`vendor/dsh/packages/storage/storage-domain/README.md:12` 等处）无跨进程 CAS、无跨进程变更通知；
   - `webhook`（`vendor/dsh/packages/experimental/webhook/README.md:12, 39-41`）只做事件到达时新建根会话（fire-and-forget），不能向已有活跃角色会话发唤醒消息。

### 3.2 四个经过源码核验的真正可用支点

| 支点 | 源码位置 | 在未来方案中能承担什么 | 边界 |
|---|---|---|---|
| **单进程内存级文件护栏** | `vendor/dsh/packages/fs/fs-local/src/index.ts`、`vendor/dsh/packages/fs/fs-observation-policy/src/index.ts` | 在「单一权威 Host」内部完美串行化同文件写入，阻断盲写与陈旧版本覆盖 | 仅单进程内闭合 |
| **宿主层工具拦截钩子** | `ctx.tools.guard()`（`packages/company-pack/src/host/delegation/compliance-guards.ts:659`）、`ctx.on('tools/pre-execute')`（`workspace-fence.ts:134`、`prd-gate.ts:518`） | 无须改 `vendor/dsh` 即在工具落地前执行角色权限、目录锚定、声明校验、甚至可接入同步/异步写前闸门 | 只管走模型工具调用的写入；外部写者绕过 |
| **`ctx.fs` Cordis 替换缝** | `packages/company-pack/cordis.patch.yml` | 理论上允许将模型侧 `ctx.fs` 替换为自定义或条件写后端 | 若不先消除 `packages/company-pack/src/host/` 的 31 处直调 `node:fs`，模型面与宿主面会读写分裂 |
| **`connection` + `remoteAccess` + `webServer`** | `vendor/dsh/docs/capability-seams.md`、`vendor/dsh/packages/api/gateway/src/index.ts` | 提供标准化远程 RPC、连接通道与浏览器承载面 | 审批应答在当前 pin 仍局限 owner principal |

---

## 4. 上游 `0.2.3 → 0.3.0-rc.1` 线上核查记录（2026-12-14 查证）

2026-12-14 通过 GitHub 官方仓库 <https://github.com/deepseek-ai/deepseek-harness/releases>（只读在线核查，未修改本仓 `vendor/dsh`）查清了上游最新演进脉络：

### 4.1 发布链实况（【事实】）

- 上游 `0.2.3` 并未作为独立稳定版发布：`0.2.3-alpha.1` ~ `0.2.3-alpha.4` 之后，版本线于 2026-12-11 直接切换并发布了 `0.3.0-alpha.1`，随后于 **2026-12-12 发布了 `0.3.0-rc.1`**（相对本仓当前钉住的 `9c2670d3` 已演进 5,000+ commits）。

### 4.2 哪些并发短板在 `0.3.0-rc.1` 依然没变（别指望 0.3.0 自动变出分布式文件锁）

- **【事实】单机文件锁、观察缓存、Team、StorageDomain 原样维持单进程语义**：
  - `fs-local` per-target 排队锁与 `fs-observation-policy` 的 `WeakMap` 观察缓存依然是单进程内存态；
  - `agent-team` 依然只服务同一进程内单棵根会话树；`storage-domain` 依然是单进程（上游 `cross-process revision pattern` 仍留在 proposed 的 Out-of-scope）；
  - `owner-host-claim` 依然只是同 home advisory 提示；
  - 上游 `.agents/notes/proposed/` 目录中**没有任何**分布式文件锁、对象存储 `ctx.fs` 后端、跨主机 Agent Team 或多用户审批路由提案。
- **【事实】`LiveShare` 仍不适用于梦之队委派协作**：`0.3.0-rc.1` 下 `LiveShare` 仅对 `reader-session-read` 放开了 `userQuestions/answer`，但 `SHARED_TOOL_PROFILES` 依然禁用委派/团队/签字，且 gateway 依然限制 `answers: peer.principal.kind === 'owner'`。
- **【事实】新出的远端执行家族（`@deepseek-ai/dsh-exec-host` / `@deepseek-ai/dsh-fs-exec-host` / `@deepseek-ai/dsh-client-ui-exec-host`）不是多机并发解**：它的定位是「本地 Harness + 远端 SSH execution daemon 跑工具 I/O」。其 README 明确指出跨两次工具运行之间不持跨运行锁（*"No lock spans two runs, so another writer on the exec host between a version check and publication is not detected"*），且 Web 端文件树、终端、diff 仍留在本地——并发保护甚至弱于本地 `fs-local`。

### 4.3 哪些新增能力真正利好我们（直接降低路线 1 的未来落地成本）

1. **【事实】官方 Web 远程连接与设备治理成熟落地（`@deepseek-ai/dsh-client-remote-connection`、`@deepseek-ai/dsh-device-hub`、标准化 `ctx.connection.authentication` / `AuthenticationProvider`）**：
   - 浏览器端设置里原生接入一次性扫码登录、Owner 审批的新设备配对（`pairing/request`）、已授权设备列表查看与远程注销吊销（`browserLogout: revoke`）。
   - 虽然配对后下发的仍是以受信任团队为前提的 owner Peer（不拆多租户账号权限），但**恰好命中本仓「不造人层、受信任团队共享一台远端权威 Host」的既定边界**，补齐了直接裸奔隧道时最缺的设备准入与即时吊销控制面。
2. **【事实】跨普通根会话传话与唤醒（`@deepseek-ai/dsh-tool-session-control` 的 `session_send_message` + `@deepseek-ai/dsh-tool-session-list`）**：
   - 允许同一 Web 运行时内的一个普通根会话向另一个普通根会话发消息并唤醒对方执行（跨会话、甚至跨 workspace，不要求双方同属一棵 subagent/Team 树）。
   - 正面打穿了本仓 `docs/guides/multi-human-runbook.md` 里「CEO 门 / CFO 门 / COO 门各自独立，出了稿只能靠人类口头通知另一扇门去接力」的长期断点。
3. **【事实】周边协作配套增强**：新增实验性 IM 适配器（飞书/Lark、QQ、Telegram）与官方外部文档连接器（飞书、腾讯文档、Notion、企业微信、钉钉），新增 `@deepseek-ai/dsh-session-auto-resume`、增强版 worktree（`enter_worktree`/`exit_worktree` 及 `workspace-write` 下可 stage/commit）、可选 SQLite 会话存储与 timeline 视图。

### 4.4 为何绝不在当前 `0.2.2` 上硬赶远端基建（50+ 项升级破坏性迁移面）

- **【事实】`0.3.0-rc.1` 升级指南清单覆盖 50+ 项破坏性改动**，核心直击 `packages/company-pack/`：
  - **运行时底座整体换代**：Node.js `>=24.22.3 / >=26.13.1`、React 19、Cordis 4.x；
  - **工具面直接冲突**：上游移除了 `working_directory` 工具与委派工具的 `cwd` 参数——本仓 `workspace-fence-rules.ts`、`workspace-fence.ts`、`prd-gate.ts`、`compliance-guards.ts` 当前都显式处理或依赖 `working_directory` / `workingDirectory` 服务；
  - **编辑与工具注册重构**：`apply_patch` 默认开启；原 `tool-executor` 拆分为可组合的 `@deepseek-ai/dsh-tool-registry-native` / `@deepseek-ai/dsh-tool-registry-ptc`；
  - **Session 拆包与前端变更**：Session 数据/存储/状态拆包、动态客户端插件加载及 CSS Modules 打包格式变更。
- **【推论】**：如果赶在 0.3.0 稳定前在 `0.2.2` 上写一套复杂的远程 FS / 设备通道 / 自建跨门通知层，不仅要直面 `node:fs` 分裂和旧 API 耦合，紧接着就会被 0.3.0 的原生 `remote-connection`、`session_send_message` 与 工具/Session 拆包全面覆盖或打断——**等价于确定性的双倍返工**。

---

## 5. 四条落地路线难度评估与 0.3.0 落地后的重评清单

将 2026-12-13 首稿的 A–G 七种局部设计按当前工程拓扑收敛为四条真实可评估的工程路线（注：首稿路线 A/F/B 本质上是「共享磁盘 + 纪律 + 合并者」组合，首稿路线 G 即 `fs-ssh`，首稿路线 D/E 归入路线 4）：

| 路线 | 架构形态 | 难度 | 核心机制与原生杠杆 | 硬边界与适用结论（**【推论】**） |
|---|---|---|---|---|
| **路线 1（远程多人类共享同一公司盘首选）** | **单台远端权威 Host + 0.3.0 远程连接治理 + 跨根会话接力** | **★☆☆☆☆** | 一台远端 Host 独占本地 `company-workspace/`；不同物理人通过 `0.3.0` 原生 `remote-connection` / 设备配对或私网隧道连入各自角色的浏览器门；门与门之间用 `session_send_message` 唤醒交接 | 把分布式并发问题降维回「单进程 `fs-local` + `fs-observation-policy` + `compliance-guards`」。**边界**：全员为受信任团队，不提供多租户级审批/身份硬隔离；同角色开两扇根会话（双 CEO）仍需轻量 epoch/锁防撞 |
| **路线 2（单机多进程 S1 补洞）** | 同机多进程共享一盘的增量加固 | **★★☆☆☆** | 把 `write-gate.ts` 接入 `workspace-fence.ts` / `compliance-guards.ts`；在工具面用 `createIfAbsent` + `(hostId, epoch)` 认领校验补防同角色双门；补齐 `authorship-audit.ts` 对 `apply_patch` 与 `final.md` 的核查及真双进程 `fs-local` e2e lane | 可不依赖 0.3.0 择机小修，但不解决跨主机需求 |
| **路线 3（若未来确需多台独立主机各自跑 Host 的首选）** | **每 Host 独立本地盘 + 宿主层异步同步（Git / 对象存储条件写）** | **★★★☆☆** | 每台主机维持完整本地 `company-workspace/`（`compliance-guards` 与宿主 `node:fs` 全线天然闭环，无需改 `node:fs`）；利用本仓「**全员零 Shell** + 产物按角色分路径 + `final.md` 独占」特点，在宿主层做 Git 按角色路径 fast-forward push 或对象存储 `If-None-Match` / `If-Match(ETag)` 同步 | 避开 NFS/SMB 锁语义地雷与 `fs-ssh` 撕裂；无需自定义 `ctx.fs`。**前提**：需用户同意引入最小外部同步介质（私有 Git 远端或对象存储桶）及断网冲突合并规程 |
| **路线 4（不推荐）** | 自建远端 `ctx.fs` + 中心文件/锁服务 + 多租户权限层 | **★★★★★** | 重写 `packages/company-pack/src/host/` 全部 31 个文件的 `node:fs` 调用改为走异步 `ctx.fs`，再自建带 fencing 存储后端 + web 文件观察替换 + 用户/审批路由插件 | 同时撞穿本仓 `node:fs`、DSH `web-app` 本地假定、上游 owner-only 审批天花板与两份 `notes/rejected/` 裁决，ROI 极低 |

### DSH 0.3.0 正式版落地后的重启评估清单（给未来接手者）

1. **先定场景，不先定技术**：确认用户真实的远端需求属于「多个同事远程连上同一家云端/团队主机一起经营（→ 走**路线 1**）」还是「多个隔离运行空间各自在自己机器跑 Host 再汇聚交付物（→ 评估**路线 3**）」。
2. **对照 0.3.0 正式版复核 RC 变化**：重点核对 `@deepseek-ai/dsh-client-remote-connection`、`@deepseek-ai/dsh-tool-session-control`、`@deepseek-ai/dsh-fs-exec-host`、`LiveShare` 审批策略，以及 `working_directory` / 委派 `cwd` 移除对 `workspace-fence` / `compliance-guards` / `prd-gate` 的迁移要求。
3. **先过 0.3.0 基线适配（须经人类显式指令同步后），再验证路线 1**：在人类批准迁移至 0.3.0 并跑通单机既有门禁/测试后，先做一次小规模路线 1 验证（单远端 Host + 设备配对 + 两浏览器门用 `session_send_message` 自动跨门接力，同时检验同角色双开防撞）。
4. **仅当出现真实「多 Host 独立本地盘」业务刚需时，才立项评估路线 3**：不得只因「以后可能有多台机器」预建同步基础设施（沿用 2026-10-10 用户 `4 × A` 裁决）。
5. **随时可独立立项清理的三个本仓遗留小缺口**：见 §0 备忘（`write-gate.ts` 接入工具闸门、`authorship-audit.ts` 补齐 `apply_patch` 与 `final.md` 写入者检查、`multi-human-runbook.md` / 双进程 `fs-local` 回归精度对齐）。
