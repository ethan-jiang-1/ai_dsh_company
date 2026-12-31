# 多人协作 runbook：开门、交接、协作前提、迁移

> 什么时候读：要开第二扇门、把活交给另一个人的角色会话、或搬共享目录时。
> 合同（机制边界 / 形态 / 边界 / 验收）= [multi-human.md](../contracts/multi-human.md)。

## 2. 开门配方（runbook）

```sh
cd <仓库根> && source tools/dev/env.sh
CI=true pnpm company --no-open   # 端口是环境状态；见下方"端口不是仓库事实"
# 启动横幅里会打印带 token 的 URL：http://127.0.0.1:<port>/?token=<token>
```

1. **一个服务**，三个人各自把自己的浏览器（或各自的浏览器 profile）**复制该 URL 到地址栏**打开**同一个带 token 的 URL**（DSH 0.3.0 起页面路由也过来源策略：从不同 host 的页面直接点会得到 `forbidden` 403）。
   ⚠ **先连工作区**（不连就看不到任何会话——会话列表按【工作目录】过滤）：空态页点主区
   **Choose workspace**（已有工作区时走侧栏 `Workspaces` 旁的 **Add workspace** 图标）→
   **必须先点对话框里的 `Edit path`** 才会出现路径输入框 → 粘贴 `company-workspace` 的**绝对路径**
   → 回车 → `Open`。**这一步最容易漏**（对话框默认是目录浏览器，不点 `Edit path` 看不到粘贴框；
   2026-09-23 实测用户与代理都卡过）。平台 UI 是 vendor 只读、改不了 ⇒ 写进本 runbook 代偿；
   完整版另见 [demo-scenes.md](./demo-scenes.md#前置本机)。
2. **每人钉住自己角色的根会话**（**根会话** = 自己在侧栏新建的那个；高管子会话可在
   右栏「作战室（本案现场）」的高管席位列表里点开，或按标题搜索——但成员会话拉不到人，见 §0）。
   人甲 → CEO 会话；人乙 → CFO 会话；人丙 → COO/VP 会话。
3. **协作全部走共享盘 + 邮箱**：分身之间用 Agent Teams 消息；人对人用文件
   （`drafts/<角色>.md`、`kb/<角色>/journal/`、`final.md` 归 CEO）+ 说一声"我写完了"。
4. **角色一眼可辨（2026-09-26 起 client 面自带）**：侧栏每个公司会话行首有**角色标记**
   （座位 12px、单字母 C/F/O/E/S/M + **六色底色**——字母管是谁、底色管一眼扫过是谁，悬停出全称缩写；
   几何与色调/对比度判据 = [cdp-probe](../../probes/browser-visual/cdp-probe.ts) `--audit-layout` + `tests/client/ui/client-css.spec.ts`）：
   CEO 黑、CFO 蓝、COO 绿、VPE 橙、VPS 红、CMO 蓝紫；
   当前会话的**浏览器窗口标题**带【角色】前缀、窗口最顶有一条细色带——多窗并排也不会认错门。
   **开每扇门时记得选对 preset**（默认是 `ceo`，已实测踩坑）。
5. **人该动的时候**：谁的门上出现卡，就由**那个人**答/批。
6. **看进展 = 右栏「团队」页签→「在场」子视图（在场板）**：成员行带上线状态 + 当前任务 subject，动态流含任务生命周期——**成员进展的唯一面**。**注意力中心只推「需要你」四类**（问询/审批/升级/完成；问询节流是设计哲学，成员进度不进卡面、不是缺陷）。预期行为判据钉 `tests/lib/presence/presence-board.spec.ts`（D-a/D-b）；**ETA 显式不做**（复活触发 = 真人开始问「还要多久」，届时另立推敲）。

**端口是环境状态**（缺省 3089 只是约定，会被别的实例占用——实测 3080/3081/3082 三个都可能是别人的 DSH）：
开发启动器缺省 3089（`DSH_WINDOW_PORT` 可改，`--port <n>` 优先）；被占会报错并提示换端口——
换 `--port <n>`，或 `--port 0`（系统分配，端口与 token 从启动横幅读）。
**脚本一律 `--port 0`**；给人开的窗用缺省 3089 固定 origin——工作区连接与面板布局（本地存储按 origin 隔离）能留下来。

**已知边界：卡是实时事件、刷新即丢**——页面加载后**不重建挂起请求**。⇒ 人不在台面前时，
被问的事事后看不到、也答不了；离台期间要的东西必须写进稿件「待人确认」（见公司手册「人机接口」）。

## 3. 交接协议（CEO 怎么把活交给"另一个人的角色会话"）

一场动议由 CEO 主持；但**别的角色的"人"在自己的根会话里干活**——两者之间**没有消息通道**
（成员拉不到人、非团队会话之间也不互发）。所以交接**只能走盘上的文件**，载体用**现成形状**，不新增机制：

| 步 | 谁 | 写/读什么 |
|---|---|---|
| ① 派活 | CEO 的会话 | 把**任务书**落 `deliverables/<slug>/drafts/ceo.md`（**CEO 自己的过程稿 = 任务书**；`drafts/<角色>.md` 是既有形状，`ceo` 也是角色，不新增文件类型） |
| ② 通知 | 人对人 | 出话："CEO 那边派了 `<slug>`，你看一下"（**流程级**，不是机制——机制上只有 CEO 的门会弹卡） |
| ③ 干活 | 那个角色的**人**，在**自己的根会话**里 | 读 `drafts/ceo.md` → 写 `deliverables/<slug>/drafts/<角色>.md` + 自己的 `kb/<角色>/journal/` |
| ④ 回话 | 人对人 | 出话："我写完了" |
| ⑤ 收口 | CEO 的会话 | 读各 `drafts/*`，合稿 `final.md` 并 `present`（**成品只有 CEO 能写**，三态纪律） |

**为什么这样最省**：①③⑤ 全落在**既有三态形状**上（`deliverables-check` 照样能审）；②④ 是人之间
说一句话，不需要任何新结构。**别做的事**：给 `drafts/` 发明新文件名（如 `ceo-brief.md`——
`<角色>.md` 是约定，`ceo-brief` 不是角色）、或为"派活"造消息机制（那要动 client/server，用户已否）。

**已排练验证（2026-09-26）**：两个根会话（ceo + cfo，cwd = 排练场）跑了一遍上述协议——
CEO 门落任务书 `drafts/ceo.md` → CFO 门读它、出 `drafts/cfo.md`、写自己的 journal（文件名用
`date-pending-<slug>.md` 占位，日期口径也守住了）⇒ **PASS**。
**真盘首跑已完成（2026-10-04，firstdeal-v-2026）**：三扇门全链（CEO 派活不 spawn → CFO/COO 各自
根会话出稿 → CFO 半边 `request_signoff` 卡落 CFO 门、人经浏览器应答 allowed-once → CEO 半边卡落
CEO 门、人应答 → final + present）。证据快照已随真实部署证据移私有归档（2026-10-25；产品仓不再保存）。

## 4. 协作前提（多人在同一盘上必须先约定）

1. **slug 唯一性**——共享盘上 slug 就是交付物的键。开动议前先看 `deliverables/` 有没有同名；
   重跑要么换 slug，要么先归档旧产物。（实测撞车：两场动议共用 `renewal-y-2026` ⇒ 产物互相覆盖，
   而三态判据**看不出**；现已加观察项 `slug-collision` 每次提醒。）
2. **写入边界**——各自只写 `drafts/<角色>.md` + 自己的 `kb/<角色>/journal/`；`final.md` 只有 CEO 写；
   **owner-bound 产物仅 owner（或显式改派的新负责人）可覆盖，共享产物需显式授权（被授权成员先读后写、被拒重读合并）**；
   任务板**认领失败就让位**——不写该任务 owner-bound 产物，回报 lead 后转干别的（2026-10-10 协作安全卡裁决补）。
   三态判据盯着"成品有没有 present 背书"，但**盯不住"是谁写的"** ⇒ 靠手册纪律 + 互审。
3. **同盘并发**——**"一个文件同一时刻一个写者"是本仓的流程政策，不是文件系统的保证**。
   机制实况（**E1/E2 实测结论**，详见 [redis-r0-native-collab](../../notes/archived/architecture/2026-10-03-redis-r0-native-collab.md) 与 [collaboration-probe-evidence](../../notes/archived/testing/2026-10-09-collaboration-probe-evidence.md)）：
   - **有**：`fs-local` 的**实例内** per-target 排队锁 + 版本守卫（读过再写时版本变了报 `FS_STALE_VERSION`，
     "一胜一 stale"有官方测试）。**E1 实测（真角色会话 ×4 轮全绿，原 `fs-guard-probe.mjs` 已退役）**：
     守卫在角色会话真实生效——盲写既有文件被拒（`FS_NOT_OBSERVED`，模型被拒后重读重写）、stale 拒 4/4；
     **新机制事实：守卫管新鲜度不管独占**——并发同文件败者天然先读后合法重写 = 后写者静默胜出
     （机械拒只在败者恰好盲写时出现）；
   - **没有**：**跨进程 / 跨 `$DSH_HOME` / 外部编辑器**的共享租约——**E2 实测（真 fs-local × 2 进程）**：
     同版本守卫写 ×20 轮 20/20 双双成功互踩（守卫检查与发布间无跨进程原子性）⇒ 跨进程互斥的正解 =
     `dsh-atomic-write`（维护者/脚本侧）；**无版本期望的写仍是无条件原子覆盖**。
    - **分野（2026-10-05 T3/T4 实测，原 `cross-process-fs-probe.mjs` 已退役，现由 `checks/lanes/company-root-process.e2e.ts` 守卫）**：覆盖写
      （replaceIfVersion）跨进程竞态窗 20/20 命中；**创建（createIfAbsent）= hard-link no-replace
      原子发布、20/20 一胜一拒**（`safe-file.ts` `publishFileExclusive` 硬链接不可替换发布，内核级原子）⇒ **`claim=acknowledged`的
      机器可查抢注跨进程闭合**——竞态窗只在覆盖写路径（由先读再写 + 单写进程约定覆盖）。
   ⇒ 产物分工（一角色一稿 / `final.md` 归 CEO / journal 归本人）**缩小了冲突面，但没有消除跨人并发**。
   交接靠"我写完了"的消息 + 文件本身；**"文件已存在"只表示有可读材料，不表示收到、认领、授权或完成**
   ——**唯一例外 = 占位抢注**（下条纪律 5）。

   **五条可核对纪律**（把"责任/版本"从口头变成**写在稿上、机器可查**）：
   1. **单稿负责人**——一稿一人，**写在稿首署名行**；
   2. **出稿回执**——"我写完了"落到自己的 journal（不只口头）；
   3. **CEO 合稿前确认**——用的是**哪一版**、还有谁没回稿（缺席如实写进 final 未决项）；
   4. **返工显式通知 + 新版本号**——改稿要能看出是哪一版，并知会合稿人；
   5. **`claim=acknowledged`**——要占坑就**开场**先落 `drafts/<角色>.md`，**首行一字不差**
      写「claim=acknowledged, not a draft」（机器可查的抢注登记，`deliverables-check` 观察项 `PLACEHOLDER_CLAIMS` 盯守）。
      守卫的并发创建本就是一次性抢注（重写被拒）——这是原义不是障碍。占位稿仍是过程稿、非成品；
      真正出稿时**换掉占位首行**写正文。

   **署名行形状**（稿首引用行，机器可解析）：
   `出稿：<角色>｜版本 v<N>｜任务书 = deliverables/<slug>/drafts/ceo.md`；
   若稿经他人代笔后由本人复核收回署名，**必须**加一行
   `本稿由 <角色> 根会话复核并署名（首版系 <谁的会话> 代笔）`——
   真实先例：`deliverables-archive/2026-09-26-sea-reconcile-2026/drafts/cfo.md`（已归档；live `deliverables/` 不留旧稿）。
   **机器核对** = `checks/audit/authorship-audit.ts`（比对署名行与实际写入会话的 preset）。

## 5. 迁移清单（搬共享目录到真实多人环境）

**要搬的**（全是文件，无进程/账号状态）：

| # | 搬什么 | 为什么 |
|---|---|---|
| 1 | `company-workspace/.dsh-company/` 整盘——`kb/`（CHARTER + journal + **owners.md** + org.md + motion-ledger.md）、`deliverables/`、`cultivation/`、`startup.json`、`overrides/` | 这是**真正的共享层**；协作全落在它上面（手册与模板随 pack `content/` 注入，不在 workspace 落盘） |
| 2 | `packages/company-pack/`（角色 persona/skills + bundle 行 + client 面） | 角色与规矩的来源 |
| 3 | `docs/` + `notes/`（当前合同与开发记忆） | 迁过去的人要能读懂"规矩从哪来" |
| 4 | 环境：DSH 本体（**同一 pin**）+ 各自的 `$DSH_HOME` | home **每台机器自己的**（会话库/凭据是本地的，不共享）。**多 home 三个已核事实（实验 D 配置 B 活体，2026-09-26）**：① 每家要**各自装 pack**（新 home 只有 factory preset，公司角色建不了门）；② 同一共享盘在两家**各落一个日志 bucket** ⇒ 审计（`deliverables-check` / `journal-audit` 按 `$DSH_HOME` 扫）**每家跑一遍**，只跑一家会漏另一家的会话；③ Agent Teams 消息跨 home 无寻址路径（进程内能力 + 双服务互不可见）——跨家协作只剩共享盘 |

**不能搬的**：`$DSH_HOME/sessions/`（会话日志是**运行时残留**、含机器专属路径）。
要留证据就按会话 id 归档到 `snapshots/`，别搬会话库。

**迁移后的第一件事**：把 `kb/owners.md` 的 `人甲/人乙/人丙` 换成**真名**（本仓是本地模拟映射）。
