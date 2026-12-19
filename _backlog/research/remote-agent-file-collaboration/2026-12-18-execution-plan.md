---
topic: 远端多角色协作 v4.0 开工执行计划（S0→S4 的切片顺序、技术核对、验证门与停止条件）
intent: 作为 2026-12-17 问题卡的长期执行辅助，避免长程执行中丢失原计划；本材料不是 RFC，不授予实施权限
---

# 远端多角色协作 v4.0 · 开工执行计划

> **性质**：执行辅助材料，不是 RFC、不是任务源、不授予实施权限。开始实施前仍须用户批准，并把本计划升为 `notes/proposed/` 下的正式 RFC；批准后 RFC 才是任务源。
> **权威顺序**：用户当轮授权 > 已批 RFC 与本卡 `## 验收标准` > [v4.0 定稿](2026-12-17-final-unified-node-architecture.md)（含 §11）/ [S1 验证](2026-12-17-s1-verification.md) / [UX 重想](2026-12-17-multi-node-ux-rethink.md) > 本文件。本文件只固定执行顺序、切片与检查点，不复制设计取舍与验收原文。
> **写于**：2026-12-18 · 工作分支 `feature/remote-multi-role-collaboration`（基于 `1f927bf1`）。

## 1. 恢复入口

长程执行中断、现场出现新问题或换上下文接手时，按这个顺序恢复：

1. 读本文件 §2「已核对的事实」与 §3「执行顺序」，确认当前片、上一门与下一门。
2. 读 [问题卡](../../_archive/settled_issues/2026-12-17-remote-multi-role-collaboration.md) 的 `## 验收标准` 和 [定稿 §11](2026-12-17-final-unified-node-architecture.md)，核对“现在该做的是不是验收要求的”。
3. 看 [S1 验证](2026-12-17-s1-verification.md) 中的对应证据；若与定稿正文冲突，以 §11 为准。
4. 看本文件 §4「拍板与卡点」是否原本就留了未决项；不要靠记忆扩围。
5. 事实若已变化，先更新本文件并在 §6 记一条修订（日期 / 变化 / 触发证据），再继续；不静默改写验收。

## 2. 已核对的事实（写文件时）

- [workspace-fence-rules.ts](../../../packages/company-pack/src/host/fs/workspace-fence-rules.ts) 对 `~` 没有拒绝；`glob` / `grep` 缺 `path` 时 `fencedPathsOf` 返回空、直接放行；公司会话的只读白名单无差别包含 `methods/` 与 `attachments/`。
- [session-company-root.ts](../../../packages/company-pack/src/host/workspace/session-company-root.ts) 已有“boot 包含优先、最外层已初始化祖先”的大部分规则与回归；S0 不重造解析器，只补严格盘独立性门禁和缺口测试。
- [e2e-clean.ts](../../../tools/repo/e2e-clean.ts) 默认仍会整树删除 `runtime/e2e`；`team-sim` 需要保护。
- `companySeats`、`company-node` provider、值班外壳、`collaboration.json`、`dev:team`、`viewerSeats` 均未落地，属于 S1 新工作。
- 席位路由是 **CEO 5 条 + VP-Eng 的 `vp_cmo` 1 条 = 6 条**；worker / 质量环等本地 support 行仍走 `spawn`。
- 仓根 `.dsh-company` 仍在（约 112K，最后实质内容约 12-07）；活跃盘是约 256M 的 `company-workspace/.dsh-company`。它会让仓内值班投影盘锚到仓根公司盘，属于 §11.5 的待处理项。
- 仓库引擎要求 Node `^24.22.3 || >=26.13.1`；执行前先确认 `node --version` 是满足 engines 的版本（本计划的验证用 24.23.0）。

## 3. 执行顺序与切片

统一规则：每片先有可复现红形，再做最小实现（代码走 TDD）；智能体/preset 的行为变更先立 Given/When/Then 的 BDD 场景，再实现并留可复跑证据；一个切片一个提交；材料性修复按仓规留缺陷卡与证据。不得用弱化断言、keyless 结果或“后续补”代替验收。

### S0 · 单机安全债，先清零

目标：远端的任何安全承诺都建立在单机边界成立上。S0 不依赖远程能力，先把存量漏洞关掉。

1. **路径围栏**：拒绝 `~` 前缀；`glob` / `grep` 缺 `path` 时按 `cwd` 判（无法锚定时 fail-closed）；公司会话的 owner / duty 读根分流，duty 不读 `methods/`（本角色方法只经 `skill`）与 `attachments/`。
2. **值班作用域判据**：`ask_user_question` 的 `timeout:-1` 拒绝或钳制；duty 连续 5+ deny 不触发 `no-progress` 硬停；blocked / aborted / 无新答复的出口契约。S0 先落可注入的 duty 标记与纯判据，S1 的真实值班会话接同一条判据。
3. **盘与工具卫生**：独立盘启动门禁判据（boot、最外层已初始化祖先、严格祖先扫描下的“站不住就拒绝”）；按用户决定处理仓根 `.dsh-company`；`e2e-clean` 默认保护 `runtime/e2e/team-sim`。

退出：第 1–3 项都有红→绿单测或门禁；`pnpm test` 与 `pnpm verify` 全绿；`vendor/dsh` 零字节改动。验收断言以问题卡 S0 行为准。

### S1 · 两节点单机闭环（纯直连，不含 S2 的 Hub）

RFC 先写死两个会决定返工的技术点：**S1 直连认证**（不暴露匿名咨询路由；用节点 Bearer 令牌，`dev:team` 生成并放节点 `DSH_HOME/.env` 0600，不放模型可读公司盘）与 **席位表三派生一致性**（本节点 preset 开关/default、provider 路由、客户端 `viewerSeats` 同源；`viewerSeats` 的 host→client 通道与每节点部署补丁生成方式）。

1. **路由服务与 preset**：`companySeats` 始终注册，旧单机模式返回 `spawn`；服务缺失/未就绪 fail-closed。CEO 5 条与 VP-Eng 的 `vp_cmo` 共 6 条席位行改 `!!js` + `inject`；保留 `agentPreset` + `maxDepth:1`；`company-node` capabilities 为 `{ agentOptions:false, agentPreset:true, outputSchema:false, depthLimit:true }`，provider 按 `maxDepth` 实施深度检查。同步 `preset-yaml`、`delegation-composition`、`delegation-model` 等守卫。
2. **provider + 值班外壳**：`company-node` provider 非阻塞返回 handle，结果/120s 超时/取消在 `result` 内处理；`dispose()` 幂等、终态后 no-op；provider 负责写入 `[<seat> 分身代答 · 非终局]` 前缀；失败返回 resolved error/aborted + 自限 diagnostic。值班壳建独立投影盘、角色 preset、审批 `never`、pre-execute 默认拒绝白名单。
3. **值班正确性**：按 consult 的 user message id→turn 归属答复；owner 注入、auto-resume、schedule、子代理结算不得顶替当前 consult；blocked/aborted/无新文本不返回旧答复；值班 id 加 generation，每次投递前查归档并轮转；标题 `值班 · <角色> · <请求方> · <线程>`；单线程串行与并发/常驻上限。
4. **dev:team 与界面**：S1 的两节点（CEO/CFO）直连；打包/装 profile 一次，spawn N；每节点独立 home/公司盘/`.env`/日志；启动前盘独立性门禁；`DSH_COMPANY_BROWSER=off`。`viewerSeats` 快照、选角只列本席位、席位墙位置徽标；旧单机模式与现有 DOM 零差异。
5. **证据**：`pnpm test tests/presets`、`tests/client/wiring`、新 keyless 场景车道、preset 真挂载；最后按定稿的 10 场夜间剧本 × 10 次真 key 认证。

退出：问题卡 S1 的全部断言；**第一条退出条件 = `dev:team` 启动前调用盘独立性门禁拒绝嵌套盘，且多节点默认 `DSH_COMPANY_BROWSER=off`**；S1 **不承诺**重启恢复或远端取消，不把 S2 能力提前写成 S1 验收；`vendor/dsh/` 零改动。

### S2 · 薄前台 + 共享文件（3 节点）

开始前先写死 `claimOrSubscribe`、结果 ack、重试 vs 新问题、message 级 cancel、线程键与状态机；当前定稿只给方向，未定项不得带进实现。

交付：`node:sqlite` 三表（`seats` / `messages` / `docs`）+ 长轮询 + 节点令牌；2B 路径归属同步；`interface.md` 公开计数与勾选标题；`tier1Scope=draft` 按角色可选；3 节点 `dev:team`；同路径并发 409、重启后同 message id 不重跑、docs 同步到各节点投影；定稿真 key 认证档。

### S3 · 第二档发现、作答与签字

交付：显式的“找我的事”四桶（优先扩 owner attention 白名单，仅对 duty 标识跨 cwd；普通跨 cwd 隔离不变）；值班待答的发现不依赖打开值班会话；“需本人决定的触发责任”在 S1 真 key 证据后定案；作答后经 `session-auto-resume` 续跑并回推请求方；签字通知 + 本节点 `request_signoff` + `signoffs/<role>.md` 同步；公司脉搏可选默认关；迁移工具。

退出：问题卡 S3 的硬断言（含“不开值班会话即可发现待答、重启后作答仍有效”）与真 key 认证。

### S4 · 上云模板与认证

交付：docker-compose；默认私有网络，或每节点独立子域名 + TLS；持久卷、备份；换机接管与旧设备吊销 SOP；真 key 认证档。S4 不能只靠本机 keyless 证明，必须真实部署到用户提供的主机/网络/凭据上；缺少这些条件时停在 S4 门，不以本地模拟冒充云端验收。

## 4. 拍板与卡点

| 项 | 谁定 / 何时 | 未定时的缺口与默认策略 |
|---|---|---|
| 用户批准计划并写 RFC | 用户；S0 开工前 | 未批则不做实施；本文件不替代授权。 |
| 仓根 `.dsh-company` 处置 | 用户；S1 `dev:team` 前 | 推荐不删除、整体移出仓库祖先链归档；若保留则公司盘放仓外，`dev:team` 必须 fail-closed 拒绝仓内节点。 |
| S1 直连认证与 `viewerSeats` 通道 | agent 在 RFC 写死；S1 编码前 | 默认方案见 §3 S1 开头；未写死不得开工。 |
| S2 的 claim/ack/cancel 语义 | agent 在 S2 前写进 RFC/合同 | 不得从 S1 顺手猜；S1 不承诺这些能力。 |
| 第二档“需本人”的触发责任 | 用户 + agent；S1 真 key 结果后、S3 前 | 不得只假设模型会主动调用 `ask_user_question`；不得靠文扫承诺偷渡。 |
| S1/S2 真 key 认证 | 用户/环境提供 key 与预算；对应阶段的硬门 | key 缺失或预算不足时停在对应门；keyless 不能代替 10 场 × 10 次。 |
| S4 云主机、私有网络与凭据 | 用户；S4 前 | 缺真实基础设施时不宣称 S4 完成。 |
| Node 24 环境 | 执行前 | 先确认 `node --version` 满足 engines（验证用 24.23.0）；不满足时不要跑检查。 |

## 5. 收尾与停线

- 每片收尾：`pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm verify`；按改动面再跑其真入口（preset / client / keyless 场景）；同 diff 更新受影响合同、RFC/Note 与证据。
- 每项新门禁或安全边界先证明会红，再接上；红形态与复跑结果留在提交/证据里。
- 停止并报告的条件：验收不绿且不能在本包内解决；机制被实验证伪；需要改 `vendor/dsh/`；缺少真 key/基础设施；需要扩围授权；发现验收本身自相矛盾。
- 不得把未完成的原验收改写成“已覆盖”或“未覆盖轴”销账；不得把有副作用风险的重启/取消补偿提前写成 S1 保证。
- 本文件不记执行进度。当前进度看会话 plan/todo 与 git 提交；本文件负责保存原计划与检查点。计划若变更，按 §1 第 5 条写修订，不覆盖原判断。

## 6. 修订记录

- 2026-12-18 · 初版：固定远端多角色协作 v4.0 的开工顺序、切片、验证门与停线，作为问题卡的长期执行辅助。
- 2026-12-18 · 用户确认（S0 验收口径）：`dev:team` 启动前盘独立性门禁接线与多节点默认关闭 `browser-use` 归入 S1 第一条退出条件；S0 只交付盘独立性判据与测试，最终范围不变。
