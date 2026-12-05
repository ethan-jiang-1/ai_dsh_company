---
topic: ui-ux-change-regression-prevention
intent: 界定测试/门禁/架构缝/真浏览器/变更形态的能力边界，给出零门禁膨胀（严守 P0/P2）的今后 UI/UX 防回归四层最优组合与分期落地路线
---

# 今后如何避免改一次 UI/UX 露出一堆 Bug：四层最优工程组合

## 1. 第一性原理：测试资产、Gate 与架构缝的能力边界

`BUG-544..574` 证明了一件事：**并非所有 UI/UX 缺陷都适合用同一种手段拦截**。硬把运行时交互问题塞进 `checks/gates/` 会制造低效的影子正则；硬把几十条交互路径都做成慢浏览器 E2E 又会拖垮研发节奏。先把边界划死：

| 失败类（见 `BUG-544..574`） | **最低且真正看得见的拦截层** | **这一层证明不了什么（明确边界）** |
|---|---|---|
| 绕开唯一架构缝（裸 `slots.register`、自写 `Map` 仓、静止 `t` 进 `inject`/`resources`、内联样式逃逸、`[role="tablist"]` 设 `overflow-x:auto`、旧版 CJK 错误配额） | **静态 AST 适应度 + CSS AST 不变量**<br>（合并进现有 `company-static-audit.mjs` + `client-css.spec.ts`，~1–4s，走 `pnpm lint`/`test`） | 不能证明真实视觉对比度、flex 实际高度塌陷、或交互时序 |
| 面板/插槽漏判 `standard`/子代理/归档/异盘、回调丢参数（`544`）、空态冷启动跳转（`565/566`）、草稿覆盖（`567`）、表单失败重置（`564`）、资源缓存冻结 `t`（`548`）、旧盘中文 `meta.md`（`568`）、`turn/end` 清问询（`557`） | **Keyless 进程内真组合合同与交互旅程**<br>（`SlotTestRuntime` + `createClientTest` + 真 `ResourceRegistry` + 真实磁盘夹具，~2–5s，走 `pnpm test`） | 不能证明真实 Chromium 排版、`getBoundingClientRect` 裁剪、真实点击命中（`elementFromPoint`）、浏览器原生光标/聚焦行为 |
| Flex 容器在真实内容溢出下塌陷（`559` P0）、`390px` 长串撑爆/设置弹窗挤窄（`561/571`）、窄右栏活动页签被裁/指示器偏移（`560/569`）、HoverCard/Modal/Banner 对比度（`551`）、空白工坊 `/` 菜单被挤扁（`545`）、纯键盘 Tab/方向键可达（`570`）、点击还焦（`550/572`）、vendor DOM 钩子退化 | **薄真浏览器压力盘 + 命中检测 + 窄屏/键盘 + Hook 心跳**<br>（合并进 `ui-scene.entry.mjs` + `cdp-probe.mjs`，仅 CI 变动面 & 收口 `smoke:surface` 跑，≤60s） | 不负责跑复杂业务分支穷举（那是 Keyless 旅程的职责），不替代人审审美/信息密度与主观流畅度 |
| 大爆炸提交（`+3,300～+6,600` 行）突破人审与 AI 自我核对上限、神文件改 A 伤 B、对上游非结构能力缺少防卫设计 | **变更形态约束 + 6 轴 UI 完成定义 + 神文件渐进拆薄**<br>（`company-ui-change-definition/SKILL.md` + 软体量警示 + Boy-Scout 拆分） | 过程规则不替代机器拦截；凡可机械化的必须下沉前 3 层 |

### 明确否决的 4 条伪最优路线（为什么不做）

1. **不做像素级截图 Diff（Visual Screenshot Diff）**：在高速迭代期与动态内容（时间戳、流光动画、字体抗锯齿、模型文案）下误报率极高，维护金样成本迅速膨胀；**结构化 DOM 几何断言**（溢出 `scrollWidth > clientWidth`、节点遮挡 `elementFromPoint`、指示器对齐误差 `< 2px`、最小可读列宽 `>= 280px`、WCAG AA 对比度 `>= 4.5:1`）既精确归因到选择器又零误报。
2. **不新增任何 `checks/gates/*.mjs` 或 `probes/` 文件**：`72/72` 门禁、`20/20` 冒烟、`6/6` 探针已全部满额（`policy §P2`）；新能力一律合入现有 owner（`company-static-audit.mjs`、`client-css.spec.ts`、`cdp-probe.mjs`、`ui-scene.entry.mjs`）或作为 `tests/` 下的 Vitest spec（`policy §P6` oracle 层不占 gate/probe 配额）。
3. **不把 Chromium 塞回 `.githooks/pre-push`**：保持 `pre-push` 秒级确定性；真浏览器重负升级留在 `ci.yml`（仅触及 `packages/company-pack/**` / `checks/lanes/**` / `probes/browser-visual/**` 时运行）与收口 `pnpm smoke:surface`。
4. **不搞脱节的纯重构大清零**：只按「下次触及顺手拆」与「新代码零容忍 + 既有基线只降不升棘轮」推进，不重写 300+ 稳定老 spec。

---

## 2. 四层最优防回归体系（0 新增 Gate、0 新增 Probe、0 改 `vendor/dsh`）

### 第 1 层：把 Wave 3B 架构缝从「文档倡议」升格为「AST 硬约束」（~1s，`pnpm lint` / `pnpm test`）

1. **强制架构缝收口（扩展 `checks/lib/company-static-audit.mjs` R5）**：
   - **Slot 包装缝棘轮**：为 `slots.register(...)` 加按文件只降不升棘轮，新建/改动槽位必须走 `registerCompanySlot`（从目前 **1/29** 逐步清零至 **29/29**），使 `locale: COMPANY_NS`、禁静态 `t`、`withCompanySessionGuard` 成为出厂默认属性而非靠人记忆。
   - **补齐两处同源外漏入口的唯一缝**：为 `inputTriggers` 与 `resources.register` 提供与 `registerCompanySlot` 对等的包装原语（内置会话隔离与禁止缓存 `ctx.locale.bind()` 静态 `t`），并在 R5 同步锁死裸调入口（直接消除 `BUG-548`、`BUG-549` 同类复发）。
   - **堵死 `const new Map()/Set()` 逃逸**：把 `R5:no-client-module-singleton` 从只查 `let`/`var` 扩展到顶层可写 `const x = new Map()/Set()`（直接拦住 `workshop-sessions.ts:33` 类漏网状态），同时推动剩余 7 个客户端自定义仓按改动逐步迁入 `createScopedStore`。
   - **Host 客户端可见错误禁硬编码中文**：把 `HOST_CJK_RATCHET` 中面向客户端的命令/台账错误文件（`deliverables-command.ts`、`catalog.ts`、`presented-domain.ts`、`presented-ledger.ts`）列为优先清零清单，配合 Keyless `--lang en` 错误路径矩阵，根绝 `BUG-552` 类漏中。
2. **CSS 与内联样式通用不变量（扩展 `tests/client/ui/client-css.spec.ts`）**：
   - **扫进 `.tsx`/`.ts` 内联 `style={{...}}` 与 `.style.cssText`**：禁止写死低对比度色对、绕过 `styles.ts` 设 `position: fixed; top: 0` 或未登记 `z-index`（直接防 `BUG-551`）。
   - **扩展原语特异性守卫**：将现有仅查 `<Tag>`/`<Modal>`/`<HoverCard>` 的 AST 扫描扩至 `SegmentedControl` / `Tabs` / `Button` / `Input` / `Popover` / `Tooltip`。
   - **通用布局铁律（不按 BUG 点名，按 CSS 机理防整类）**：
     - 凡父容器为纵向 flex 且承载动态长内容的头部栏（带 `overflow-x: auto` 或 `hub-bar` 类）必须显式声明 `flex-shrink: 0`（防 `BUG-559` P0）；
     - `[role="tablist"]` 禁止自身声明 `overflow-x: auto`（防 `BUG-560`）；
     - 所有消息卡片正文类必须带 `min-width: 0` + `overflow-wrap: anywhere`（防 `BUG-561`）。

### 第 2 层：Keyless 进程内资产升级——「22 槽位真管道 + 8 条黄金交互旅程」（~2–5s，`pnpm test`）

1. **升级 `tests/client/company-panel-contract-generator.spec.ts`（覆盖盲区而非加新门）**：
   - **槽位覆盖从 5/22 扩至全量 22 个已注册槽位 + `inputTriggers`**：自动遍历全部 `conversation.*`、`sidebar.*`、`tool.call.toolview`、`shell.overlay` 贡献，统一通过 `SlotTestRuntime` 跑「`standard` 零公司泄漏 + 活体 `zh↔en` + HMR `dispose()` 两半」。
   - **拆除 `buildOwnerProps()` 的 `useResource` 假桩**：改为挂载真实 `registerCompanyResources` + `ResourceRegistry.consume`，让 `company-motion://` 与 `company-role://` 的 slug 解析与错误帧切语真实受检（直接拦截 `BUG-546`、`BUG-548`）。
   - **修正并补全 `world-matrix` 真实种子**：
     - 子代理同时覆盖 `preset: 'subagent'`（`BUG-558`）与 `spawn_teammate` 继承 `'ceo'` + `agentTeam.members`（`BUG-555`）；
     - 归档父会话下挂子代理 + 跨工作区向 `AttentionRegistry` 推送活体条目（`BUG-563`）；
     - `dsh-contract-fixtures` 补齐「`ask_user_question` 未等来 `tool/result` 即遭遇 `turn/end(interrupted)`」（`BUG-557`）；
     - 引入 **真实旧盘语料片段**（中文键 `meta.md` + `YYYY-MM-DD-` 日期前缀目录，直接防 `BUG-546`、`BUG-568`）；
     - 增加 **读盘失败态「永远加载中」通用断言**：注入 `workspaceFiles/read` 拒绝错误时，收集 `locales.ts` 中全部 `*loading*`/`读取中`/`Reading *` 文案，断言页面不得停留在任意加载占位态（`BUG-553`）。
2. **新增 1 支高密度端到端交互旅程测试（计划落位 `tests/client/` 下的 UI 旅程 spec）**：
   - 用 DSH 原生 `createClientTest`（whole-client 真装配，毫秒–秒级）固化 **8 条高发交互旅程**，专打「孤立面板只读渲染」看不见的跨模块/跨动作流：
     - **J1 冷启动空态守卫**：0 工作区 / 0 会话下点 HQ「查看档案」「以此角色开会」「试用此场景」——断言面板不意外关闭且必有清晰错误 Toast（`BUG-565, 566`）。
     - **J2 破坏性覆盖保护**：输入框存在未发送草稿时点 HQ 试用场景——断言弹出确认且取消后草稿 1 字节不丢（`BUG-567`）。
     - **J3 跨面板参数与工作区传透**：`RoleProfileTab` 点「培养此角色」→ HQ 精准落到对应角色（`BUG-544`）；次工作区打开 HQ 再跳转 `company-role://` 不串回主盘（`BUG-547`）。
     - **J4 空白会话命令回执**：空白 Hero 会话执行斜杠命令——断言界面必见反馈而非静默清框（`BUG-554`）。
     - **J5 表单状态与前后端往返**：`CultivationCompose` 选 Turn 1 提交验证 `--context` 携带 `turn`（`BUG-562`）；`StrategyPanel` 输错保存失败→点重置恢复原始值（`BUG-564`）。
     - **J6 焦点归还**：点 Dock 菜单插入斜杠命令 & 空白会话点「新建会话」——断言异步微任务后 `document.activeElement` 回到 composer（`BUG-550, 572`）。
     - **J7 归档 + 撤销 + 置顶保活**：置顶会话→归档当前会话→验证选区落到同工作区下一条→撤销→验证重选且 pin 仍在（`BUG-573`）。
     - **J8 EN 斜杠与错误路径 Sweep**：在 `en` 模式下执行包括 `/deliverables audit` 在内的全部斜杠命令与常见错误路径——断言零 CJK 字符泄漏（`BUG-552`）。

### 第 3 层：真浏览器传感器升级——「压力盘 + 命中检测 + 窄屏/键盘 + Hook 心跳」（CI only，≤60s）

升级现有的 `checks/lanes/ui-scene.entry.mjs` 与 `probes/browser-visual/cdp-probe.mjs`（**0 新增 probe/lane 文件**）：

1. **从「空隔离盘」升级为「确定性压力夹具（Stress Fixture）」**：
   - `--audit-layout` 下不再只放 1 条干净会话，而是注入：**15+ 条成品记录（含 1 条旧中文键 `meta.md` 与 `YYYY-MM-DD-` 目录）+ 长动议台账 + 长不可断行字符串（URL/长路径）+ 含子代理/置顶会话**。
   - 这直接逼出 `.wk-hub-body` 真实纵向溢出，让 `.wk-hub-bar` 塌陷（`BUG-559` P0）与长串水平溢出（`BUG-561`）在合入前必死在浏览器里。
2. **以真实点击命中（`elementFromPoint`）与全页签遍历取代「仅看首屏」**：
   - 真实鼠标依次点击 OpsHub / ArchiveHub 全部子页签与 HQ 全 4 个页签（含空白培养工坊并输入 `/` 测候选菜单高度，直抓 `BUG-545`），每次点击前先校验目标中心点 `elementFromPoint` 确实命中该 tab 本身（直接抓 `BUG-559` 遮挡）。
   - 撤除 `measureNarrowCards` / `measureCompanyCss` 的人工 `<div>` 拼接幻觉，直接量测压力夹具里真实挂载的 React 卡片、HoverCard（悬停侧栏行）、Confirm Modal 与多实例提示条。
3. **补齐关键视口矩阵与对比度覆盖**：
   - `390×844`（Light + Dark）实测：**真 Active Chat**（`BUG-561`）+ **HQ 全页签** + **设置弹窗 `[data-shortcut-modal='settings']`** 正文列宽 `>= 280px`（`BUG-571`）；
   - `1024×800` 触发分屏菜单不覆盖原页签（`BUG-556`）；
   - `300–338px` 窄右栏开 3+ 页签，校验活动页签仍在可视区（`BUG-569`）且 `SegmentedControl` 指示器对齐误差 `< 2px`（`BUG-560`）；
   - 将 WCAG AA 对比度抽检扩到 HQ、设置弹窗、悬停 HoverCard 与弹窗。
4. **最小键盘与焦点冒烟 + Vendor Hook 心跳**：
   - 仅用真实键盘操作（不手动 `.focus()`）：`Tab` 进入侧栏树 → `ArrowDown` / `Enter` 切会话（`BUG-570`）；空白会话点「新建会话」后直接 `page.keyboard.type('hi')` 验证输入落入编辑器（`BUG-572`）；
   - **Vendor 降级层 DOM 钩子心跳**：在 `cdp-probe.mjs` 顺手断言包内降级层依赖的上游只读挂点（`[data-dockkit-strip-tabs]`、`[data-row-key]`、`[data-shortcut-modal='settings']`、`_rowActions`）真实存在于运行中 DOM——日后人类下令升级 `vendor/dsh` pin 时，上游一改类名/属性立即亮红，彻底避免静默失效。

### 第 4 层：变更形态、UI 完成定义与神文件治理

1. **重写 `.agents/skills/company-ui-change-definition/SKILL.md`**：
   - 删去早已失效的 `client-copy` 门禁死链（位于 `checks/gates/` 下），升级为面向每笔 UI/UX 改动的 **6 轴完成定义**：① 多态矩阵（空态/加载/报错/旧数据/高密度）；② 视口与几何（Light+Dark、`390px`、窄右栏、flex 收缩）；③ 四维隔离（`standard`/次盘/子代理/归档）；④ 键盘/焦点/覆盖保护（Tab/方向键/还焦/草稿确认）；⑤ 架构缝合规（`registerCompanySlot`/`createScopedStore`/禁内联样式）；⑥ 平台边界（`vendor/dsh` 零改动 + 红区登记）。
2. **UI/UX 垂直切片软护栏**：
   - 当单次提交在 `src/client/` 改动超过 `15` 个文件或 `+800` 行时，在 `pre-push` 或盲审前输出体量告警并要求拆分为独立可验的垂直小切片（杜绝再现 `00b00427` +6,671 行、`679701f5` +3,323 行的认知过载）。
3. **Boy-Scout 拆薄两大神文件**：
   - 随下次业务改动顺手将 `company-hq.tsx`（1,312 行，35 bugs）的动作编排与会话生命周期抽离为纯逻辑控制器 `hq-actions.ts`，将 `styles.ts`（2,118 行，27 bugs）按域拆分（`tokens` / `shells` / `cards` / `hq` / `vendor-compat`）。
4. **顺手修齐一处台账失配**：把 `tests/repo/budget/test-census.spec.ts` 中过时的 `MAX_GATES = 75` 与 `checks/gates/gate-wiring.mjs` 的真实硬顶 `MAX_GATES = 72` 对齐。

---

## 3. 反事实回测：若四层防线当时已就位，能拦截 `BUG-544..574` 中的多少？

| 防线层 | 直接拦截到的卡 | 数量 | 占比 |
|---|---|---:|---:|
| **第 1 层（AST 架构缝 + CSS 不变量）** | `BUG-548, 549, 551, 552, 559(P0), 560, 561` | **7** | 22.6% |
| **第 2 层（22 槽位真管道 + 8 条黄金旅程）** | `BUG-544, 546, 547, 550, 553, 554, 555, 556, 557, 558, 562, 563, 564, 565, 566, 567, 568`（与第 1/3 层亦有双重保险） | **14**（净增） | 45.2% |
| **第 3 层（真浏览器压力盘/命中/窄屏/键盘）** | `BUG-545, 569, 570, 571, 572, 573`（并对 `550, 551, 552, 556, 559, 560, 561` 提供真实几何/视觉双重兜底） | **9**（含跨层） | 29.0% |
| **环境/运维侧保留项** | `BUG-574`（dev 盘嵌套在仓根 git worktree 下的并发写归属，已由 `tools/dev/workspace-git-root.mjs --check` 接管） | **1** | 3.2% |
| **合计合入前可拦截** | **`BUG-544..573`** | **30 / 31** | **96.8%** |

> 说明：第 1+2 层（纯 keyless，合计 **< 5 秒**）即可先挡住 **21 / 31（67.7%）**；第 3 层（CI 真浏览器，**≤ 60 秒**）再挡住其余 CSS 溢出/遮挡与 vendor 非结构信号 **9 / 31（29.0%）**，包括唯一 P0 `BUG-559` 与全部 `BUG-569..573`。全程 **0 新增结构 gate、0 新增 probe、0 改 `vendor/dsh/`**。

---

## 4. 分期落地建议与待用户拍板的 4 个取舍

### 推荐分期顺序

- **Phase A（投入最小、见效最快）**：① 落地第 1 层 R5 架构缝棘轮（收口 `slots.register`、`inputTriggers`、`resources.register`、顶层 `const Map`）+ `client-css.spec.ts` 内联样式/通用 flex 铁律；② 升级 `company-panel-contract-generator.spec.ts`（22 槽位 + 真实 `ResourceRegistry` + 真实子代理/归档/旧盘种子 + 读错防卡加载）并补 `tests/client/` 8 条 UI 旅程 spec；③ 重写 `company-ui-change-definition/SKILL.md` 并对齐 `MAX_GATES = 72`。
- **Phase B（给 CI 真浏览器装上「实战压测 + 鼠标 + 键盘」）**：升级 `ui-scene.entry.mjs` 压力夹具与 `cdp-probe.mjs`（`elementFromPoint` 遍历全页签/HQ 4 页签/工坊 `/` 菜单、`390px` Active Chat 与设置弹窗、窄右栏裁剪与指示器、键盘树与焦点冒烟、vendor DOM 钩子心跳）。
- **Phase C（随后续 UI 迭代顺手收敛）**：Boy-Scout 拆薄 `company-hq.tsx` 与 `styles.ts`、清零 `HOST_CJK_RATCHET` 中客户端可见错误、加 `pre-push` 大爆炸 UI 提交体量软提醒。

### 待拍板的 4 个具体取舍

1. **是否按「Phase A（AST 架构缝 + 22 槽位/8 旅程 Keyless + UI Skill 升级）→ Phase B（CI 真浏览器压力盘与交互扩展）」两步拆卡立项？**
2. **`ui-scene.entry.mjs --audit-layout` 升级压力夹具与全页签/设置弹窗/键盘走查后，单次 CI `run_mount` 预计从 ~35–45 秒增至 ~55–75 秒（仅改动 `company-pack`/`lanes`/`browser-visual` 时触发，`pre-push` 仍 0 浏览器），是否接受？**
3. **`slots.register`（现 28 处绕过）与 `createScopedStore`（现 7 个自管仓）的收口方式**：建议采取「**新代码 0 新增裸调用 + 存量按文件锁棘轮随改随迁**」，还是愿意单开一轮集中把 28 处全部迁进 `registerCompanySlot`？
4. **单笔 UI 变更体量上限**：建议在 `dev-loop.md` 与盲审清单把「`src/client/` 单提交超过 15 文件或 +800 行」设为**强制告警/建议拆切片阈值**，而非阻塞提交的硬门（避免打断紧急批量修复），是否认可？
