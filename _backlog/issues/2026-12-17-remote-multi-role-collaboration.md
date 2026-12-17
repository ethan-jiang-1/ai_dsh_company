---
status: 等人拍板
opened: 2026-12-17
---

# 推敲：远端多角色协作 v4.0——常驻分身、两档自主与薄前台

> 立卡：2026-12-17 ｜ 状态：等人拍板 🔒 ｜ 类型：Feature ｜ 毕业：未定（建议：做，S0→S1 先行） ｜ 可关闭：否
>
> **结论/去向**：pending — 用户（2026-12-17）持有：拍板是否立项、以及首片是否按 S0→S1 起步

**问题与期望结果：** 现行 [company-pack](../../docs/contracts/multi-human.md) 只支持「单机单 Host + 共享目录 + 各自开根会话门」的政策级协作——没有隐私隔离、不能跨机、合盖即失联。用户要的是：每位高管的数字分身与培养沉淀常驻在本人节点，个人电脑只作浏览器遥控器；本人不在时，其他高管能「问」到分身并在常规问题上拿到带「非终局」标的回答（第一档），碰红线/签字/定稿则挂起等本人次日在自己节点作答（第二档）；Mac 一条命令能同构模拟全网，云端只差部署壳，~80% 存量复用，且严守 `vendor/dsh` 零字节只读。本轮推敲要回答：**在 DSH 0.3.0-rc.2 上，用什么最薄的机制实现上述诉求，并给出可逐片验收的落地路径。**

**当前情况：** 推敲已收敛为 [v4.0 定稿](../research/remote-agent-file-collaboration/2026-12-17-final-unified-node-architecture.md)（[题名页](../research/remote-agent-file-collaboration/README.md)）。依据：v3 候选稿 + 两轮内部 10 路红队 102 项 + 8 组探针 + [独立评审 R1](../research/remote-agent-file-collaboration/2026-12-17-independent-review-r1.md) 的 keyless 真节点实验 E1–E4（`vendor/dsh` 零改动、company-pack 零改动）：
- **E3**：两个真 `company` 节点，CEO 经 `company-node` 原型 provider（`ctx.subagents.registerProvider` + 现成 `tool-subagent`）2 秒拿到 CFO **值班会话**带「非终局」标的回答；值班会话里 `web_fetch`、`request_signoff` 被 pre-execute 白名单即时拒；CFO 节点被杀，CEO 2 秒内收到「cfo node unreachable」，不挂起。
- **E2**：零浏览器下 `ask_user_question`（timed）120 秒返 `{pending:true}` 且回合正常收尾——原生「挂起等本人」；`request_signoff` 160 秒未返回（会卡死，必须 `never` + 禁掉）。
- **E1**：3 个节点同机启动 10.6 / 19.5 秒，空闲合计 RSS 186–228 MB；三端口 Cookie 本端 3/3 放行、跨端 6/6 返回 401。
- **E3b/d/e**：挖出三个新坑——值班会话跑在本人盘可读本人日记；盘缺自带 `bundle.json` 时围栏锚点被外层公司盘吸走（同机节点互读）；盘不是公司盘根则一切读 fail-closed。
- 定稿相对 v3 的收薄：**不新增模型工具**（砍掉 `company_mailbox` / `company_publish` / `defer_for_approval`）、不建 `node-state.sqlite`、Hub 只留三张表（seats / messages / docs）+ 长轮询、不做 DLP / 承诺扫描 / mdast 剥图 / 因果链 DAG / `motionEpoch`、路径原位（2B）不引入 `layoutVersion`、不需要跨节点 `/cultivation enact` 与换机晨报看板。

**未决问题（全部需要用户一锤，或由 S1 实验证伪）：**
1. **是否立项、首片范围**：建议先做 S0（单机安全债）+ S1（两席位单机闭环）立项；S2–S4 逐片过门。
2. **口径确认**：D0–D8 是否照定稿拍板（尤其 D6 默认 `consult-only`、D7 默认私有网络、D8 飞书不在范围）；Q1（值班会话可用本角色已采纳方法 + 共享资料，不读日记/草稿/历史会话/附件）、Q2（`consult-only` 为第一档默认）。
3. **S1 必须先证伪的 6 个薄弱点**（评审 R1 §7.5，写进下方「已知与未决」）：preset 通道守卫、subagent 进程内激活、并发唤醒、白名单外工具面、双公司盘假设、真模型服从度。
4. **Hub 信任边界**：中央 Hub 能看到全部 `messages` 明文（同一家公司的自托管服务）；若要求「Hub 也读不到」需改联邦，定稿未纳入。

**下一步：** 等用户拍板立项与首片范围；若批准，按 S0 → S1 开工，并把六个薄弱点当作 S1 的「先红后绿」前置实验。

## 范围与排除项

- **范围内**：S0 单机安全债（`~` 围栏、`glob/grep` 无 `path`、锚点、白名单根收窄、多节点默认关 `browser-use`）；S1 两节点单机闭环（`company-node` provider、值班外壳、独立投影盘、`never` + pre-execute 白名单、`collaboration.json`、`dev:team`、keyless 场景车道）；S2 薄前台 + 共享文件；S3 第二档回推；S4 上云模板与认证档。
- **排除**：不改 `vendor/dsh/`（P0）；不新增模型工具；不引 Redis / Kafka / K8s / 外部 RDBMS；不做 Git 协同（只按需只读导出）；不做二进制附件同步；不做 DLP/承诺扫描/mdast 剥图/因果链 DAG（各带重新打开条件，见定稿 §4.4）；不做公网多租户账号体系（局部核销 [2026-09-26 Note](../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md)）。

## 已知与未决

- 历史 ADR 与否决边界核对：`vendor/dsh` 只读（[policy §P0](../../docs/policy.md)）；多租户账号/权限层 [rejected 2026-09-26](../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md)（局部核销为「无账号 + 多独立节点 + 薄前台」）；Redis TTL 锁 [rejected 2026-09-29](../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md)（恪守）；改前跑 `pnpm notes:for` 与扫 `notes/rejected/`。
- **六个 S1 先证点（未证前不写正式实现）**：
  1. **preset 通道守卫**：5 行 `tool-subagent` 改 `provider` 走 `!!js` 表达式，而 `tests/presets/preset-yaml.ts` 把 `!!js` 当字符串、[`delegation-composition.spec.ts`](../../tests/presets/delegation-composition.spec.ts) / [`delegation-model.ts`](../../tools/lib/company/delegation-model.ts) 只认 `provider === 'spawn'` → 要先改守卫或选固定 provider 方案；同时 `DELEGATION_TOOL_KEYS` 卡片槽与 `compliance-guards` 按 5 个 toolName 认人（toolName 不变，应无碍）。
  2. **subagent 激活是进程内的**：请求方节点在等待远端咨询时重启会丢 Promise；Hub `messages` 是持久源，同线程键要先查已有 `result` 再重问（不重跑）。
  3. **并发唤醒**：同线程连发、两线程同时到达，`followup` 排队 / 取消 / 结果归属是否互不串（E3 只测了单线程串行）。
  4. **白名单外工具面**：`skill`（只加载本角色方法）、`read_image`、MCP 类工具、未来插件新增工具是否都能被 pre-execute 拒；`ctx.on('tools/pre-execute')` 的 agent 作用域是否只罩值班会话（需对照会话验证「同一节点本人会话调用同样工具应放行」）。
  5. **双公司盘假设**：company-pack 多处假定「每 host 一个公司盘」（`DSH_COMPANY_HOME`、run-bundle bootstrap、`startup.json`、目录刷新、`lease.ts` 120 s 租约）——值班投影盘与本人盘并存是否真稳；这是最大的架构风险。
  6. **真模型服从度**：E1–E4 是脚本化假模型；真 key 认证档需跑 10 次夜间剧本，确认 `consult-only`、无越界尝试泄漏、被拒后不反复重试。
- **未实测**：完整 3 节点 `dev:team` 全量内存、真 key 夜间剧本、反代/私有网络、丢机吊销真机流程（S2–S4 验收门补）。

## 方案与取舍

- **选：v4.0 四零件 + 一条命令**（定稿 §0.3–§1）：① 每人一个常驻 DSH 节点（独立 `DSH_HOME` + 独立公司盘，自带 `bundle.json`，不得嵌在别的公司盘下）；② 席位表 `role → 本节点 / 某远端节点`；③ `company-node` subagent provider + 值班外壳（独立投影盘、角色 preset、审批 `never`、pre-execute 白名单、线程键确定性会话、回执带「非终局」）；④ 薄前台（Node 24 `node:sqlite`，`seats` / `messages` / `docs` 三表 + 长轮询，节点只出站，messages 仅收发双方可见，docs 按归属表 + 版本号 CAS）；加 `pnpm dev:team`（Hub 3170 + 节点 3171–3173，落 `runtime/e2e/team-sim/`）。
- **关键取舍**：① 不新增模型工具——跨席位咨询复用现成 `cfo` 等 `tool-subagent`，模型面零改动；② 值班会话 = 原生的普通根会话 + 白名单，不另造 `defer_for_approval`——第二档用原生 timed `ask_user_question`；③ 路径 2B 原位——隐私边界在节点层，共享按默认拒绝的归属白名单；④ 不做文本层防线——约束力是通道属性（无拍板工具 + 非终局 + 无秘密），文扫不可靠。
- **被否决/未采纳（X-01 ~ X-10）**：单 Host Owner Peer（隐私归零）；单 Host LiveShare（仅 owner 可答审批）；NFS/SMB（`fs-local` 单进程）；fs-ssh（host 文件直调 `node:fs`）；Redis TTL 锁；外部 DB 主事实源；嵌套 `.git` 共享仓（Probe 1A 击穿）；MCP/ACP/dsh-im 点对点（dsh-im 留作人类通道）；v2 笔记本节点（合盖失联）；v3 重内核（被本卡收薄取代）——详表见定稿 §9 与 [题名页](../research/remote-agent-file-collaboration/README.md)。

## 验收标准（草案；立项后转正）

| 阶段 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| S0 | `pnpm test` / `pnpm verify` | 新增红→绿单测：`~` 路径与 `glob/grep` 无 `path` 被拒；锚点门禁拒绝嵌套公司盘；`pnpm verify` 全绿 | 回退修复 → 对应单测红 |
| S1 | `pnpm test tests/presets` + 新 keyless 场景车道 | preset 通道守卫通过；CEO 调 `cfo` 得带「非终局」的回答；越界读 / `request_signoff` / `web_fetch` 被拒；CFO 离线 2 s 内报错；值班会话不污染本人盘 | 去掉 pre-execute 白名单或改 provider → 对应场景红 |
| S2 | 新 keyless 场景车道（3 节点） | 同路径并发写 409；节点重启同 message id 不重复；docs 同步到各节点投影 | 去幂等键 / 去 `If-Match` → 红 |
| S3 | 新 keyless 剧本 | 夜间挂起 → 早上本人作答 → 请求方收到更正/结论；重启后作答仍有效 | 去掉续跑或回推 → 红 |
| S4 | 认证档（真 key） | 异地浏览器连回、合盖过夜咨询、换机接管、旧设备吊销 | 任一不可达 → 不通过 |

## 事实与读者

- 事实（新增/修改）：v4.0 定稿与图解（[定稿](../research/remote-agent-file-collaboration/2026-12-17-final-unified-node-architecture.md) / [图解](../research/remote-agent-file-collaboration/ux/unified-architecture-explainer.html)）；实施时新增 company-pack host 模块（provider / 值班外壳 / Hub）与 `dev:team`。
- 唯一入口：本卡；研究证据住 [研究题名页](../research/remote-agent-file-collaboration/README.md)。
- 读载体 / 写载体：`packages/company-pack/presets/`（5 行 provider）、`packages/company-pack/src/host/`（新模块）、`tests/` 与 `checks/`（门禁/场景）、`tools/dev/` 或等价（`dev:team`）；均不碰 `vendor/dsh/`。
- 环境坏法：根（provider 注册/路由）、叶（pre-execute 白名单/路径判定）、内容（共享归属表）、生命周期（会话创建/归档/重启）、来源（席位表配置与 Hub）。

## 关闭条件

- 用户拍板立项后：转 `待落地`（毕业：做），补 `去向` 与正式 `## 验收标准`；按 S0–S4 交付，每片退出判据满足并记 `## 落地证据`。
- 若用户决定不做/以后做：写理由与重启条件后归档；本卡不授予实施权限。
