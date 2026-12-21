---
topic: 远端多角色协作候选架构方案（v3.0 · 推敲打磨版）：写字楼常驻分身 + 两档自主权 + Mac 单机同构开发 + 云端无缝部署
intent: 将 v2.0 实证底座（去 Git、Node 24 SQLite/SSE Sync Hub、安全围栏）演进为符合真实人机体验的 v3.0 候选架构，补全问题定义、C1–C6 硬约束、存量 80% 迁移路径张力（2A vs 2B）、证据边界与 R1–R6 待挑战议题，供外部独立架构师评审合议
---

# 远端多角色协作候选架构方案（v3.0 · 推敲打磨中）

> **⚠ 已被定稿取代（2026-12-17）**：本稿是最初的 v3.0 候选推敲证据；**最终方案以 [v4.0 定稿](2026-12-17-final-unified-node-architecture.md) 为准**。文中 `tools.restrict` 物理隐藏工具、gateway 永久挂起、换新 Mac 晨报空白、跨节点 `/cultivation enact`、多种自建防线等判断已由 [评审 R1](2026-12-17-independent-review-r1.md) 与定稿 §9 修正；图解页也已改为定稿版。

> **阅读导引（先问题与人话，后源码契约）**：**§0** 先把「到底解决什么问题、期望的 `C1–C6` 硬约束是什么、为什么走写字楼常驻分身、现有 80% 怎么移过去（含 `2A vs 2B` 路径张力）」说透；**§1–§4** 讲清 Mac 单机开发流、合盖两档自主、四防线与上云差异；**§5–§8** 下沉完整源码级工程契约、已评估路线、`R1–R6` 待外部挑战议题、`D0–D6` 默认拍板项及分级实证底账。
> **关联材料**：[调研题名页与冷启动简报](README.md) · [内部两轮红队与内审记录](2026-12-16-adversarial-stress-test-verdict.md) · [离线交互全景图解（HTML + SVG，当前为定稿版）](ux/unified-architecture-explainer.html)
> **性质与状态声明**：本文基于（历史基线）`vendor/dsh` **`dsh-v0.3.0-rc.2`**（`3c8592f5417a5cb74e52832ac656260f3a3b58ee`）与本仓 `packages/company-pack` **`0.14.1`** 推敲形成。内部两轮 10 路红队（v2.0 42 项 + v3.0 60 项 = 102 项）、8 组本地探针与内部黑盒盲审（v2/v3 `Round-3 PASS`）已构成**内部自洽基线**，但**当前仍停留在推敲打磨阶段（非最终定案，亦非改动运行时代码授权）**；正等待第二位外部独立架构师评审合议。全程严守 `vendor/dsh/` 零字节只读铁律。

---

## 0. 到底要解决什么问题、硬约束是什么、为什么这么设计？

### 0.1 问题定义、历史脉络与硬约束（C1–C6）

1. **我们到底要解决什么问题（起点与演化）**：
   - **起点现状**：【源码事实】本仓 [`packages/company-pack`](../../../packages/company-pack/src/README.md)（`0.14.1`）在单机上已经运行良好——含 `11` 个 preset（`6` 位高管 `ceo`/`cfo`/`coo`/`cmo`/`vp-eng`/`vp-sales` + `5` 个辅助角色）、制度手册与 [`seed.json`](../../../packages/company-pack/content/kb-setup/seed.json)（`17` 份公司档案）、私有培养体系（`<DSH_HOME>/company/methods/<role>/`）、Web 工作台以及 `prd-gate`/`workspace-fence` 等门禁；现行 [multi-human.md](../../../docs/contracts/multi-human.md) 支持「单机单 DSH Host + 共享盘 + 各自开根会话门」，但只是政策口头约定——同一台机器上无安全隔离、无跨进程写互斥、也无法跨设备/合盖使用。
   - **演化脉络**：本题于 2026-12-13 在旧 pin `dsh-v0.2.2-rc.5` 开题；2026-12-14 因当时单机阻塞与上游 `0.3.0` 重构暂停；当时随仓升 pin 至 `dsh-v0.3.0-rc.2` 后重启。v1 初稿（嵌套 `.git` 共享仓 `X-07`）被 `Probe 1A` 证伪；v2.0（`X-09`：PC 当活跃节点 + 每次外发阻塞等人工点）升级为当前 **v3.0 候选方案**。
   - **我们要同时满足的 6 条核心诉求**：
     1. **真隐私隔离的多人协作**：各角色私密草稿、日记、个人培养方法物理隔离，外部只能看主动公开的 `interface.md`、授权共享交付物与有权限往来的信件；
     2. **常驻分身 + 个人电脑只作遥控器**：分身与多年培养沉淀 24×7 住在常驻节点里，换电脑、丢电脑或合盖都不失联、不丢沉淀；
     3. **合盖自主响应 + 两档安全兜底**：PC 合盖离线时，常规咨询/分析/初稿可后台自动安全回复（标明非终局）；碰红线/签字/定稿/承诺时做完功课非阻塞挂起，次日进任意新电脑晨报一键审批或纠偏沉淀；
     4. **顺着 DSH 0.3.0 长出来、~80% 存量资产直接移过去**：不是从零重写一套 brand new 的系统，而是尽量直接承接已写好的 `company-pack`；
     5. **Mac 单机舒适同构联调 + 云端零业务逻辑差异**：一条命令在 Mac 拉起模拟全网、单浏览器多标签不串号、关掉某标签即测合盖唤醒，且业务代码与上云版完全一致；
     6. **跨节点写入互斥、版本一致性与崩盘幂等恢复**：多进程并发写不相互覆盖、中途崩盘重跑不丢不发重复信。
2. **必须同时遵守的 6 条硬约束（C1–C6）**：
   - **`C1 · vendor/dsh` 绝对零字节只读**：只能通过 [`cordis.patch.yml`](../../../packages/company-pack/cordis.patch.yml) 与公开包接口扩展；发现上游缺口（如 `MarkdownDelegate` 无远端 `<img>` 拦截钩子、`gateway/src/index.ts:666-673` `pendingRemoteEvents` 不查 `hasLiveClient()`）只能在插件侧绕开并单列登记，严禁修改 `vendor/dsh/`。
   - **`C2 · 原生与存量复用优先 + v1 单机零破坏`**：自己带 `worker-*` 调研/质检继续走 DSH 原生 `subagent`；必须保留 `layoutVersion: 1` 单机模式兼容与既有 E2E 全绿。
   - **`C3 · 拒绝重型中间件 & 保留可读文件契约`**：禁止引入 Redis、Kafka、独立重量级数据库集群或 K8s；保留 `.dsh-company/` 人类可审阅的文本目录与 `present` 交付契约。
   - **`C4 · 机制强隔离 + 零 tool-bash + M0 先清欠账`**：无人值守防泄密与防死循环绝不靠 Prompt 口头嘱咐，必须由代码层（`tools.restrict` / `ctx.on('tools/pre-execute')` / 能力信封 / SQLite 状态机）强制执行；全员 preset 永久禁 `tool-bash`；动远端前必须先修复已实证的现有单机 M0 漏洞（`~/` 围栏 0-Day、`glob/grep` 无 `path` 绕过等）。
   - **`C5 · 仓内结构门禁与 ADR 治理规则`**：严格服从 [`handbook-budget.ts`](../../../checks/gates/handbook-budget.ts)（`ceo` persona 余 `0 B`，`vp-eng` persona 余 `9 B` / catalog 余 `52 B` / 计入 `908 B` `GOVERNANCE_INVARIANTS_CONTEXT` 后真实常驻仅余 `399 B`）、[`client-ui.md`](../../../docs/contracts/client-ui.md) 禁碰槽位、[`runtime.md`](../../../docs/contracts/runtime.md) 封闭八槽（绝不碰 `~/.dsh` 与 `3080`）、[`dev-product-parity.md`](../../../docs/guides/dev-product-parity.md)；正式按 ADR 流程局部核销 [`2026-09-26`](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md) 并恪守 [`2026-09-29`](../../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md)。
   - **`C6 · 证据分层诚实披露`**：全文及附录严格标注【源码事实】、【本地探针实测】、【独立模型模拟】与【设计提案 / 云端未实测】，不将单脚本模拟当成全链路 E2E 证明。

### 0.2 一分钟抓根本：为什么是「常驻分身 + 个人遥控器」？

把一整家公司想象成**一栋写字楼**，而不是把公司文件拷到每个人的笔记本里：

1. **每个人的数字分身 = 写字楼里一间 24 小时开灯的独立办公室**
   - CFO 在服务器上有一套专属节点（1 个独立 DSH Host 进程 + 专属磁盘目录）；CEO、CMO 也各有自己的独立办公室。
   - **平时 CFO 在电脑上培养分身时留下的私有方法、私密日记和工作草稿，全部沉淀在这个常驻办公室里**，不在他那台会合盖、进水或更换的个人电脑本地。
2. **每个人的个人电脑 / 手机 = 只是开门的遥控器**
   - 无论用公司 Mac、回家换家里电脑，甚至笔记本丢了换一台全新的，打开浏览器连回**自己的那间办公室**，昨晚分身干了什么、之前怎么培养的规矩，一秒接上、零丢失。
3. **电脑合盖睡觉了，分身照样能醒来干活（两档自主权）**
   - 晚上 11 点 CFO 合上笔记本睡觉了，CEO 在自己的窗口召唤 CFO 评估一个折扣方案：
   - **第一档（常规讨论 / 意见 / 初稿 → 自动醒、直接回）**：只要不碰红线，常驻的 CFO 分身会被后台唤醒，只读这次授权的公开/协作资料，按照培养好的习惯分析完直接回复 CEO，消息带上「CFO 分身夜间自动答复 · 仅作参考非最终拍板」标签；
   - **第二档（碰红线 / 正式签字 / 敏感拍板 → 做完功课、挂起等本人）**：一旦触发公司规则门槛或承诺红线，分身**绝不硬卡死等浏览器**，而是把评估结论写成一张持久化的「待拍板审批卡」，告诉 CEO“涉及红线已转 CFO 待办”，自己安稳睡下；次日 CFO 打开任意电脑，在晨报里一键批准或改一句纠偏。
4. **前台转发中枢（`Sync Hub`）= 写字楼前台 + 保密分拣台**
   - 节点之间不共用 Git 仓库（已被 `Probe 1A` 实证淘汰），只通过一个极轻的 **Node 24 单文件 `node:sqlite` + HTTP/SSE 中枢** 传话与同步公开文件。
   - **严格按权限分拣**：CEO 发给 CFO 的私密意见，物理上只投递进 CFO 办公室，CMO 的硬盘与进程里**一份字节都收不到**；陌生人也只能看每个角色主动挂出来的 `interface.md`（公开能力约定）和获得授权的动议文件。
5. **从 Mac 本地到云端上线，真的只差一层部署壳**
   - **Mac 本地开发**：用一条命令在一台 Mac 上同时拉起「1 个本地前台 + 3 个独立分身进程（CEO/CFO/CMO）」，同一个浏览器开 3 个标签页分别扮作 3 个老板；想测“合盖自主唤醒”，直接 **× 掉 CFO 的标签页**，CEO 照样能唤醒后台 CFO 进程。
   - **上云部署**：完全同一份插件包与 Hub 代码，只是把 3 个本地子进程换成云端 3 个独立容器，浏览器从 `127.0.0.1:3102` 换成 HTTPS 域名 + 反向代理——**业务代码和内部逻辑 0 差异**。

### 0.3 不是重造一套新系统：DSH 0.3.0 原生给齐 4.5 项，现有 `company-pack` ~80% 留用、只改 4 个关节

这套候选方案不是另起炉灶的全新系统——对照真实 `vendor/dsh`（`0.3.0-rc.2`）与现有 [`packages/company-pack/`](../../../packages/company-pack/src/README.md) 盘点：

1. **【源码事实】DSH 0.3.0 原生已经把“常驻分身底座”给齐了 4.5 项**：
   - `dsh --profile web` 天生就是带专属 `$DSH_HOME` 的 24×7 常驻 Host 进程（运行在原生内置 `node:sqlite` 的 Node 24 上，默认挂 `storage-json` + `storage-domain`，DSH 亦提供可选 `@deepseek-ai/dsh-storage-sqlite`）；
   - `web-app` + `remote-connection` + `device-hub` + `browser-auth` 原生就是“PC 仅作遥控器 / QR 扫码配对 / 换电脑接管 / 多标签不串号”的全部通信层；
   - `SessionController` + `agent.followup` + `whenIdle` + `flush` 天生支持 0 浏览器唤醒；
   - `subagent` + `agent-team` 原生搞定“每个高管自己带 `worker-researcher` / `quality-loop-*`”；
   - **DSH 明确不管、唯一须自建的只剩第 5 项**：跨独立分身进程之间的邮局、共享文档版本 CAS 互斥、四端点 ACL 与晨报账本——即超轻量的单文件 **`Sync Hub`**。
2. **现有 `company-pack`（`0.14.1`）盘点：高价值核心沉淀直接留用**：
   - `presets/`（`11` 套角色配置）、`content/`（制度、6 份 `CHARTER`、[`seed.json`](../../../packages/company-pack/content/kb-setup/seed.json) `17` 份档案）、`src/host/prompt/` —— 领域灵魂与治理规则保留；
   - `src/host/cultivation/` + `src/client/cultivation/` + `InlineCoachingOverlay` —— 本来就存在 `<DSH_HOME>/company/methods/<role>/`，放入常驻节点盘后天然随身跟走；
   - `cordis.patch.yml` 噪声净化 + `src/client/{ui,tabs,ux}/`（`company-hq`、`board-decision-card`、`signoff-card`、`DeliverablesTab`、`LedgerTab`、`live-matter-desk`）+ `prd-gate`/`compliance-guards`/`no-progress-gate`/`catalog`/`workspace-fence` —— 整套复用与增量加固。
3. **从“单机同进程模拟”移到“常驻多节点协作”的 4 个手术关节（含路径映射张力显性披露）**：
   - **关节 1（调用外部高管路由替换）**：对照 [`presets/ceo/agent.cordis.yml`](../../../packages/company-pack/presets/ceo/agent.cordis.yml)（`:193-233`），自己带 `worker-researcher`（`subagent_research`）和 `quality-loop-*` 继续保留原生 `subagent`；只有 `5` 路高管间跨角色工具（`tool-vp-eng`/`tool-vp-sales`/`tool-vp-cmo`/`tool-coo`/`tool-cfo`）在 `layoutVersion: 2` 模式下改为经 `Sync Hub` 邮局/共享发布唤醒对方常驻分身。
   - **关节 2（单盘拆分 `layoutVersion: 1|2`——本轮自审显性标出的 `2A vs 2B` 路径映射张力）**：
     - 【源码事实】现有 `presets/`（`28` 文件 / `143` 处）与 `content/`（`26` 文件 / `113` 处）直接写了 `.dsh-company/kb/...`、`.dsh-company/kb/<role>/journal/` 与 `.dsh-company/deliverables/<slug>/drafts/<role>.md`；同时 `ceo` 人设余 `0 B`、`vp-eng` 真实常驻仅余 `399 B`。因此 `resolveCompanyLayout(workspaceRoot)` 面临两条具体路线待外部评审比对（见 §7.1 `R2`）：
       - **方案 `2A`（物理前缀拆目录：`private/` + `shared/`，本草案 §5.1 默认图示形态）**：人工审阅与前缀围栏最直观，但必须适配 `content/`（T0 手册余 `1,420 B`）与角色路径指引（不能往 `ceo`/`vp-eng` 人设硬加字节，须抽离或靠动态提示+工具引导，并紧盯 `399 B` 红线）；
       - **方案 `2B`（原位路径兼容 + 宿主路径归属清单）**：保留 `.dsh-company/kb/*.md`（Hub 只读投影）、`.dsh-company/kb/<selfRole>/journal/`（本节点私有）、`.dsh-company/deliverables/<slug>/`（共享只读 + 本人 `drafts/<selfRole>.md` 可写）原位不动，仅新增 `.dsh-company/mailbox/`、`roles/<role>/interface.md` 与 `private/conflicts/`，由宿主按路径归属表执行同步与读写拦截——真正接近 `presets/`/`content/` 零改动，代价是围栏规则须维护路径清单而非单前缀硬切。
   - **关节 3（合盖值班与晨报）**：补上 `dutyCollab` 隔离读墙、高敏方法独立目录、`{ prepend: true }` 防死锁 + `defer_for_approval` 挂起，以及 `company-hq.tsx` 内一个 Hub 驱动的 `MorningBriefingBoard`。
   - **关节 4（同构起停脚手架）**：一个 `<150` 行的 `pnpm dev:team` 包装器复用 `tools/dev/company.ts` 在本地同起 1 Hub × 3 节点，上线换 `docker-compose` + Caddy 模板即可。

---

## 1. 一台 Mac 上怎么最轻松舒适地开发？

开发期主力都在一台 Mac 上。为了不让人每次开机手动开 4 个终端、配 4 份密钥、清 4 个目录，`dev:team` 工具遵循**复用 DSH 原生能力 + 一键全托管**原则（严格遵守 `dev-product-parity.md` 与 `RUNTIME_SLOTS` 规范，编排逻辑精简至 `< 150` 行调用既有 `tools/dev/company.ts`）：

### 1.1 一条命令拉起的 Mac 舒适开发拓扑

```text
你的 MacBook（开发期唯一一台机器）
  ├─ 只需记一条命令：pnpm dev:team [--roles=ceo,cfo,cmo] [--restart=cfo] [--reset] [--fault=lag]
  ├─ 自动隔离落在已登记槽位 runtime/e2e/team-sim/（.gitignore；守住 RUNTIME_SLOTS，绝不碰 ~/.dsh 与 3080 端口）：
  │    ├─ [Port 3100] hub/hub.sqlite        ← 唯一 Sync Hub（Node 24 自带，可注入断网/延迟/409）
  │    ├─ [Port 3101] nodes/ceo/{home,ws}   ← 常驻 CEO 分身进程（独立 .env 与 DSH_HOME）
  │    ├─ [Port 3102] nodes/cfo/{home,ws}   ← 常驻 CFO 分身进程（独立 .env 与 DSH_HOME）
  │    └─ [Port 3103] nodes/cmo/{home,ws}   ← 常驻 CMO 分身进程（独立 .env 与 DSH_HOME）
  └─ 你面前的 1 个 Chrome / Safari 浏览器（直接从新标签页分别打开）：
       ├─ 标签页 1：http://127.0.0.1:3101/?token=...  (CEO 视角)
       ├─ 标签页 2：http://127.0.0.1:3102/?token=...  (CFO 视角 —— 关掉此标签即模拟 CFO 合盖！)
       └─ 标签页 3：http://127.0.0.1:3103/?token=...  (CMO 视角 —— 验证看不了双边信件)
```

### 1.2 经实证验证过的 Mac 舒适开发 6 条保证

1. **单浏览器开 3 个标签页绝对不串号（Probe V3-2 与 `browser-auth.ts` 双实证）**：
   - 核查 [`browser-auth.ts`](../../../vendor/dsh/packages/host/authentication-token/src/browser-auth.ts)（`:152-191, 254`）并通过 Probe V3-2 实跑确认：DSH 会为每个 `host:port` 计算独立 Cookie 名 `dsh-auth-<43位SHA256摘要>`。同一浏览器同时带 3 端口 Cookie 请求 `:3101/:3102/:3103` 时各自准确验签放行（合并 Header 仅 `997 B`），互相串发必被 `401` 拒绝；且浏览器 `localStorage` 与 `IndexedDB` 按 `(scheme, host, port)` 严格隔离，不会误弹多开警示。
   - **重要避坑（`RT-V3-D` 实锤）**：**严禁使用 `ceo.localhost` / `cfo.localhost`！** DSH [`loopback-hostname.ts`](../../../vendor/dsh/packages/client/connection/src/loopback-hostname.ts)（`:12-18`）不认 `*.localhost`，会导致 `isLoopback` 变假、静默禁用本地设置；且禁止从 `localhost` 页面超链直接跳转到 `127.0.0.1`（会被 `sec-fetch-site: cross-site` 拦截）。请统一在新标签页打开固定端口 `127.0.0.1:3101~3103`。此外单域名累计上限 `17` 个签发端口（超出 `16KiB` 请求头会触发 Node `431`），固定 `3101~3103` 可彻底避免反复随机 `--port 0` 垃圾堆积。
2. **真实省资源的轻启动实测（Probe V3-2 + `RT-V3-D` 防雷）**：
   - Probe V3-2 实测 1 个 `node:sqlite` Sync Hub + 3 个常驻 Node 24 进程的基础内存合计 **233 MB RSS**（启动耗时 **50 ms**）。实际加载完整 DSH Host + `company-pack` 后，**最大隐形吃内存元凶是 `tools/dev/env.sh:109` 导出的 `DSH_COMPANY_BROWSER=on`**（会为每个节点各自拉起 Playwright Chromium！）。因此 `pnpm dev:team` 默认强制注入 **`DSH_COMPANY_BROWSER=off`**（按需单节点可加 `--with-browser=ceo`），并在起多节点前**先统一 build & pack 一次共享 tarball**（绝不打 4 份重复包）。
3. **× 掉 CFO 标签页的物理含义说清**：
   - 在 Mac 上**关闭 CFO 标签页**只断开前端 WebSocket，后台 `:3102` 进程仍活着，完全能直接实测“0 浏览器下的后台唤醒与第二档挂起”；注意真把整台 MacBook 盖合会触发 macOS 休眠冻结全机所有进程，这正是线上把分身放到云端 24 小时跑的意义所在。
4. **零 `~/.dsh` 污染与安全 API Key 供给**：
   - 绝对禁止多个并发节点共享同一份 `.credentials.yaml`（`credentials-local` 的 `chokidar` 锁会导致跨节点登出连坐和签名互踩）。`pnpm dev:team` 只从开发主目录读取 Key 引用（如 `DEEPSEEK_API_KEY`），安全隔离写入各节点私有的 `<nodeHome>/.env`（`0600`）或进程环境，彻底避开 `subprocess` `scrubbedParentEnv` 对 `*KEY*/*TOKEN*` 的清理。
5. **Ctrl-C 不留僵尸、不锁死 120s 写保护**：
   - [`lease.ts`](../../../packages/company-pack/src/host/run-bundle/lease.ts) 存在 120s PID 存活判重；包装器维护完整进程组 PGID 强杀清理（`SIGTERM` + 短超时 `SIGKILL`），且起固定端口本地节点前清理本模拟盘遗留 `company-pack.lock`，杜绝“重启完等两分钟才能写”。
6. **热重载边界与一秒 `--reset`**：
   - 改 `src/client/**`（界面/槽位）配合 `pnpm dev:pack` 秒级自动刷新浏览器；**改 `src/host/**` / Hub 时通过 `--restart=cfo` 单重启对应节点进程（2~3 秒）**（因 DSH `@deepseek-ai/dsh-hmr` 默认不对 Host 根做热替）。
   - 想重头测一次洁净场景，运行 `--reset`：一键清空 `hub.sqlite` 与各节点会话/存储/工作拷贝，**保留 `.env` 与已安装 profile**，并在客户端校验 `saved.subagentAddress` 防旧 `localStorage` 报错。

---

## 2. 合盖也能干活：常驻分身如何醒来、两档自主与次日晨报？

### 2.1 无浏览器后台唤醒到底怎么跑起来（避开 `pendingRemoteEvents` 死锁实锤）

v3.0 红队 `RT-V3-A` 与 Probe V3-1 共同验证了一个极其关键的底层真相：
- **好消息**：DSH 的 `SessionController` 与 `ScheduleRuntime` 原生支持 Host 在 **0 浏览器在线** 时安全创建/恢复会话并跑完多轮大模型推理；
- **致命暗礁**：一旦在生产 `web-app` 组装下调到传统审批（`request_signoff`）或 `ask_user_question`（`timeout: -1`）或 `exit_plan_mode`，`api-remotes` + `TypertGatewayService.startRemoteEvent`（[`gateway/src/index.ts`](../../../vendor/dsh/packages/api/gateway/src/index.ts) `:666-673`）不会检查 `hasLiveClient()`，而是**把请求永久扣在内存里死等浏览器**！

因此，每个高管节点在机制上严格切分出**两类互不干扰的根会话**：

| 维度 | 私人培养/工作会话（`privateCoaching`） | 无人值守/协作值班会话（`dutyCollab`） |
|---|---|---|
| **谁发起** | 高管本人连上浏览器开启的会话（`source: user`） | 收到 Hub 跨节点事件由 Host 唤醒的独立会话（`source: company-unattended-wake`） |
| **能看什么、改什么** | 全权限查看私有日记、培养记录、`methods-confidential/` 高敏方法与全部本地草稿；不能在 `/cultivation` 写期间撞 `duty` 运行态 | **强制单动议最小可读白名单**（只读共享区 + 本动议工作拷贝 + 非涉密 `methods/<role>/` 技能，**物理不挂载高敏方法且硬绝私有日记/历史会话/外网**） |
| **浏览器连入时的关系** | 正常人机交互主对话 | 在界面标为「**分身自动值班记录（只读观察）**」，禁止人类顺手 `steer`/`cancel` 插嘴撞乱，且在 `workspace-doors.ts` 排除 `dutyCollab` 出重复开门警告；要人工介入时点击「接管/暂停自动值班」或直接审批待办卡 |
| **安全唤醒序列（Host 代码执行）** | 常规打开 | `withoutInitiator` → 查 `archivedSessionIds`（命中即轮转新会话，绝不让 `ArchivedSessionGate` 静默吞信）→ 先 `resolveAgent`（仅 `session/not-found` 时 `create`）→ `followup` 并**同步抓 `whenIdle()`** → `sessions.flush()` |

### 2.2 「两档自主权」：不靠大模型自觉，全部由宿主与 Hub 硬裁决

当 CFO 合上电脑、CEO 发来请求时，分身按下面两条**代码可判定边界**自动分流：

```text
CEO / 协作方发来请求（经 Sync Hub SSE 送达常驻 CFO 节点）
  │
  ▼  [CFO 节点检查：本节点无人在场？写入 wake_ledger 防崩溃重发]
CFO 分身在洁净只读「值班会话」醒来（先禁用审批挂起与提问工具，永不死锁）
  │
  ├─▶ 情况 A：第一档 · 常规自主响应（consult / 专业审阅 / 初稿起草 / bilateral-scoped 回复）
  │     ├─ Host 校验未超跳数/预算/epoch，未命中红线阈值，未含承诺放行关键词
  │     ├─ Host 剥离 markdown 外链图片 + 过静态 DLP + 写入 node-state.sqlite (同事务 outbox)
  │     └─ 发送至 Sync Hub（协议自动打标：autonomy={tier:1, binding:false} "分身夜间代答"）
  │         ⇒ CEO 几秒后直接收到完整分析回复，流程丝滑不停！
  │
  └─▶ 情况 B：第二档 · 命中硬红线（禁止夜间代批，不调用阻塞式 approval.request）
        │ 机械命中任一条即强制进第二档：
        │ ① final 定稿 / stage_rc / 任何签字决定 / 修改红线规则或 interface.md / visibility:'company'；
        │ ② 命中 policy-lines.json 数值阈值（或本地保密 rubric 阈值，不向对端泄原值）；
        │ ③ Host 承诺特征扫描器命中（如口头写「已批准折扣」「同意放行」「免签」等）；
        │ ④ 连续触发只读围栏拦截（疑遭提示注入）。
        ▼
      CFO Agent 正常做完财务功课后调用非阻塞工具 defer_for_approval(...)
        ├─ 秒级写入 node-state.sqlite + Hub `parked_decisions`（状态 pending_human）
        ├─ 向 CEO 发一条简短非阻塞回执：「评估已完成（含触发原因摘要），已挂起等待 CFO 本人上线拍板」
        └─ 当前回合干净 Turn-End 收尾（0 挂死、不吃并发槽、不重发）
```

### 2.3 次日换新电脑开晨报：一分钟看清、一键拍板、一句话纠偏沉淀

现有 [`attention-source.ts`](../../../packages/company-pack/src/client/contract/attention-source.ts)（`:29`）只扫描本机最近 20 条会话，换新 Mac 后必定一片空白。v3.0 改为**由 `companyNode`（Sync Hub）直接驱动零 Token 的确定性「晨报看板」**：

- **落点合规**：直接放进 **HQ 总部面板新增视图 `MorningBriefingBoard`**（[`company-hq.tsx`](../../../packages/company-pack/src/client/ux/company-hq.tsx) 作用域，严守 [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md) `:29`，不碰 `sidebar.toggle.badge`、不改写 `conversation.approval.detail`、不塞满 `live-matter-desk.tsx` 右栏）。
- **次日打开电脑第一眼看到的三大卡片**：
  1. **【等我拍板（Tier 2 挂起待办）】**：显示分身昨晚做好的分析结论、触发的红线、拟执行变更预览，点击 **「批准并发送」** / **「退回重写」** / **「手动修改后发送」**（此时人类真人在场，直接以 `user` 权限过 `previewManifestSha256` 核销落发）；
  2. **【昨晚分身替我说了什么（Tier 1 自主外发清单）】**：列出每条已发出的自主回复、耗时/Token 消耗与接收方当前状态；
  3. **【如果哪句说偏了：一键撤回澄清 + 沉淀 `/cultivation`】**：点击一条自主回复上的 **「纠偏」**，弹窗复用 [`InlineCoachingOverlay`](../../../packages/company-pack/src/client/ux/inline-coaching-overlay.tsx)（自动预填出事角色与昨晚原文），高管只需写一句新规矩（可选填给对方的更正说明），一点即可并发完成：
     - 协议级 **`Retract & Supersede`**：在 Hub 标记原回复为「已撤回/已更正」并推通知给对端（若对端已引用会明确提示已标脏）；
     - 将新规则经 Hub 同步给云端 CFO 常驻节点触发 `/cultivation enact cfo`（位置参数 `tokens[1]`，仅 `revoke`/`verify` 传 `--role=`，见 [`cultivation.ts`](../../../packages/company-pack/src/host/cultivation/cultivation.ts) `:781,791-794`）立即生效（保留 8 秒撤销窗口），**彻底打破过去 `/cultivation` 只能改本机引导会话的限制**。

---

## 3. 为什么「睡着也不会泄密、不会乱烧钱、不会写串」？

Red Team `RT-V3-B` 实证点破：一旦没人点确认就回信，单纯靠 Prompt 嘱咐“别泄密”在自适应提示注入面前**必破无疑**。v3.0 构建四道物理与代码级死防线（零改 `vendor/dsh`）：

### 3.1 防线一：防套出私有内容 ——「三断绝 + 上下文白名单」
1. **断绝历史会话与预注入入口**：`dutyCollab` 值班会话永远**零历史上下文继承**；唤醒消息强制声明自定义 `source: { kind: 'company-unattended-wake', wakeId }`（绝不用 `'user'`），从根上废掉 `tool-skill` 的 `/skill` 和 `session-reference` 的 `@session:` 跨工作区读取（[`session-reference/src/index.ts`](../../../vendor/dsh/packages/context/session-reference/src/index.ts) `:169-185`）。外部输入全部包在随机 nonce 隔离标签 `<untrusted_motion_input nonce="...">` 中。
2. **断绝私密技能与私有目录（双一级独立物理根目录，绝不触碰 `excludedSkills` 陷阱）**：
   - **源码真相校正**：核查 `skill-filesystem/src/discover.ts:234-238`（只扫描 `customSkillDirs` 第一层 `<role>/<slug>/SKILL.md`）、`cultivation-storage.ts:442-507` 与 `tool-skill/src/index.ts:71-94, 245-258`（`excludedSkills` 只认静态单个 kebab-case 技能名而不支持目录，且 `tools.restrict()` 无法阻断同 preset 注入 `<available_skills>` 目录）。
   - **物理双根目录拆分**：保留现有 **`<DSH_HOME>/company/methods/<role>/<slug>/SKILL.md`** 仅存允许值班复用的通用/非涉密分析方法；将包含客户底价/私密偏好/谈判底牌的高敏规则迁入平行独立根目录 **`<DSH_HOME>/company/methods-confidential/<role>/<slug>/SKILL.md`**，且**绝不挂入 `customSkillDirs`**！
   - 仅当真人在场（`privateCoaching` 且 `source.kind === 'user'`）时，由 Host `agent/pre-step`（按会话模式鉴权）条件注入本角色 `methods-confidential/<role>/` 摘要；**`dutyCollab` 既不在 `customSkillDirs` 发现它，`<available_skills>` 也零暴露，彻底杜绝“同义改写吐出底价”**；
   - 高管若希望数字底价仍在夜间生效，只写成 Host 侧本地结构化阈值（`policy-lines.json` / 私有 rubric），由宿主后置校验并返回脱敏状态 `触发内部待复核红线，待 CFO 确认`，**永不把 `18%` / `底价 900` 喂给或漏出值班大模型**。
3. **堵死现存 `workspace-fence` 四大漏洞并切为「Default-Deny 白名单只读」**：
   - **M0 必先清零的现存漏洞**：① `resolvePhysicalPath` + `fenceVerdict` 入口对 `~`、`~/`、`~\` 直接 `deny`（堵死 `fs-local.expandHomePrefix` 0-Day）；② 修补 `workspace-fence-rules.ts:289-290` `paths.length === 0` Fail-Open——在无人值守（及公司全盘加固）中 **`glob` / `grep` 必须显式传入 `path`，省略即拒**；③ 停写 `governance-export.ts` 向工作区 `exports/methods/` 镜像私有方法；④ 修复未锚定 `headerCwd === undefined` 放行。
   - **无人值守态「精确两层白名单 + 参数校验 + `pre-execute` 同步硬拦」（[`dsh-tools/src/index.ts`](../../../vendor/dsh/packages/core/tools/src/index.ts) `:273-335` 仅认精确集合、无通配符校验）**：
     - **层 A · 继承工具物理裁剪（`tools.restrict({ allow: inheritedAllowlist })`）**：仅将全局/preset 继承的原生基础工具收敛为与 `known` 求交的白名单——`read`、`glob`、`grep`、`write`、`edit`、`skill`（仅扫公共 `methods/<role>/` 目录），从而从模型上下文**物理隐藏并移除**其余全部继承工具：精确逐名移除 `web_fetch`、`web_search`、全部浏览器工具（如 `browser_navigate`、`browser_click`、`browser_snapshot`、`browser_file_upload` 等）、4 个定时工具（`schedule_create`、`schedule_list`、`schedule_view`、`schedule_edit`）、委派与团队工具（`subagent`、`subagent_fork`、`subagent_research`、`vp_eng`、`vp_sales`、`vp_cmo`、`coo`、`cfo`、`quality_loop_produce`、`quality_loop_verify`、`send_message`、`list_agents`、`wait_agent`、`interrupt_agent`、`team_task_create`、`team_task_get`、`team_task_list`、`team_task_update`）、以及 `todo_write`、`working_directory`、`present`、`request_signoff`、`ask_user_question`、`exit_plan_mode`、`workspace_doors`、`apply_patch`、`cultivation_propose`、`read_image`；
     - **层 B · `dutyCollab` 专属子作用域挂载的 `company-pack` 协作工具**：在 `dutyCollab` 作用域显式注册并放入 `ctx.on('tools/pre-execute', ..., { prepend: true })` **Default-Deny 总白名单**（层 A + 层 B 合集）的仅有 3 个受控出口——`company_mailbox`（`toRole`/`slug`/`visibility` 强制由 Host `UnattendedEnvelope` 覆写锁死，禁 `'company'` 与二进制附件）、`defer_for_approval`（第二档非阻塞落盘工具）、以及受限 `company_publish`（无人值守态仅放行 `checkout` / `publish_draft`，硬拒 `publish_final` / `stage_rc` / `publish_interface` / `publish_company_doc`）；
     - **参数防提权拦截**：针对层 A 放行的 `write` / `edit` 额外检查 `sandbox_permissions`（及配对 `justification`）——它们并非独立工具名而是挂载在 `write`/`edit` schema 上的升级参数（[`tool-fs/src/write.ts`](../../../vendor/dsh/packages/fs/tool-fs/src/write.ts) `:50-55`），若不从入参封堵将绕过工具名拦截并在 [`sandbox.ts`](../../../vendor/dsh/packages/fs/tool-fs/src/sandbox.ts) `:98-146` 触发 `ctx.approval.request()` 进 `gateway/src/index.ts:666-673` 死锁！因此只要 `exec.arguments?.sandbox_permissions !== undefined || String(exec.arguments?.justification ?? '').trim() !== ''` 一律同步 **`deny`**；
     - 路径白名单仅放行 `content/` 公开制度、`shared/deliverables/<当前slug>/**`、当前 inbound 信件、以及 `private/deliverables/<当前slug>/drafts/<selfRole>.md`（`private/journal/**`、`private/cultivation/**`、`methods-confidential/**`、**其他 `<slug>`**、`<DSH_HOME>/attachments/**`、`<DSH_HOME>/sessions/**` 100% `deny`，连续拒 2 次立即熔断挂起转人工）。

### 3.2 防线二：防「盲发广播、外链图片探测、自改红线」
1. **Host 锁定出站能力信封**：在值班会话里，模型**没有权力通过参数决定发给谁或选 `visibility: 'company'`**；发送目标、动议 slug、可见性上限（锁死 `bilateral` 或原 `scoped` 参与者）全部由 Host `UnattendedEnvelope` 强行覆写。
2. **缓解 `MarkdownText` 外链 `<img src>` 零点击偷渡（明确声明 DSH 上游边界 + 三层纵深清洗）**：核查 [`render.tsx`](../../../vendor/dsh/packages/client/ui-primitives/src/client/markdown/render.tsx)（`:74-80, 113-119, 695-717`）、`MarkdownDelegate.tsx`（`:34-64`）与 `AssistantMarkdown.tsx`（`:87-96`）确认：`MarkdownDelegate` 尚无拦截远端 `http(s)` 图片的扩展点，原生 `ui-chat` 在流式渲染时若见外链 `![...](https://...)` 会立即发起 GET 请求（**已登记为 `vendor/dsh` 上游特性缺口，严守零改 `vendor/dsh`**）。v3.0 在插件侧建齐三层不越界防线：① **统一 mdast 级清洗器**（覆盖行内图片 `![alt](url)`、引用式定义 `[id]: https://...`、原始 HTML `<img>`、`data:`/`javascript:` URI）同步套用于**出站进 Hub 前、入站写 `shared/` 前、以及 `dutyCollab` 持久化助手回复/工具回显/`defer_for_approval` 摘要入 `node-state.sqlite` 前**，统一替换为 `[Blocked External Image]`，且 Tier 1 禁带二进制附件；② `company-pack` 全部自绘视图（`MorningBriefingBoard`、`InlineCoachingOverlay` 预览等）传入 `<MarkdownText>` 前必过净化器；③ 浏览器观测 `dutyCollab` 会话时**不直挂原生未净化 `ui-chat` 流**（通过 `conversation.chat.node` `'assistant-step'` 条件渲染净化视图或集中经 `MorningBriefingBoard` 查看）。
3. **锁死公司红线与权限真相文件**：精准扩充 `HOST_OWNED_WRITE_FILES`（现行已含 `.dsh-company/bundle.json`、`startup.json`、`kb/deliverables-index.json` 及由 `HOST_OWNED_INSTRUCTION_BASENAMES` 锁定的 `kb/AGENTS.md`，剔除早已废弃的 `deliverables-presented.json`）：按全仓 `seed.json`（`:5-73` 共 17 项）补全 **`.dsh-company/kb/{policy-lines.md,policy-lines.json,owners.md,company.md,rates.md,roster.md,review-protocol.md,process-docs.md}`**、**`.dsh-company/README.md`**（`:46-48`）、6 位高管宪章模式 **`.dsh-company/kb/<role>/CHARTER.md`** 与 `interface.md`（其中 `.dsh-company/kb/org.md` 与 `motion-ledger.md` 在 `v1` 单机模式保持现有受控写流保活既有 E2E，在 `v2`/无人态则由共享区只读投影锁死不可写，实现 `17/17` 完整闭环）。

### 3.3 防线三：防死循环烧钱 & 半路 `cancel` 僵尸回复（`RT-V3-C` / `RT-V3-A`）
1. **全局因果链 DAG + 星型收敛（遵循 `budget.ts` Token 首要原则，堵死 `O(N^2)` 互 @ 与 `no-progress-gate` 洗白）**：
   - 对齐 [`budget.ts`](../../../packages/company-pack/src/lib/accounting/budget.ts)（`:2-6` **“只做令牌，不做美元，不编假单价”**）：Hub 为每次根唤醒分配 **`(chainRootId, maxDepth = 2, maxFanoutMessages = 6, maxTokensCap)`**（直接取真实 `tokenUsage` 投影累加；若部署环境另行配置本机显式单价表则可加选配预算门槛）；同行（CFO↔CMO↔VP-Eng）夜间最多允许 1 轮受控质询且 `shared/drafts/*.md` 写入夜间**禁触发无关同行自动唤醒**；超限自动转为仅记入晨报账本，不唤醒 LLM。
   - **关键修复 `no-progress-gate`（`:266-295`）**：在自主唤醒链路维护**不随 `turn/end` 与收件清零的 `autonomousChainCounters`**；同时自主会话禁用全部 4 个 `schedule_*` 工具（堵死自建闹钟逃逸）。
2. **`motionEpoch` 级联 `cancel`**：CEO 紧急取消动议时，Hub 原子递增 `motionEpoch` 并广播；本机对在跑任务调用真实 [`agent.cancel`](../../../vendor/dsh/packages/core/agent-loop/src/agent.ts)（`:189-198` `agent.cancel(cause, { keepInbox: false })` 并对比 `manager.ts:248` `{ keepInbox: true }` 传参）**+ 递归终止所有子代理**；出站提交与 Hub 入库强检 `expectedEpoch`，已被取消者一律拒收 `MOTION_CANCELLED`。

### 3.4 防线四：节点半夜崩盘重启不丢不重（`RT-V3-E` + Probe V3-3）
- 核实 `agent-loop/src/inbox.ts:105-112` 在 `step/start` 即清 `claim.pending`，崩溃重启时原生无法自动续跑进行到一半的自主任务。
- **极简单库收口方案 `<DSH_HOME>/company/node-state.sqlite`（`WAL + synchronous = FULL`）**：把端侧原本散落的 `sync_cursor`、`motion_thread`、`parked_decisions`、`outbox` 队列与 **`wake_ledger`**（主键 `wake_id`、确定性派生的 **`reply_tx_id = sha256(companyId + ":" + wakeId + ":outbound-0")`**、`boot_nonce`、`attempts <= 3` 后进 `dead_letter` + 指数退避）**全数收进这一个本地 SQLite 库**。启动恢复时先对账本地 `outbox` 与 Hub `outbox_dedup`，已产出的绝不重跑，未产出的按同一 `reply_tx_id` 幂等恢复（Probe V3-3 实证 crash 两次重试仅产生 `1` 条回复）。

---

## 4. 从 Mac 本地到云端上线，到底只差什么？（真同构与 5 个必防上云暗坑）

### 4.1 明确边界对照表（对照 [`dev-product-parity.md`](../../../docs/guides/dev-product-parity.md) 正式登记）

| 层次 | Mac 本地开发（`pnpm dev:team`） | 云端生产上线（`docker-compose` + Caddy） | 差异真相 |
|---|---|---|---|
| **插件逻辑与 UI（`dsh-company-pack`）** | 共享当前本地包打包版 | 完全同一份发布 tarball | **0 行差异** |
| **节点⇄Hub 协作协议、ACL、两档与熔断** | 本地 `node:sqlite` + HTTP/SSE Hub (`127.0.0.1:3100`) + 故障注入 | 同代码同协议容器 (`hub.公司域名` 后单容器 + `backup()`) | **0 行差异** |
| **节点运行拓扑与个人容器卷** | Mac 同机 3 隔离文件夹子进程 (`3101~3103`) | N 个独立 OS UID 容器 + 持久化个人 `$DSH_HOME` 卷（24×7 常驻） | **仅部署形态** |
| **外网安全壳与配对登录（允许差异）** | 直连 `http://127.0.0.1:310x/?token=` | Caddy TLS 终止 + `--public-url` + `--trusted-host` + 固定 `logoutRealm` + `remote-connection` | **仅外围部署** |
| **API Key 供给（允许差异）** | 从 dev 凭据提取 `DEEPSEEK_API_KEY` 入隔离 `.env` | 各成员容器 env 注入 `DEEPSEEK_API_KEY`（云端禁用 `deepseek-account` 扫码） | **仅配置源** |

### 4.2 5 个不在部署表里就必「本地绿、上云红」的隐蔽细节（已全部纳入 M3 编排模板）

1. **WebSocket 4–6 秒心跳高敏 & SSE 代理缓冲**：DSH 自身 `/api/remote.mux` WebSocket 心跳仅 `2s × 2 = 4–6s` 容忍度（`gateway/stream-server.ts`），Sync Hub 走 SSE。M3 的 Caddy/Nginx 模板**必须默认关闭 `proxy_buffering`、携带 `X-Accel-Buffering: no`、Sync Hub 每 `<30s` 发 SSE `: keepalive\n\n` 心跳，并放宽反代 WS 长连超时**。
2. **反代后 `browser-auth.ts` 不认 `X-Forwarded-Proto` 且写死 `Path=/`**：[`browser-auth.ts`](../../../vendor/dsh/packages/host/authentication-token/src/browser-auth.ts)（`:400-403, 254`）故意无视反代协议头。因此**强烈建议 M3 云端给每人配独立子域名**（如 `ceo.team.tld`、`cfo.team.tld`，保留 `Path=/`），**绝不在反代用子路径 `/cfo/`**，并由 Caddy 自动补 `; Secure` + 固定 `logoutRealm` 防止换端口吊销失效。
3. **Docker 禁止监听 `0.0.0.0`**：[`webserver/src/index.ts`](../../../vendor/dsh/packages/host/webserver/src/index.ts)（`:437-439`）拒绑通配地址；容器 entrypoint 必须动态取容器网卡 IP 传给 `--host` 并搭配 `--trusted-host` + 容器启动前清理自己持久化卷内遗留的 `company-pack.lock`（避免 120s PID 误撞 `lease.ts:237` 只读卡死）。
4. **`remote-connection` 扫码与 `deepseek-account` 域限制对称性**：云端才能真正跑通 `remote-connection`（127.0.0.1 上必报 `unreachable-host`，生产记得补完登录测试），同时 `deepseek-account` OAuth 明文拒绝反代，所以云端统一使用 `DEEPSEEK_API_KEY` env。
5. **丢 Mac / 换新电脑端到端踢出 SOP（修补 `DeviceHub.rows` 纯内存盲区）**：
   - `RT-V3-E` 源码核实 `DeviceHub.rows` 仅存内存，云端容器只要重启过就找不到旧 Mac 列表，但旧 Mac Cookie（默认 30 天）依然有效！
   - **标准踢旧机流程**：① 运维在云端 CFO 专属容器旋转/删除 `$DSH_HOME/.credentials.yaml` 中的 `client-remote-connection` 与 `client-connection` 签名私钥记录并重启 CFO 容器（瞬间踢死全部旧 Cookie + 旧 `?token=`，零丢失历史培养与待办）；② 仅当有第二台预先绑定的手机在线且容器未重启时，可辅助走 `deviceHub.requestLogout`。

---

## 5. 完整工程底座契约与 M0–M3 极简落地路线

> 本节完整保留 v2.0 经三轮盲审 `PASS` 验证的硬核工程底座（任何实现不得退化删减），并叠加 v3.0 增量模块。

### 5.1 物理空间契约（`layoutVersion: 1 | 2` + 单文件状态收口）
1. **唯一布局解析器 `resolveCompanyLayout(workspaceRoot)`**：根据 `.dsh-company/bundle.json` 中的 `layoutVersion` 兼容 `1`（存量单机零破坏）与 `2`（多节点三层信任边界），覆盖全仓 Probe 3 六域实测 `240` 文件 / `1,712` 处耦合点（`company-pack/{src,presets,content}` + `checks` + `tools` + `tests`）与 `src/host/` `31` 个（全 `src/` `32` 个）直调 `node:fs` 模块；仅在接入多节点产生共享协作记录前提供无损 `v1→v2` 回滚迁移。
2. **三层文件信任矩阵（以下展示方案 `2A` 物理前缀形态；若采方案 `2B` 原位兼容，则逻辑三层不变、由 `resolveCompanyLayout` 路径归属表映射原 `.dsh-company/kb/` 与 `deliverables/` 路径，见 `§0.3` / `§7.1 R2`）**：
   - **Home 私有（模型绝对不可读写）**：`<DSH_HOME>/company/{node.json,credentials.json,node-state.sqlite,unsent/<companyId>/,unattended-leases/}`（其中 `node.json` 按 `(companyId, workspaceKey)` 多公司绑定；`credentials.json` Windows 强制走 DPAPI/凭据管理器）；`<DSH_HOME>/company/methods/<role>/<slug>/SKILL.md`（值班可加载的非涉密通用方法）与 **`<DSH_HOME>/company/methods-confidential/<role>/<slug>/SKILL.md`**（高敏私密底牌，不挂 `customSkillDirs`，仅 `privateCoaching` 条件注入）；`<DSH_HOME>/sessions/`、`<DSH_HOME>/attachments/v1/`；
   - **WS 私有**：`private/deliverables/<slug>/`（仅当前角色工作拷贝，含冲突备份 `conflicts/`）、`private/journal/<role>/`（含 `coaching/` 与工作日记）、`private/cultivation/records/`；
   - **WS 只读共享投影（零 `.git` 目录，禁模型手写）**：`shared/company/`（覆全 `seed.json` 17 份档案——10 份 `kb/*.md` + 1 份 `.dsh-company/README.md` + 6 份 `kb/<role>/CHARTER.md`——加上 `seats.json` + `policy-lines.json`）、`shared/roles/<role>/interface.md`、`shared/deliverables/<slug>/{meta.md,drafts/*,sources/*,quality-loop/*,candidates/rc-v<N>.md,signoffs/*,final.md,presentation.json,assets/<sha256>.<ext>}`、`shared/mailbox/<scope>/`。

### 5.2 Hub 数据模型、全链路 ACL、抗回滚热备与双签事务
1. **Sync Hub `hub.sqlite` 表与强保障**：
   - 维护表：`documents`、`seats`、`motions(company_id, slug, visibility, participants_json, acl_epoch)`、`asset_refs(company_id, sha256, scope_type, scope_id, pending_until)`（联合主键 `(company_id, sha256, scope_type, scope_id)`）、`mailbox`、`parked_decisions`、`tokens`（仅存加盐 SHA-256 哈希）、`outbox_dedup`、`events`、`hub_meta(hub_instance_id, wal_generation, min_sync_floor)`。
   - **PRAGMA 与公网 DoS 限流**：`PRAGMA journal_mode = WAL`、`PRAGMA synchronous = FULL`、`PRAGMA busy_timeout = 5000`、`PRAGMA journal_size_limit = 67108864`（禁 SSE 跨越 tick 持长读事务）；流式请求上限（JSON `<= 2 MiB`，单资产 `<= 10 MiB`）、单节点 SSE 上限（`<= 3`）及速率限制；Token 吊销与 `seat_epoch` 变更另写入**不可随小时级 `node:sqlite` `backup()` 回滚的独立追加账本**。
2. **四端点 `'scoped'` 全链路读 ACL & 重连零漏窗**：
   - `GET /docs`、`GET /mailbox`、`GET /assets/:sha256`、`GET /events` SSE 同快照强检 `callerRoles ∩ authorizedRoles ≠ ∅`；扩员触发 `motion-grant` → `/motions/:slug/snapshot` 补拉；减员优先定向下发 `motion-revoke` 再截断访问；`PUT /docs` 绑定 `./assets/<sha256>` 强验未转正 `pending` 租约归属（24h 保护，严格 HITL/Outbox 后置上传）或既有作用域读权防 Hash Oracle。
   - SSE 重连采用 **Subscribe-Before-Query**（先挂内存队列再查 `events` 去重回放）；凡命中 `hubInstanceId !== serverHubInstanceId || walGeneration !== serverWalGeneration || sinceSeq > serverMaxSeq` 强制发 `event: resync-required`；新机/重建先 `GET /snapshot` 拉当前有效基线，`initialSyncCutoffAt` 仅标历史信箱已读水线。
3. **跨 OS 规范化 LF 双签与 `present` 原子晋升**：
   - 保持 **2 个核心协作模型工具**（`company_publish`（含 `checkout` / `publish_draft` / `publish_interface` / `stage_rc` / `publish_final` / `publish_company_doc`）+ `company_mailbox`）**+ 1 个仅在 `dutyCollab` 值班态挂载的非阻塞挂起工具** `defer_for_approval`（共 `3` 个工具；在线真人会话仅挂载前 `2` 个），**100% 不往 `ceo (0B)` / `vp-eng (9B/52B)` 人设里塞新规则字节**，并修正 [`handbook-budget.ts`](../../../checks/gates/handbook-budget.ts) 把常驻 `908B` `GOVERNANCE_INVARIANTS_CONTEXT` 补进 `residentTotal` 统计。
   - 在线人类出站复用 `conversation.composer` chain（通过共享 `callId` + `displayReason` 一次性 nonce 拉取 `companyNode` ephemeral diff，工具省略 `timeoutMs`，落 `node-state.sqlite` Outbox 前重算涵盖正文+引用附件+`meta.md` 的 `previewManifestSha256` + `lstat` 非软链锁）；`candidates/rc-v<N>.md` 按规范化 LF UTF-8 锁 `rcSha256` 并支持 **`round`/`superseded`/`cancel`** 状态机（由专业角色头部声明 `requiresSignoff: true` + `policy-lines.json` 硬锁红线），提交时检验 `expectedRcSha256` 与 `seatEpoch`（旧轮次自动作废，陈旧节点返 `409 stale-seat-epoch` 并将草稿移入 `<DSH_HOME>/company/unsent/<companyId>/`），过 `prd-gate` 与全谱系扩张版 `compliance-guards.ts` `draftOwnerOf()` 后单事务字节原样晋升 `final.md` + 终态 `meta.md` + `presentation.json`（拉取验哈希后同步驱动 `regenerateCatalog()` 消灭跨节点 `present` 未核）；`chairing-staff-meeting` 改验共享区 `drafts/`+`signoffs/`。
   - **成员离职 / 换届 Offboarding 与 BYOD 诚实边界**：成员离职走「Hub 吊销 Bearer Token + 升 `seatEpoch` + `docker compose stop/rm` 销毁云端容器并物理擦除持久化 `$DSH_HOME` 卷 + `motion-revoke`」，彻底断绝 Cookie 与私钥残留（BYOD 若使用本地模式则强制 Windows DPAPI/凭据管理器，不可用则禁明文只走托管容器，并向人类如实披露个人 PC 本地既有落盘不可远程抹除）。
4. **M0 阻塞单机前置安全硬化与 `vendor/dsh` 铁律对齐**：
   - ① `~/` 围栏 0-Day + `glob`/`grep` 禁无 `path` 旁路 + `headerCwd === undefined` fail-closed + 扩 `HOST_OWNED_WRITE_FILES`；
   - ② 禁用 `@deepseek-ai/dsh-web-fetch-http` 并显式在 `cordis.patch.yml` 覆写 `@deepseek-ai/dsh-web` `config: { fetchProvider: 'deepseek-fetch-api' }`（防首次 `fetch()` 抛 `WEB_PROVIDER_CONFIGURED_MISSING`）；多节点默认停用 `browser-use`（仅容器开启时强制 `--internal` 网段 + Egress Proxy 阻断内网/`169.254.169.254`）；封 `browser_file_upload` 与含 `tool-bash` 预设；
   - ③ 严守 `vendor/dsh` 只读与 [`rpc-host.ts`](../../../vendor/dsh/packages/client/connection/src/rpc-host.ts)（`:226-228`）共享 `/api` 单拦截器限制：公司列表视图改走 `companyNode`（`TypertRemoteService`）非软链 `lstat`，上游 `workspace-files` 软链隐患单列待明确 `sync-dsh` 升 pin；
   - ④ 停写 `governance-export.ts` `methods/` 镜像、修 `presented-domain.ts` `await opened.close()`、去 `session-auto-resume`、对齐 `pack-shape`/`preset-row-deps`/`src-layering`/`cordis-health`（`TOOL_TIMEOUT_EXEMPT_FILES` 与新工具耗时登记）。

### 5.3 M0–M3 瘦身可落地实施里程碑（每步皆小而稳）

| 阶段 | 核心交付切片 | 硬退出验收判据 |
|---|---|---|
| **M0 · 单机安全清零** | 修 `~/` 0-Day、`glob/grep` `path` 强制与 `HOST_OWNED` 扩面、接入 `write-gate`、禁用 `web-fetch-http` + 覆写 `fetchProvider`、多节点关 `browser-use`、停 `methods/` 自动镜像、修 `presented-domain` 异步关句柄、`handbook-budget` 补计 908B、公司列表走 `companyNode` + 登记上游 `workspace-files` | 新增红→绿安全回归单测、`company-root-process.e2e.ts` 与 `pnpm verify && pnpm test` 全绿（**0 Hub/0 自动唤醒代码**） |
| **M1 · `layoutVersion: 1\|2` + 两档与值班隔离地基** | `resolveCompanyLayout`（落地经评审选定的 `2A` 或 `2B` 映射）+ 前多节点可逆迁移；扩全谱系 `compliance-guards.ts`；建 `node-state.sqlite`；双会话身份区隔 + 双一级目录 `methods/` vs `methods-confidential/` + `{ prepend: true }` 拦截 + `defer_for_approval` + 两层精确白名单（`tools.restrict({ allow })` + `pre-execute` 放行受控协作工具）+ 无人读墙 + 三层 mdast 剥图净化 + `conversation.composer` 预览（`callId`+`previewManifestSha256`）+ `TypertRemoteService` 真构建闭环（`tsc -b`/`tsdown`/`pack-shape`） | 存量 v1 与 `pack-shape` 全绿；单节点内「私聊培养 ↔ 值班态被硬拦私密文件与 `methods-confidential/` ↔ `defer_for_approval` 不死锁 ↔ `composer` 预览发布」闭环跑通 |
| **M2 · `Sync Hub` + Mac `pnpm dev:team` + 两档过夜联调 E2E** | Node 24 `hub.sqlite` HTTP/SSE + 四端点 ACL + Token 首要因果链 DAG 断路器 + `motionEpoch` + `wake_ledger` 幂等恢复 + `candidates/rc-v<N>` 规范化双签 + 零 Token HQ `MorningBriefingBoard` + 一键撤回与跨节点 `/cultivation enact` + `<150` 行 `pnpm dev:team`（落 `runtime/e2e/team-sim/`、固定端口 `3101~3103`、共享包、隔离 `.env`、`DSH_COMPANY_BROWSER=off`、PGID 清场、`--restart`/`--reset`） | **Mac 本地真同构 E2E 全绿**：`pnpm dev:team` 跑通 1 Hub × 3 节点（3 标签页 Cookie 不串、× 掉 CFO 标签测合盖 Tier 1 带标秒回/Tier 2 挂起不卡/次日新视角一键审批与纠偏、`bilateral` `cmo=0`、`scoped` ACL、防注入读墙、3 方防循环、`motionEpoch` 急停、崩盘恢复只发 1 笔、`walGeneration` 触发 `resync-required`） |
| **M3 · 云端一键托管部署 & 丢机/灾备验收** | 交付 `docker-compose` + Caddy TLS 模板（每角色独立子域名、禁 `proxy_buffering` + SSE keepalive、容器网卡动态 `--host` + 固定 `logoutRealm`、启动清容器卷内旧 lock、`DEEPSEEK_API_KEY` env）、`node:sqlite` 热备与不可回滚吊销账本、丢 Mac 私钥轮换踢除与 Break-Glass SOP | 异地真机浏览器通过 HTTPS `remote-connection` 连回云端常驻分身，验证合盖过夜唤醒、次日换全新设备免失联接管、以及旧机签名轮换即时失效全周期通过 |

---

## 6. 已评估与演进替代路线总表（`X-01` ~ `X-09`）

| 编号 | 历史 / 候选架构路线 | 当前评估状态 | 核心否决或演进原因（完整溯源，欢迎外部评审复核前提） |
|---|---|---|---|
| **X-01** | 单权威 Host + 全员 `remote-connection`（Owner Peer） | **`已否决`** | 全员共用完整 Owner Cookie，会话/私有方法/日记隐私归零 |
| **X-02** | 单 Host 内 `remote-access` / `LiveShare` 非 Owner 隔离 | **`已否决`** | Gateway 硬编码仅 `owner` 可答审批，附件全局共享，`LiveShare` 裁缺工具与 Relay |
| **X-03** | 多 Host 共挂 NFS/SMB 共享盘 + 原生乐观锁 | **`已否决`** | `fs-local` 限单进程、跨进程必互踩；本地共享目录跳过跨机锁失效属假等价 |
| **X-04** | 用 `fs-ssh` / `fs-exec-host` 远程读写同一公司盘 | **`已否决`** | `src/host/` 31 文件直调 `node:fs` 绕开 `ctx.fs`，且不支持 watch / 跨进程锁 |
| **X-05** | 独立 Redis TTL 分布式锁 / Streams 守护进程 | **`未采纳`** | 属双重否决的 TTL 虚假互斥租约且增重型中间件负担 |
| **X-06** | 全盘放弃目录文件，改为纯外部关系数据库为主事实源 | **`未采纳`** | 推翻人类可读可审的目录工作区契约与 `present` 交付模型 |
| **X-07** | v1 初稿：嵌套 `.git` + 私有 Git 共享仓 + 可选 Hook | **`已否决`** | Phase A 与 Probe 1A 击穿：SaaS 无 Hook 致毒头锁死、Trailer 伪造、信箱全员侧漏、嵌套仓危险、附件 404、CRLF 失真、非技术门槛极高 |
| **X-08** | 节点间经 `mcp` / `acp` / `dsh-im` / `ping` 点对点直连 | **`未采纳`** | 无内置 MCP Server、仅本地 stdio、对端离线停摆且穿不过 NAT、`ping` 触发 403 |
| **X-09** | v2.0 过渡稿：支持成员笔记本充当活跃节点 + 全动作阻塞等人工点击（`autoWakeOnInbox = false`） | **`已演进取代`** | 人合盖或换机器节点即失联、培养沉淀难跨设备随行；已升级为本 v3.0 候选架构（「云端常驻个人分身 + PC 仅作遥控器 + 两档自主权 + 无人值守隔离防线」） |

---

## 7. 待外部评审重点挑战的问题与待拍板决定

### 7.1 最希望第二位独立架构师重点挑战的 6 个核心问题（R1–R6）

1. **`R1` · 最小内核与反过度设计（能否再做减法？）**：
   - 当前候选方案包含：`Sync Hub`（`hub.sqlite` 10 张表 + SSE + 四端点 ACL + `wal_generation`）、端侧 `node-state.sqlite`（含 `wake_ledger`）、双根会话隔离、两档分流、`UnattendedEnvelope` + 因果链 DAG + `motionEpoch`、三层 mdast 剥图、HQ `MorningBriefingBoard` 与跨节点 `/cultivation enact`。
   - **想听挑战**：站在历史基线 `dsh-v0.3.0-rc.2` 上，这套组件是否对首期上线偏重？哪几层可以进一步删薄（或合并进 DSH 已有原语），同时不失守隐私隔离与合盖两档诉求？
2. **`R2` · `layoutVersion: 2` 路径映射张力（`方案 2A` vs `方案 2B` 怎么选？）**：
   - 本轮自审发现：`presets/`（`28` 文件 / `143` 处）与 `content/`（`26` 文件 / `113` 处）硬编码了 `.dsh-company/kb/...`、`.dsh-company/kb/<role>/journal/` 与 `.dsh-company/deliverables/<slug>/drafts/<role>.md`，且 `ceo` 人设余 `0 B`、`vp-eng` 真实常驻仅余 `399 B`。
   - **想听挑战**：是按 **方案 `2A`**（物理拆 `private/` + `shared/`，同步改写 `content/` 路径说明而不挤爆角色人设）更稳，还是按 **方案 `2B`**（保留 `.dsh-company/` 原位路径 + 由 `resolveCompanyLayout` 路径归属表执行分权与同步）在迁移成本与安全性上综合更优？
3. **`R3` · 两档自主权的现实误动作与软泄密边界**：
   - 当前靠「`methods-confidential/` 物理断绝 + 单动议只读白名单 + 关键词承诺扫描 + 静态 DLP + 不可变信封」拦截。
   - **想听挑战**：对中文语境里的隐晦软承诺（如“下周按这个数先跑吧”）和读取共享稿后对私有经验的间接改写，这套机械防线是否足够？是否需要把一期默认档位改为更保守开关（如 `tier1Scope = 'readonly-consult-only' | 'all-parked'`，可按角色逐个放开初稿起草）？
4. **`R4` · 「一人一常驻容器」vs「创业期一人兼多角」的拓扑弹性**：
   - 当前 §4.1 假定每角色一台云端常驻容器。若早期团队 1 个物理人同时兼任 CEO + CPO 或 CFO + COO，是按「一物理人一容器（多角色子身份隔离）」还是「一角色一容器（单人多浏览器标签控制）」更合理，且不踩单容器多租户与 `~/`/`skills` 混串？
5. **`R5` · DSH `0.3.0-rc.2` 原生包有无被低估或漏借力的能力？**：
   - `dsh-im`（托管会话 + 消息序号 + 媒体标签）、`dsh-webhook`、`@deepseek-ai/dsh-storage-sqlite` 与 `remote-access` 在本草案中被判定为辅助或不适合直接承载多节点强隔离；欢迎从真实 `vendor/dsh` 源码反驳——是否有更原生的组件可直接替掉一部分自建胶水？
6. **`R6` · `M0 → M3` 实施切片排序与最早可交付价值**：
   - 现有路线为 `M0 单机安全清零 → M1 布局/隔离/两档地基 → M2 Sync Hub + dev:team + 晨报 → M3 云端模板与真机`。是否存在更聚焦的最短价值闭环（例如 `M0` 后优先打通 `跨节点邮局/只读共享` 还是先夯实 `dutyCollab` 隔离）？

### 7.2 合议定案后待人类拍板的 7 项默认决定（D0–D6）

以下 **D0–D6** 为当前候选版本的拟定默认值，将在外部评审合议收敛后交由用户最终拍板：

| 编号 | 决策焦点 | 当前推荐默认值（待外审合议后拍板） |
|---|---|---|
| **D0** | **宪章局部复活核销** | 正面按 ADR 流程局部核销 [`2026-09-26` Note](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md)：维持单 Host 内无多租户账号，显式批准「多独立节点 + 单文件 `Sync Hub`」，同步修订 `multi-human.md` |
| **D1** | **存量单机盘兼容升级（含 `2A` vs `2B`）** | `layoutVersion: 1 \| 2` 统一解析器，存量单机盘零破坏，提供接入协同前可回滚迁移；待外审与人类拍板选定 `方案 2A（物理 private/shared）` 或 `方案 2B（原位路径 + 归属表）` |
| **D2** | **真人出站确认边界（在线态）** | 当人类真人在浏览器会话中亲自指挥外发（非无人值守）或批准 Tier 2 待办时，走 `conversation.composer` HITL 预览 + `previewManifestSha256` + `lstat` + 静态 DLP（无免批漏洞） |
| **D3** | **信箱默认隐私级别** | 默认 `'bilateral'` 双边不可见；显式选 `'scoped'` 时走 `motions`+`asset_refs` 四端点硬滤，无人值守禁止升级 `'company'` |
| **D4** | **生产运行载体（Always-On 核心底座）** | 生产环境默认每角色/每成员一台云端常驻独立容器 + Caddy TLS 独立子域名（PC 只是浏览器遥控器）；本地开发统一用 Mac `pnpm dev:team` 同构联调 |
| **D5** | **是否保留只读 Git 导出** | 协同传输层零 Git；按需保留只读单向 `sync-export-git` 审计归档脚本 |
| **D6** | **v3 · 合盖自主两档与私密分离** | **默认开启两档自主**（可选挂阶段开关 `tier1Scope` 从只读咨询渐进放开至初稿起草）：常规响应在强隔离「洁净值班会话」带 `[非终局自主响应]` 水印回传；凡红线/签字/定稿/承诺词自动走非阻塞 `defer_for_approval` 挂起入晨报；高敏规则住 `methods-confidential/<role>/`（不挂 `customSkillDirs`）与私人日记对无人值守态物理不可见 |

---

## 8. 附录：实证底账汇总与证据边界表

> **路径提示**：下述 JSON 摘要与探针脚本保存在仓内 gitignored 临时工具区（`runtime/tmp/`），方便本机复跑；核心实测数值已完整摘录如下。

### 8.1 v3.0 新增本地探针与模拟记录（`runtime/tmp/v3-probes/v3-probe-summary.json`）

1. **【本地探针实测】Probe V3-1（`probe-v3-1-headless-wake-and-approval.ts` · 真实 `@deepseek-ai/dsh-user-approval` + Session API）**：
   - 0 个交互浏览器答复器下，open turn 调 `ctx.approval.request()` 在 **`0 ms`** 确定返回 `'unavailable'`（`auditAskedCount: 1, auditDecidedOutcomes: ["unavailable"]`）；在 turn 外调用直接抛 `/outside an open turn/`；
   - `cfo-duty-m1` 与 `cfo-private-coaching` 两个独立 root session 在同进程 `SessionStore` 中隔离共存（注：生产 `web-app` 挂载 `api-remotes` 后会在 `gateway/src/index.ts:666-673` 永久挂死，故架构设计用 `{ prepend: true }` + 非阻塞 `defer_for_approval` 从源头彻底绕开）。
2. **【本地探针实测】Probe V3-2（`probe-v3-2-mac-multiport-and-cookies.ts` · 真实 `BrowserAuth` + Mac 多进程启停）**：
   - 真实 `BrowserAuth` 对 `127.0.0.1:3101/3102/3103` 生成 **`3` 个唯一 `dsh-auth-*` Cookie**（合并单浏览器请求头 **`997 B`**）；同一浏览器三端口并发全验签通过（`[true, true, true]`），跨端口串送均被 **`401` 拒绝**；注入 18 个他端 Cookie 时精确吊销超额最旧 2 个，实证 **`RETAINED_OTHER_COOKIES = 16`** 上限；
   - 当前 Mac 上 1 个 `node:sqlite` Hub + 3 个空载基础 Node 24 进程全部就绪仅 **`50 ms`**，基础总 RSS 实测 **`233 MB`**（`hub: 59 MB`, `ceo/cfo/cmo: 58 MB/ea`），`SIGTERM` 清理留 **`0` 孤儿进程**（注：仅代表基础进程底数；完整挂载 `dsh` + `company-pack` 后的内存仍须实测，且须关闭默认 Chromium）。
3. **【独立模型模拟】Probe V3-3（`probe-v3-3-unattended-wall-and-tiers.mjs` · 独立 Node `v24.23.0` 状态机模拟脚本，非完整 DSH 运行时 E2E）**：
   - **无人只读硬墙**：`private/journal/cfo/secrets.md`、`private/cultivation/records/c1.md`、无关动议 `private/deliverables/m-secret/cfo.md` 均被拦截，仅放行 `shared/deliverables/m1/meta.md` 与当前工作拷贝；
   - **DLP + 两档 + 换新机**：含私密路径注入文本被静态 DLP 拦下；Tier 1 正常送达；20% 超限折扣触发 Tier 2 无阻塞挂起并在模拟新 Mac 晨报中一次查清（`overnightReplies: 1, pendingHuman: 1`）完成批准；
   - **防死循环 + 崩盘幂等**：`hopCount = 1` 时断路器立即熔断（`circuitBreakerHaltedHop1: true`）；模拟写库前崩溃并重跑两次后，SQLite `mailbox` 严格落库 **`1` 条**对应回复（`crashRecoveryIdempotentExactOneRow: true`）。

### 8.2 【本地探针实测】继承保留的 v2.0 底座实证与源码指标（`runtime/tmp/stress-probes/probe-summary.json`）

- **Probe 1A / 1B（Git 证伪 vs Sync Hub）**：bare git 在无 Hook 下被伪造签字上库（SHA `e27ced5c`）并触发毒头锁死、`index.lock`/`ahead` 卡死及 CRLF SHA-256 失真；Node 24 `node:sqlite` Hub 5 路并发写不同路径 **`5/5` 首轮 `200 OK`**，SSE 首包 **`5 ms`**，同文件竞争 **`[200, 409]`**，伪造/旧 epoch 分别 **`403` / `409`**，双边信箱 **`cmoVisible: 0`**，PNG 往返一致。
- **Probe 2 / 3 / 4**：实测 `resolvePhysicalPath('~/.ssh/id_ed25519', wsRoot)` 误判在内而 `fs-local.expandHomePrefix` 展开至真实 `$HOME`；`TypertRemoteService` + `@Remote({ mode: 'stream' })` 零改 `vendor/dsh` 跑通；全仓 `node:fs` 导入 **`src/host/` 31（全 `src/` 32）文件**，按 `company-pack/{src,presets,content}` + `{checks,tools,tests}` 6 域统计 `.dsh-company` **`240` 文件 / `1,712` 处**；`ceo` persona 余 **`0 B`**、`vp-eng` persona 余 **`9 B`** / catalog 余 **`52 B`**（且因 `handbook-budget.ts` 未计 `908 B` `GOVERNANCE_INVARIANTS_CONTEXT`，`vp-eng` 真实常驻余量仅 `399 B`）；双隔离 `$DSH_HOME` 并发租约/自举各 38 文件零串台。

### 8.3 证据可信度与未实测边界总表（防过度外推）

| 证据级别 | 包含项 | 它证明了什么 | 它**不**证明什么（未实测边界） |
|---|---|---|---|
| **1. 源码事实** | `vendor/dsh` (`3c8592f5417`) 与 `packages/company-pack` (`0.14.1`) 代码/配置实读 | API 签名、Hook 时序、`gateway/index.ts:666` 滞留逻辑、Cookie 算法、preset 预算与硬编码路径 | 不证明跨进程并发下真实运行性能与未知第三方反代组合表现 |
| **2. 真实模块本地探针** | `Probe 1A / 1B / 2 / 3 / 4`、`Probe V3-1`、`Probe V3-2` | Git 裸仓缺陷、`node:sqlite` Hub 并发 CAS、`~/` 0-Day、`BrowserAuth` 3 端口 Cookie 与 16 上限、`ApprovalService` 0 浏览器 `'unavailable'` | `Probe V3-2` 为 4 个基础 Node 进程底数（`233 MB`），未加载完整 `company-pack` + `web-app` 全家桶内存 |
| **3. 独立行为模拟** | `Probe V3-3`（独立 `.mjs` 状态机模拟） | 只读围栏、静态 DLP、两档状态流转、跳数断路器与 `wake_ledger` 幂等逻辑自洽 | **非真实 `dsh --profile web` + `company-pack` 全链路运行**（真实运行时接入待 M1/M2 E2E 验证） |
| **4. 尚未实跑的云端/全量项** | `M3` Docker 网卡动态 `--host`、Caddy TLS + `; Secure` + 独立子域名、异地真机 `remote-connection` QR 配对、完整 3 节点 `pnpm dev:team` 全量运行内存 | 已有 `vendor/dsh` 源码依据支撑设计对策 | **尚未上云或整包多节点真机实跑**——须在 M2/M3 按验收门禁逐项实测闭环 |
