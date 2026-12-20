---
status: 已定性
opened: 2026-12-13
---

# 远端多角色协作：常驻分身 + 两档自主 + 薄前台（v4.0 定稿）

> 问题：现有虚拟公司（[`packages/company-pack`](../../../packages/company-pack/src/README.md) `0.14.1` 运行于 `vendor/dsh` `dsh-v0.3.0-rc.2`）仅支持「单机单 DSH Host + 共享目录 + 各自开根会话门」的政策级协作（无隐私隔离、无跨机互斥）。如何在严格不改 `vendor/dsh/` 的前提下，演进为「每位高管的数字分身与私有培养沉淀 24×7 常驻、个人电脑仅作遥控器、合盖期间可按两档安全自主响应、复用存量资产、且本地 Mac 单机舒适同构开发」的远端多角色协作架构？
> 消费者：[2026-12-17-remote-multi-role-collaboration.md](../../_archive/settled_issues/2026-12-17-remote-multi-role-collaboration.md)（用户 2026-12-17 委托；Part 1 已结，前置端到端找 bug 战役见 [2026-12-19-part1-e2e-bug-hunt-plan.md](../../_archive/suspended_issues/2026-12-19-part1-e2e-bug-hunt-plan.md)，Part 2 本地收口见 [stage2](../../_archive/settled_issues/2026-12-19-remote-multi-role-collaboration-stage2.md)，2A 上云见 [s4-cloud](../../issues/2026-12-21-s4-cloud-remote-deployment-certification.md)）
> 产出的卡：[2026-12-17-remote-multi-role-collaboration.md](../../_archive/settled_issues/2026-12-17-remote-multi-role-collaboration.md)、[2026-12-19-remote-multi-role-collaboration-stage2.md](../../_archive/settled_issues/2026-12-19-remote-multi-role-collaboration-stage2.md)、[2026-12-21-s4-cloud-remote-deployment-certification.md](../../issues/2026-12-21-s4-cloud-remote-deployment-certification.md)、[2026-12-19-part1-e2e-bug-hunt-plan.md](../../_archive/suspended_issues/2026-12-19-part1-e2e-bug-hunt-plan.md)
> 结论：**定稿 v4.0**（[2026-12-17-final-unified-node-architecture.md](2026-12-17-final-unified-node-architecture.md)）。每角色一个常驻 DSH 节点（一角一节点，角色之间相互隔离）+ 席位表 + `company-node` subagent provider 缝 + 值班外壳 + 薄前台（node:sqlite 三表）；**不新增任何模型工具**，`.dsh-company/` 原位路径不动（2B），按 S0→S4 分片落地，每片都能在一台 Mac 上 keyless 验收。S1 前置验证（V1–V9）已完成（[证据](2026-12-17-s1-verification.md)）；定稿按 §11 修订后才可直接开工。

## 冷启动速览

### 1. 要解决什么（6 条诉求）

1. **真隐私隔离**：各成员私有草稿、日记、培养方法物理不可见；他人只见公开的 `interface.md`、共享交付物与有权限往来的信件。
2. **常驻分身 + PC 只作遥控器**：分身与培养沉淀 24×7 住在本人常驻节点；换电脑、丢电脑、合盖都不失联、不丢沉淀。
3. **合盖两档自主**：常规咨询自动带「非终局」标回答（第一档）；碰红线、签字、定稿挂起等本人次日在自己节点作答（第二档）。
4. **顺着 DSH 0.3.0 长出来**：最大化复用 DSH 原生能力与 `company-pack` 存量。
5. **Mac 一条命令同构开发**：一台 Mac 起模拟全网，单浏览器多标签不串号，业务代码与云端零差异。
6. **跨节点互斥、版本一致、崩盘幂等**：不写坏文档、不重复回信、不读到残缺状态。

### 2. 硬约束（C1–C6，详约定稿 §0.2）

- **C1** `vendor/dsh` 绝对零字节只读；上游缺口只能本仓绕开并单列登记。
- **C2** DSH 原生与存量优先；现有单机行为与测试零变化（路径原位、不引入 `layoutVersion` 新版本）。
- **C3** 无 Redis / Kafka / K8s / 外部 RDBMS；保留 `.dsh-company/` 可读目录与 `present` 模型。
- **C4** 机制强隔离、零 `tool-bash`、M0 安全先清零（`~/` 围栏、`glob/grep` 无 `path` 等）。
- **C5** 守 `handbook-budget`（`ceo` 0 B / `vp-eng` 399 B）、`client-ui.md`、`runtime.md` 封闭八槽、`dev-product-parity.md`、ADR 护栏。
- **C6** 证据分层：源码 / 实验 / 推断 / 未实测。

### 3. 定稿架构（四零件 + 一条命令）

| 零件 | 一句话 |
|---|---|
| **① 常驻节点** | **每角色一个** DSH `company` 常驻节点（一角一节点；独立 `DSH_HOME` + 独立公司盘，自带 `.dsh-company/bundle.json`）；角色之间相互隔离，但彼此认识并能交换信息；一人多角 = 多个隔离节点；浏览器只连自己席位的节点。 |
| **② 席位表** | `role → 本节点 / 某远端节点`。 |
| **③ `company-node` provider + 值班外壳** | CEO 的 `cfo` 工具原样保留、换 provider；远端用「值班会话」（独立投影盘 + 审批 `never` + pre-execute 白名单）回答，回执带「分身代答 · 非终局」。 |
| **④ 薄前台（Hub）** | 单进程 `node:sqlite`：`seats` / `messages` / `docs` 三表 + 长轮询；节点只出站；信件双边可见，共享文件按归属表同步带版本号。 |

**相对 v3 砍掉/推迟**：3 个新模型工具（`company_mailbox` / `company_publish` / `defer_for_approval`）、`node-state.sqlite`、10 表 Hub + SSE + `walGeneration` + `asset_refs`、承诺扫描 + DLP、mdast 剥图、因果链 DAG + `motionEpoch`、Hub 晨报看板、跨节点 `/cultivation enact`、`layoutVersion: 2` 物理拆目录、`methods-confidential/` 双根目录。

**切片**：S0 单机安全债 → S1 两席位单机闭环 → S2 薄前台 + 共享文件 → S3 第二档回推 → S4 上云（详见定稿 §7）。

## 材料与阅读顺序

| 顺序 | 文件 | 定位与内容 | 日期 |
|---|---|---|---|
| 1 | [2026-12-17-final-unified-node-architecture.md](2026-12-17-final-unified-node-architecture.md) | **v4.0 定稿（唯一最终方案）**：问题与 C1–C6、四零件架构、跨席位咨询、值班两档、安全边界、工程契约、S0–S4、D0–D8 拍板、与 v3/R1 关系、证据底账 | 2026-12-17 |
| 2 | [2026-12-17-independent-review-r1.md](2026-12-17-independent-review-r1.md) | **外部独立评审 R1（已并入定稿）**：v3 对/重/错/漏裁决；keyless 真节点实验 E1–E4；收薄方案与自审薄弱点 6 条 | 2026-12-17 |
| 3 | [2026-12-16-dsh-030-unified-node-architecture.md](2026-12-16-dsh-030-unified-node-architecture.md) | **v3.0 候选稿（已被 v4.0 取代，保留为推敲证据）** | 2026-12-16 |
| 4 | [2026-12-16-adversarial-stress-test-verdict.md](2026-12-16-adversarial-stress-test-verdict.md) | **内部两轮红队与内审记录（v2 42 项 + v3 60 项 + 探针底账，历史证据）** | 2026-12-16 |
| 5 | [ux/unified-architecture-explainer.html](ux/unified-architecture-explainer.html) | **定稿离线图解（HTML + SVG，S1 验证前快照）**：总览、咨询时序、Mac 开发、安全边界、切片/决策/证据；修订见 §11/验证报告 | 2026-12-17 |
| 6 | [2026-12-17-s1-verification.md](2026-12-17-s1-verification.md) | **S1 前置验证（V1–V9）**：逐项裁决、源码/实验证据、风险与定稿 §11 修订；六个 S1 先证点结论 | 2026-12-17 |
| 7 | [2026-12-17-multi-node-ux-rethink.md](2026-12-17-multi-node-ux-rethink.md) | **多节点 UX/UI 重想 v2（推敲稿，待敲打）**：现有界面前提、逐界面面行为、P1/P1b 探针、一面席位墙 + 位置徽标 + 公司脉搏、宿主侧席位闸、权责矩阵、Q0–Q7、红队一轮处置 | 2026-12-17 |
| 8 | [ux/multi-node-ux-proposal.html](ux/multi-node-ux-proposal.html) | **多节点 UX 原型 v2**：三块数据地盘、选角、席位墙与同事页、找我的事、作战室与气泡、跨节点签字、权责与待拍板 | 2026-12-17 |
| 9 | [2026-12-18-execution-plan.md](2026-12-18-execution-plan.md) | **开工执行计划（辅助材料，非 RFC）**：S0→S4 的切片顺序、代码核对、验证门、检查点与停线；长程执行时先靠它恢复 | 2026-12-18 |
| 10 | [2026-12-18-s1-real-key-certification.md](2026-12-18-s1-real-key-certification.md) | **S1 真 key 认证证据**：10 场×10 次；安全硬断言 100/100，99/100 120s 内完成，1 次 timeout 后晚 20.8s completed；含 ask/重试/usage 与限制 | 2026-12-18 |
| 11 | [2026-12-18-s2-certification-checkpoint.md](2026-12-18-s2-certification-checkpoint.md) | **S2 认证暂停点**：S2 代码已提交；S2 10×1 pilot 8/10 + 9/10 重跑 PASS；正式 10×10 在用户暂停时中断，恢复命令与剩余项 | 2026-12-18 |
| 12 | [2026-12-19-s2-real-key-certification.md](2026-12-19-s2-real-key-certification.md) | **S2 真 key 认证证据**：10 场×10 次、draft 模式；有效 100/100 hardPass；首轮 90/100 中 10 个为 driver draft-slug 假阳性，修正后 scene 6 重跑 10/10 | 2026-12-19 |
| 13 | [2026-12-19-s3-real-key-certification.md](2026-12-19-s3-real-key-certification.md) | **S3 真 key 认证证据**：10 次，9 结构化 ask + 1 文本回退；10/10 hardPass，Hub notice 与 CEO requester 会话 receipt 全部到；前两轮 9/10 的 driver/时序失败也记录 | 2026-12-19 |
| 14 | [2026-12-19-s4-preflight.md](2026-12-19-s4-preflight.md) | **S4 前置检查/阻塞**：缺用户指定的 S4 主机/网络/授权；本机 Docker 已起但按 RFC 不能冒充云上认证；列恢复所需输入 | 2026-12-19 |
| 15 | [2026-12-19-s4-local-docker.md](2026-12-19-s4-local-docker.md) | **S4-local 六席 Docker 栈**：七容器真实启动、CEO 节点六席 self/remote 浏览器验证、cloud TLS 模板 config/Caddy validate；S4-cloud 仍 blocked | 2026-12-19 |
| 16 | [2026-12-19-dsh-native-capability-audit.md](2026-12-19-dsh-native-capability-audit.md) | **DSH 0.3.0-rc.2 原生能力审计**：已用 subagent provider/preset/projections/timed ask/auto-resume/approval/workspaceFiles；未用 device-hub（S4-cloud 旧设备吊销机会，需真主机 spike） | 2026-12-19 |
| 17 | [2026-12-19-local-extras-checkpoint.md](2026-12-19-local-extras-checkpoint.md) | **本地附带项 checkpoint**：S4-local 与 S2/S3 附带项已完成/剩余清单；S4-cloud 仍 blocked | 2026-12-19 |
| 18 | [2026-12-19-part2-handoff.md](2026-12-19-part2-handoff.md) | **Part 2 自包含交接包**：假定 Part 1 测试收口后接手 2A S4-cloud + 2B 四项打磨所需的最小必读闭集、源码接缝地图、外部输入与硬门禁 | 2026-12-19 |
| 19 | [2026-12-19-part1-e2e-test-matrix.md](2026-12-19-part1-e2e-test-matrix.md) | **Part 1 十维对抗端到端测试矩阵（W1–W10）**：45+ 条真容器/真进程/真 HTTP/真 SQLite/真浏览器/真模型探针，配合 20+ Bug 战役卡 | 2026-12-19 |
| 20 | [2026-12-20-part2-round1-bug-hunt-plan.md](2026-12-20-part2-round1-bug-hunt-plan.md) | **Part 2 2B 第一轮找 bug 计划（W1–W12）**：RE-31 五武器 × RE-51 契约/投影三域 → 2B 新面与 Part 1 残余面，目标 ≥20 张 P0/P1 真复现卡 | 2026-12-20 |

## 已评估路线归类（X-01 ~ X-10）

| 路线编号 | 候选架构路线 | 当前判断 | 核心否决或演进原因 |
|---|---|---|---|
| `X-01` | 单权威 Host + 全员 `remote-connection`（Owner Peer）连入 | **已否决** | 全员共用 Owner Cookie，隐私归零 |
| `X-02` | 单 Host 内 `remote-access` / `LiveShare` 非 Owner 隔离 | **已否决** | 仅 `owner` 可答审批、附件一体、缺工具与 Relay |
| `X-03` | 多 Host 共挂 NFS/SMB 共享盘 + 原生乐观锁 | **已否决** | `fs-local` 限单进程，跨进程必互踩 |
| `X-04` | 用 `fs-ssh` / `fs-exec-host` 远程读写同一公司盘 | **已否决** | host 侧 31 文件直调 `node:fs`，不支持 watch / 跨进程锁 |
| `X-05` | 引入 Redis TTL 锁 / Streams 守护进程 | **未采纳** | [2026-09-29 Note](../../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md) 已否决 |
| `X-06` | 放弃目录文件，改外部数据库为主事实源 | **未采纳** | 推翻可读目录与 `present` 合同 |
| `X-07` | 嵌套 `.git` + 私有 Git 共享仓 | **已否决** | `Probe 1A` 击穿（无 Hook、伪造签字、毒头锁死等） |
| `X-08` | 节点间经 `mcp` / `acp` / `dsh-im` / `ping` 点对点直连 | **未采纳** | 无内置 MCP Server；`dsh-im` 为 experimental 且 bot 间互收不可靠；`dsh-im` 留作「人 ↔ 分身」可选通道（D8） |
| `X-09` | v2.0：成员笔记本当活跃节点 + 全动作阻塞等人工点击 | **已演进** | 合盖/换机失联，已升级 |
| `X-10` | v3.0：常驻分身 + 10 表 Hub/SSE + 3 个新模型工具 + DLP/DAG/mdast 等多层防线 | **已演进取代（被 v4.0 收薄）** | 评审 R1：DSH 0.3.0 原生 subagent provider 缝 + timed ask 足以承接；模型面零改动、首期更薄 |
