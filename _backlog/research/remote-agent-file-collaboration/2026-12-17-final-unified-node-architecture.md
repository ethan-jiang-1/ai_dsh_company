---
topic: 远端多角色协作定稿方案（v4.0）：常驻分身 + 两档自主 + 薄前台（DSH 0.3.0-rc.2 原生四零件）
intent: 在 v3.0 候选稿与独立评审 R1（含 keyless 真节点实验 E1–E4）基础上收敛为唯一最终方案，固定需求与约束、架构、值班与两档、安全边界、工程契约、S0–S4 切片与拍板决定
---

# 远端多角色协作定稿方案（v4.0）

> **状态**：**定稿（推敲已收敛，待立项实施）**。本稿取代 [v3.0 候选稿](2026-12-16-dsh-030-unified-node-architecture.md) 成为唯一最终方案；v3 稿与[内部红队记录](2026-12-16-adversarial-stress-test-verdict.md)保留为推敲证据（见 §9）。
> **依据**：`vendor/dsh` `dsh-v0.3.0-rc.2`（`3c8592f5417`）+ `packages/company-pack` `0.14.1` + 独立评审 [R1](2026-12-17-independent-review-r1.md) 的 keyless 真节点实验 E1–E4；全程 `vendor/dsh` 零字节改动、company-pack 零改动。
> **阅读导引**：§0 一页看懂 → §1 最终架构 → §2 跨席位咨询 → §3 值班会话与两档 → §4 安全边界 → §5 工程契约 → §6 本机 → 云端只差部署 → §7 切片 S0–S4 → §8 拍板决定 → §9 与 v3 / R1 / 内部记录的关系 → §10 证据底账。

---

## 0. 一页看懂

**一句话**：每个高管的分身 = 住在本人常驻 DSH 节点里的一个 agent。别人只能来「问」它、看它公开出来的东西；本人不在时它可以回答，但不能替本人拍板。个人电脑只是浏览器遥控器。

### 0.1 要解决什么（6 条诉求）

1. **真隐私隔离的多人协作**：每位高管的私有草稿、日记、培养方法物理不可见；他人只见主动公开的 `interface.md`、共享交付物与往来信件。
2. **常驻分身 + PC 只作遥控器**：分身与培养沉淀 24×7 住在常驻节点；换电脑、丢电脑、合盖都不失联、不丢沉淀。
3. **合盖自主响应 + 两档兜底**：常规咨询/意见自动带「非终局」标回答（第一档）；碰红线、签字、定稿则挂起等本人次日在自己节点作答（第二档）。
4. **顺着 DSH 0.3.0 长出来**：最大化复用 DSH 原生能力与 `company-pack` 存量，不重造新系统。
5. **Mac 单机一条命令舒适同构开发**：一台 Mac 起模拟全网，单浏览器多标签不串号，业务代码与云端零差异。
6. **跨节点互斥、版本一致、崩盘幂等**：不写坏文档、不重复回信、不读到残缺状态。

### 0.2 硬约束（C1–C6）

| 编号 | 硬约束 |
|---|---|
| **C1** | **`vendor/dsh` 绝对零字节只读**；所有能力经 `cordis.patch.yml`、preset 与公开 API；上游缺口单列登记。 |
| **C2** | **原生优先 + 存量复用**；不破坏现有单机（`layoutVersion` 概念见 §5.1，路径原位不动）。 |
| **C3** | **无重型中间件**（无 Redis/Kafka/K8s/外部 RDBMS）；保留 `.dsh-company/` 可读目录与 `present` 交付模型。 |
| **C4** | **机制强隔离、零 `tool-bash`、M0 安全先行**；无人值守不靠 Prompt 自觉。 |
| **C5** | **遵守仓内门禁**：`handbook-budget`（`ceo` 0 B / `vp-eng` 399 B 真实常驻余量）、`client-ui.md` 禁碰槽位、`runtime.md` 封闭八槽、`dev-product-parity.md`、ADR 护栏（局部核销 [2026-09-26](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md)、恪守 [2026-09-29](../../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md)）。 |
| **C6** | **证据分层诚实披露**：【源码】/【实验】/【推断】/【未实测】。 |

### 0.3 定稿 = 四个零件 + 一条命令（不新增任何模型工具）

| 零件 | 一句话 |
|---|---|
| **① 常驻节点** | 每人一个 DSH `company` profile 常驻进程 + 独立 `DSH_HOME` + 独立公司盘（自带 `.dsh-company/bundle.json`）；浏览器只连自己节点。一人兼多角 = 同节点多角色 preset。 |
| **② 席位表** | `role → 本节点 / 某远端节点`。决定 CEO 调 `cfo` 时是本地 `spawn` 还是走 `company-node` provider。 |
| **③ `company-node` provider + 值班外壳** | CEO 的 `cfo` 工具原样保留，换 `provider` 即跨节点；远端节点用**值班会话**（独立投影盘 + 隔离白名单 + 审批 `never`）回答，回执统一带「分身代答 · 非终局」。 |
| **④ 薄前台（Hub）** | 单进程 `node:sqlite`：`seats` / `messages` / `docs` 三张表 + 长轮询；节点只往外连；信件按收发双方隔离，共享文件按归属表同步带版本号。 |

`pnpm dev:team`：一条命令起 1 前台 + N 节点（本机同构）。

**定稿相对 v3 砍掉/推迟的**（详见 §9.2）：3 个新模型工具（`company_mailbox` / `company_publish` / `defer_for_approval`）、端侧 `node-state.sqlite`、10 表 Hub + SSE + `walGeneration` + `asset_refs`、承诺扫描 + 静态 DLP、三层 mdast 剥图、因果链 DAG + `motionEpoch`、Hub 驱动的 `MorningBriefingBoard`、跨节点 `/cultivation enact`、`layoutVersion: 2` 物理拆目录（2A）、`methods-confidential/` 双根目录（S3 后再议）。

---

## 1. 最终架构

### 1.1 一张图

```text
  任何电脑的浏览器 ──▶ CEO 节点（常驻）                    任何电脑的浏览器 ──▶ CFO 节点（常驻）
  （只连自己的节点）    ├─ 私有公司盘：日记 / 高敏方法 / 草稿   （只连自己的节点）    ├─ 私有公司盘：日记 / 高敏方法 / 草稿
                        ├─ CEO 会话 → 调 cfo 工具               ├─ 本人会话（privateCoaching）
                        └─ company-node provider ──▶ ┐          ├─ 值班外壳 ─▶ 值班会话（独立投影盘）
                                                     │          │              │ 只读共享 + 白名单 + 审批 never
                                                     ▼          ▼              ▼
                                            ┌───────────────────────────────────────┐
                                            │              薄前台（Hub）               │
                                            │  seats（席位） / messages（信件） / docs（共享文件）│
                                            │  单进程 node:sqlite · 长轮询 · 节点只出站连接 │
                                            └───────────────────────────────────────┘
```

### 1.2 组件归属

| 组件 | 住在哪 | 由谁写 | 形态 |
|---|---|---|---|
| 常驻节点 | 每成员一台（本机是隔离文件夹 + 独立 port，云端是独立容器） | 人／运维 | `dsh --profile company`，`$DSH_HOME` 独立，公司盘独立 |
| 席位表 | S1：公司盘内 host-owned 配置 `collaboration.json`；S2 起：前台 `seats` 表为准、节点缓存快照 | Host | 配置（50 行内） |
| `company-node` provider | 每个节点（company-pack 新增模块） | 我们 | `ctx.subagents.registerProvider` |
| 值班外壳 | 每个节点（company-pack host 侧） | 我们 | 监听前台长轮询；起值班会话 |
| 值班会话 | 值班外壳建在**投影盘**上的根会话（`cfo` preset） | 模型（受白名单约束） | 普通 DSH 根会话，按线程键确定性 id |
| 薄前台 | 独立进程（本机 / 云端各一个） | 我们 | Node 24 `node:sqlite` + HTTP 长轮询 |
| 共享投影 | 每个节点一份 `.dsh-company/` 共享视图（自带 `bundle.json`） | 前台同步写入；值班会话写自己的草稿 | 公司盘 |
| 私有公司盘 | 每成员一份 `.dsh-company/`（现有原样） | 本人会话 | 现状 |

### 1.3 请求怎么走（文字版）

1. CEO 的模型正常调用 `cfo` 工具（`@deepseek-ai/dsh-tool-subagent`，`toolName: cfo`，`agentPreset: cfo`）。
2. 该行 `provider` 由席位表决定：本地席位 = 原 `spawn`（行为零变化）；远端席位 = `company-node`。
3. `company-node` 的 `start(request)` 读 `request.agentPreset`（= `cfo`）作为目标席位，读本节点自己的席位作为 `from`，把 `{from, to, threadKey, prompt}` 作为一条 `consult` 信件放进前台（幂等键见 §5.5）。
4. CFO 节点的值班外壳长轮询取到该信件 → 用**线程键**（`from + 动议 slug / 父根会话 id`）解析确定性会话 id → 起/续**值班会话** → 等 `whenIdle()`。
5. 值班会话的最终答复由外壳取出，加「`[cfo 分身代答 · 非终局]`」前缀，写回前台（`result` 信件）。
6. CEO 侧的 provider 的 `result` 拿到答复 → `SubagentResult{output:[text], stopReason:'completed'}` → 原生完成通知送达 CEO 会话。模型面与本地 `spawn` 的完成通知同形（除了首行标注）。

失败与边界：

- **节点离线**：S1 直连模式下 2 秒内得到 `stopReason:'error'`「cfo node unreachable」；S2 起前台留存信件，对端上线后处理；请求方拿到「已投递待答（非终局）」回执，不挂死。
- **取消**：CEO 取消工具调用 → provider `dispose()` → 前台撤信件；远端正在跑的值班会话按取消信号中止（S2 起生效）。
- **进程重启**：subagent 激活是进程内的（【源码】`vendor/dsh/packages/subagent/subagent/README.md`「Process-local residency」）；请求方重启会丢掉等待的 Promise，但前台里的信件是持久的；下次同一线程再问会先取已有结果（§5.5）。
- **长任务**：远端一次真实推理可能数分钟，同步 HTTP 有头超时（【推断】Node fetch 默认 300 秒）；S2 起一律「提交 → 回执 → 结果回推」。

---

## 2. 跨席位咨询（核心）

### 2.1 席位表

```jsonc
// S1：公司盘内 .dsh-company/collaboration.json（host-owned，模型不可写）
{
  "enabled": true,
  "self": "ceo",
  "seats": {
    "cfo":   { "mode": "remote", "node": "cfo", "url": "http://127.0.0.1:3172" },
    "coo":   { "mode": "local" },
    "cmo":   { "mode": "remote", "node": "cmo", "url": "http://127.0.0.1:3173" }
  }
}
```

- `mode: local`（缺省）→ 保持 `provider: spawn`，完全同现状。
- `mode: remote` → 走 `company-node`。
- S2 起以 Hub `seats` 表为准：节点启动/轮询时拉取，写入本地缓存快照；`collaboration.json` 保留作「本节点是谁、默认路由」的冷启动兜底。

**preset 行怎么变（S1 要改的第一处）**：CEO preset 的 5 行 `tool-subagent`（`vp_eng` / `vp_sales` / `vp_cmo` / `coo` / `cfo`）的 `provider` 改为 `!!js` 表达式，按席位表求值返回 `'spawn'` 或 `'company-node'`。toolName 与 agentPreset 不变，模型面零变化。

> **S1 先要变红的守卫**：`tests/presets/preset-yaml.ts` 把 `!!js` 当字符串；`tests/presets/delegation-composition.spec.ts` 只按 `provider === 'spawn'` 推导 named 委托；`tools/lib/company/delegation-model.ts` 的通道表同样只认静态值。S1 第一步就改这 3 处或加「表达式按席位解析」的测试，否则 CI 必红（详见 R1 §7.5-1）。

### 2.2 `company-node` provider 契约

| 字段/方法 | 定值 |
|---|---|
| 名称 | `company-node`（`ctx.subagents.registerProvider`） |
| `capabilities` | `{ agentOptions:false, agentPreset:false, outputSchema:false, depthLimit:false }` |
| `inheritsParentContext` | `false` |
| `continuable` | 否（一次性；完成通知里原生自带「cannot receive follow-up messages」） |
| `start(request)` | 取 `request.agentPreset` 为 `to`、本节点席位为 `from`、`request.parent.session.id` + 当前动议为 `threadKey`；写入 `consult` 信件；等待 `result` 信件；`return { id, result, dispose }` |
| `result` 成功 | `{ output:[{type:'text', text:'[cfo 分身代答 · 非终局]\n'+body}], stopReason:'completed' }` |
| `result` 失败 | `stopReason:'error'` 或 `'aborted'`，`diagnostic` ≤ 4096 B（不发堆栈、不发路径） |
| `dispose()` | 撤信件 / 取消远端值班回合；幂等 |

E3 原型（约 60 行）已经证实这个形状可跑：CEO 调 `cfo_remote`（`tool-subagent` + 原型 provider）→ HTTP → CFO 值班会话 → 2 秒拿到回答。

### 2.3 值班外壳（远端节点上）

- 收到 `consult` 信件 → 线程串行（同一线程一次只跑一个回合）。
- 解析会话 id：`duty-<sha256(companyId + ':' + from + ':' + threadKey)[0..32]>`（确定性，IM 同款思路见 `vendor/dsh/packages/experimental/im/src/hosting.ts` `:22-23`）。
- 会话不存在则 `ctx.agents.withoutInitiator` → 若已持久化则 `resume`，否则 `create`（`meta.cwd` = **投影盘**，`agentPreset` = `cfo`）并挂到投影盘；若会话已归档则轮转新 id（否则 `ArchivedSessionGate` 会吞信）。
- 挂载时：`agentPresets.mount(agentCtx, 'cfo')` → `ctx.approval.setPolicy(agent, 'never')`（【源码】`vendor/dsh/packages/interaction/user-approval/src/index.ts` `:302` 在派发前确定性地拒绝）→ `agentCtx.on('tools/pre-execute', ..., { prepend: true })` 白名单。
- `followup(createUserMessage({ content:[text], source:{kind:'company-consult', from, threadKey, form:'notice'} }))` → `await agent.whenIdle()`（并抓 `whenIdle()` 于 `followup` 同步之前，防竞态）。
- 取最后一条非空 assistant 文本 → 写 `result`。
- 发布草稿（S2 起，若 `tier1Scope=draft`）：值班会话只能写投影盘里的 `drafts/<role>.md`，由外壳在回合结束后推到前台 `docs`。

### 2.4 值班会话的工具白名单

`ctx.on('tools/pre-execute', ...)` default-deny，`allow` 精确集合：

- **S1（consult-only）**：`read`、`glob`、`grep`、`skill`、`ask_user_question`。其余全部 `deny`，附可读原因（指引模型改用 `ask_user_question` 或在回答里说明需要本人决定）。
- **S2（draft 模式，按角色开关）**：增加 `write`、`edit`，但参数校验只放行投影盘内 `deliverables/<slug>/drafts/<self>.md`；`present` 不放行。
- **永不**：`request_signoff`、`exit_plan_mode`、`subagent*`、`send_message`、`team_task_*`、`schedule_*`、`web_fetch`、`web_search`、浏览器工具、`present`、`apply_patch`。

【实验 E3】证实：白名单在值班会话里即时拒绝 `web_fetch` / `request_signoff`；模型仍**看得到**全部 28 个工具（`tools.restrict` 对 preset 自有工具无效），所以强制点是 pre-execute。**同意图必须同时覆盖：白名单外工具一律 deny、且 deny 返回可读指引**。

### 2.5 回执与标注

- 所有分身回执在协议上永久带「非终局」标记（格式由 provider/外壳无条件加，不依赖模型输出）。
- 值班会话里没有任何能产生约束力的工具：不签单、不 `present` 定稿、不改红线、不 `publish`。
- 这就是「两档」的机制基础：第一档 = 能说意见；第二档 = 必须回到本人（§3）。

---

## 3. 值班会话与两档

### 3.1 值班会话是什么

它是本人节点上一条普通的 DSH 根会话，只是：

- 会话 id 确定（`duty-<hash>`），按「请求方 + 动议」复用，不是每条消息开一个；
- `cwd` 是**投影盘**（只含共享投影，自带 `.dsh-company/bundle.json`），不是本人私有盘；
- preset = 角色 preset；审批策略 `never`；白名单（§2.4）；
- 消息来源是 `company-consult` 自定义 kind，**不是 `user`**（避免 `/skill`、`@session:` 等用户输入预注入）；
- 标题以「值班 ·」开头，在 UI 里人可区分。

**方法库与秘密的边界**：值班会话通过角色 preset 的 `skill` 工具可加载本角色已采纳方法（`methods/<role>/`，这是分身的能力）；它**不读**日记（`kb/<role>/journal/`）、私有草稿、历史会话与附件——这些不在投影盘里，也不在值班会话的 `read`/`glob`/`grep` 白名单内。

**为什么必须独立盘**：【实验 E3d】值班会话若以本人公司盘为 cwd，则能读本人的 `kb/<role>/journal/`（本人私有日记）——围栏只护「盘外」，护不了「盘内私密」。所以值班会话**必须**跑在只含共享投影的另一个公司盘里。

**为什么会话要按线程复用**：`attention-source.ts`（`packages/company-pack/src/client/contract/attention-source.ts`）只扫最近 20 条会话，一条消息一个会话会挤占本人会话；同时线程复用让分身保有上下文连续性（远端子代理不能 follow-up，连续性只能靠会话本身）。

### 3.2 两档

| 档位 | 触发 | 机制 | 结果 |
|---|---|---|---|
| **第一档** | 常规咨询、评估、意见、初稿讨论（默认 `tier1Scope = consult-only`，S2 后按角色可开 `draft`） | 值班外壳正常跑完，回执带「非终局」标，自动送回请求方 | CEO 几秒内收到意见 |
| **第二档** | 模型觉得需要本人拍板（红线、签字、定稿、承诺），或者白名单拦了它想用的工具 | 模型调 `ask_user_question`（timed）；120 秒无人答返 `{pending:true}` 且回合正常结束；问题留在该值班会话里 | 本人次日打开任意电脑 → 该节点 → 看到待答问题 → 作答 → 原生续跑 → 结果作为 `notice` 回推请求方（S3） |

【实验 E2】证实：无浏览器下 `ask_user_question` 120 秒后返回 pending、回合正常收尾；`request_signoff` 160 秒内不返回（会永久卡死）——所以值班策略必须是 `never` + 白名单，**绝不放 `request_signoff`**。

### 3.3 次日与纠偏

- 本人次日在自己节点上：待答问题原生可见（侧栏 + 会话）；不需要新的「晨报看板」。
- S3 才做「回推给请求方」：本人答完后，值班外壳把答复作为 `notice` 信件发给请求方；请求方可选择「更新结论」。
- 纠偏：本人修改方法/规则直接在本人节点用既有培养流程；无需跨节点 `/cultivation enact`。
- 保留 `session-auto-resume` 插件（v3 曾计划去掉，现改为保留，用于重启后续跑挂起的回合）。

### 3.4 限流（不做完整 DAG）

- 值班外壳：每个线程同时只跑一个回合；单节点同时值班会话 ≤ 3。
- 每日每席位咨询次数上限 + 每日 token 上限（用会话 `tokenUsage` 累计；超限只记一条「超限待本人」通知，不唤醒模型）。
- `maxDepth` 对 `company-node` 无效（非 continuable），值班白名单禁 `subagent*`，所以天然单跳。
- 承诺/越级不在文本层扫描：靠「值班会话没有能拍板的工具 + 回执永久标非终局」保证。承诺词扫描、DLP、mdast 剥图**推迟**，重新打开的条件见 §4.4。

---

## 4. 安全边界

### 4.1 节点即隐私边界

- 一人一节点：最硬的一层隔离（独立进程、独立 `DSH_HOME`、独立公司盘）。
- 一人兼多角：同节点多角色 preset；本人即同一人，无隐私边界需要切。
- 浏览器只连自己节点；换电脑/丢电脑只需重新登录自己节点（§7.4）。
- 【实验 E1】3 个端口 Cookie 互不通用：本端 3/3 返回 200，跨端 6/6 返回 401。

### 4.2 值班盘 = 只含共享投影的独立公司盘

- 投影盘由前台 `docs` 同步出来；只含「共享投影」路径（§5.1）。
- 每个节点/每个值班盘**必须自带 `.dsh-company/bundle.json`**。围栏锚点取「最近带 bundle.json 的祖先」（【源码】`packages/company-pack/src/host/workspace/session-company-root.ts`），否则会被外层公司盘吸走——【实验 E3b】在一个祖先有 `.dsh-company` 的目录里建无 bundle 的值班盘，同机另一个节点的文件被读到。本仓根恰好有 gitignored 的 `.dsh-company/`（开发残留），会踩这个坑。
- **不是公司盘根就 fail-closed**：【实验 E3e】仓外普通目录做值班盘，所有带路径读都被拒。所以值班盘必须初始化成公司盘（≥ `.dsh-company/bundle.json` 或 `kb/`）。
- **节点盘同理**：每节点公司盘都必须是独立根，不得嵌在别的公司盘下；`dev:team` 启动前检查并拒绝（门禁）。
- 值班会话在投影盘内的写入（S2）只允许 `drafts/<self>.md`（由 pre-execute 参数校验）。

### 4.3 S0 必须清零的存量安全债（先于任何远端代码）

1. **`~` 围栏 0-Day**：`resolvePhysicalPath` 把 `~/…` 当工作区内相对路径，而 DSH `fs-local` 会展开 `~` 到真实 `$HOME`；【实验 E3d】在锚定正常的会话里读 `~/…` 未被围栏拒，到了 fs 层报 not found。修法：路径含 `~` 前缀即 deny（或先展开再判）。
2. **`glob` / `grep` 省略 `path` fail-open**：`workspace-fence-rules.ts` `:289-290` `paths.length === 0` 直接 allow；修法：公司会话下缺 `path` 视为 `cwd` 或直接 deny。
3. **工作区锚点**：`headerCwd === undefined` 的放行面（如存在）收紧；仓库根 `.dsh-company` 在 dev 环境清理或由 `dev:team` 门禁拦截节点盘落在其下。
4. **白名单根收窄**：`attachments/` 只给本人会话；值班会话的 `read` / `glob` / `grep` 只放行投影盘 + 公开 content/presets；`methods/` 不作为可读路径，本角色方法只经 `skill` 工具按 preset 技能目录加载（分身自身能力）。
5. **禁浏览器工具 / `browser-use` 多节点默认关**、`web-fetch-http` 禁、`fetchProvider` 覆写（沿用 v3 §5.2④）。

每项按仓库 policy 走缺陷卡 + 红→绿单测。**（本稿不授权改代码。）**

### 4.4 推迟的防线与重新打开条件

| 推迟项 | 为什么现在不做 | 重新打开的条件 |
|---|---|---|
| 承诺扫描 + 静态 DLP | 中文隐晦承诺扫不全；值班上下文里没有秘密，也没有能拍板的工具 | 第一档要写正式稿/对外发布时 |
| 三层 mdast 剥图 | 威胁前提是上下文里有秘密；值班上下文只有共享投影 | 共享投影出现富文本外链、或第一档开放带外链的共享稿时 |
| 因果链 DAG + `motionEpoch` | 单跳 + 线程串行 + 简单限额已够 | 出现多跳（A↔B↔C）自动唤醒或发现自动风暴时 |
| `node-state.sqlite` | 前台 `messages` 是持久事实源；无需第二套 | 断网/离线队列需求压垮单表时 |
| `methods-confidential/` 双根目录 | 值班会话按角色 preset 加载本角色已采纳方法（这是分身能力）；若某些方法不参与代答，再拆 `methods-confidential/` 或不挂该目录 | 本人希望某些方法不参与值班代答时 |

---

## 5. 工程契约

### 5.1 路径与共享归属（方案 2B：原位路径）

**不做 `layoutVersion` 新版本**；`.dsh-company/` 路径原位不动（presets / content / src 现有引用零改动）。隐私边界在节点层已经物理成立；共享只按**白名单归属表**（默认拒绝）同步。

| 路径（相对公司盘） | 归属 | 权限 |
|---|---|---|
| `.dsh-company/deliverables/<slug>/meta.md`、`drafts/<role>.md`、`final.md`、`signoffs/<role>.md` | 共享投影 | `drafts/<role>.md` 只有该角色可写；其余只读，由作者节点写 |
| `.dsh-company/kb/<role>/interface.md` | 共享投影（新增） | 本人可写；其他节点只读 |
| `.dsh-company/kb/*.md`（公司制度）、`kb/<role>/CHARTER.md` | 共享投影（只读） | host-owned，经前台同步 |
| 其余一切（`kb/<role>/journal/`、`responses`、草稿临时区、`cultivation/records`、`exports/` 等） | 私有 | **永不同步** |

- 同步语义：前台 `docs` 表存 `path / owner / sha256 / version / scope`；写者带 `If-Match: version`，不匹配 409；节点轮询/长轮询收到 `docs` 变更后写入本地投影文件（先 `lstat` 非软链、按归属校验）。
- 不做二进制资产（附件）同步；S4 之后按需再议。
- `present` 与目录再生仍在本人节点；投影盘内不要求 `presented` 一致（只作为共享只读视图）。

### 5.2 席位表与 `collaboration.json`

- 字段：`enabled`、`self`、`seats{role:{mode:'local'|'remote', node?, url?}}`。
- host-owned 文件（写面受 `HOST_OWNED_WRITE_FILES` 扩展），模型不可写（与红线文件同级）。
- S2 起前台 `seats` 表为最终权威；节点缓存快照供 provider 同步路由（离线时按最后快照）。

### 5.3 薄前台（Hub）数据模型与协议

- 单进程 Node 24、`node:sqlite`（`WAL` + `synchronous=FULL` + `busy_timeout=5000`）。
- 表：
  - `seats(company_id, seat, node_id, endpoint, token_hash, seat_epoch, updated_at)`
  - `messages(id, company_id, from_seat, to_seat, thread_key, kind /*consult|result|notice|question|answer*/, body, state, dedup_key UNIQUE, created_at, updated_at)`
  - `docs(company_id, path, owner_seat, sha256, version, updated_at, deleted, scope)`
- 端点（节点只出站长轮询）：
  - `POST /messages`（`dedup_key` 幂等）、`GET /messages/:id`、`GET /messages?to=&since=`（长轮询，≤25 s 回空）
  - `GET /docs?prefix=`、`GET /docs/<path>`、`PUT /docs/<path>`（`If-Match`）
  - `POST /seats`（登记/心跳）
- 鉴权：每节点一个 Bearer Token，只存 SHA-256 哈希；`seat_epoch` 变更即作废旧令牌。
- 可见性：`messages` 仅 `from_seat` / `to_seat` 可见（默认 `'bilateral'`）；每线程 `scoped` 需显式参与者（S2 后）。`docs` 按 path 归属表 + 公司可见性。
- 只做单文件 `hub.sqlite` 备份（WAL 检查点 + 备份副本），不做 `walGeneration` / `resync-required`。
- 节点侧直接复用 DSH `storageDomain`/JSON（**不建 `node-state.sqlite`**）；游标与待办由前台 message id 兜底。

### 5.4 `dev:team` 与本机同构

- 一条命令 `< 150` 行：复用 `tools/dev/company.ts` 的打包/启动逻辑；落在已登记槽位 `runtime/e2e/team-sim/`（`.gitignore`；不碰 `~/.dsh` 与 `3080`）。
- 起 1 个 Hub（3170）+ N 个节点（默认 3：ceo/cfo/cmo，固定端口 3171–3173）；每节点独立 `DSH_HOME`（profiles 链接自 dev home）；各起独立公司盘（**各自 `bundle.json`**；启动前断言不自带公司盘祖先）。
- 强制 `DSH_COMPANY_BROWSER=off`（否则每节点拉 Playwright）；`--with-browser=<role>` 才开。
- API key：从 dev 凭据读取，写各节点 `$DSH_HOME/.env`（0600），不共享 `.credentials.yaml`。
- 共享打包一次；`--restart=<role>` 单节点重启；`--reset` 清盘保留 profile/凭据；PGID 清理 + 启动前清旧 `company-pack.lock`（120 s 租约）。
- 浏览器：统一 `127.0.0.1:3171/3172/3173` 新标签打开；禁用 `*.localhost`；清 localStorage 残留。
- **keyless 场景车道**：脚本化假模型（对 `/v1/messages` 的 SSE 服务）驱动跨节点剧本（咨询、离线、挂起、越界读、重启恢复）；现有 E3 驱动器可作雏形（约 300 行）。

### 5.5 幂等、恢复与错误语义

- `consult` 的 `dedup_key = sha256(companyId + ':' + from + ':' + threadKey + ':' + parentSessionId + ':' + 消息序号)`；重复投递只产生一条 `consult`。
- `result` 的 `dedup_key = sha256(companyId + ':' + consultId + ':' + 'result')`。
- 请求方重启后：provider 再次被调用（同线程）时先 `GET /messages?thread_key=` 查找未取结果，有则直接返回。
- 值班会话崩在回合中：不重跑（避免重复副作用），该 `consult` 标 `failed` + 通知请求方「未完成，请本人重问」；重试由请求方决定。
- 超时：S1 直连 120 s；S2 起异步无硬超时，前台按 `updated_at` 提示长时间未答。

### 5.6 门禁与测试

- 每片改动面 → 最窄测试：preset 通道（`pnpm test tests/presets`、`tests/client/wiring`）；host 新模块（`tests/host`）；schema/门禁（`pnpm verify`、`checks/gates/cordis-health.ts` 等）；`pnpm typecheck`。
- 新工具/新模型面？**没有**（工具数不变），所以不改 `handbook-budget`（`ceo` 人设字节零变化）。
- 认证档（真 key）在 S1/S2 各跑 10 次夜间咨询剧本，检查第一档范围与越界尝试。

---

## 6. 本机 → 云端只差部署

| 层 | 本机 `pnpm dev:team` | 云端（docker-compose） | 差异 |
|---|---|---|---|
| 插件与 UI | 同一发布 tarball | 同一 tarball | 0 |
| 协作协议/ACL/两档/限额 | 同代码 | 同代码 | 0 |
| 拓扑与卷 | 同机 3 文件夹 + 3 port | N 个容器 + 持久卷 | 仅部署形态 |
| 浏览器入口 | `127.0.0.1:3171~3173`（Hub 3170） | **私有网络（默认，推荐）或每节点独立子域名 + Caddy TLS** | 仅外围 |
| 凭据 | 从 dev 凭据提取，节点 `.env` | `DEEPSEEK_API_KEY` env | 仅配置源 |

上云仍需处理的 v3 五暗坑（原样保留）：反代必须关闭 SSE 缓冲/长连；`browser-auth` 不认 `X-Forwarded-Proto` 且 `Path=/`，若走公网必须每节点独立子域名；`webserver` 拒绑 `0.0.0.0`（容器取 NIC IP + `--trusted-host`）；扫码/`deepseek-account` 云端用 API Key；换机吊销走「轮换容器凭据私钥 + 重启」。

---

## 7. 切片 S0–S4（每步小而稳）

| 阶段 | 交付 | 硬退出判据 |
|---|---|---|
| **S0 · 单机安全债** | §4.3 五项修复 + 缺陷卡；`dev` 干净盘 | 红→绿单测；`~`/无 path 探针被拒；`pnpm verify && pnpm test` 全绿 |
| **S1 · 两席位单机闭环** | `company-node` provider、值班外壳（独立投影盘 + `never` + 白名单）、`collaboration.json`、preset 5 行 provider 表达式 + 守卫同步、2 节点 `dev:team`、keyless 剧本 | 同 §2.1：CEO 调 `cfo` 拿到「非终局」回答；越界读 / `request_signoff` / `web_fetch` 被拒；CFO 离线时 CEO 2 s 内收到错误；值班会话不污染本人盘；preset/装饰守卫全绿 |
| **S2 · 薄前台 + 共享文件** | Hub（seats/messages/docs + 长轮询 + 幂等）、路径归属同步（2B）、`interface.md`、S1 直连改前台、`tier1Scope=draft` 可选 | 3 节点 `dev:team`：CFO 值班写 `drafts/cfo.md` 同步到各节点投影；同 path 并发写 409；节点重启同 message id 不重复 |
| **S3 · 第二档回推** | 挂起问题答后把结果作为 `notice` 回推请求方；保留 `session-auto-resume`；本人作答续跑验收 | keyless 剧本：夜间挂起 → 早上作答 → CEO 收到更正/结论；重启后作答仍有效 |
| **S4 · 上云** | docker-compose + 私有网络（默认）/ 公网子域名 TLS；持久卷；备份；换机吊销 SOP；真 key 认证档 | 异地浏览器连回；合盖过夜咨询；换新设备接管；旧设备吊销 |

---

## 8. 拍板决定（定型）

| 编号 | 决定 | 定稿取值 |
|---|---|---|
| **D0** | ADR 局部核销 | 维持单 Host 内无多租户账号；正式按 ADR 局部核销 [2026-09-26](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md)，批准「多独立节点 + 薄前台」；同步修订 `multi-human.md`。 |
| **D1** | 路径兼容 | **2B**：`.dsh-company/` 原位路径 + 默认拒绝的归属白名单；**不引入 `layoutVersion`**；现有单机行为与测试零变化。 |
| **D2** | 在线真人出站 | 不新增确认层、不新增工具；本节点主人操作即拥有本地权限；跨席位回执一律带「非终局」。 |
| **D3** | 信件可见性 | 默认 `'bilateral'`（仅收发双方）；`'scoped'` 后补；无 `'company'` 广播。 |
| **D4** | 运行载体 | 每人一个常驻节点（一人多角 = 同节点多 preset）；Hub 独立进程；本地 `dev:team` 同构。 |
| **D5** | Git | 协同传输零 Git；按需只读单向导出。 |
| **D6** | 两档与隔离 | 默认 `tier1Scope = consult-only`；值班会话 = 独立投影盘 + 角色 preset + `never` + pre-execute 白名单；第二档 = 原生 timed `ask_user_question` 挂起；不建 `methods-confidential/`（S3 后按需）。 |
| **D7** | 上云网络 | 默认推荐私有网络（Tailscale / WireGuard 类）；公网访问时每节点独立子域名 TLS；代码两形态无差异。 |
| **D8** | 飞书 dsh-im | 不在定稿范围内；列为 S4 之后的「人 ↔ 分身」可选通道，不承担分身之间通信。 |

**用户可调口径**（不影响架构）：Q1 本人不在时值班会话可用「本角色已采纳方法 + 共享资料」，不读日记 / 草稿 / 历史会话 / 附件；Q2 第一档默认范围 → `consult-only`，S1/S2 真 key 评估后按角色逐个放开。

---

## 9. 与 v3 / R1 / 内部记录的关系

### 9.1 v3 中已被修正的判断（保留在原稿，以本稿为准）

- `tools.restrict({ allow })` 不能隐藏 preset 自有工具（【源码】`vendor/dsh/packages/core/tools/src/index.ts` `:263-265`；【实验 E3】28 个工具仍在上下文）→ 强制点 = pre-execute deny。
- gateway「永久死锁」只对会阻塞的审批/问询成立；审批策略 `never` 在派发前即拒（`user-approval/src/index.ts` `:302`）；`ask_user_question` 已是 timed（【实验 E2】120 s → pending）。
- 「换新 Mac 晨报空白」「跨节点 `/cultivation enact`」是 v2 笔记本节点时代的遗留问题；v3 改为浏览器连本人节点后不成立；真问题是 20 条会话上限被值班会话挤占 → 线程复用。
- 「X-08 否决 dsh-im 因 stdio / 穿不过 NAT」不准确：飞书适配器出站 WebSocket 可穿 NAT；真实原因是 bot 间互收不确定 + experimental（保留为 Q4）。
- 崩溃丢唤醒：大多不丢但不会续跑；原生答案 `session-auto-resume` 应保留（v3 曾计划去掉）。
- 计数：路径耦合还有 `src/` 48 文件 185 处；`presented-domain.ts` 是 `storageDomain` 先例。
- 新坑 5 条（R1 §2.4）：值班盘不能放本人盘；锚点被祖先 `bundle.json` 吸走；非公司盘根 fail-closed；长任务不能同步 HTTP；远端成员不能 follow-up。

### 9.2 本稿相对 v3 的删减对照

见 §0.3 末尾。保留的 v3 资产：节点级隐私拓扑、`dev:team` 思路、值班会话概念、白名单、审批 `never`、去 Git、2B 路径、上云暗坑清单、`session-auto-resume`。

### 9.3 材料关系

- [v3.0 候选稿](2026-12-16-dsh-030-unified-node-architecture.md)：历史推敲证据（已被本稿取代）。
- [内部红队记录](2026-12-16-adversarial-stress-test-verdict.md)：内部两轮 102 项红队 + 探针底账（历史证据）。
- [独立评审 R1](2026-12-17-independent-review-r1.md)：外部评审 + 实验 E1–E4 + 自审薄弱点（已并入本稿）。
- [图解](ux/unified-architecture-explainer.html)：本定稿的离线交互视图。

---

## 10. 证据底账与边界

| 证据 | 内容 | 级别 |
|---|---|---|
| E1 | 3 个真 `company` 节点同机启动（10.6 / 19.5 s），空闲 RSS 186–228 MB；Cookie 本端 3×200 / 跨端 6×401 | 【实验】 |
| E2 | 无浏览器下 `ask_user_question` 120 s → `pending` 正常收尾；`request_signoff` 160 s 未返回 | 【实验】 |
| E3 | 2 节点：`company-node` 原型 provider → 值班会话，2 s 拿到带「非终局」的回答；白名单即时拒 `web_fetch`/`request_signoff`；CFO 节点被杀，CEO 2 s 内收到 unreachable | 【实验】 |
| E3b/d/e | 值班盘三变体：本人盘可读私记 + `~` 越界；仓内无 bundle 被锚到外层盘互读；仓外普通目录 fail-closed | 【实验】 |
| E4 | 普通 RPC 会话读盘外被围栏拒绝（对照） | 【实验】 |
| v3 Probe 1A–4 / V3-1–3 | Git 证伪、`node:sqlite` CAS、`~` 0-Day、Cookie/端口、Approval 0 浏览器 unavailable 等 | 【实验】 |
| 源码事实 | subagent provider 缝、tool-subagent、IM/webhook 无浏览器起会话、approval `never`、timed ask、session-company-root、workspace-fence | 【源码】 |

**尚未实跑**：完整 3 节点 `dev:team` 全量内存、真 key 夜间剧本、反代/私有网络、丢机吊销真机流程——按 S2–S4 验收门逐项补实测。
