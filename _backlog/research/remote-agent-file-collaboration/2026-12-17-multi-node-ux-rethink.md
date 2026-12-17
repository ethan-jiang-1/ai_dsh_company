---
topic: 远端多角色协作 · 多节点下的 UX/UI 重想（以 2026-12-09 培养下钻版为基线）
intent: 回答「多节点之后顶上的界面还成立吗」：逐个界面面盘点单机 vs 多节点的行为与技术支撑，用 keyless 真节点探针检验关键前提，经一轮独立红队修订后给出「一面席位墙 + 位置徽标」的界面方向、宿主侧硬约束、剧本与待拍板问题
---

# 多节点下的 UX/UI 重想（推敲稿 v2 · 已过一轮红队）

> **性质**：推敲材料，不是实现授权。基线界面是最后一版 [培养下钻专页 + 事故现场气泡](../../_archive/settled_issues/2026-12-09-cultivation-drilldown-and-scene-bubble.md)（原型 [plan.html](../../_archive/research/cultivation-clarity-for-chairman/ux/plan.html)，2026-12-10 用户视觉验收），以及更早的 V6.5 董事长版。
> **对照材料**：[定稿](2026-12-17-final-unified-node-architecture.md)（§1.4 执行体、§5.1 归属表、§5.3 Hub 信件、§11 验证修订）· [S1 验证](2026-12-17-s1-verification.md) · 原型 [ux/multi-node-ux-proposal.html](ux/multi-node-ux-proposal.html)
> **证据分级**：【源码】实读；【实验】本轮真节点 keyless 探针；【判断】UX 取舍，未做用户测试；【红队】独立只读红队一轮的发现（§8 逐条映射）。

---

## 0. 一页结论

1. **底层没问题，界面的前提变了。** 现在的界面默认「一个人当董事长，六个角色的数据都在本机，想培养谁就**坐进谁的座位**」。到了多节点，坐进别人的座位，就等于在自己机器上造一个**冒牌分身**：用的是自己的盘，没有对方的培养沉淀。
2. **思路：保留六席位名册，加「位置徽标」，不拆成两块。** 每张席位卡标明这个席位在哪：**本地**（可以坐进去，和今天一样）、**远端 · 同事**（只能请他的分身帮忙、给他提建议）、**离线**。我自己的席位高亮。红队指出，第一版把界面拆成「我的分身 / 同事墙」两块，丢掉了董事长「俯瞰全公司」的核心价值，也和代码里大量写死的六角色列表冲突。所以 v2 改回一面墙。董事长的俯瞰另由「公司脉搏」补上：只含元数据，各节点自愿开启（§4.4）。
3. **这条规矩必须在宿主侧兑现，不能只靠界面。**
   - 远端席位的 preset 在本节点关掉。【实验 P1】关掉后 host 返回 `agent-preset/not-found`，本机根本开不出这个会话。
   - 培养命令也要加**席位闸**。【红队 F1，P0】今天 `/cultivation enact|suggest` 和模型工具 `cultivation_propose` 只检查角色是否在名册里，会把冒牌记录、冒牌方法写进**本机**盘。CFO 本人永远看不到这些东西，CEO 的 HQ 却把它们当成 CFO 的待批项显示。
4. **CEO 看别人的培养，技术上能撑到「看计数 + 看本人勾选公开的标题 + 提建议 + 看回执」。** 这和现有规矩同构：「CEO 仅建议权，目标角色本人采纳」（[cultivation.md](../../../docs/contracts/cultivation.md)）。看不到、也不该看的有三样：journal、私有草稿、验证成绩。【红队 F2】验证成绩公开出去，等于同事之间的公开绩效评价；规矩标题本身也可能就是阈值，比如「折扣超过 10% 必须……」。董事长的「一句话直立（`enact <别人>`）」在多节点下不能保留原义（Q2）。
5. **改动面比第一版估计的大**，不是 9 处断点，而是三类：
   - 写死 CEO 是观看者（`'ceo'` 默认值、起步卡、Day-0、Lead 标签）；
   - 写死六角色可坐（班子卡墙、`roleStatusMap`、立规矩浮层、`@` 触发）；
   - 写死「数据在本机」（签字、成品台账、阅卷、策略、任务板）。

   完整清单见 §2 和 §5。

---

## 1. 现有界面建立在什么前提上（代码事实）

| 前提 | 落点 |
|---|---|
| 选角是静态的 6 个角色 | 【源码】[register-curated-preset-picker.ts](../../../packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts)：`primaryIds: ['ceo']` + 5 个；但 [picker-store.ts](../../../packages/company-pack/src/client/preset-picker/picker-store.ts) `:84-85` 遇到 host 名册里没有的 preset 会**自动跳过**，所以关掉远端 preset 后选择器自然只剩本地席位 |
| 培养 X = 在本机用 X 的 preset 开工坊会话（座位机制） | 【源码】[company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx) `workshopRoleId`；角色闸在 [cultivation.ts](../../../packages/company-pack/src/host/cultivation/cultivation.ts)（`record.targetRole !== face.role` 即拒） |
| 培养命令只认名册，不认席位 | 【源码·红队 F1】`cultivation.ts:736`（suggest）、`:792`（enact，写 `<DSH_HOME>/company/methods/<role>/`）、`:1437-1440`（模型工具 `cultivation_propose`，CEO preset 也有） |
| 观看者默认是 CEO | 【源码·红队 F3】`company-hq.tsx:1316-1320` 起步卡与 Day-0 都走 `startStarterMotion('ceo')`；默认角色 `'ceo'` 写在 `register-s1-ux.ts:446`、`inline-coaching-overlay.tsx:125`、`company-hq.tsx:1838`；Lead 标签固定为 CEO（`roles.ts:38,50`、`company-tabs.tsx:179`）；`session-chrome.tsx:109` 只豁免 CEO 行的徽标；冷启动落在 HQ 概览（`register-s3-ux.ts:325`） |
| 角色列表遍历全部 6 个 | 【源码·红队 F4】班子卡墙 `company-hq.tsx:2003-2035`（开始按钮走 `agentPreset: roleId`）、`roleStatusMap` `:983`、立规矩浮层的角色切换 `inline-coaching-overlay.tsx:347`、`@` 触发 `company-triggers-shortcuts.ts:138` |
| 跨高管调用不止 CEO | 【源码】CEO→5 个命名工具；**VP-Eng→CMO**（`presets/vp-eng/agent.cordis.yml:219-225`，`provider: spawn`），这是 MRD→PRD 链的一环 |
| 作战室**已经**能处理外部子代理 | 【源码·红队 F12】`live-matter-desk.tsx:325-339, 348-373, 388-391`：`childSessionId: null`，不提供推门。真正的缺口是角色标签：外部子代理的目录行没有 preset，可能被显示成「agent-1」（未在浏览器验证） |
| 签字落在发起会话那扇门上，而且会把回合挂起 | 【源码】[signoff-tool.ts](../../../packages/company-pack/src/host/commands/signoff-tool.ts)；【实验 E2】无浏览器时一直挂着；[multi-human.md](../../../docs/contracts/multi-human.md) §0 |
| 公司底牌 / 规矩文件是 `kb/*.md` | 【源码·红队 F10】`run-bundle-paths.ts:16-17`；定稿 §5.1 把它们归为共享只读；策略面板经 `/company-settings set`（`settings-command.ts:130`）写入 |

---

## 2. 逐个界面面：多节点下的行为（v2，含红队补漏）

| 界面面 | 多节点下的行为【判断】 | 支撑与缺口 |
|---|---|---|
| **新会话 / 选角** | 只剩本地席位（选择器已经会自动跳过缺席的 preset）。同事不出现在选择器里 | 部署补丁还要把注册表的 `default` 设成本节点主席位，否则 CFO 节点的默认值 `ceo` 不存在 |
| **HQ 起步卡 / Day-0「问 CEO」/ 冷启动** | 起步卡改为启动**本节点主席位**；Day-0 在非归属节点只读 | 【红队 F3】今天会走 `not-found`。需要统一的 `viewerSeats` / `primarySeat` 投影，替换所有写死的 `'ceo'` |
| **高管班子 · 席位墙** | 六张卡全保留，加位置徽标：本地 / 远端 · 同事 / 离线。本地卡可「培养」（12-09 专页不变）；远端卡显示「名片 · 公开计数 · 提建议 · 我提过的建议」，**没有**「培养」和「开始会话」 | 远端卡的数据只来自对方节点公开的 `kb/<role>/interface.md`（§4.3） |
| **规矩库（HQ）** | 远端角色的行只读；「新规矩」默认挂在我的席位上 | `company-hq.tsx:1119-1160` |
| **立规矩浮层 / 划选「培养 X」** | X 在本地：和今天一样。X 在远端：只能「送出建议」，现场**只带选中的文字**（截断、可预览，剔除第三方席位的内容） | 【红队 F8】今天的现场是本机指针（`--work=message:<id>`），送到对方节点会解析不到；整段内联又会把第三方的话转给别人 |
| **培养命令与模型工具** | **宿主席位闸**：目标是远端席位时，`enact/adopt/verify/revoke` 一律报错；`suggest` 与 `cultivation_propose` 转成发往对方的建议信件（或直接拒绝） | 【红队 F1，P0】必须补一条 keyless 规格：在 CEO 节点执行 `enact cfo` → 被拒，且不写任何文件 |
| **跨高管工具行** | CEO 的 5 行**加上 VP-Eng 的 `vp_cmo`**，所有带 `agentPreset` 的行都要按席位路由；挂载时断言「`spawn` 行 ⇒ 对应 preset 已启用」 | 【红队 F5】P1 实测：挂载阶段不检查，死工具照样出现在模型面前 |
| **作战室 · 席位 / 会审丝带 / 委派卡 / turn-tail** | 远端成员显示「已咨询 / 回答中 / 已答 · 非终局 / 失败」，标注「来自 X 节点」；不计入本机委派成员 | 已有外部子代理处理；缺口是**角色标签**（provider 需提供带角色的 label，或做一个子代理→席位投影） |
| **任务板 / 委派流图** | 远端席位只显示「指派给远端 X（咨询）」，不能分配 `team_task_*` | 【红队 F13】[delegation.md](../../../docs/contracts/delegation.md) 要求涉及 ≥2 个职能就建任务板 DAG，与远端不可用相冲突，需要改写合同 |
| **要务 / 待办 / 今日案头** | 新增「找我的事」（§4.2） | 复用 `crossWsPending` 这条缝（`company-hq.tsx:1308`），值班待答按 `duty-` 前缀识别，并持久化 |
| **签字** | **签字永远发生在签字人自己的节点上**。跨节点只送一条通知 →「去签字」打开预填的本人根会话 → 本地 `request_signoff` → 结果写进 `deliverables/<slug>/signoffs/<role>.md` → 同步回请求方。请求方界面读这个文件 | 【红队 F7】`request_signoff` 是进程内的，会挂起回合；值班白名单不允许它；值班结果一律「非终局」，所以签字不能走值班。`signoffs/<role>.md` 在归属表里有，但还没有任何实现 |
| **档案室 / 决策与成品 / 阅卷溯源** | 标注来源节点与版本；对远端归属的 final 拒绝 `/deliverables audit`；阅卷溯源不再假定 `drafts/ceo.md` 在本机 | 【红队 F11】目录只读 `kb/deliverables-index.json`；需要一个同步元数据旁车文件供目录读取 |
| **底牌与规矩 / 策略面板 / Day-0 更新底牌** | 「公司规矩」= `kb/company.md`、`kb/policy-lines.md`，由归属节点（董事长）写，其他节点只读；「我的底牌」走新的私有路径，**不同步、不进值班投影** | 【红队 F10】非归属节点今天也能写，会产生 409 或覆盖；私有底牌目前没有路径 |
| **设置 · 默认角色 / `/company-settings`** | 默认 preset 锁定在我的席位；公司设置只有归属节点可改 | 设置里的 `makeDefault` 与补丁 `default` 谁优先，未验证 |
| **左栏会话行** | 徽标规则改为按观看者席位判断；值班会话有专门的「值班」徽标，菜单里加「复核 / 标记已读」；值班盘工作区要有可读标题 | 【红队 F21】侧栏按工作区实体分组，**没有**「值班记录分组」API，所以只能靠工作区标题 |
| **`@` 触发与快捷键** | 只列出当前 preset 真能调用的角色 | 今天在 CFO 节点 `@ceo` 会指向一个调用不到的角色 |

---

## 3. 关键前提的探针（keyless，真 DSH + 真 company-pack，零改 vendor / pack）

| 探针 | 做法 | 结果 | 证明什么 / 不证明什么 |
|---|---|---|---|
| **P1** | 单节点，部署补丁写 `- id: preset-cfo` / `disabled: true`；先 `session/create agentPreset=cfo`，再开 CEO 会话，让脚本化模型调用 `cfo` 工具（仍走本地 `spawn`） | 名册里没有 cfo；`session/create` 返回 `agent-preset/not-found`；CEO preset 照常挂载（34 个工具，**包括已经调不通的 `cfo`**），调用时报 `Unknown agent preset: cfo` | 证明：关掉的 preset 在 host 层就拒绝创建。也说明：挂载阶段不检查死工具（所以要补挂载断言） |
| **P1b（仅证明管道可通）** | 两个节点。CEO 节点关掉 `preset-cfo`，另**新增**一行 `cfo_remote`（`provider: company-cfo`、`agentPreset: cfo`、`maxDepth: provider-managed`）；原型 provider 的 capabilities 为 `agentPreset: true`、`depthLimit: false` | 1 秒内 CEO 收到远端回执 | **只证明**：带 `agentPreset` 的 tool-subagent 调用外部 provider 时，不需要本地存在该 preset。**不证明**：真实 `cfo` 行改道后的效果、§11.1 选定的 `maxDepth: 1 + depthLimit: true`、provider 按 `request.agentPreset` 分派。值班盘这次是普通目录（读全被拒），回答内容是脚本写死的（【红队 F6】） |

S1 要按定稿 §11.1 重跑一次正式版：真实 `cfo` 行改道到单个 `company-node` provider，provider 按 `request.agentPreset` 分派，配置 `maxDepth: 1 + depthLimit: true`，使用初始化过的值班盘，并断言 provider 收到 `agentPreset === 'cfo'`。

---

## 4. 界面方向 v2

### 4.1 模式与单一事实源

- **席位表是唯一事实源。** 节点启动时生成一份**启动快照**，三样东西从它派生：
  - 部署补丁：关掉远端 preset，设 `default`；
  - provider 路由（定稿 §11.1 的 `companySeats`）；
  - 客户端的 `viewerSeats` 投影。

  三者同源；启动时断言「关掉 ⇔ 远端」，不一致就 fail-closed（【红队 F17】）。
- **全本地**（没有 `collaboration.json`，或所有席位都在本机）：provider 路由回落到 `spawn`，挂载不受影响；客户端所有新分支都被这个条件挡住。验收要求 **DOM 差异为空**，加上现有测试全绿（【红队 F18】）。

### 4.2 「找我的事」的数据来源（按定稿 §11 修正）

| 桶 | 来源 | 注意 |
|---|---|---|
| ① 等我回答 | 值班会话的 `userQuestions` 投影 **+ 值班外壳标记的「需本人」项** | §11.8：模型往往不调 `ask_user_question`，而是在文本里写「需本人决定」。所以外壳要做检测（§11.4），不能只看投影 |
| ② 夜里分身代答过的 | §11.2 每次咨询的存储（`consultId` / message id）+ 持久化的已读确认 | 不能用 `session/list` 推；`completionUnread` 重启后会丢 |
| ③ 同事给我的建议 | 新的 Hub 信件类型（或 `notice` 子类型）：带来源席位、董事长标记、回执路由 | 记录模型里没有来源节点字段，需要新增（【红队 F8】）；定稿 §5.3 的信件类型清单需要修订 |
| ④ 指名要我签的字 | `notice` 信件 →「去签字」打开预填的本人根会话 | 见 §2 签字行 |
| 更正 / 撤回 | 落在请求方的「更正」区，**不**自动唤醒对方模型 | 定稿 §11.3：通知只送仍存活的父会话 |

值班盘线程超过 20 条后，最旧的待答会掉出聚合（§11.6），所以「找我的事」要有自己的持久列表，不能完全依赖待办聚合。

### 4.3 席位墙上能看到同事的什么

- **默认只显示：** 名片（对方的 `kb/<role>/interface.md`，本来就在定稿 §5.1 的共享白名单里）和**计数**（已采纳规矩数）。
- **本人逐条勾选、预览后才公开：** 规矩标题。界面要提醒「标题里不要写阈值和底牌」。
- **永不公开：** 验证成绩（通过 / 未过）、journal、私有草稿、规矩正文（除非本人另行勾选）。
- **不新增共享文件：** 公开内容合并进 `interface.md`，不再另建一份 `cultivation-summary.json`（v1 的设计，已撤回）。
- **在线状态只分在线 / 离线**（Hub 心跳）。不显示「值班中」，因为它会泄露「有人正在咨询他」（【红队 F15】）。S1 没有 Hub，状态一栏不显示。

### 4.4 董事长的俯瞰：「公司脉搏」

- 来源：Hub 元数据。内容只有各席位被咨询的次数、待处理数、共享成品的状态，**不含任何正文**。每个节点自愿开启。
- 「董事长」不做成能力或账号系统（避免重建 [2026-09-26 否决的账号权限层](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md)）。它只等于**公司级共享文件（`kb/*.md`）的归属席位**，在 Hub 的席位表里加一列 `owns_company_docs`，或者用一个伪席位表示。

### 4.5 权责矩阵（多节点）

| 动作 | 本人（自己的席位） | 同事 | 公司文件归属人（董事长） |
|---|---|---|---|
| 和分身对话、在工坊里培养 | ✅ | ❌（CEO 可经工具请他的分身） | 只限自己的席位 |
| 采纳 / 撤回 / 验证方法 | ✅ | ❌（**宿主闸**） | ❌ |
| 提建议 | 给自己记一笔 | ✅ 信件送达 | ✅ 信件送达（可带置顶标记，Q2） |
| 看 journal / 私有草稿 / 验证成绩 | ✅ | ❌ | ❌ |
| 看规矩标题 | 全部 | 只看本人勾选公开的 | 同左 |
| 改公司规矩（`kb/company.md`、`policy-lines`） | ❌ | ❌ | ✅ |
| 签字 | 在自己节点上签 | ❌ | 按 `owners.md` 授权，同样在自己节点上签 |

### 4.6 剧本

- **A · CEO 的一天（最常见的部署：董事长 + 1～2 个真人专家）**：席位墙上 CEO 高亮，COO / CMO / VP-Sales 是本地（AI 分身，可以坐进去），CFO 和 VP-Eng 是远端（真人同事）。CEO 分身咨询 CFO → 作战室显示「CFO（远端）· 回答中 → 已答 · 非终局」。CEO 划选那句话 → 气泡「给 CFO 提建议」，只带选中的文字 → 席位墙上 CFO 卡显示「我提的建议 · 已送达」。
- **B · CFO 第二天早上（换了台新电脑）**：登录自己的节点 → 席位墙上 CFO 高亮 →「找我的事」里有四类：① 外壳标记的「需本人」；② 夜里代答过的咨询（可复核、发更正）；③ CEO 的建议（采纳后成为我自己的规矩）；④ 指名签字 → 打开本人会话签字 → `signoffs/cfo.md` 同步回 CEO。
- **C · 一人兼 CEO + CFO**：两张本地卡都高亮；两者之间走本地 `spawn`，和今天一样。
- **D · 董事长不担任执行角色**：只有公司文件归属权和「公司脉搏」，没有分身。主席位为空时，起步卡隐藏。

---

## 5. 改动面清单（多节点下，含红队补漏）

- **viewerSeats / primarySeat 投影**：替换 `'ceo'` 默认值（`register-s1-ux.ts:446`、`inline-coaching-overlay.tsx:125`、`company-hq.tsx:1838`）、起步卡与 Day-0（`company-hq.tsx:1316-1320, 1465-1499, 1764`）、冷启动（`register-s3-ux.ts:325`）、Lead 标签（`roles.ts:38,50`、`company-tabs.tsx:179`）、会话行徽标规则（`session-chrome.tsx:109`）。
- **角色列表三分**：本地 / 远端 / 本 preset 调不到。涉及班子卡墙、`roleStatusMap`、立规矩浮层的角色切换、`@` 触发与快捷键。
- **宿主席位闸**：培养命令与 `cultivation_propose`；`/deliverables audit`；`/company-settings`；策略面板与 Day-0 写入。
- **路由**：所有带 `agentPreset` 的工具行（含 `vp_cmo`）+ 挂载断言。
- **签字**：通知信件 + 预填本人会话 + `signoffs/<role>.md` 的实现与读取。
- **档案室**：同步元数据旁车文件；阅卷溯源与 final 文档的动作按归属裁剪。
- **任务板合同**：远端席位不能参与 DAG；修订 `delegation.md`。
- **迁移**（【红队 F14】）：单机盘里存着六个角色的方法与记录，需要按席位导出 / 导入，旧数据保留为冻结视图。preset 被关掉后，能否恢复用它创建的旧会话，尚未验证。

---

## 6. 需要用户拍板的问题（附推荐默认值，已按红队修订）

| # | 问题 | 推荐默认值【判断】 |
|---|---|---|
| **Q0** | 最主要的部署形态是什么？ | 设计按「一个董事长 + 1～2 个真人专家」优化，其余席位是本地 AI 分身；「6 人 6 节点」只要能用即可（【红队·概念】） |
| **Q1** | 董事长是谁？ | 不做能力系统；「董事长」= 公司级文件（`kb/*.md`）的归属席位，默认是 CEO 的节点，也可以是没有执行席位的节点 |
| **Q2** | 董事长对别人的方法有什么权力？ | 只能建议，可带置顶标记；对全员生效的要求写进「公司规矩」；不做对方节点自动生效 |
| **Q3** | 培养公开到什么程度？ | 默认只公开计数；标题由本人逐条勾选、预览后公开；验证成绩、journal、正文默认都不公开 |
| **Q4** | 一人兼多角时，同节点内是否保留「坐任何座位」？ | 保留（今天的体验） |
| **Q5** | 底牌归谁？ | 全员都要守的阈值写进公司规矩；个人底牌走私有路径，不同步、不进值班 |
| **Q6** | 非 CEO 能否请同事的分身帮忙？ | 首期维持现状（CEO→5、VP-Eng→CMO）；要扩就是 preset 变更 |
| **Q7** | 董事长的「公司脉搏」要不要做、默认开不开？ | 做，只含元数据，各节点自愿开启（默认关） |

---

## 7. 对切片的影响

- **S0**：在单机下就把**宿主席位闸**的规格写好（全本地时自动放行）。
- **S1**：启动快照（席位表 → 补丁 / 路由 / `viewerSeats`）、所有 `agentPreset` 行路由与挂载断言、`viewerSeats` 替换写死的 CEO、角色列表三分、P1b 正式版重跑、全本地 DOM 差异为空的验收。
- **S2**：`interface.md` 公开计数与勾选标题、建议信件（来源 / 回执 / 置顶标记）及对方节点的入口、档案室来源旁车文件、公司规矩归属与只读。
- **S3**：「找我的事」四个桶、签字通知加本人会话签字、`signoffs/<role>.md`、公司脉搏（可选）、迁移工具。
- UI 实施走 [company-ui-change-definition](../../../.agents/skills/company-ui-change-definition/SKILL.md) 六轴。

---

## 8. 红队一轮（2026-12-17）发现与处置

裁决：方向 **ACCEPT-WITH-FIXES**；作为 S1–S3 规格，按 v1 原样 **REJECT**。v2 已逐条处置：

| 发现 | 等级 | 处置 |
|---|---|---|
| F1 培养写入不受席位约束，会写出冒牌记录 | P0 | 加宿主席位闸（§2、§5、§7 S0） |
| F2 公开摘要泄密，且与 §5.1 冲突 | P0 | 撤回 `cultivation-summary.json`；默认只公开计数，标题本人勾选，验证成绩不公开；并入 `interface.md`（§4.3） |
| F3 写死 CEO 是观看者 | P1 | `viewerSeats` / `primarySeat` 投影（§5） |
| F4 角色列表遍历 6 个 | P1 | 保留六席位名册 + 三分（§0、§2、§5） |
| F5 VP-Eng→CMO 未路由 | P1 | 所有 `agentPreset` 行路由 + 挂载断言 |
| F6 P1b 夸大 | P1 | 降级为「仅证明管道可通」，S1 重跑正式版（§3） |
| F7 跨节点签字不适配 `request_signoff` | P1 | 签字在签字人自己的节点完成，结果写 `signoffs/<role>.md`（§2） |
| F8 建议现场卡解析不到或泄露 | P1 | 只内联选中的文字；新增来源 / 回执 / 置顶字段；修订 §5.3 信件类型 |
| F9 「找我的事」忽略 §11 | P1 | 按 §4.2 重排来源 |
| F10 公司规矩 / 底牌与 §5.1 冲突 | P1 | `kb/*.md` 归属席位 + 私有底牌路径 + 非归属节点只读 |
| F11 档案室缺来源数据 | P1 | 同步元数据旁车文件 + 拒绝审计远端归属的 final |
| F12 作战室断点说重了 | P1 | 改为「角色标签缺口」 |
| F13 任务板 DAG 合同冲突 | P1 | 修订 `delegation.md` |
| F14 没有迁移路径 | P1 | 列入 S3 迁移工具 |
| F15–F21 | P2 | 状态只分在线 / 离线；不承诺离线排队；单一启动快照；DOM 差异为空验收；Hub 明文继续登记；原型去掉自相矛盾的文案；侧栏改用工作区标题 |
| 概念：拆两块会丢董事长俯瞰 | —— | 改为一面席位墙 + 位置徽标 + 公司脉搏（§0、§4.4）；按「董事长 + 1～2 个真人」优化（Q0） |

**仍未验证**：外部子代理在作战室的角色显示；preset 关掉后旧会话能否恢复；设置默认值与补丁 `default` 谁优先。
