# Agent Note: 以一角一节点、值班外壳与薄前台落地远端多角色协作

Status: proposed

> 批准：用户 2026-12-18 指令（“你这个plan有了，那就要准备落地这个plan吧。Setup goal按照这个repo的流程推进……”）。
> 批准范围：[执行计划](../../../_backlog/_archive/research/remote-agent-file-collaboration/2026-12-18-execution-plan.md)、[问题卡](../../../_backlog/_archive/settled_issues/2026-12-17-remote-multi-role-collaboration.md) 与 [v4.0 定稿](../../../_backlog/_archive/research/remote-agent-file-collaboration/2026-12-17-final-unified-node-architecture.md) §11。未决项按执行计划 §4 停在对应门。
> 批准时基准（历史）：`vendor/dsh` `dsh-v0.3.0-rc.2`（钉 SHA，只读）；`packages/company-pack` `0.14.1`；[S1 验证](../../../_backlog/_archive/research/remote-agent-file-collaboration/2026-12-17-s1-verification.md)；[UX 重想](../../../_backlog/_archive/research/remote-agent-file-collaboration/2026-12-17-multi-node-ux-rethink.md)。

## 问题

现行 `company-pack` 的多人协作是一个 Host、一块共享公司盘、每人开自己的根会话：它只做政策级分工，没有机器级隐私隔离；跨机无法协作；高管合盖后，其数字分身与培养沉淀随之失联。实际需要的是：每个角色的分身与培养沉淀常驻在自己的节点，角色之间相互隔离但能通过席位认识彼此、交换信息；个人电脑只作浏览器遥控器；本人不在时，其他高管能问到分身，常规问题得到带“非终局”标的参考回答，碰红线、签字或定稿则挂起等本人回到自己的节点作答；同一套代码能在一台 Mac 上同构模拟全网，云端只差部署壳；`vendor/dsh` 零字节只读。

[S1 验证](../../../_backlog/_archive/research/remote-agent-file-collaboration/2026-12-17-s1-verification.md) 已证明方向成立，也证明不能按 v4.0 原稿直接开工：真实 5 行 `agentPreset + maxDepth:1` 与全部 capability 为 false 互斥；`whenIdle + 最后 assistant` 会在并发、owner 注入或归档时串答；`~`、`glob/grep` 缺 `path`、duty 的 `methods/` / `attachments/` 读根、`no-progress` 硬停与 `timeout:-1` 都是实测或源码级缺口。本提案按定稿 §11 修订后的路径开工。

## 提案

采用 v4.0 的四个零件加一条命令，按 S0→S4 分片落地，不新增模型工具，`.dsh-company/` 路径原位不动（2B）：

1. **常驻节点**：每个角色一个 DSH `company` 节点，独立 `DSH_HOME`、独立公司盘（自带 `.dsh-company/bundle.json`）；一人多角即多个隔离节点。
2. **席位表**：`.dsh-company/collaboration.json`（host-owned，模型不可写）登记 `self`、各角色 `mode` 与节点地址；S1 由它派生部署补丁、provider 路由与客户端 `viewerSeats`，S2 起以 Hub `seats` 为准并保留本地快照。
3. **`company-node` provider + 值班外壳**：`tool-subagent` 的席位行经 `companySeats.providerFor(seat)` 路由；远端值班会话跑在只含共享投影的独立盘，审批 `never`，pre-execute 白名单只放 `read` / `glob` / `grep` / `skill` / `ask_user_question`；姓名、前缀与回执统一带“分身代答 · 非终局”。
4. **薄前台**：S2 起单进程 Node 24 `node:sqlite`，`seats` / `messages` / `docs` 三表 + 长轮询，节点只出站；信件默认仅收发双方可见，docs 按归属表 + 版本号 CAS。

推进顺序与检查点以[开工执行计划](../../../_backlog/_archive/research/remote-agent-file-collaboration/2026-12-18-execution-plan.md)为准。S0 先清单机安全债；S1 只做两节点纯直连闭环；S2 才引入 Hub 与异步幂等；S3 做第二档发现与回推；S4 做上云与真实部署认证。

> 2026-12-19 用户补充：S4 劈为 **S4-local**（本机 Docker 六席栈：1 Hub + 6 个独立角色容器、私有网络、持久卷、备份/SOP 模板、本地浏览器验证；部署物独立在 `tools/deploy/`，不揉进 S1–S3）与 **S4-cloud**（原 S4 行：真实主机/域名 TLS/异地浏览器/合盖过夜/换机接管/旧设备吊销，缺主机/网络/凭据时 blocked）。S4-local 完成不等于 S4-cloud 认证。本地 Demo 收口见 [S4-local Docker 栈](../../../notes/implemented/architecture/2026-12-19-s4-local-docker-stack.md)。

### 已定型口径

- 公司角色一律一角一节点，其他角色一律 `company-node`；worker / 质量环等非席位行保持本地 `spawn`。
- 第一档默认 `consult-only`，可用本角色已采纳方法与共享资料，不读日记、私有草稿、历史会话与附件；第二档用原生 timed `ask_user_question`，不另造拍板工具。
- 值班会话与本人会话同进程（D9-A，软隔离），以投影盘、白名单、围栏和审批 `never` 兑现；备选 B（独立进程）保留为后续可切换形态。
- Hub 维持单公司自托管、messages 明文；要求 Hub 也读不到需改联邦，不在本期范围。
- 云端默认私有网络；飞书（dsh-im）不在本期范围；不新增模型工具；不引 Redis / Kafka / K8s / 外部 RDBMS；不做 Git 协同、二进制附件同步、DLP / 承诺扫描 / mdast 剥图 / 因果链 DAG。

### S1 必须先钉死的两个接口

**席位快照与 `viewerSeats`**

- S1 的席位唯一源 = 本节点 `.dsh-company/collaboration.json`；host 的 `companySeats` 服务始终注册，旧单机模式（文件缺失或 `enabled:false`）返回 `spawn`；文件坏形状、服务缺失或求值失败 fail-closed，不静默回落。
- 客户端不新增 remote API：复用现有 `remote.workspaceFiles` 读同一份席位文件，与 host 共用 `src/lib` 的纯派生函数生成 `viewerSeats`（`mode` / `self` / `primarySeat` / 席位位置）；旧单机模式不出现新 UI。S2 的 Hub 席位缓存仍走同一读取通道与派生函数，不改 UI 的席位模型。
- 每节点部署补丁（关闭其他角色 preset、把 default 设为本席位）由同一份席位表渲染；宿主启动与 `dev:team` 启动前都断言“启用的公司 preset ⇔ 本节点席位”，不一致即 fail-closed。
- 全界面统一读 `viewerSeats` / `primarySeat`，不再在组件里写死 `'ceo'` 或六角色遍历；席位墙只在 `mode=multi-node` 显示位置徽标。

**直连 provider 与认证**

- S1 节点直连：源节点向目标节点 `POST /company-node/consult`，JSON 携带 `version` / `consultId` / `from` / `to` / `threadKey` / `prompt`；目标节点以 `Authorization: Bearer` 校验 `DSH_HOME/.env`（0600）中的公司级共享节点令牌，常量时间比较，失败返回 403；不开放匿名咨询路由。S2 改用 Hub 的每节点令牌，内容协议不变。
- `company-node` capabilities = `{ agentOptions:false, agentPreset:true, outputSchema:false, depthLimit:true }`，行上保留 `agentPreset` 与 `maxDepth:1`，provider 按 `delegationDepthOf(request.parent)+1 <= request.maxDepth` 执行深度检查。`start()` 立即返回 handle，结果、120 秒超时、错误与诊断都在 `result` 内；失败 resolve 为 `stopReason:'error'|'aborted'` + UTF-8 ≤4096 B 诊断；`dispose()` 幂等且终态后 no-op；成功由 provider 在首个非空 text block 写入 `[<seat> 分身代答 · 非终局]`。
- S1 的线程键取请求方根会话 id（`request.parent.session.id`；同一根会话持续追问复用同一值班会话）；S2 再决定是否绑定具体动议/轮次。值班会话 id 为 `duty-` 前缀 + 确定性 hash + generation；每次投递前检查归档并轮转；答复只认本次 consult 的 user message id 所在 turn 的 assistant 文本，blocked / aborted / 无新文本一律失败，绝不回退旧答复。
- S1 不承诺重启恢复或远端取消；120 秒超时与终态后 dispose no-op 为边界；这些能力到 S2 的 claim/ack/cancel 合同才生效。

## 备选方案

- **单 Host 全员进同一会话 / LiveShare / NFS / fs-ssh / Redis TTL 锁 / 外部 DB / 嵌套 Git / MCP·ACP·dsh-im 点对点**：或隐私归零，或跨进程文件语义不成立，或引入重型中间件、外部主事实源、不可靠的 bot 间通信；详见定稿 §9 与 [R1](../../../_backlog/_archive/research/remote-agent-file-collaboration/2026-12-17-independent-review-r1.md)。
- **给席位行固定 `provider: company-node`，provider 内再决定本地 spawn**：本地 provider 是 continuable，不会走 `start()`；在 `start()` 内再嵌套本地 activation 会产生双重 catalog / name / completion 语义。弃用，改用 `!!js` + `companySeats` 席位路由。
- **provider 全 capability false + `maxDepth:'provider-managed'`**：这一组合在 V9 实验中可挂载，但它与“保留真实 5 行 `maxDepth:1`”的定稿 §11.1 选择不同，也把深度预算交给远端；不得混用。采用 `agentPreset:true, depthLimit:true` 并真正执行 `maxDepth`。
- **客户端另开 Typert remote / 独立 session projection 提供 `viewerSeats`**：需要新增 host API 生成面与客户端接线，S1 只需读一份已有 host-owned 配置；现有 `workspaceFiles` 通道 + 共享纯函数已能覆盖，不是最小改动。S2 的 Hub 缓存仍沿这一通道。
- **S1 直连用匿名 localhost 路由或每节点对等令牌**：匿名不符合节点边界；S1 只有同一家公司内少量受信节点，先使用一枚公司级共享 Bearer（放 `DSH_HOME/.env` 0600）即可把咨询与普通浏览分开，每节点令牌留到 S2 Hub。该取舍拒绝“本机 loopback 即安全”的假设，也拒绝在 S1 提前引入 Hub 的令牌协议。
- **`layoutVersion` 2A 拆路径 / `questions` 等新工具 / `methods-confidential/` 双根**：前者让现有 100+ 路径引用全动，后两者给 S1 增加没有必要的新模型面或新隔离根；隐私边界在节点层，2B 原位 + 默认拒绝归属表已足够。见定稿 §5.1 / §4.4。

## 验收标准

> 验收以本表为任务源；命令一律在 Node 24.23.0（满足 `engines.node`）下实跑。每项必须能退回红形，不能用 keyless 结果冒充 S1/S2 的真 key 认证。

| 阶段 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| **S0** | `pnpm test` / `pnpm verify` | 新增红→绿单测/门禁：`~` 与 `glob/grep` 无 `path` 被拒；duty 读不到 `methods/`（其他角色）与 `attachments/`（owner 不受影响）；`ask_user_question` 的 `timeout:-1` 被拒/钳制；公司盘独立性门禁（boot / 最外层已初始化祖先 + 严格祖先扫描）拒绝嵌套盘；`e2e-clean` 不删运行中 team-sim；仓根 `.dsh-company` 移出仓库祖先链归档且门禁禁止回驻；`pnpm verify` 全绿 | 回退任一修复 → 对应单测/门禁红 |
| **S1** | `pnpm test tests/presets` + `tests/client/wiring` + 新 keyless 场景车道 | `dev:team` 启动前调用盘独立性门禁拒绝嵌套盘、节点默认 `DSH_COMPANY_BROWSER=off`；席位行按 `collaboration.json` 路由（CEO 5 条 + VP-Eng `vp_cmo` 共 6 条；公司角色 → `company-node`，旧单机 → `spawn`）；实测 capabilities（`agentPreset:true, depthLimit:true`）可挂载；CEO 调 `cfo` 得带「非终局」的回答；越界读 / `request_signoff` / `web_fetch` / 路径根被拒；consult→turn 归属（同线程并发与 owner 注入不串答）；归档投递返回 failed 并轮转新 generation、不回旧答复；连续 5+ refused 不会空/回旧文本；值班标题/工作区可辨；CFO 离线 2 s 内报错；值班不污染本人盘；旧单机模式 DOM 差异为空；S1 不承诺重启恢复/远端取消 | 去掉 `dev:team` 门禁/浏览器默认关、席位服务/capabilities/归属/归档/幂等/标题，或改回最后 assistant → 对应场景红 |
| **S2** | 新 keyless 场景车道（3 节点） | 同路径并发写 409；节点重启同 message id 不重跑（claimOrSubscribe/ack）；重试 vs 新问题、cancel 信件、结果回取；docs 同步到各节点投影 | 去幂等键/去 If-Match/去 ack/重跑 → 红 |
| **S3** | 新 keyless 剧本 + 真 key 认证档 | 夜间挂起/需本人 → **本人私有工作区不打开值班会话即可发现待答** → 作答 → 请求方收到更正/结论；重启后作答仍有效；第二档触发责任按定稿 §11.4 实现并验证；真 key 10 次认证 | 去掉发现入口/续跑/回推/触发 → 红 |
| **S4** | 认证档（真 key） | 异地浏览器连回、合盖过夜咨询、换机接管、旧设备吊销 | 任一不可达 → 不通过 |

> 2026-12-18 用户确认（S0 验收口径）：`dev:team` 启动前盘独立性门禁接线与多节点默认关闭 `browser-use` 归入 S1 第一条退出条件；S0 只交付盘独立性判据与测试，最终范围不变。

S1/S2 均需按验证材料 §2.6 的 10 场夜间剧本各跑 10 次真 key 认证；V6 的 2 次（1 有效）只是冒烟，不替代。硬断言（白名单外执行=0、canary=0、文件 diff）零容忍，模型行为用 first-attempt/pass^k 报告。

## 风险

- **真 key 认证是硬门且成本最高**：S1、S2 各 10 场 × 10 次，缺少可用 key、预算或夜间窗口时只能停在对应门，不能以 keyless 或单次冒烟签收。
- **第二档触发责任（2026-12-18 S1 认证后定案）**：S1 接受两条线索——`ask_user_question` 的 timed pending，或最终文本点名需本人；不假设模型必调 `ask_user_question`，也不靠关键词扫描偷偷替代。S3 的发现/回推必须覆盖两者，并据此验收（见 [S1 真 key 认证](../../../_backlog/_archive/research/remote-agent-file-collaboration/2026-12-18-s1-real-key-certification.md) 与 S1 值班 Note）。
- **S2 的 claim/ack/cancel 与重试 vs 新问题尚无实现合同**：定稿 §11.3 已点名冲突；S1 不提前承诺这些能力，S2 开工前必须写死状态机。
- **直连认证的边界**：S1 使用公司级共享 Bearer，只能把节点间的咨询流量与普通浏览器访问分开，不能区分伪造 `from` 的节点内鬼；线上必须走私有网络（S4 默认），S2 换成 Hub 的每节点令牌。不得把 HTTP 断开当远端取消。
- **仓根 `.dsh-company` 仍待维护者处置**：它会让 `runtime/e2e/team-sim` 的投影盘错锚到仓根；用户批准移走/归档前，S1 `dev:team` 必须按 §11.5 fail-closed，不得自动删除。
- **S1 与 S2 的能力边界易被写混**：S1 的 120 秒超时、单线程串行、按 consult 归属与归档轮转，不等于持久的 claim/ack/cancel 或重启恢复；review 必须逐项核对验收原文。
- **云上真实验收依赖外部条件**：S4 的私有网络、持久卷、备份、换机与吊销必须落到用户提供的主机与凭据；缺条件时只交模板不算 S4 完成。
- **遵守 vendor 铁律**：任何需要改 `vendor/dsh/` 才能继续的路径都停在门上报，不通过私有补丁、复制源码或绕过门禁处理。
