---
status: 调研中
opened: 2026-12-13
---

# 远端多角色协作：常驻分身 + 两档自主 + Sync Hub 候选架构（v3.0 · 推敲打磨中）

> 问题：现有虚拟公司（[`packages/company-pack`](../../../packages/company-pack/src/README.md) `0.14.1` 运行于 `vendor/dsh` `dsh-v0.3.0-rc.2`）仅支持「单机单 DSH Host + 共享目录 + 各自开根会话门」的政策级协作（无隐私隔离、无跨机互斥）。如何在严格不改 `vendor/dsh/` 的前提下，演进为「每位高管的数字分身与私有培养沉淀 24×7 常驻、个人电脑仅作遥控器、合盖期间可按两档安全自主响应、~80% 现有资产无缝复用、且本地 Mac 单机舒适同构开发」的远端多角色协作架构？
> 消费者：—（用户口头委托持续推敲，尚未立项或改动运行时代码）
> 产出的卡：—
> 当前状态：**推敲打磨中（待第二位独立架构师评审合议后由用户拍板）**。当前 v3.0 候选方案已完成两轮内部 10 路红队（v2.0 42 项 + v3.0 `25 P0 + 22 P1 + 13 P2 = 60` 项）、8 组本地探针及两代内部黑盒盲审（v2 R3 `PASS` + v3 R3 `PASS`）形成内部自洽基线，但**尚未定案**；本轮已补全冷启动上下文并同步修复自审发现的内部口径张力，待与外部独立评审意见合并后再决定是否立项推进。**外部独立评审 R1 已交付**（[2026-12-17-independent-review-r1.md](2026-12-17-independent-review-r1.md)：方向认可、建议收薄内核并改走 DSH 原生 subagent provider 缝，附 keyless 真节点实验），待与另一份评审合议。

## 给外部评审的冷启动上下文

### 1. 我们要解决什么问题（背景与 6 条核心诉求）

- **起点资产与演化脉络**：本仓已建成完整单机虚拟公司插件 `packages/company-pack`（`0.14.1`，`11` 个 preset = `6` 高管 + `5` 辅助角色、制度手册与 [`seed.json`](../../../packages/company-pack/content/kb-setup/seed.json) `17` 份模板、私有培养体系 `<DSH_HOME>/company/methods/<role>/`、Web UI 与 `prd-gate`/`workspace-fence` 等门禁），其单机多人协作合同见 [multi-human.md](../../../docs/contracts/multi-human.md)（仅靠习惯分工，无安全隔离）。本题于 2026-12-13 在旧 pin `dsh-v0.2.2-rc.5` 开题 → 2026-12-14 因单机阻塞与 `0.3.0` 将至暂停 → 随仓升 pin 至 `dsh-v0.3.0-rc.2`（`3c8592f5417a5cb74e52832ac656260f3a3b58ee`）后重启推敲：先用 `Probe 1A` 证伪 v1 嵌套 `.git` 共享仓（`X-07`），再将 v2「PC 当活跃节点 + 全动作阻塞等人工点击（`X-09`）」升级为当前 **v3.0 候选方案**。
- **6 条核心用户诉求**：
  1. **真隐私隔离的多人协作**：各角色私有草稿、工作日记、个人培养方法对他人物理不可见；他人仅能读取主动挂出的 `interface.md`、获授权共享交付物与有权限往来的信件。
  2. **写字楼常驻分身 + PC 只作遥控器**：每个高管分身及其多年培养沉淀 24×7 常驻独立节点；个人电脑、家里电脑或换一台全新 Mac 只作浏览器遥控器，合盖或丢机不失联、不丢培养。
  3. **合盖自主响应 + 两档安全兜底**：PC 合盖离线时，常规咨询/审阅/初稿可安全唤醒分身并带 `[非终局]` 标直接答复（第一档）；碰红线、签字、定稿或承诺放行时绝不死等浏览器，而是做完功课非阻塞挂起进次日晨报，等本人次日任意电脑一键审批或纠偏沉淀进 `/cultivation`（第二档）。
  4. **顺着 DSH 0.3.0 长出来、~80% 存量复用**：不是另起炉灶重造新系统，而是最大化复用 DSH `0.3.0-rc.2` 原生常驻/配对/Cookie/唤醒/`subagent` 能力与现有 `company-pack` 沉淀。
  5. **Mac 单机一条命令舒适联调 + 云端仅部署差异**：一台 Mac 上一条命令拉起模拟全网、单浏览器多标签不串号、× 掉 CFO 标签页即可测合盖唤醒，且业务代码与云端上线零差异。
  6. **跨节点并发互斥、版本一致与崩盘幂等恢复**：绝不因多节点并发写坏文档、发重复回复或读到残缺状态。

### 2. 期望的硬约束与红线（C1–C6，详见正本 §0.1）

| 编号 | 硬约束 | 核心红线与事实出处 |
|---|---|---|
| **C1** | **`vendor/dsh` 绝对零字节只读** | 严禁修改、打补丁或分叉 `vendor/dsh/`（`3c8592f5417`）；上游缺口（如 `MarkdownDelegate` 无远端图片钩子、`gateway/src/index.ts:666-673` `pendingRemoteEvents` 不查 `hasLiveClient()`）只能在 `company-pack` 绕开并单独登记 |
| **C2** | **DSH 原生 & 现有资产复用优先 + `v1` 零破坏** | 必须保留 `layoutVersion: 1` 单机模式既有行为与测试全绿；自己带 `worker-*` 继续走原生 `subagent`，仅把跨高管协作与跨进程同步抽薄 |
| **C3** | **无重型外部中间件 & 保留人类可读文件契约** | 不引 Redis / Kafka / 外部重型 RDBMS / K8s；保留 `.dsh-company/` 目录文件可审阅与 `present` 交付模型 |
| **C4** | **机制强隔离 + 零 `tool-bash` + M0 安全先行** | 无人值守防泄密/防死循环绝不靠 Prompt 自觉；全部 preset 永久零 `tool-bash`；动远端前必先清零现有单机 M0 债务（`~/` 围栏 0-Day、`glob/grep` 无 `path`、SSRF 等） |
| **C5** | **仓内既有结构门禁与 ADR 护栏** | 严守 [`handbook-budget.ts`](../../../checks/gates/handbook-budget.ts)（`ceo` `0 B` / `vp-eng` `9 B` 人设与 `399 B` 真实常驻余量）、[`client-ui.md`](../../../docs/contracts/client-ui.md) 禁碰槽位、[`runtime.md`](../../../docs/contracts/runtime.md) 封闭八槽（绝不碰 `~/.dsh` 与 `3080`）、[`dev-product-parity.md`](../../../docs/guides/dev-product-parity.md)；正式按 ADR 核销 [`2026-09-26`](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md) 与恪守 [`2026-09-29`](../../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md) |
| **C6** | **证据分层诚实披露** | 严格区分「源码事实」「真实模块本地探针」「独立模拟脚本（`Probe V3-3`）」「云端未实测项（M3 反代/真机 QR/完整 3 节点内存）」，不将模拟脚本冒充为全链路实跑 |

### 3. 最希望外部独立评审重点挑战的 6 个真问题（R1–R6，详见正本 §7.1）

1. **`R1` · 最小内核与反过度设计**：`Sync Hub` + 双根会话 + 两档自主 + 因果链 DAG + 晨报 + `node-state.sqlite` 这套总复杂度是否偏重？站在 DSH 0.3.0 上，有没有再砍掉一层但依然不丢隔离与两档自主的更薄方案？
2. **`R2` · `layoutVersion: 2` 路径映射张力（`2A` vs `2B`）**：本轮自审显性标出——现有 `presets/`（28 文件 / 143 处）与 `content/`（26 文件 / 113 处）硬编码了 `.dsh-company/kb/...` 与 `.dsh-company/deliverables/...`，且 `ceo` 人设余量 `0 B`。应选 **方案 2A**（物理拆 `private/` + `shared/`，适配指引但不能挤爆人设预算）还是 **方案 2B**（保留 `.dsh-company/` 原位路径 + `resolveCompanyLayout` 宿主路径归属清单实现近零改）？
3. **`R3` · 两档自主权的现实误动作与软泄密边界**：关键词承诺扫描 + 静态 DLP 能否可靠兜住中文隐晦承诺（如「原则上没问题」）与间接数值转述？一期应直接开放初稿与咨询，还是保守提供只读咨询白名单 / `tier1Scope` 开关？
4. **`R4` · 「一人一常驻容器」vs「创业期一人兼多角」**：生产按角色还是按真实成员拆容器？如何兼容单人兼两角同时不重踩单容器多租户与 `~/`/`skills` 混串？
5. **`R5` · DSH 0.3.0 原生包有无漏借力或误判**：`dsh-im` / `dsh-webhook` / `storage-sqlite` / `remote-access` 在当前判断中被归为不可直接跨 Node 隔离或辅助用途，外部评审可从源码复核是否存在被低估的原生切入点。
6. **`R6` · `M0 → M3` 切片节奏**：现有 `M0 → M3` 四段划分是否合理？能否把最短可验证跨节点协作价值提前（如先做 `M0 + 跨节点邮局/只读共享`，还是先夯实两档隔离地基）？

## 当前保留材料与阅读顺序

| 顺序 | 文件 | 定位与内容 | 日期 |
|---|---|---|---|
| 1 | [2026-12-16-dsh-030-unified-node-architecture.md](2026-12-16-dsh-030-unified-node-architecture.md) | **v3.0 候选架构方案正本（推敲打磨版）**：问题与 `C1–C6` 硬约束、写字楼模型、DSH 0.3.0 原生 4.5 项与 80% 留用 / 4 关节迁移（含 `2A` vs `2B` 张力）、Mac `dev:team`、合盖两档与晨报、四防线、上云 5 暗坑、完整契约、`R1–R6` 与 `D0–D6`、证据分级边界 | 2026-12-16 |
| 2 | [2026-12-16-adversarial-stress-test-verdict.md](2026-12-16-adversarial-stress-test-verdict.md) | **内部两轮红队与内审记录（供外部复核对照）**：留存 v2.0 42 项 + v3.0 60 项红队指控、8 组探针实测数据（含真实模块 vs 模拟边界）、v3 内审三轮闭合及提交外审前自审修订日志 | 2026-12-16 |
| 3 | [ux/unified-architecture-explainer.html](ux/unified-architecture-explainer.html) | **离线交互全景图解（HTML + SVG）**：`C1–C6` 速览条 + 6 个分页 +「全部展开对比」+ 7 张原创 SVG，涵盖 80% 留用/4 关节（含 `2A/2B`）、Mac 3 标签、合盖两档、四防线、云端 5 暗坑、待挑战议题 `R1–R6` 与 `D0–D6` | 2026-12-16 |
| 4 | [2026-12-17-independent-review-r1.md](2026-12-17-independent-review-r1.md) | **外部独立评审 R1（待合议）**：v3 对/重/错/漏逐项裁决；keyless 真节点实验 E1–E4（两节点 subagent provider 跨席位咨询 2 秒闭环、无浏览器阻塞工具行为、值班盘围栏矩阵）；收薄方案（席位表 + `company-node` provider + 值班外壳 + 薄前台）、R1–R6 回答、S0–S4 切片与 Q1–Q5 待拍板 | 2026-12-17 |

## 已评估路线归类（X-01 ~ X-09，欢迎外部评审复核前提）

| 路线编号 | 候选架构路线 | 当前判断 | 核心否决或演进原因（详情见正本 §6） |
|---|---|---|---|
| `X-01` | 单权威 Host + 全员 `remote-connection`（Owner Peer）连入 | **已否决** | 全员共用 Owner Cookie，会话与私有空间隐私归零 |
| `X-02` | 单 Host 内 `remote-access` / `LiveShare` 非 Owner 隔离 | **已否决** | Gateway 写死仅 `owner` 可答审批，附件全局一体，`LiveShare` 缺工具与 Relay |
| `X-03` | 多独立 Host 挂载 NFS/SMB 共享盘 + 原生乐观锁 | **已否决** | `fs-local` 限单进程、跨进程必互踩；本地共享目录属假等价 |
| `X-04` | 用 `fs-ssh` / `fs-exec-host` 远程读写同一公司盘 | **已否决** | `src/host/` 有 `31` 个（全 `src/` `32` 个）直调 `node:fs` 模块绕开 `ctx.fs`，且不支持 watch/跨进程锁 |
| `X-05` | 引入独立 Redis TTL 锁 / Streams 守护进程 | **未采纳** | 属 [2026-09-29 Note](../../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md) 否决的 TTL 虚假互斥租约且增重型中间件负担 |
| `X-06` | 全盘放弃目录文件形态，改为外部数据库为主事实源 | **未采纳** | 推翻现行人类可读目录与 `present` 交付合同 |
| `X-07` | v1 初稿：嵌套 `.git` + 私有 Git 共享仓 + 可选 `pre-receive` Hook | **已否决** | Phase A 与 `Probe 1A` 击穿：SaaS 无 Hook 致毒头锁死、Trailer 伪造、信箱全员侧漏、嵌套仓危险、附件 404、CRLF 失真、非技术门槛极高 |
| `X-08` | 节点间经 `mcp` / `acp` / `dsh-im` / `ping` 点对点直连 | **未采纳** | 无内置 MCP Server、仅本地 stdio、对端离线即停且不过 NAT、`ping` 触发 403 |
| `X-09` | v2.0 过渡稿：支持成员笔记本作活跃节点 + 全动作阻塞等人工点击 | **已演进取代** | PC 合盖或换机器节点即失联、培养沉淀难跨设备随行；已升级为 v3.0 候选方案（常驻分身 + 两档自主 + 晨报 + 无人隔离防线） |
