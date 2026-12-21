---
topic: 远端多角色协作 v3.0 候选方案 · 独立评审 R1（复核 + 实验 + 收薄后的可落地方案）
intent: 以第二位独立评审身份复核 v3.0 正本与内审记录，用真 DSH + 真 company-pack 的 keyless 实验检验承重假设，给出可分片落地、每片都能在一台 Mac 上验收的收薄方案，供与另一份外部意见合议后由用户拍板
---

# 独立评审 R1：方向对，内核太重；DSH 0.3.0 已经给了三条原生缝

> **性质**：外部评审意见（**已并入 [v4.0 定稿](2026-12-17-final-unified-node-architecture.md)**；未决项按定稿 §8–§9 为准）。评审基线（历史）：`vendor/dsh` `dsh-v0.3.0-rc.2`（`3c8592f5417`）+ `packages/company-pack` `0.14.1`；全程零改 `vendor/dsh`、零改 company-pack。
> **对照材料**：[v4.0 定稿](2026-12-17-final-unified-node-architecture.md) · [v3.0 正本（已被取代）](2026-12-16-dsh-030-unified-node-architecture.md) · [内审记录](2026-12-16-adversarial-stress-test-verdict.md) · [题名页](README.md)
> **证据分级沿用 C6**：【源码】= 实读源码；【实验】= 本轮在本机用真 DSH 进程 + 真 company-pack 跑出的结果；【推断】= 有依据但未实测。
>
> **后续更正（2026-12-18）**：角色模型改为 **「一角一节点」**——每个角色一个隔离节点（独立 DSH 进程 / DSH_HOME / 公司盘），角色之间相互隔离但彼此认识（席位表 / 名片）、能交换信息（Hub 信件 / 共享 docs），各有 private 与 public。本文中「一人身兼多角，就在同一个节点里挂多个角色 preset」「同节点内角色之间走本地 spawn」等说法作废；以 [定稿](2026-12-17-final-unified-node-architecture.md) §0.3 / §1.4 / §4.1 为准。

---

## 0. 一页结论（先看这页就够）

**一句话**：v3 抓对了根本（每人一间常驻办公室 + 笔记本只当遥控器），但它把内审 102 条红队发现几乎逐条变成了要自建的部件。其实 DSH 0.3.0 已有三条原生缝，可以替掉 v3 计划自建部件中的大半。剩下真正要自己写的只有两样：**值班会话的安全外壳**和**一个很薄的前台**（共享文件 + 往来信件）。

1. **跨高管「打电话」不用造新工具**：CEO preset 里的 `cfo` 本来就是 `@deepseek-ai/dsh-tool-subagent` 工具，它支持换 provider（`spawn` / `acp` / `dsh-sdk` / …）。company-pack 注册一个 `company-node` provider，CEO 的模型一个字都不用改。【实验 E3】在一台 Mac 上起两个真节点，CFO 浏览器不开，CEO 调 `cfo` 得到 CFO 分身的回答，**2 秒闭环**；CFO 节点宕机时 CEO 也是 2 秒内收到「cfo node unreachable」，不会挂起。
2. **值班会话的大半是原生的**：无浏览器起根会话有现成参考实现（webhook / IM 都是 `ctx.agents.create` + `presets.mount`）。审批策略设成 `never`，`request_signoff` 就会在派发前确定性地返回 rejected。`ask_user_question` 包里已是 timed 模式，【实验 E2】实测 120 秒后返回 `pending`，第二天本人仍能作答，作答后 agent 续跑。这就是「挂起等本人」的原生形态。
3. **几个 v3 问题其实不存在**：「换新 Mac 晨报一片空白」「要跨节点 `/cultivation enact`」都是 v2「笔记本当节点」时代留下的。v3 已经改成「浏览器连自己的常驻节点」，这两件事自然就没了。
4. **实验还挖出 3 个 v3 没覆盖的真坑**（见 §2.4）：值班会话若跑在本人工作盘里，能读到本人的私有日记；围栏锚点会被外层公司盘「吸走」，造成同机节点互读；`request_signoff` 无浏览器时真的挂死（160 秒未返回）。
5. **落地分 5 片**（§6）：S0 先修现有单机安全债，S1 两席位单机闭环，S2 薄前台加共享文件，S3 第二档挂起回传，S4 上云。前四片都能在一台 Mac 上零 key 验收，从 S1 起每片都有可演示的价值。

---

## 1. 我理解的诉求（用你的原话对齐）

你在推敲过程中反复强调的几句（原话摘录）：

- 「我就希望本地可以完全模拟，然后回头部署才弄真的环境，代码上没有差异，就是今后部署和实际开发有结构差异而已。」
- 「每个只能看到自己的，看到其他人的内容顶多是接口……他们有私有空间，有共享空间……技术实现这里我只是粗糙的建议，可以不理会。」
- 「哪怕是 CFO 合上电脑，CEO 还是能看到……它的这个 agent 还是能跑起来，能回答 CEO agent 的要求。」
- 「我们又不是做个 brand new 的东西……就是怎么放到你新的这个思路里头去。」

我的理解压成一句话：**分身就是一个住在本人常驻节点里的 agent。别人只能去「问」它、看它公开出来的东西；本人不在时它可以回答，但不能替本人拍板。** 其余都是这句话的推论。

以下内容**不是你提的诉求**，是 v3 为抵御红队攻击推导出来的防御：承诺关键词扫描、静态 DLP、三层 mdast 剥图、因果链 DAG、`motionEpoch`、`walGeneration`、四端点 ACL。它们不是错，但应该按威胁出现的先后分期加入，而不是第一期全部建好（见 §2.2）。

---

## 2. 评审 v3：对的 / 重的 / 错的 / 漏的

### 2.1 抓对了，建议保留

- **隐私边界就是节点**：每人一个独立 DSH 进程，各有自己的 `DSH_HOME` 和工作盘，笔记本只跑浏览器。【实验 E1】同一个浏览器带着三个端口的 Cookie 交叉访问，三个本端组合返回 200，其余 6 个跨端组合全部返回 401。
- **本机多端口同构开发可行**：【实验 E1】3 个真 company 节点并行启动，全部就绪用了 10–20 秒；空闲时每个节点 RSS 60–88 MB，合计约 190–230 MB；跑过一次会话后单节点 92–149 MB（E2）。
- **值班会话与本人会话分开**，高敏方法不进入值班上下文（`methods-confidential/` 不挂 `customSkillDirs`）。
- **去 Git**（X-07 的否决成立），前台用 `node:sqlite` 单文件。
- **M0 安全债真实存在**。【实验 E3d】在锚定正常的会话里读 `~/…`，路径越过围栏、到了 fs 层（报的是「not found」，不是围栏拒绝），说明 `~` 展开漏洞是实打实的。

### 2.2 过重：建议删掉或推迟的部件

| v3 部件 | 为什么第一期可以不做 | 替代 |
|---|---|---|
| 3 个新模型工具：`company_mailbox`、`company_publish`、`defer_for_approval` | 新增模型面就要多一轮 persona/skill 改写，`ceo` 人设余量又是 0 B | 跨席位咨询走 subagent provider（模型面不变）；共享稿沿用现有文件约定（`drafts/<role>.md` 等），由宿主按路径归属**自动同步**；挂起用原生 timed `ask_user_question` |
| 端侧 `node-state.sqlite`（5 张表） | 第二套持久化机制 | 用 `storageDomain`（包里已有先例 [presented-domain.ts](../../../packages/company-pack/src/host/ledger/presented-domain.ts)），幂等由前台 message id 兜底 |
| 10 张表的 Hub + SSE + `walGeneration` + `asset_refs` + 四端点 ACL | 首期参与者 ≤ 6 个节点、互相信任的同一家公司 | 3 张表（seats / messages / docs）+ 长轮询；首期不做二进制资产 |
| 承诺特征扫描 + 静态 DLP | 中文里的隐晦承诺本来就扫不全（R3） | **约束力是通道的属性，不是文本的属性**：分身回信在协议上永远标「非终局」；值班会话里根本没有能产生约束力的工具；高敏内容根本不进值班上下文，也就无从泄露 |
| 三层 mdast 剥图 | 这个威胁的前提是值班上下文里先有秘密 | 先确保值班上下文里没有秘密；剥图放到 S3 之后视需要再加 |
| 因果链 DAG + `motionEpoch` | 首期咨询只有一跳 | 每个线程限次数，每个节点设每日 token 上限；取消沿 provider `dispose` 传播（DSH 原生取消通道） |
| Hub 驱动的 `MorningBriefingBoard` | 值班会话本来就是本人节点上的普通会话，挂起的问题原生可答 | S3 先用侧栏 + 原生待答；HQ 汇总视图后补 |
| 跨节点 `/cultivation enact` | 本人浏览器连的就是自己的常驻节点 | 不需要 |

### 2.3 判断有误、会影响设计的地方

| v3 的说法 | 实际情况 | 影响 |
|---|---|---|
| 「换新 Mac 晨报必定空白」（RT-V3-C-P0-7） | 【源码】[attention-source.ts](../../../packages/company-pack/src/client/contract/attention-source.ts) 读的是所连节点的 `sessions.list`。浏览器连上云端节点，就能看到同样的会话 | 这是假问题。真问题是 `:29` 的 20 条上限会被值班会话挤满，所以值班会话必须**按线程复用**，不能一条消息开一个会话 |
| `tools.restrict({ allow })` 能物理隐藏工具 | 【源码】[core/tools/src/index.ts](../../../vendor/dsh/packages/core/tools/src/index.ts) `:263-265`：作用域自己注册的工具不受 restrict 影响，而 preset 挂载的工具都属于自有层。【实验 E3】值班会话里模型仍然看得到 28 个工具 | 强制点只能放在 `ctx.on('tools/pre-execute')` deny，或者另做一份 duty preset |
| gateway「永久死锁」 | 部分成立。【实验 E2】`request_signoff` 160 秒内没有返回。但【源码】[user-approval](../../../vendor/dsh/packages/interaction/user-approval/src/index.ts) `:302` 在策略为 `never` 时于派发前返回 rejected；`ask_user_question` 已是 timed 模式，【实验 E2】120 秒后转 `pending` | 不需要嗅探 `sandbox_permissions` 参数。值班会话设 `never` 策略，再加 pre-execute 白名单即可 |
| X-08 否决 dsh-im 的理由是「stdio / 穿不过 NAT」 | 【源码】飞书适配器用的是出站 WebSocket，能穿 NAT | 真正不能用的原因是「飞书 bot 之间互相收不到消息」（未实证）。dsh-im 适合做「人 ↔ 分身」通道，见 Q4 |
| `ArchivedSessionGate` 会阻断 `resolveAgent` | 不阻断 resolve，阻断的是 pre-step，而且会把消息静默吞掉 | 往已归档的值班会话投递会丢消息，投递前必须轮转到新会话 |
| 崩溃会丢失唤醒 | 大多不丢，但也不会自动续跑；原生答案是 `session-auto-resume`，而 v3 §5.2④ 却打算去掉它 | 改为保留 `session-auto-resume`，并且投递要可重放 |
| 耦合计数 presets 28 / content 26 个文件 | 还漏了 `src/` 48 个文件 185 处 | 这进一步支持 2B（原位路径） |

### 2.4 v3 漏掉的新坑（本轮实验挖出）

1. **值班会话跑在本人工作盘里，能读本人私有日记**。【实验 E3d】值班会话 cwd 设成 CFO 本人的公司盘时，跨节点读取被围栏拒绝，但 `../ws/private-journal.md` 读取成功。**所以值班必须跑在只含共享投影的独立盘里。**
2. **围栏锚点会被外层公司盘「吸走」**。【源码】[session-company-root.ts](../../../packages/company-pack/src/host/workspace/session-company-root.ts) 规则 2 取「最近一个带 `.dsh-company/bundle.json` 的祖先」。本仓根目录恰好有一份 gitignored 的 `.dsh-company/bundle.json`（历史开发残留）。【实验 E3b】值班目录放在仓库树内、自己又没有 bundle.json 时，被锚到了仓库根，于是读到了同机另一个节点的文件。**每个节点盘和值班盘都必须是自带 `bundle.json` 的独立公司盘根**，dev:team 需要为此加一道门禁。这也说明 v3 打算把模拟盘放在 `runtime/e2e/team-sim/`（仓库内），会直接踩到这个坑。
3. **值班盘若不是公司盘根，围栏会 fail-closed，拒绝一切带路径的读**。【实验 E3e】在仓库外用普通目录做值班盘，所有读都被拒。所以值班盘要初始化成「投影公司盘」，不能是空目录。
4. **长任务不能靠同步 HTTP**。【推断】Node 自带 fetch（undici）默认 300 秒头超时，而真实 LLM 值班一次可能要好几分钟。所以 S2 起，远端咨询改成「提交 → 回执 → 结果经前台回推」。
5. **远端成员不能再接续对话**。【实验 E3】完成通知里原生自带「It cannot receive follow-up messages」。CEO 主持类技能中对成员用 `send_message` / `wait_agent` / `team_task_*` 的地方，对远端席位都会失效，**需要专门审计一遍模型面**。补偿办法：远端按「请求方 + 动议」线程键复用同一个值班会话，对方分身那边保有连续性。

---

## 3. 实验记录（全部 keyless：真 DSH 源码 + 真 company-pack dev profile，零改 vendor、零改 pack）

模型用的是一个 Anthropic Messages 兼容的脚本化假服务，按请求里出现的工具决定是调工具还是直接回答。插件原型以 `--patch` 加绝对路径的方式加载（【源码】`app-boot/src/index.ts:569-570` 支持绝对路径插件名）。脚本保存在评审会话的 scratch 目录（仓外，可复跑）；运行数据落在 `runtime/tmp/remote-review/`，会被自动清理。

| 编号 | 做了什么 | 结果 | 证明 / 不证明 |
|---|---|---|---|
| **E1** | 3 个真 company 节点，各有独立 `DSH_HOME`，固定端口 3171–3173，`DSH_COMPANY_BROWSER=off` | 并行启动全部就绪 10.6 s / 19.5 s（两次）；空闲 RSS 每个 60–88 MB，合计 186–228 MB；Cookie 交叉矩阵：本端 3 次 200，跨端 6 次 401 | 证明本机多节点舒适可行、身份不串号；不证明满负荷内存 |
| **E2** | 无浏览器，只用一次性 RPC 建会话，不开事件流；模型调阻塞工具 | `ask_user_question`：120 s 后返回 `{pending:true}`，回合正常结束；`request_signoff`：出现 `approval/asked`，160 s 内回合没有结束 | 证明 timed 提问是原生的「挂起」，`request_signoff` 无浏览器会真的挂死；不证明进程重启后作答还能续跑（源码称可以） |
| **E3** | CEO 节点（插入 `cfo_remote` = tool-subagent + 原型 provider）通过 HTTP 调 CFO 节点的值班会话（`cfo` preset + 审批策略 `never` + pre-execute 白名单） | 2 s 闭环：CEO 收到「Background subagent agent-1 finished… `[cfo avatar · non-binding] CFO-ANSWER…`」；值班会话里 `web_fetch` 和 `request_signoff` 被立即拒绝；CFO 节点被杀掉时，CEO 2 s 内收到「cfo node unreachable: fetch failed」 | 证明 provider 缝能用、无浏览器值班可行、离线不挂；不证明真实 LLM 是否遵守值班规矩、不证明长任务表现 |
| **E3b/d/e** | 值班盘位置三种变体 | 放在本人盘：跨节点读被拒，本人日记可读，`~` 越过围栏；放在仓库树内且无 bundle：同机别的节点可读；放在仓外普通目录：一切读都被拒 | 证明 §2.4 的 1–3 条 |
| **E4** | 对照组：普通 RPC 会话（`cfo` preset）读工作盘外的文件 | 被围栏拒绝 | 证明标准路径下围栏有效，问题只出在值班盘的选址 |

---

## 4. 推荐方案 R1：四个零件 + 一条命令

### 4.1 先用人话

- **办公室**：每人一个 DSH 节点，这点不变。一人身兼多角，就在同一个节点里挂多个角色 preset。
- **打电话**：CEO 的模型照常调 `cfo` 工具。席位表写明 CFO 住在别的节点时，电话由 `company-node` provider 转接过去；对方节点开（或接着用）一个**值班会话**来回答，回答自带「分身代答 · 非终局」标签。
- **值班规矩**：值班会话在一个**只放共享投影的独立盘**里工作，看不到本人的日记和高敏方法。它手里没有任何能拍板的工具。遇到需要本人决定的事，它会说明原因并挂起，挂起的问题本人第二天在自己节点上直接回答。
- **前台**：一个很薄的服务，只做三件事：席位登记、往来信件（咨询、结果、通知，都带幂等 id）、共享文件（谁的文件谁写，附带版本号）。节点只往外连前台，所以本机和云端是同一份代码。

### 4.2 一张图

```mermaid
flowchart LR
  subgraph CEO_NODE["CEO 节点（常驻）"]
    CEO["CEO 会话 · 调 cfo 工具"] --> PROV["company-node provider"]
  end
  subgraph HUB["前台（node:sqlite 单文件）"]
    SEATS["席位表"]
    MSG["信件：咨询 / 结果 / 通知"]
    DOCS["共享文件：归属 + 版本"]
  end
  subgraph CFO_NODE["CFO 节点（常驻）"]
    RESP["值班外壳"] --> DUTY["值班会话 · 独立投影盘"]
    OWNER["CFO 本人会话 · 私有盘"]
  end
  PROV -->|"提交咨询"| MSG
  RESP -->|"长轮询取件 / 回结果"| MSG
  DUTY -->|"发布 drafts/cfo.md"| DOCS
  DOCS -->|"同步投影"| DUTY
  PROV -->|"取结果 + 同步共享稿"| DOCS
  BROWSER["任意电脑的浏览器"] -.->|"只连自己的节点"| OWNER
```

### 4.3 四个零件

| 零件 | 做什么 | 原生依托 | 规模估计【推断】 |
|---|---|---|---|
| ① 席位表 | `role → 本节点 / 某远端节点`；同一人兼多角时走本地 `spawn` | **不用 `!!js` 在 preset 里按席位选 provider**（见 §7.5：`tests/presets/preset-yaml.ts` 把 `!!js` 当字符串、`delegation-composition.spec.ts` 只认 `provider === 'spawn'`）。改为 5 行统一写 `provider: company-node`，由 ② 内部按席位表决定本地 `spawn` 还是远端转接 | 配置 + ~50 行 |
| ② `company-node` provider | `start()` 提交咨询，`result` 等结果，`dispose()` 撤回；结果统一加「非终局」标签 | 【源码】[SubagentProvider](../../../vendor/dsh/packages/subagent/subagent/src/types.ts) `:294-332`；E3 原型约 60 行 | ~200 行 + 测试 |
| ③ 值班外壳 | 线程键 → 确定性会话 id（IM 同款 [hosting.ts](../../../vendor/dsh/packages/experimental/im/src/hosting.ts) `:22-23,94-108`）；独立投影盘（自带 bundle.json）；角色 preset + 审批策略 `never` + pre-execute 白名单（读类工具 + 只写自己的 `drafts/<role>.md`）；跑完发布自己的稿 | 【源码】[webhook session.ts](../../../vendor/dsh/packages/experimental/webhook/src/session.ts) `:93-155`；路由用 [WebRoute](../../../vendor/dsh/packages/host/webserver/src/index.ts) `:117-125` | ~300 行 + 测试 |
| ④ 前台 | seats / messages / docs 三张表，长轮询，令牌只存哈希 | `node:sqlite`，单进程无跨进程锁问题 | ~400 行 + 测试 |
| `pnpm dev:team` | 一条命令起前台 + N 个节点；节点盘各自 `bundle:init`；**禁止放在任何公司盘之下**（门禁） | 复用 `tools/dev/company.ts` 与 E1 的启动方式 | <150 行 |
| keyless 场景车道 | 脚本化假模型驱动跨节点剧本（咨询 / 离线 / 挂起 / 越界读） | E3 驱动器就是雏形 | ~300 行 |

### 4.4 留用与改动（诚实清单）

- **原样留用**：6 个高管 preset 的人设与 skills、全部 `content/`、培养体系（在本人节点上原地不动）、HQ / 卡片 / 档案室、`prd-gate` / `workspace-fence` / `compliance-guards`，以及 `.dsh-company/` 的路径（2B）。
- **要改的**：CEO preset 里 5 行 `tool-subagent` 的 `provider` 统一改为 `company-node`（原为 `spawn`，配套 `tests/presets/delegation-composition.spec.ts` 的通道推导、`tools/lib/company/delegation-model.ts` 需同步认这个通道）；值班外壳和前台客户端（新增）；同步路径归属表（新增）；CEO 主持类技能中对成员 `send_message` / `team_task_*` 的依赖（需审计，§2.4-5）；修复 M0 围栏。
- 「~80% 留用」的说法我认同，而且按 R1 的做法，**模型面的改动比 v3 还少**，因为不新增 3 个模型工具。

---

## 5. 对 R1–R6 的回答

- **R1 最小内核**：内核只留 ②③④ 和一条命令（§4.3）。v3 其余部件按 §2.2 推迟，等出现对应威胁的证据再加。
- **R2 选 2A 还是 2B**：**2B**。理由是隐私已经在节点层物理切开了：一个节点里的所有东西天然私有，只有归属表白名单里的路径会被同步出去（默认拒绝）。路径原位不动，presets / content / src 共 102 个文件、441 处引用都不用改。
- **R3 软承诺 / 软泄密**：首期默认 `tier1Scope = consult-only`，即只做咨询意见、不写正式稿，按角色逐个放开。约束力看通道不看文本；值班上下文里不放秘密，就没有东西可泄。
- **R4 一人一容器还是一角一容器**：**一人一节点**，因为隐私边界在人与人之间，不在角色之间。席位表把角色映射到节点，同节点的角色之间仍用本地 `spawn`。
- **R5 漏借力的原生能力**：subagent provider 缝、headless 根会话模式（webhook / IM）、审批策略 `never`、timed ask、`storageDomain`、`session-auto-resume`、`schedule`（定时简报）。dsh-im 留作 Q4 选项。liveshare 和 remote-access 不适合（X-02 结论成立）。
- **R6 切片顺序**：先打通「两席位单机咨询闭环」（S1），这是最短的可演示价值。共享文件放到 S2，挂起回传放到 S3。

---

## 6. 落地切片（S0–S3 一台 Mac 零 key 验收，S4 上云）

| 片 | 交付 | 退出判据 |
|---|---|---|
| **S0 单机安全债**（与远端无关，现在就该修） | 围栏对 `~` 前缀 deny 或展开后再判；`glob` / `grep` 缺 `path` 时按工作盘根判，不再直接放行；dev 环境清理或拦截仓库根的 `.dsh-company`；按 policy 先开缺陷卡 | 红→绿单测；E3d 那类 `~` 探针被拒；`pnpm verify && pnpm test` 全绿 |
| **S1 两席位单机闭环** | ② provider + ③ 值班外壳（含独立投影盘、`never`、白名单）+ 2 节点 `dev:team`，S1 先走节点直连 + 线程复用 | keyless 车道：CEO 调 `cfo` 拿到「非终局」回答；越界读、`request_signoff`、`web_fetch` 被拒；CFO 离线时 CEO 及时收到错误；值班会话不污染本人盘 |
| **S2 薄前台 + 共享文件** | ④ 前台（seats / messages / docs）；路径归属同步（2B）；`interface.md`；咨询改成异步提交 / 回推 | 3 节点 `dev:team`：CFO 值班写的 `drafts/cfo.md` 出现在 CEO 盘的同一路径；同一路径被两个节点写入时，后写者收到版本冲突；节点重启后同一 message id 不会重复发 |
| **S3 第二档挂起回传** | 值班会话用 timed ask（或显式 park）挂起；本人在自己节点作答后，结果自动回推给请求方；保留 `session-auto-resume` | keyless 剧本：夜间挂起 → 早上作答 → CEO 会话收到更正 / 结论；重启后作答仍然有效 |
| **S4 上云** | docker-compose：每人一个节点 + 前台；TLS 反代（每人独立子域名）或私有网络（Tailscale / WireGuard 二选一，见 Q5）；备份与吊销 SOP；真 key 认证档 | 异地浏览器连回云端节点；合盖过夜咨询；换新设备接管；旧设备吊销 |

---

## 7. 需要你拍板的 5 个问题（附我的推荐默认值）

> **合议结果（见定稿 §8）**：Q3/Q4/Q5 按推荐并入 D7/D8（默认私有网络、飞书留作后续可选）；Q1/Q2 为可调口径（定稿默认：值班可用本角色已采纳方法 + 共享资料，不读日记/草稿/历史会话；`consult-only`）。

1. **Q1 本人不在时，分身能用哪些「私货」**：推荐只用「公开方法 + 共享资料」，日记和高敏方法一律不用。代价是夜间分身会比本人在场时「浅」一些。
2. **Q2 第一档默认范围**：推荐 `consult-only`，等各角色在 S1/S2 的真 key 认证档里过了行为评估，再逐个放开写正式稿。
3. **Q3 前台还是全联邦**：推荐中央前台。全联邦（每个节点自己托管自己的文件）的好处是信件不集中存放；但一致性和发现机制更难讲清楚，这个规模下不划算。
4. **Q4 要不要接飞书**：dsh-im 能让同事在飞书里 @CFO 分身、在手机上审批卡片，而且是出站连接、无需公网入口。但它是 experimental，且 bot 之间互发不可靠。推荐 S4 之后作为「人 ↔ 分身」的可选通道，不承担分身之间的通信。
5. **Q5 上云的网络形态**：每人独立子域名 + TLS（v3 的方案，要处理反代的那几个坑），或者私有网络（Tailscale 一类，节点不暴露在公网，坑少得多）。推荐早期团队用私有网络。代码层面两种完全相同。

---

## 7.5 自审薄弱点（R1 提完自己再打一遍，S1 必须先验的 6 条）

R1 只是外部意见，以下是我对它最不放心的地方；每条都写了 S1 的证伪方法，落地前必须先跑：

1. **preset 通道守卫会挡路**（已落到 §4.3 修法）：`tests/presets/preset-yaml.ts` 把 `!!js` 当字符串，`delegation-composition.spec.ts` 的 `spawnRows`/`namedRows` 只认 `provider === 'spawn'`；`company-pack` 的 `tool-diet.ts`、`compliance-guards.ts`（CEO 只能调 `org.md` 里有的角色）、`DELEGATION_TOOL_KEYS` 卡片槽都按这 5 个 `toolName` 认人。**S1 证伪**：把 5 行 `provider` 改 `company-node` 后跑 `pnpm test tests/presets` 与 `tests/client/wiring`，列出所有红的守卫与模型，再决定是改守卫还是保留 `spawn` 另挂一个 remote provider。
2. **subagent 激活是进程内的**（【源码】subagent README「Process-local residency」「No replay of accepted-but-unlogged messages」）。CEO 节点在等远端咨询时重启，等待的 promise 就没了；值班侧的结果还在前台里。**S1 证伪**：咨询进行中 `kill -9` CEO 节点重启，看前台里能否凭同一 thread key 重新取回结果（重查而不是重跑）。修法：前台 message 是唯一持久记录，provider 的 `start()` 先查「这个 thread 已有结果吗」。
3. **值班会话被并发唤醒**：两个 CEO 同时找 CFO，或同一线程连发两条，`followup` 会排队。E3 只测了单线程串行。**S1 证伪**：同线程连发 3 条、两条不同线程同时到达，看队列、回答归属、取消是否互不串。
4. **白名单外的工具面**：E3 只试了 `web_fetch` / `request_signoff`。`skill`（可加载任意技能）、`read_image`、MCP 类工具、以及将来插件新增的工具是否都能被 pre-execute 拒；`ctx.on('tools/pre-execute')` 的 agent 作用域是否真只罩值班会话（E3 观察是，但没测「同节点另一会话调用同样工具应放行」的对照）。**S1 证伪**：补一个对照会话验证放行，并对白名单外逐一试调。
5. **值班盘与本人盘是两套公司盘**：`company-pack` 多处假设「每 host 一个公司盘」（`DSH_COMPANY_HOME`、`run-bundle/bootstrap.ts`、`startup.json`、目录/台账刷新、120s 写租约 `lease.ts`）。E3 只是把值班 cwd 指到别处，没验证两套盘同时被 company-pack 正式管理。**S1 证伪**：两盘并存跑 `pnpm verify` 相关守卫与真实会话，看有没有「另一个盘被当成当前公司」的串。
6. **真实模型的服从度**：E3 用脚本化假模型，它「听话地」按白名单之外的调用会被拒后继续作答；真实模型被拒后会不会反复重试、破口大骂、或者把「读不到」当成「读到了」。**S1 证伪**：真 key 认证档跑 10 次夜间咨询剧本，看是否都走 `consult-only` 且没有越界尝试泄漏。

---

## 8. 附：v3 文档勘误速查（交合议时一并修）

- `tools.restrict` 不能隐藏 preset 自带的工具（§2.3）。v3 §3.1 层 A 的描述要改成「pre-execute deny 或独立 duty preset」。
- gateway 不是「永久」挂起：owner 客户端连上后会重放（[gateway](../../../vendor/dsh/packages/api/gateway/src/index.ts) `:565`），取消或释放上下文会让它结束；策略为 `never` 时根本到不了这一步。
- `ask_user_question` 的风险被说重了：包里已是 timed 120 秒，只有模型显式传 `timeout:-1` 才会阻塞。
- device-hub：设备目录确实只在内存里，但吊销会持久化（`requestLogout` 可以吊销离线设备），真正的缺口是重启后找不到设备 id。
- `createSession` 不幂等那条，源码文件是 `api/session-controller/src/agent.ts`，不是 core。
- `session-auto-resume` 应该保留，不应去掉（§2.3）。
- 「换新 Mac 晨报空白」与「跨节点 `/cultivation enact`」两条应删除（§2.3），把「20 条上限被值班会话挤占」补进来。
- 补记 §2.4 的 5 条新坑。
