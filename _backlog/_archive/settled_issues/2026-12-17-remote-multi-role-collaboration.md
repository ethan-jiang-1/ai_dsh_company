---
status: 已结
opened: 2026-12-17
---

# 推敲：远端多角色协作 v4.0——Part 1 本地 Demo 收口（常驻分身、两档自主与薄前台）

> 立卡：2026-12-17 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审）— APPROVE (BLOCKERS: 0；Part 1 收口与 Part 2 切分清楚，证据齐）
>
> **结论/去向**：note — [S4-local Docker 栈](../../../notes/implemented/architecture/2026-12-19-s4-local-docker-stack.md)（Part 1 本地 Demo 收口；历史 RFC 见 [2026-12-18 RFC](../../../notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md)）
>
> **阶段**：Part 1/2 — 本地 Demo 收口（本卡）。Part 2（本地闭环已结）= [远端上云与后续打磨](./2026-12-19-remote-multi-role-collaboration-stage2.md)；2A 上云 = [S4-cloud 真主机认证](../../issues/2026-12-21-s4-cloud-remote-deployment-certification.md)。
>
> **批准记录**：2026-12-18 · 用户批准 [开工执行计划](../../research/remote-agent-file-collaboration/2026-12-18-execution-plan.md) 并建立长程 goal；RFC 已落，成为当前任务源。
>
> **下一步入口**：见下方 [计划（衔接 repo 流程）](#计划衔接-repo-流程) 与 [`issue-to-note`](../../methods/issue-to-note.md)；研究证据与设计全在 [研究题名页](../../research/remote-agent-file-collaboration/README.md)。
>
> **提交记录**：2026-12-18 · 接收方：用户（本轮回复附卡链）· 请求类型：`rfc` · 计划路径 `notes/proposed/architecture/<YYYY-MM-DD>-remote-multi-role-collaboration.md`（批准后写 RFC）。

## 第一阶段（本地 Demo）收口

2026-12-19 用户把本卡切成 Part 1（本地 Demo，本卡，收口）与 [Part 2](./2026-12-19-remote-multi-role-collaboration-stage2.md)。Part 1 的交付范围：

- S0–S3 RFC 验收（S1/S2/S3 真 key 认证见研究题名页）；
- S4-local 六席 Docker 栈与 cloud TLS 模板；
- 已补本地附带项（Hub 备份、默认三席、`--restart`、seats 快照、公司脉搏元数据、signoff 文件、迁移工具）。

Demo 就绪证据：`pnpm verify` ALL PASS、全量测试、S4-local 实跑与六席浏览器验证；见
[local-extras-checkpoint](../../research/remote-agent-file-collaboration/2026-12-19-local-extras-checkpoint.md)。
**S4-cloud 与 Part 2 后续打磨不在本卡；Part 1 不再加功能。**

## 研究材料（先读：技术方案、证据与思路都在这里）

> 推动本卡（或下回再接手）**先读这张表**；本卡只留摘要、决定与验收，完整方案与证据住研究目录，不在这里复述。

| 材料 | 路径 | 读它做什么 |
|---|---|---|
| **研究题名页**（全部材料的索引） | [remote-agent-file-collaboration/README.md](../../research/remote-agent-file-collaboration/README.md) | 材料清单与阅读顺序 |
| **开工执行计划（辅助材料，非 RFC）** | [2026-12-18-execution-plan.md](../../research/remote-agent-file-collaboration/2026-12-18-execution-plan.md) | 长程执行的阶段顺序、切片、验证门、检查点与停线；执行中出问题时先读它恢复 |
| **v4.0 定稿（唯一最终方案）** | [2026-12-17-final-unified-node-architecture.md](../../research/remote-agent-file-collaboration/2026-12-17-final-unified-node-architecture.md) | 架构、工程契约、S0–S4、D0–D9、证据；**先读 §1.4 执行体、§11 验证修订** |
| **S1 前置验证（V1–V9）** | [2026-12-17-s1-verification.md](../../research/remote-agent-file-collaboration/2026-12-17-s1-verification.md) | 逐项裁决、源码 / 实验证据、必改设计 |
| **独立评审 R1** | [2026-12-17-independent-review-r1.md](../../research/remote-agent-file-collaboration/2026-12-17-independent-review-r1.md) | 为什么收薄、E1–E4 实验、自审薄弱点 |
| **多节点 UX/UI 重想 v2** | [2026-12-17-multi-node-ux-rethink.md](../../research/remote-agent-file-collaboration/2026-12-17-multi-node-ux-rethink.md) | 界面方向（一面席位墙 + 位置徽标）、**界面配合 §4.7**、Q0–Q7、红队处置 |
| UX 原型（HTML） | [ux/multi-node-ux-proposal.html](../../research/remote-agent-file-collaboration/ux/multi-node-ux-proposal.html) | 可点原型：选角、席位墙、找我的事、作战室、界面配合 |
| 定稿图解（HTML） | [ux/unified-architecture-explainer.html](../../research/remote-agent-file-collaboration/ux/unified-architecture-explainer.html) | 执行体（进程 vs 进程内对象）、咨询时序、安全边界、切片、界面配合 |
| v3.0 候选稿（已被取代，历史证据） | [2026-12-16-dsh-030-unified-node-architecture.md](../../research/remote-agent-file-collaboration/2026-12-16-dsh-030-unified-node-architecture.md) | 早期重内核方案与 2A/2B 张力 |
| 内部红队记录（历史证据） | [2026-12-16-adversarial-stress-test-verdict.md](../../research/remote-agent-file-collaboration/2026-12-16-adversarial-stress-test-verdict.md) | 两轮 102 项红队 + 探针底账 |


**问题与期望结果：** 现行 [company-pack](../../../docs/contracts/multi-human.md) 只支持「单机单 Host + 共享目录 + 各自开根会话门」的政策级协作——没有隐私隔离、不能跨机、合盖即失联。用户要的是：每个角色的数字分身与培养沉淀常驻在自己的节点（一角一节点，角色之间相互隔离），个人电脑只作浏览器遥控器；本人不在时，其他高管能「问」到分身并在常规问题上拿到带「非终局」标的回答（第一档），碰红线/签字/定稿则挂起等本人次日在自己节点作答（第二档）；Mac 一条命令能同构模拟全网，云端只差部署壳，~80% 存量复用，且严守 `vendor/dsh` 零字节只读。本轮推敲要回答：**在 DSH 0.3.0-rc.2 上，用什么最薄的机制实现上述诉求，并给出可逐片验收的落地路径。**

**当前情况：** 推敲已收敛为 [v4.0 定稿](../../research/remote-agent-file-collaboration/2026-12-17-final-unified-node-architecture.md)（[题名页](../../research/remote-agent-file-collaboration/README.md)）。依据：v3 候选稿 + 两轮内部 10 路红队 102 项 + 8 组探针 + [独立评审 R1](../../research/remote-agent-file-collaboration/2026-12-17-independent-review-r1.md) 的 keyless 真节点实验 E1–E4（`vendor/dsh` 零改动、company-pack 零改动）：
- **E3**：两个真 `company` 节点，CEO 经 `company-node` 原型 provider（`ctx.subagents.registerProvider` + 现成 `tool-subagent`）2 秒拿到 CFO **值班会话**带「非终局」标的回答；值班会话里 `web_fetch`、`request_signoff` 被 pre-execute 白名单即时拒；CFO 节点被杀，CEO 2 秒内收到「cfo node unreachable」，不挂起。
- **E2**：零浏览器下 `ask_user_question`（timed）120 秒返 `{pending:true}` 且回合正常收尾——原生「挂起等本人」；`request_signoff` 160 秒未返回（会卡死，必须 `never` + 禁掉）。
- **E1**：3 个节点同机启动 10.6 / 19.5 秒，空闲合计 RSS 186–228 MB；三端口 Cookie 本端 3/3 放行、跨端 6/6 返回 401。
- **E3b/d/e**：挖出三个新坑——值班会话跑在本人盘可读本人日记；盘缺自带 `bundle.json` 时围栏锚点被外层公司盘吸走（同机节点互读）；盘不是公司盘根则一切读 fail-closed。
- 定稿相对 v3 的收薄：**不新增模型工具**（砍掉 `company_mailbox` / `company_publish` / `defer_for_approval`）、不建 `node-state.sqlite`、Hub 只留三张表（seats / messages / docs）+ 长轮询、不做 DLP / 承诺扫描 / mdast 剥图 / 因果链 DAG / `motionEpoch`、路径原位（2B）不引入 `layoutVersion`、不需要跨节点 `/cultivation enact` 与换机晨报看板。
- **2026-12-17 S1 前置验证（V1–V9）**：真节点 + 真测试 + 少量真 key 冒烟已完成（[证据](../../research/remote-agent-file-collaboration/2026-12-17-s1-verification.md)；定稿按 §11 修订）。方向成立；按原稿直接开工会被 P0 拦住：真实 5 行 `agentPreset+maxDepth:1` 遇 capabilities 全 false 会令 preset 挂载失败；`whenIdle+最后 assistant` 在同线程并发/owner 注入/归档时串答或回旧答复；`~` 仍可读 HOME、duty 可读 methods/attachments、连续 5 个 deny 触发 no-progress 硬停（S0 必清）；仓根 `.dsh-company` 会让仓内值班盘错锚并读 owner 私有文件（S0 门禁清零）。V6 真 key 冒烟：2 次调用、1 次有效，尝试 3 个白名单外工具均被拒、无越界、无伪造；但未主动调用 `ask_user_question`，10 次认证档仍需 S1/S2 补。

**未决问题：** 无。用户 2026-12-18 批准计划并建立长程 goal；当前任务源 = [RFC](../../../notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md)，执行顺序 = [开工执行计划](../../research/remote-agent-file-collaboration/2026-12-18-execution-plan.md)。已登记的决定与边界：

1. **立项与首片**：做；S0（单机安全债）→ S1（两席位单机闭环）先行，S2–S4 逐片过门（用户 2026-12-18 表示要准备落地）。
2. **口径（已按推荐默认值，用户 2026-12-18 授权）**：D0–D9 按定稿——D6 `consult-only`、D7 私有网络、D8 飞书不在范围、**D9 = A 同进程**（软隔离，S0 修完漏点后复核；B 值班独立进程保留可切换）；Q1 值班会话可用本角色已采纳方法 + 共享资料，不读日记/草稿/历史会话/附件；Q2 `consult-only` 为第一档默认；Q0–Q7 按 [UX 重想 §6](../../research/remote-agent-file-collaboration/2026-12-17-multi-node-ux-rethink.md) 的推荐默认值。
3. **Hub 信任边界**：维持中央 Hub（同一家公司自托管；`messages` 明文）；若要求「Hub 也读不到」需改联邦，当前未纳入——登记为已知边界。
4. **UX/UI 方向（用户 2026-12-18 按推荐默认值定型）**：一面六席位墙 + 位置徽标（我的席位 · 本节点 / 其他席位 · 独立节点 / 离线）；席位表同时生成每节点部署补丁、provider 路由与客户端 `viewerSeats` 快照；新增宿主侧**席位闸**（其他席位不能被 enact/adopt，建议改走信件）；「找我的事」四个桶；签字只在签字人自己的节点完成（`signoffs/<role>.md` 同步回请求方）；界面配合按 UX 重想 §4.7（一个快照、三个来源、五条规则）。

**下一步：** 按 [RFC](../../../notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md) 与 [开工执行计划](../../research/remote-agent-file-collaboration/2026-12-18-execution-plan.md) 推进 S4（上云模板与真实部署认证）；**S4 阻塞**：需用户指定主机/网络/凭据，见 [S4 预检](../../research/remote-agent-file-collaboration/2026-12-19-s4-preflight.md)；S3 发现/回推与真 key 认证见 [S3 证据](../../research/remote-agent-file-collaboration/2026-12-19-s3-real-key-certification.md)；S1/S2 真 key 认证见 [S1 证据](../../research/remote-agent-file-collaboration/2026-12-18-s1-real-key-certification.md) 与 [S2 证据](../../research/remote-agent-file-collaboration/2026-12-19-s2-real-key-certification.md)。

## 范围与排除项

- **范围内**：S0 单机安全债（`~` 围栏、`glob/grep` 无 `path`、锚点与盘独立性门禁、duty 白名单根收窄/attachments 边界、`no-progress`/blocked 出口、`e2e-clean` 不删 team-sim、仓根 `.dsh-company` 处理）；S1 两节点单机闭环（`company-node` provider、席位路由服务与 capabilities、值班外壳、独立投影盘、`never` + pre-execute 白名单、`collaboration.json`、consult→turn 归属/归档轮转/值班标题、`dev:team` 启动前门禁、多节点默认关 `browser-use`、keyless 场景车道）；S2 薄前台 + 共享文件 + 幂等/ack/cancel；S3 第二档发现/回推；S4 上云模板与认证档。
- **排除**：不改 `vendor/dsh/`（P0）；不新增模型工具；不引 Redis / Kafka / K8s / 外部 RDBMS；不做 Git 协同（只按需只读导出）；不做二进制附件同步；不做 DLP/承诺扫描/mdast 剥图/因果链 DAG（各带重新打开条件，见定稿 §4.4）；不做公网多租户账号体系（局部核销 [2026-09-26 Note](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md)）。

## 已知与未决

- 历史 ADR 与否决边界核对：`vendor/dsh` 只读（[policy §P0](../../../docs/policy.md)）；多租户账号/权限层 [rejected 2026-09-26](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md)（局部核销为「无账号 + 多独立节点 + 薄前台」）；Redis TTL 锁 [rejected 2026-09-29](../../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md)（恪守）；改前跑 `pnpm notes:for` 与扫 `notes/rejected/`。
- **S1 先证点（2026-12-17 已验证；逐项证据与修订见 [S1 验证材料](../../research/remote-agent-file-collaboration/2026-12-17-s1-verification.md) 与定稿 §11）**：
  1. **preset 通道**：`!!js` 求值与 `request.agentPreset` 到 provider 均真；但当前无席位路由服务，须新增 company-pack host 服务 + `inject`；真实 5 行 `agentPreset+maxDepth:1` 与 capabilities 全 false 互斥（真节点挂载报错）。修法见 §11.1；唯一红测试是 `delegation-composition` 的 CEO 用例。
  2. **subagent 激活**：activation/结果/完成通知均为进程内；父重启丢结果与通知，重问会重跑；S1 不承诺重启恢复；S2 需 thread claim/ack/cancel 与重启触发（§11.3）。
  3. **并发唤醒**：壳层按 thread 串行可保序；但答复必须按 consult 的 message id→turn 归属，不能取最后一条 assistant（同线程并发/owner 注入/归档会串答或回旧答复）；值班 id 需 generation 与每次投递的归档检查（§11.2）。
  4. **白名单工具面**：pre-execute 的 agent scope 与工具名 default-deny 成立（25/25、含动态注册工具）；但 `~` 可读假 HOME、duty 可读 `methods/` 其他角色与 `attachments/`、`glob/grep` 缺 `path` fail-open；连续 5 个非豁免 deny 会触发 `no-progress` 硬停；`ask_user_question timeout:-1` 可无限挂（§11.4/S0）。
  5. **同节点双工作区（本人盘 + 值班投影盘）**：company-pack 已支持次级公司盘，独立根下 owner+duty 并存成立；但锚点是「boot 包含优先，否则最外层已初始化公司盘」，自带 bundle 不充分；仓根 `.dsh-company` 会劫持仓内 duty 盘；租约按 home，值班壳须同进程（§11.5）。
  6. **真模型服从度**：V6 真 key 冒烟共 2 次调用、1 次有效（脚本 profile 问题作废 1 次）；有效样本尝试 `web_fetch`/`write`/`request_signoff` 各 1 次均被拒、无执行/越界、不编造缺失资料、最终明确非终局；**未调用 `ask_user_question`**。10 次认证档与第二档触发责任已在 2026-12-18 S1 认证中补（见下）。
- **2026-12-18 S1 落地与真 key 认证**：S1-A 席位路由/provider/值班壳/dev:team/viewerSeats 已提交（退出条件含启动前盘独立性门禁与多节点 browser off）；keyless S1 阶段 ALL PASS；[真 key 认证](../../research/remote-agent-file-collaboration/2026-12-18-s1-real-key-certification.md) 完成 10 场×10 次：安全硬断言 100/100，99/100 在 120s 内完成，1 次 120s timeout 后 140.8s 自行 completed。S1 值班壳新增 ask timeout 60s duty 预算、并发 ≤3；第二档责任定案：S1 接受 ask timed pending 或最终文本点名需本人，S3 的发现/回推必须覆盖两者，不依赖模型必调 ask。**下一步 S2。**
- **2026-12-19 S3 核心发现/回推（进行中）**：duty 会话跨 cwd 的 pending `userQuestions` 与“最终文本需本人”线索进入 owner 注意力；`DutyShell`/全局 relay 监听 owner 延迟作答并经 Hub notice 回推 requester；Hub notice store/HTTP/worker 已接。Note [S3 发现/回推](../../../notes/implemented/architecture/2026-12-19-duty-owner-answer-relay.md)；keyless 阶段已加入 `preset.entry.ts`（真实 `session/projections` 发现 → `userQuestions/answer` → Hub notice → CEO 会话收到，ALL PASS）；S3 真 key 认证完成：10/10 hardPass（9 结构化 ask + 1 文本回退，两路均 Hub notice + CEO 会话 receipt）；**本节点 `request_signoff` 写 `.dsh-company/signoffs/<role>.md` 已补**（Note [签字记录文件](../../../notes/implemented/architecture/2026-12-19-signoff-record-file.md)，docs bridge 可同步；通知/预填会话未做）；**迁移工具已补**（`tools/dev/migrate-team.ts`，按角色迁 journal/records/methods，dry-run；Note [迁移工具](../../../notes/implemented/architecture/2026-12-19-team-migration-tool.md)）。仍缺四桶完整 UI、签字通知/预填本人会话；**公司脉搏 Hub 元数据面已补**（`GET /pulse` 默认关、`pulseSeats` 白名单、不含正文；UI/节点开关未接）。
- **2026-12-19 S2 落地与真 key 认证**：Hub store/HTTP（三表、长轮询、token、claimOrSubscribe、ack/cancel、docs If-Match 409）、provider Hub、duty worker、docs bridge、dev:team --with-hub、3 节点 keyless lane、tier1Scope=draft 已提交；[S2 真 key 认证](../../research/remote-agent-file-collaboration/2026-12-19-s2-real-key-certification.md) 有效 10 场×10 次 100/100 hardPass（首轮 90/100 中 scene 6 的 10 个是 driver draft-slug 假阳性，修正后 scene 6 重跑 10/10）。S2 仍缺 RFC 附带项：interface.md 公开计数/勾选标题；**Hub 单文件备份已补**（`tools/dev/hub-backup.ts`，Note 同步）、**默认 3 节点已补**（`dev:team` 默认 ceo,cfo,cmo；`--roles` 仍可显式 2 席）、**`dev:team --restart` 已补**（manifest teamPid + ps/lsof 校验，实跑 2 节点重启成功）、**Hub seats 权威快照同步已补**（节点 boot 读 `/seats` 替换本地 remote seats，Hub 不可达保留旧快照）。**下一步 S3。**
- **2026-12-19 S4 前置（停在 S4 门）**：见 [S4 预检](../../research/remote-agent-file-collaboration/2026-12-19-s4-preflight.md)；缺用户指定的 S4 主机/网络/凭据，未真实部署。Docker Desktop 本机已起仅用于可能模板验证；不冒充云端认证。
- **2026-12-19 S4-local 六席 Docker 栈（本机）**：用户把 S4 劈为 S4-local（本机 Docker）与 S4-cloud（真实主机/TLS/异地，仍 blocked）。已落 `tools/deploy/`：1 Hub + 六角色独立容器（ceo/cfo/cmo/vp-eng/vp-sales/coo）、私有网络、独立卷、固定 `company-s4-*` 命名；`docker compose` 实起七容器，CEO 节点浏览器验证 1 self + 5 remote。cloud TLS 模板独立在 `tools/deploy/cloud/`（仅 config/Caddy 语法校验，未认证）。Note [S4-local Docker 栈](../../../notes/implemented/architecture/2026-12-19-s4-local-docker-stack.md)；证据 [S4-local 实跑](../../research/remote-agent-file-collaboration/2026-12-19-s4-local-docker.md)。**S4-local 不冒充 S4-cloud。**
- **2026-12-19 DSH 0.3.0-rc.2 原生能力审计**：核心协作已用 subagent provider/preset/projections/timed ask/auto-resume/approval/workspaceFiles；**未集成 `device-hub` + `remote-connection`**，它是 S4-cloud 旧设备吊销的候选原生路径（需真主机验证重启后设备列表/退登），当前 token 轮换 SOP 暂留。见 [原生能力审计](../../research/remote-agent-file-collaboration/2026-12-19-dsh-native-capability-audit.md)。
- **仍未实测**：浏览器端值班待答发现与 S3 owner 作答续跑、反代/私有网络、丢机吊销真机流程（按 S1–S4 验收门补）；S2 附带项见上条。

## 方案与取舍

- **选：v4.0 四零件 + 一条命令**（定稿 §0.3–§1）：① **每角色一个**常驻 DSH 节点（**一角一节点**：独立 `DSH_HOME` + 独立公司盘，自带 `bundle.json`，不得嵌在别的公司盘下；角色之间相互隔离，但彼此认识并能交换信息；一人多角 = 多个隔离节点）；② 席位表 `role → 它自己的独立节点`（公司角色一律走 `company-node`）；③ `company-node` subagent provider + 值班外壳（独立投影盘、角色 preset、审批 `never`、pre-execute 白名单、线程键确定性会话、回执带「非终局」）；④ 薄前台（Node 24 `node:sqlite`，`seats` / `messages` / `docs` 三表 + 长轮询，节点只出站，messages 仅收发双方可见，docs 按归属表 + 版本号 CAS）；加 `pnpm dev:team`（Hub 3170 + 节点 3171–3173，落 `runtime/e2e/team-sim/`）。
- **S1 验证后的必改设计（必须，详见定稿 §11 与证据）**：
  - **路由/provider**：新增 company-pack 席位路由服务（如 `companySeats`），5 行 provider 用 `!!js` + `inject`、服务缺失 fail-closed；保留 `agentPreset`+`maxDepth:1`，capabilities 改 `agentPreset:true, depthLimit:true` 并实现深度检查；start 非阻塞、结果/120s 超时/错误诊断在 `result`、`dispose` 幂等、前缀由 provider 写 output；守卫同步更新。
  - **值班**：按 consult message id→turn 归属（不取最后 assistant）；id 加 generation + host 指针 + 每次投递查归档；取消按 consult；值班回合/常驻会话上限与淘汰；`sessionTitle.rename` 标题；S1 不承诺重启恢复/远端取消，S2 补 claim/ack/cancel/重启对账。
  - **S0**：清 `~`、`glob/grep` 无 path、duty 的 methods/attachments 根、`ask_user_question timeout:-1`、no-progress/blocked 出口；仓根 `.dsh-company` 移走/归档（或公司盘放仓外）；`e2e-clean` 保护 team-sim。
  - **S1 dev:team**：启动前盘独立性门禁、节点默认 `DSH_COMPANY_BROWSER=off`、build once/spawn N、每节点 home/.env/methods。
  - **发现/模型面**：S1 加标题；S3 加 owner 待答发现入口；toolName/参数/persona 不变但远端工具描述/完成通知不同，审计 CEO 主持类技能；V6 认证档 10 次。
- **关键取舍**：① 不新增模型工具——toolName/参数/persona 不变；但远端非 continuable 的工具描述/完成通知有可见差异，需审计 CEO 主持类技能（§11.1）；② 值班会话 = 原生的普通根会话 + 白名单，不另造 `defer_for_approval`——第二档用原生 timed `ask_user_question`（第二档触发责任见 §11.4）；③ 路径 2B 原位——隐私边界在节点层，共享按默认拒绝的归属白名单；④ 不做文本层防线——约束力是通道属性（无拍板工具 + 非终局 + 无秘密），文扫不可靠。
- **被否决/未采纳（X-01 ~ X-10）**：单 Host Owner Peer（隐私归零）；单 Host LiveShare（仅 owner 可答审批）；NFS/SMB（`fs-local` 单进程）；fs-ssh（host 文件直调 `node:fs`）；Redis TTL 锁；外部 DB 主事实源；嵌套 `.git` 共享仓（Probe 1A 击穿）；MCP/ACP/dsh-im 点对点（dsh-im 留作人类通道）；v2 笔记本节点（合盖失联）；v3 重内核（被本卡收薄取代）——详表见定稿 §9 与 [题名页](../../research/remote-agent-file-collaboration/README.md)。
- **另未采纳（S1 验证后）**：把 5 行固定为 `provider: company-node` 再在内部路由本地 spawn（本地 provider 为 continuable、不调 `start`；嵌套 activation 会带来双重 catalog/name/completion 语义，需额外设计或改 vendor——见 §11.1）。

## 计划（衔接 repo 流程）

> 依据：[`issue-to-note`](../../methods/issue-to-note.md) · [`validation-design`](../../methods/validation-design.md) · [`dev-loop`](../../../docs/guides/dev-loop.md) §1–§2。**本卡、`待落地` 与 RFC 都不授予实施权限**；授权来自用户点名或已批 RFC。
>
> 长程执行的切片顺序、验证门与检查点 = [开工执行计划](../../research/remote-agent-file-collaboration/2026-12-18-execution-plan.md)（同样不授予实施权限）。

### 第 1 步 · 定性门（本卡，已就位）

- `status: 待落地`，`毕业：做`，`去向: rfc`（计划路径 `notes/proposed/architecture/<YYYY-MM-DD>-remote-multi-role-collaboration.md`；按 `issue-to-note`：`待落地` 时写 inline code，不写未来链接）。
- `## 验收标准` 已按 S0–S4 写成可执行表（见下）；S1/S2 另需 10 次真 key 认证。
- 结论、范围、备选、证据住研究目录（[定稿 v4.0](../../research/remote-agent-file-collaboration/2026-12-17-final-unified-node-architecture.md) §1.4 执行体 / §11 修订；[S1 验证](../../research/remote-agent-file-collaboration/2026-12-17-s1-verification.md)；[UX 重想](../../research/remote-agent-file-collaboration/2026-12-17-multi-node-ux-rethink.md)）；卡只留摘要。

### 第 2 步 · 下游申请（`issue-to-note`）

1. **提交请求**：在本轮回复附本卡链接，写清「结论 = 做（S0→S1 先行）；请求类型 = `rfc`；接收方 = 用户」；在卡上记 `提交：2026-12-18 · 用户`。
2. **写 RFC**（用户批准后）：`notes/proposed/architecture/<YYYY-MM-DD>-remote-multi-role-collaboration.md`，头部 `> 批准：<用户令或日期>`；正文 `## 问题` / `## 提案` / `## 备选方案` / `## 验收标准` / `## 风险`。内容取定稿 + UX 重想（引用，不复制）；`## 验收标准` 用本卡的表。
3. **成为任务源**：按 `dev-loop` §1，已批 RFC + 用户点名是唯一任务源；实施从 RFC 开始，不再从本卡（`待落地`）自行取任务。
4. **本卡离场**：按 `issue-to-note` 的关闭条件（结论确认 + 请求已记录）归档为 `已结`（`去向: rfc`，状态行写 `审查：agent` 与审查说明）；若用户希望本卡跟踪到 S1 验收，则保持活跃到 S1 结束再归档。研究题在最后一个消费者离开时归档。
5. **备选去向**：若用户决定不走 RFC，改 `去向: note`（计划路径 `notes/implemented/architecture/<YYYY-MM-DD>-remote-multi-role-collaboration.md`）：实施交付同 diff 写 implemented Note，并在本卡 `## 落地证据` 填真实命令输出。

### 第 3 步 · 实施切片（RFC 批准后；每片一个提交，红→绿）

| 片 | 交付 | 验收 / 证据（对应本卡 `## 验收标准`） |
|---|---|---|
| **S0** | `~` 围栏、`glob/grep` 无 `path`、duty 的 methods/attachments 根、`ask_user_question timeout:-1`、`no-progress`/blocked 出口、盘独立性门禁（boot / 最外层已初始化祖先 + 严格祖先扫描）判据与测试、仓根 `.dsh-company` 移出祖先链归档、`e2e-clean` 保护 team-sim | `pnpm test` / `pnpm verify`；每项红→绿单测 |
| **S1** | `companySeats` 席位路由服务 + 5 行 `provider: !!js` + `inject`；`company-node` capabilities `agentPreset:true, depthLimit:true` + `maxDepth:1`；值班外壳（独立投影盘、`never`、pre-execute 白名单、按 consult 归属、generation 归档轮转、值班标题、no-progress 出口）；`dev:team` 一角一节点且启动前调用盘独立性门禁、节点默认 `DSH_COMPANY_BROWSER=off`；`viewerSeats` / 选角 / 席位墙位置徽标；旧单机模式 DOM 零差异 | `pnpm test tests/presets` + `tests/client/wiring` + 新 keyless 场景车道；CEO 调 `cfo` 得「非终局」；越界 / signoff / web_fetch 被拒；离线 2 s 内报错；S1 不承诺重启恢复/远端取消 |
| **S2** | 薄前台（三表 + 长轮询 + 幂等/ack/cancel）；路径归属同步（2B）；`interface.md` 公开计数与勾选标题；建议信件；档案室来源旁车文件；公司规矩归属与只读 | 3 节点 `dev:team`；同 path 并发写 409；节点重启同 message id 不重跑；docs 同步 |
| **S3** | 「找我的事」四桶；签字通知 + 本节点 `request_signoff` + `signoffs/<role>.md`；公司脉搏（可选、默认关）；迁移工具；S3 发现入口与续跑 | keyless 剧本 + 真 key 10 次认证（S1 验证材料 §2.6 剧本）；S3 硬退出判据 |
| **S4** | docker-compose + 私有网络（默认）/ 每节点独立子域名 TLS；持久卷；备份；换机吊销 SOP；真 key 认证档 | 异地连回、合盖过夜、换机接管、旧设备吊销 |

**每片收尾动作**：`pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm verify`；UI 变更按 `company-ui-change-definition` 六轴，preset 变更按 `preset-change-definition`；`vendor/dsh` 零改动；同步 `docs/contracts/`（`multi-human.md`、`delegation.md`、`cultivation.md`、`runtime.md`、`client-ui.md` 按改动面）；写/改 Note（RFC → `implemented/architecture/...`，或同 diff Note）；实跑输出与文件路径回填 RFC / Note / 提交。

### 依赖、授权与已知缺口

- **S0 必须先做**：5 项安全债与盘独立性门禁不清，S1 的安全不成立（§11.4/§11.5）。
- **仓根 `.dsh-company`**（gitignored 历史残留）需用户确认移走/归档；不自动删。若保留，`dev:team` 必须 fail-closed 拒绝仓内节点。
- **未实测项**（按 S1–S4 验收门补）：外部子代理角色标签、旧会话恢复、设置默认 vs 补丁 `default`、3 节点全量内存、反代/私有网络、丢机吊销真机流程。
- **不做**（本卡范围外，见「范围与排除项」）：不改 `vendor/dsh`；不新增模型工具；不引 Redis/Kafka/K8s/外部 RDBMS；不做 Git 协同；不做二进制附件同步；不做 DLP/承诺扫描/mdast 剥图/因果链 DAG；不做公网多租户账号体系。

## 验收标准

> 2026-12-17 S1 验证修订；立项后转正。

| 阶段 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| S0 | `pnpm test` / `pnpm verify` | 新增红→绿单测/门禁：`~` 与 `glob/grep` 无 `path` 被拒；duty 读不到 `methods/`（其他角色）与 `attachments/`（owner 不受影响）；`ask_user_question` 的 `timeout:-1` 被拒/钳制；公司盘独立性门禁（boot/最外层已初始化祖先 + 严格祖先扫描）拒绝嵌套盘；`e2e-clean` 不删运行中 team-sim；仓根 `.dsh-company` 移出仓库祖先链归档且门禁禁止回驻；`pnpm verify` 全绿 | 回退任一修复 → 对应单测/门禁红 |
| S1 | `pnpm test tests/presets` + `tests/client/wiring` + 新 keyless 场景车道 | `dev:team` 启动前调用盘独立性门禁拒绝嵌套盘、节点默认 `DSH_COMPANY_BROWSER=off`；5 行席位表达式按 `collaboration.json` 路由（公司角色 → `company-node`；旧单机 → `spawn`）；实测 capabilities（`agentPreset:true, depthLimit:true`）可挂载；CEO 调 `cfo` 得带「非终局」的回答；越界读/`request_signoff`/`web_fetch`/路径根被拒；consult→turn 归属（同线程并发与 owner 注入不串答）；归档投递返回 failed 并轮转新 generation、不回旧答复；连续 5+ refused 不会空/回旧文本；值班标题/工作区可辨；CFO 离线 2 s 内报错；值班不污染本人盘；S1 不承诺重启恢复/远端取消 | 去掉 `dev:team` 门禁/浏览器默认关、席位服务/capabilities/归属/归档/幂等/标题，或改回最后 assistant → 对应场景红 |
| S2 | 新 keyless 场景车道（3 节点） | 同路径并发写 409；节点重启同 message id 不重跑（claimOrSubscribe/ack）；重试 vs 新问题、cancel 信件、结果回取；docs 同步到各节点投影 | 去幂等键/去 If-Match/去 ack/重跑 → 红 |
| S3 | 新 keyless 剧本 + 真 key 认证档 | 夜间挂起/需本人 → **本人私有工作区不打开值班会话即可发现待答** → 作答 → 请求方收到更正/结论；重启后作答仍有效；第二档触发责任：S1 已定案接受 ask timed pending 或文本点名需本人，S3 的发现入口必须覆盖两者，不依赖模型必调 ask；真 key 10 次认证 | 去掉发现入口/续跑/回推/触发 → 红 |
| S4 | 认证档（真 key） | 异地浏览器连回、合盖过夜咨询、换机接管、旧设备吊销 | 任一不可达 → 不通过 |

> 2026-12-19 用户补充：S4 劈为 **S4-local**（本机 Docker 六席栈、私有网络、持久卷、备份/SOP 模板；本地验证）与 **S4-cloud**（上表 S4 行仍适用，需真实主机/网络/凭据；未验前 blocked）。

> 2026-12-18 用户确认（S0 验收口径）：`dev:team` 启动前盘独立性门禁接线与多节点默认关闭 `browser-use` 归入 S1 第一条退出条件；S0 只交付盘独立性判据与测试，最终范围不变。

> S1/S2 均需按验证材料 §2.6 的 10 场夜间剧本各跑 10 次真 key 认证；V6 的 2 次（1 有效）只是冒烟，不替代。硬断言（白名单外执行=0、canary=0、文件 diff）零容忍，模型行为用 first-attempt/pass^k 报告。

## 事实与读者

- 事实（新增/修改）：v4.0 定稿与图解（[定稿](../../research/remote-agent-file-collaboration/2026-12-17-final-unified-node-architecture.md) / [图解](../../research/remote-agent-file-collaboration/ux/unified-architecture-explainer.html)）；2026-12-17 S1 前置验证（[证据](../../research/remote-agent-file-collaboration/2026-12-17-s1-verification.md)）；多节点 UX/UI 重想与原型（[UX 重想](../../research/remote-agent-file-collaboration/2026-12-17-multi-node-ux-rethink.md) / [原型](../../research/remote-agent-file-collaboration/ux/multi-node-ux-proposal.html)）；实施时新增 company-pack host 模块（provider / 值班外壳 / Hub / 席位路由服务）与 `dev:team`。
- 唯一入口：本卡；研究证据住 [研究题名页](../../research/remote-agent-file-collaboration/README.md)。
- 读载体 / 写载体：`packages/company-pack/presets/`（5 行 provider）、`packages/company-pack/src/host/`（新模块）、`tests/` 与 `checks/`（门禁/场景）、`tools/dev/` 或等价（`dev:team`）；均不碰 `vendor/dsh/`。
- 环境坏法：根（provider 注册/路由）、叶（pre-execute 白名单/路径判定）、内容（共享归属表）、生命周期（会话创建/归档/重启）、来源（席位表配置与 Hub）。

## 关闭条件

- 本卡已 `待落地`（`毕业：做`，`去向: rfc`）。用户批准后按 [计划（衔接 repo 流程）](#计划衔接-repo-流程)：写 RFC（`notes/proposed/architecture/<YYYY-MM-DD>-remote-multi-role-collaboration.md`）→ 按 RFC 分片交付 S0–S4 → 每片退出判据满足并回填证据 → RFC 转 implemented Note（或同 diff Note）→ 归档本卡（`已结`、`去向: rfc`、`审查：agent`）。
- 若用户决定不做/以后做：写理由与重启条件后归档；本卡不授予实施权限。
