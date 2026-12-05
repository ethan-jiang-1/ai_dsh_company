---
topic: ui-ux-change-regression-prevention
intent: 全量拉通 Git 四轮 UI/UX 变更→缺陷爆发时间线，逐卡解剖 Wave 1–3 后仍逃逸的 BUG-544..574（31 张）与现行防线穿透实证
---

# Git 历史复盘与 Post-Wave-3 逃逸实证：`BUG-544..574` 为什么仍然漏出？

## 1. 宏观逃逸实证：为什么「多加 Gate + 补 BUG 单测」已经触顶失效

先看 `BUG-574` 归档后的实时盘面（2026-12-05 `node checks/audit/escape-rate-audit.mjs` 与 `tests/BUG-COVERAGE.generated.md` 实测）：

| 指标 | Pre-Wave-1 基线（至 `BUG-543`） | Post-Wave-3 实况（至 `BUG-574`） | 含义 |
|---|---:|---:|---|
| 30 天逃逸率 | `51.16 bugs/100 commits`（`509/995`） | **`52.89 bugs/100 commits`**（`540/1021`） | 不降反升 |
| 14 天逃逸率 | `51.58 bugs/100 commits`（`261/506`） | **`53.89 bugs/100 commits`**（`284/527`） | UI 改版后高频反弹 |
| 14 天 #9 Client UI 占比 | `51.0%` | **`54.9%`**（`156/284`；30 天 `187/540 = 34.6%`） | 半数以上逃逸集中于 Client UI/UX |
| 具名 `BUG-xxx` 守卫覆盖 | 历史老卡有缺口 | `461/563`（81.9%），其中 **`BUG-184..574` 为 100%** | 事后瘢痕单测已达 100%，对新逃逸零抑制 |
| 30 天复发热点模块（`>=3` bugs） | 多条跨波次链 | **146 条模块/主题记录（14 天 106 项，目标 `0`）** | 同一批神文件反复爆雷 |

14 天 / 30 天内 UI 相关复发热点最集中的文件（`escape-rate-audit.mjs` 实出）：
- `packages/company-pack/src/client/locales.ts`：**48** 张卡（1,253 LOC）
- `packages/company-pack/src/client/ux/company-hq.tsx`：**35** 张卡（1,312 LOC）
- `packages/company-pack/src/client/ui/styles.ts`：**27** 张卡（2,118 LOC）
- `packages/company-pack/src/client/index.ts`：**26** 张卡（673 LOC）
- `packages/company-pack/src/lib/presence/attention.ts`：**23** 张卡；`AttentionTab.tsx`：**22** 张卡；`attention-history.ts`：**18** 张卡；`company-session-pulse.ts`：**15** 张卡；`CultivationCompose.tsx`：**14** 张卡；`CultivationBoardSections.tsx`：**13** 张卡；`DeliverablesTab.tsx`：**12** 张卡。

同时，仓库的三道资产天花板已全部**满格饱和（0 剩余名额）**：
- `checks/gates/`：**72 / 72**（`checks/gates/gate-wiring.mjs` 定义 `MAX_GATES = 72`；另注 `tests/repo/budget/test-census.spec.ts` 中仍残存未同步的 `MAX_GATES = 75`）；
- `ASSETS` 冒烟车道（`tools/lib/core/asset-lanes.mjs`）：**20 / 20**（`MAX_SMOKES = 20`）；
- `PROBES` 活跃探针（`tools/lib/core/asset-lanes.mjs`）：**6 / 6**（`MAX_PROBES = 6`）。

> **核心事实**：自 `BUG-184` 起我们保持了 **100% 的事后具名回归守卫覆盖**，并把 gate 填满到 `72/72`，但每逢 UI/UX 大改动，逃逸率依然稳定在 `~53 bugs/100 commits`。再沿「每修一个 bug 加一条事后 `it('BUG-nnn ...')` + 加一个静态 gate」的路子走下去，边际收益接近于零。

---

## 2. Git 四轮 UI/UX 变更 → 缺陷爆发纵向时间线

逐笔核对 Git 提交历史与 `_backlog/_archive/fixed_bugs/`，近一月存在非常清晰的「**大爆炸 UI/UX 改动 → 立刻引爆 15～143 张缺陷卡**」因果链：

| 波次 | UI/UX 特性变更 | 日期与关键提交 | 变更体量 | 紧随爆发的缺陷浪潮（精确区间与数量） |
|---:|---|---|---|---|
| **1** | **双语 UI（P0/P1）+ 启动设置 + Wiki** | `2026-11-12`：约 20 笔 i18n 提交（`11a53a9a`..`ec8d65a1` + `6399a20a`）、`91d21852`（startup-settings）、`bb140dad`（wiki） | `91d21852`：**45 文件，`+3,105/-38`**；`ec8d65a1`：13 文件 `+119/-33` | `BUG-080..094`（11-12，**15 张**，含 8 个 UI/启动/i18n）；`BUG-095..183`（11-13..14，**89 张**，一致性/symlink/启动/培养）；后续 UI/待办/培养再爆 `BUG-283..350`（11-20..23，**68 张**，含 27 个 Client UI/i18n/状态错）。 |
| **2** | **DSH 原生 UX/UI 升级（S1–S4）** | `2026-11-26`：单笔巨型提交 `00b00427` | **90 文件，`+6,671/-1,635`** | `BUG-384..407`（11-27，**24 张，含 3 个 P0**，分 3 轮扫出）：R1 `384..391`（HQ 循环、`390px` 折行、审批去重、签核、i18n）；R2 `392..398`（含 P0 `392/393`：IME、工坊生命周期、跨会话重置、快捷键焦点）；R3 `399..405`（Light 对比度、border-box、`:focus-visible`、z-index、guide `replaceTab`）+ `406..407`（pre-push 性能）。 |
| **3** | **旗舰 UX/UI 重塑 + 原型追平（W1–W4 + P1–P2）** | `2026-11-28`：单日 6 笔提交（`9992eabf` W1、`4171c443` W2、`a0c22a5e` W3、`3b05afa3` W4、`e724238d` P1、`b3686aac` P2） | 单日 **156 次文件触碰，`+6,475/-1,832`** | `BUG-408..424`（11-28，**17 张**）：Sweep 1 `408..411`（培养只读、HQ 脉冲、布局）；R4 审计 `412..424`（HoverCard 对比度/视口钳制 `412`、Modal 几何 `413`、窄屏/EN `414`、归档/工作区 `415/416`、userText/TurnTail/DAG `417/418`、StrategyPanel/Signoff `419`、解析器/探针 `420..424`）。12-01 实机 `--drive` 再爆 `BUG-425..431`（7 张）。 |
| **4** | **Hero 品牌定制 + 管理者友好会话体验** | `2026-12-03` `a0291a23`；`2026-12-04` 单笔巨型提交 `679701f5` | `a0291a23`：15 文件 `+298/-27`；`679701f5`：**42 文件，`+3,323/-520`** | **48 小时内连爆 143 张（`BUG-432..574`，含 4 个 P0）**：<br>• 防线重构前（12-04..05，**112 张，3 P0**）：W4 `432..447`（16 张，1 P0）、W5 `448..472`（25 张，多工作区/`standard`/子代理隔离）、W6 `473..522`（50 张，热切 `t` `483`、`keepMounted` `489/517`、工坊高度 `487`、outline-tag 特异性 `488` 等）、W7 `523..543`（21 张，2 P0 + 4 条 E2E 车道静默失效）。<br>• **Defense Wave 1–3 落地之后（12-05，仍立刻露出 31 张，含 1 P0）**：Batch 1 `BUG-544..565`（22 张，含 P0 `559` hub-bar 塌陷）；Batch 2 `BUG-566..567`（2 张 HQ 零工作区/覆盖未发送草稿）；Batch 3 `BUG-568..574`（7 张：旧盘 meta、窄屏页签裁剪、侧栏键盘、390px 设置弹窗、新建会话失焦、归档撤销丢置顶、并发回合 diff）。 |

> **关键观察**：Wave 1–3 刚在 12-05 上午合并（`8b734f0d`..`4573b1b9`），结果紧接着两轮探索式走查又挖出 **31 张 P0/P1 UI/UX 缺陷（`BUG-544..574`）**。这 31 张卡是最干净的「自然实验」——**直接标出了现有最高水平防线之后仍然存在的真实盲区。**

---

## 3. Post-Wave-3 自然实验：`BUG-544..574`（31 张）来源与 MECE 穿透聚类

### 3.1 缺陷来源构成（31 张 = 1 P0 + 30 P1）

- **纯我方代码缺陷（19 张）**：`BUG-544, 546, 547, 549, 551, 552, 553, 555, 557, 558, 559(P0), 561, 562, 563, 564, 565, 566, 567, 568`（占 **61.3%**）。
- **我方代码撞上/漏接 `vendor/dsh` 细微运行时契约（6 张）**：`BUG-545`（`DefaultConversationViews` 空会话返回 `null` + `MenuView` 向上锚定）、`BUG-548`（`ResourceRegistry.consume` 钉住错误帧缓存导致 `t` 冻结）、`BUG-550`（`Menu.tsx` `refocusAfterSelection` 微任务抢回焦点）、`BUG-554`（空会话不渲染 `CommandNodeView` 且我方忽略 `'command/executed'`）、`BUG-556`（`SidebarRightController.place` 在窄屏/2-pane 静默降级 `preferNewPane`）、`BUG-560`（`SegmentedControl` `inline-grid` 指示器按自身 `clientWidth` 算偏移）。
- **上游 `vendor/dsh` 非结构信号/环境边界缺口（6 张，严守 `policy §P0` 通过只读降级层缓解）**：`BUG-569`（右栏收窄不重滚活动 chip）、`BUG-570`（侧栏树/搜索无 `tabindex` 与键盘导航）、`BUG-571`（设置弹窗 `390px` 下双栏不折叠正文仅 154px）、`BUG-572`（空白会话点「新建会话」id 不变导致 composer 失焦）、`BUG-573`（归档当前会话清空选区且撤销丢置顶）、`BUG-574`（dev 公司盘嵌套父仓库导致 `workspace-changes` 串算并发写）。

### 3.2 六类 MECE 防线穿透矩阵（合计 = 31，无重无漏）

| 穿透聚类 | 数量 | 精确卡号 | 共同根因与 Wave 1–3 为何全绿放行 |
|---|---:|---|---|
| **C1. 真浏览器几何、窄屏/动态容器压力、真实密度与对比度** | **5** | `BUG-545, 551, 559(P0), 560, 561` | `happy-dom` 无布局引擎与点击命中（`elementFromPoint`）；`client-css.spec.ts` 只查历史正则且漏扫 `.tsx` 内联 `style`（`551`）；`ui-scene --isolated --audit-layout` 跑在 **0 成品的空隔离盘**上导致 `.wk-hub-body` 不溢出（`559` 永不塌陷），且未测 `390px` 真对话流（`561`）、`300px` 窄右栏/`220px` 浮窗（`560`）、空白工坊 `/` 菜单（`545`）及双标签冲突横幅（`551`）。 |
| **C2. 跨面板动作接线、参数/负载透传与有状态表单/焦点流** | **5** | `BUG-544, 550, 553, 562, 564` | `company-panel-contract-generator.spec.ts` 只把 5 个面板**孤立挂载做只读渲染**，从未端到端走查：① 跨面板回调参数传透（`RoleProfileTab` → `client/index.ts` 丢 `cultivationRole`，TS 因逆变形参放行，`544`）；② 菜单插槽插字后 `document.activeElement` 交还（`550`）；③ 子组件是否漏接父级拿到的 `recordsProblem`（R1 只查容器未查子组件，且 `"Reading adopted methods…"` 是合法英文逃过 `assertEnglishUiClean`，`553`）；④ 客户端表单→Host `--context` 提交闭环（`562`）；⑤ 保存失败后点「重置」的局部 `useState` 对账（`564`）。 |
| **C3. 空态/零态冷启动、边界条件与破坏性覆盖防呆** | **5** | `BUG-554, 556, 565, 566, 567` | 所有浏览器与单测均预置 `workspace.json` + 非空会话（`SLASH_COMMAND_CHECKLIST_STEPS` 首步即点击 `REQ-001`），从未演练：① **0 工作区 / 0 会话**点击 HQ 角色档案/开会/场景（`565, 566`）；② **空白会话**提交斜杠命令（`554`）；③ 窄屏 `1024x800` 或 2-pane 满窗下触发分屏（`556`）；④ **有未发送草稿**时点试用场景是否先确认（`567`）。R4 只抓语法级 `catch {}`，不抓漏传 `onError` 或前置 `selectPanel(null)`。 |
| **C4. 会话谱系、跨工作区、`standard` 与事件流隔离矩阵缝隙** | **6** | `BUG-547, 549, 555, 557, 558, 563` | Wave 1–3 隔离守卫有四处具体盲角：① `registerCompanySlot` 与 `world-matrix` 只查 React UI 槽，漏掉 `inputTriggers`（`549`）与 HQ 无状态跳转闭包（`547`）；② `world-matrix` 子代理种子手写 `preset: 'vp-eng'` 且 `agentTeam.members: []`，偏离真实 `spawn_teammate` 继承 `'ceo'`（`555`）与 `preset: 'subagent'`（`558`）；③ `world-matrix` 的 `archA` 无子代理、且未往 `AttentionRegistry` 推送跨盘活体条目（`563`）；④ `dsh-contract-fixtures` 只测了定时挂起问询，漏测未回 `tool/result` 即被 `turn/end` 中断的问询（`557`）。 |
| **C5. 绕开真实数据管道、资源缓存、旧盘语料与 R2 祖父豁免** | **4** | `BUG-546, 548, 552, 568` | `company-panel-contract-generator.spec.ts` `buildOwnerProps()` **手写 mock `useResource`**，绕过 `registerCompanyResources` 的日期前缀 slug 匹配（`546`）和 `ResourceRegistry.consume` 的错误帧缓存（`548`）；`R2` 的 `HOST_CJK_RATCHET` 祖父豁免了 4 个台账/成品文件且 `--lang en` 不测 `/deliverables audit` 错误分支（`552`）；全部测试只构造英文键 `meta.md`，从未扫描 `company-workspace/` 真实存量中文键 `meta.md`（62/62 全红，`568`）。 |
| **C6. 上游 `vendor/dsh` 非结构信号与宿主环境嵌套** | **6** | `BUG-569, 570, 571, 572, 573, 574` | Wave 1–3 将 vendor 壳层视为可信黑盒：从未实测右栏缩窄重滚（`569`）、纯键盘 Tab/方向键走树（`570`）、`390px` 设置弹窗（`571`）、空会话点「新建会话」后直接键盘敲字（`572`）、置顶→归档→撤销全链路（`573`），也未测嵌套父仓库下的并发回合文件卡（`574`）。 |

---

## 4. 现行七道防线逐项源码级盲区清单

1. **Wave 3B 架构缝「建成但几乎没人用」**（`checks/lib/company-static-audit.mjs` R5 未强制）：
   - **`registerCompanySlot`（`src/client/wiring/company-slot-register.ts`）**：全仓仅 **1 / 29** 处接入（`CommandScopeHint.tsx:91`），其余 **28 处**仍裸调 `scoped.slots.register(...)`（`client/index.ts` ×6、`company-tab-registration.ts` ×5、`register-s1-ux.ts` ×9、`register-s3-ux.ts` ×3、`register-s4-ux.ts` ×1、`company-resources.tsx` ×4、`company-user-text.tsx` ×2、`session-chrome.tsx` ×2）；且 `inputTriggers` 与 `resources.register` 无对应防漏包装缝。
   - **`createScopedStore`（`src/client/data/scoped-store.ts`）**：全仓仅 **2 / 9** 处接入（`company-identity.ts`、`startup-store.ts`），其余至少 **7 个**客户端仓仍自管 `Map`/`Set`/`localStorage`；甚至 `workshop-sessions.ts:33` 存在顶层 `const hiddenWorkshopOwners = new Map(...)` 可变单例，因 R5 `no-client-module-singleton` 只抓 `let`/`var` 与 `create*Store()` 调用而直接逃逸。
2. **`tests/client/company-panel-contract-generator.spec.ts`（1,126 行）**：
   - `discoverCompanyPanels()`（第 109–120 行）只扫描 `'sidebar.right.pane.tab'` 与 `'main'` **2 个槽位名（5 个面板）**，客户端实际注册的 **22 个槽位名中跳过 17 个**（包括 3 张工具卡 `tool.call.toolview`、审批 composer、turnTail、commandview、悬停脉冲卡 `sidebar.session.row.hover`、右栏上下文菜单、toast 等）。
   - `buildOwnerProps()`（第 309–344 行）手写 mock `useResource`，直接把 `company-resources.tsx` 和 `ResourceRegistry.consume` 屏蔽在门外；`world-matrix`（第 1000–1044 行）只查 3 个 chrome 槽位且子代理/归档种子失真。
3. **`probes/browser-visual/cdp-probe.mjs`（1,361 行）与 `checks/lanes/ui-scene.entry.mjs`（566 行）**：
   - 隔离盘只有 1 条干净 `REQ-001` 会话、0 成品、0 账本、0 子代理、0 归档、预置 `workspace.json`。
   - 从不点 HQ 次级页签（台账/策略/培养工坊）、从不点归档室/作战室其他子页签、从不开设置弹窗/右键菜单/悬停 HoverCard/确认 Modal/交付前检查 Dock；从不测 `390x844` 下的对话流；用 `measureNarrowCards` / `measureCompanyCss` 向 `document.body` **注入手写 HTML 字符串** 冒充真卡片；全部点击走 `.click()` 而非鼠标坐标 `elementFromPoint`，从不走纯键盘 Tab/方向键。
4. **`tests/client/ui/client-css.spec.ts`（621 行）**：
   - 仅靠 `([^{}]+)\{([^{}]*)\}` 扁平正则扫 `styles.ts`，对 `.tsx` 内联 `style={{...}}`（`BUG-551`）盲视；原语裸类特异性守卫只扫描 `<Tag>`/`<Modal>`/`<HoverCard>` 3 个标签；无全局 `z-index` 预算与通用 flex 收缩/长串折行不变量检查。
5. **`checks/lib/company-static-audit.mjs`（1,392 行）**：
   - R1 仅查容器层是否读取边界字段，不查子组件渲染态（`BUG-553`）；R2 `HOST_CJK_RATCHET` 在 4 个成品/台账文件保留高配额（`deliverables-command.ts:13`、`catalog.ts:28`、`presented-domain.ts:22`、`presented-ledger.ts:31`）；R4 不识别省略可选 `onError` 回调（`BUG-565`）；R5 `no-slot-inject-static-t` 漏查 `resources.register`（`BUG-548`），`no-fake-cordis-ctx` 只扫 `tests/host/index/`。
6. **过程与 Skill 脱节**：
   - `.agents/skills/company-ui-change-definition/SKILL.md`（32 行）仍只是一份双语文案清单，还链向不存在的 `client-copy` 门禁（位于 `checks/gates/` 下），对响应式几何、隔离、焦点/键盘、表单/空态防呆、架构缝接入只字未提。
   - `docs/guides/dev-loop.md` §2 的「UI/UX 垂直小切片纪律」缺乏机制提醒或体量护栏，导致单笔 `+3,323～+6,671` 行大爆炸提交反复出现。
