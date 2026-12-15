# Agent Note: vendor 客户端的非结构信号由包内只读适配层补齐，退役条件随 Note 登记

Status: implemented

> Owns: `docs/contracts/client-ui.md#3-安全红线平台红区外挂登记与设计语言守卫`
> Pin: `cordis-health`
> Supersedes: 无

## 问题

2026-12-05 的探索轮挖出 6 张 P1 缺陷卡，运行面都在 `vendor/dsh`（`BUG-569`…`BUG-574`）。共同形状不是「某一行写错」，而是 vendor 组件只在**结构变化**时更新状态，几何变化、键盘入口、焦点归还、撤销恢复与写入归属这些**非结构信号**没人接：

1. 右栏页签条只在新活动页签/页签数组变化时滚入视野；容器收窄后活动 chip 被裁出可视区、关闭 X 不可点（`BUG-569`，dockkit）。
2. 侧栏树/搜索结果行有 `role=treeitem` 却没有 `tabindex` 与按键处理，纯键盘不可达（`BUG-570`，ui-workspace）。
3. 设置弹窗两栏在所有视口保持 188px 导航，390px 下正文列只剩 154px（`BUG-571`，ui-settings-general）。
4. 「新会话」复用已有空白会话时 `sessionId` 不变 ⇒ composer 焦点 effect 不重跑，焦点留在按钮（`BUG-572`，ui-sidebar）。
5. 归档当前会话清空选中；撤销只恢复实体；Host 在同一笔写里丢掉 pin（`BUG-573`，ui-workspace）。
6. 回合文件卡按 git work-tree 取差集；dev 公司盘嵌在仓根下 ⇒ 父仓库与并发会话的写入被算进本回合（`BUG-574`，workspace-changes）。

`vendor/dsh/` 是钉 SHA 的只读子模块（`policy §P0`）：这 6 张卡都不能改 vendor、也不能升 pin（只由人类显性指令触发）。

## 决定

在包内做**只读降级层**：只消费 vendor 已公开的字面属性与服务，补上它没接的非结构信号；接缝在 `docs/contracts/client-ui.md` §3 登记、退役条件住本 Note 的「后果」节，vendor 保持字节不变。

1. **几何**：`wiring/dock-tab-strip-in-view.ts` 用 `ResizeObserver` 观察 `[data-dockkit-strip-tabs]`，活动 chip 越界时按 vendor 同一套 24px 渐隐带写 `scrollLeft`；不接管点击/激活。
2. **键盘**：`wiring/sidebar-tree-keyboard.ts` 只接管「带 `data-row-key` 的行或 `_searchResultRow`」的 `role=tree` 容器：roving tabindex（整树一个 Tab 位）+ `↑↓/Home/End/←→/Enter`；搜索框（`workspace` 字典的 `search.placeholder`）按 ↓ 进入结果；行获得焦点时显形行内动作（`styles.ts` 的 `:focus-within [class*='_rowActions']`）。JsonTree/子代理谱系树不接管。
3. **焦点**：`wiring/new-session-focus-return.ts` 从 `sidebar` 字典取「新建会话」无障碍名，点击后仅在「会话 id 未变 + 焦点仍在触发按钮」时经公开 `conversation.input.for(...).focus()` 交还 composer。
4. **撤销**：`wiring/session-archive-fallback.ts` 订阅 `sessions.list`/`workspaces.list` 公开快照：归档当前会话 ⇒ 选中同工作区下一条（没有候选就保持原状，**不替用户新建会话**）；撤销后主区仍空、或仍停在本兜底自己选中的那条 ⇒ 重新选中；归档前是置顶 ⇒ 重新 `pinSession`。恢复窗口 5 分钟（撤销 toast 的生命期），窗口外清掉记忆。
5. **归属（环境侧）**：dev 的 `company-workspace/` 收成自己的 git root，并在盘内忽略 `.dsh-company/`；回合快照因此只看空壳，摘要由 recorder 的逐写捕获供给。`tools/dev/workspace-git-root.ts` 幂等执行（`--check` 可判定），`pnpm bundle:init` 接线；产品安装不走本脚本。

`BUG-568`（旧盘 meta 归一）是同批的另一条决定，住 [legacy-meta-key-normalization](./2026-12-05-legacy-meta-key-normalization.md)，不进本层。

## 备选方案

1. **改 `vendor/dsh` 或提议升 pin**：被否。`policy §P0` 绝对铁律；vendor 调整只由人类显性指令经 `sync-dsh.mjs` 触发。
2. **把 vendor 行整行禁用（`cordis.patch.yml disabled`）**：被否。`workspace-changes` 被 `ui-deliverables` host 半硬依赖，禁用会连带丢掉成品卡与 `/api/changes.*`；页签条与树没有可禁用的独立行。
3. **在包里重造页签条/树/设置弹窗**：被否。等于把 vendor 的布局、拖拽、motion 与无障碍全树重写一遍，成本与漂移风险远大于 5 个窄响应器；也违反「不自造轮子」。
4. **monkey-patch vendor 服务实例（如 `uiWorkspace.startSession`）**：被否。实例方法被多处在创建期捕获，改写对后来者不可见且随 HMR 失效；只读快照 + DOM 事件是公开面。
5. **6 张卡全部按「上游提案 + 待修」离场**：被否。用户 2026-12-05 指令要求全部解决；卡片本身把「包内降级」列为可选修法，且每张卡的已修判定都是用户可观察行为。
6. **继续逐症状打补丁（每个 bug 一处、不登记）**：被否。6 张卡虽机制各异，但都落在「补 vendor 的非结构响应」这一层；集中成一层才能一次说清边界与退役条件。
7. **保持整层无单一门禁、只靠各降级的形状 spec**：被否。2026-12-15 复盘的 dim1 黄项指明，4 个 wiring 模块与 CSS 还依赖未统一登记的 upstream token；pin 变更时只能等运行时形状测试才发现。改为 `UPSTREAM_CLIENT_SEAMS` + `cordis-health` 逐 token 对照 pinned vendor 验证（`node_modules` 外只读，不触碰 vendor 字节）。

## 后果

- **买到**：6 张 P1 的已修判定在包内达成（真浏览器量测见下）；vendor 零改动可继续随上游同步；每条降级有独立 keyless 守卫（含红配方）与退役条件。
- **付出**：包内多一层对 vendor DOM/快照的只读适配，需随 vendor 升级复核接缝（完整清单 = `UPSTREAM_CLIENT_SEAMS`，文件锚到精确上游文件）；任一改名/删除由 `cordis-health` 在 `pnpm verify` 阶段报红并点名，形状测试继续负责真实几何。
- **显式未覆盖缺口**：
  - `BUG-573` 没有候选会话时保持空态（不新建空白会话）；多置顶并发时 pin 恢复只保证「置顶标记 + 排到置顶段前部」，不保证原有置顶内部次序；5 分钟窗口外不恢复。
  - `BUG-574` 的降级把回合文件卡改成「只列本会话自己的工具写入」：`bash` 写入与委派子代理写入不再出现在该卡；产品安装在用户自有目录、不嵌父仓时本就不具备该放大因子，嵌父仓的第三方布局仍属上游客器限制。
  - `BUG-570` 不提供 typeahead 与 `aria-activedescendant`，屏幕阅读器逐行公告仍取决于上游。
  - `BUG-571` 的 390px 几何只有真浏览器量测能证明，keyless 侧只有形状守卫；外观三选一仍是 vendor 的纵向选项行（正文加宽后可读可点，但未改成三列并排——那需要改 vendor 组件本身）。
- **退役条件（上游逐项补齐即摘除本层对应模块）**：① dockkit 页签条随容器尺寸把活动 chip 滚入视野；② ui-workspace 树行/搜索结果自带 roving tabindex 与方向键语义、行内动作进 Tab 序；③ ui-settings 在窄视口改单列且正文列 ≥280px（**已于 DSH 0.2.2 达成并退役**，`BUG-586` 摘除旧版 480px flexbox 覆写）；④ 新会话复用空白会话后把焦点还给 composer；⑤ 归档当前会话后自动选同工作区下一条、撤销恢复选中与 pin；⑥ vendor turn diff 只收本会话本轮的工具写入（环境侧 dev 盘 git root 随此一并退役）。
- 上游提案（逐条 vendor 文件与建议修法）留在各卡 `## 修复方案与范围` 内，随卡归档保留。

## 验证

- 接缝清单：`UPSTREAM_CLIENT_SEAMS` 由 [dom-anchors.ts](../../../packages/company-pack/src/client/contract/dom-anchors.ts) 单一拥有；[cordis-health.test.ts](../../../tests/checks/cordis-health.test.ts) 用 fixture 删除一个 token / 一个文件锚 / 注入未登记上游 data token → 红，恢复 → 绿；[dom-anchors.spec.ts](../../../tests/client/contract/dom-anchors.spec.ts) 守卫所有 anchor / locale key / class suffix / slot id 都被 seam 清单覆盖（空项/重复 id 红）。该门禁钉接缝清单；六条行为仍由各自的 keyless spec 钉住。
- 几何：[dock-tab-strip-in-view.spec.ts](../../../tests/client/wiring/dock-tab-strip-in-view.spec.ts)（越界/可见/安装后新增滚动壳；红 = 撤掉越界分支）；真浏览器 = `panel-17-repro-narrow-tab.mjs` 在 648→338px 收窄后 `ACTIVE VISIBLE INSIDE STRIP: true`。
- 键盘：[sidebar-tree-keyboard.spec.ts](../../../tests/client/wiring/sidebar-tree-keyboard.spec.ts)（roving tabindex、方向键/Enter、搜索 ↓ 入口、非公司树不接管、行内动作 CSS 形状；红 = roving 恒 -1）；真浏览器 = 树行 `tabindex` 0/-1、↑↓ 换行、Enter 换会话。
- 焦点：[new-session-focus-return.spec.ts](../../../tests/client/wiring/new-session-focus-return.spec.ts)（判据矩阵 + 点击还焦；红 = 判据恒 false）；真浏览器 = 空白会话点「新建会话」后 `activeElement` 为 composer、键入落入编辑器。
- 撤销：[session-archive-fallback.spec.ts](../../../tests/client/wiring/session-archive-fallback.spec.ts)（落点绕回、用户另选不抢、撤销恢复选中+pin、窗口外不恢复；红 = 去掉落点分支）；真浏览器 = 归档当前会话后主区落到同工作区下一条、撤销后重新选中且菜单回到「取消置顶」。
- 归属：[workspace-git-root.spec.ts](../../../tests/tools/workspace-git-root.spec.ts)（建仓/忽略/幂等/仓外不建；红 = `needsInit` 恒 false）+ 收口车道 `node tools/dev/workspace-git-root.ts --check`。
- 设置弹窗：[settings-narrow-layout.spec.ts](../../../tests/client/ui/settings-narrow-layout.spec.ts) 是 CSS 形状守卫（红 = 删掉 480px 块）；真实几何 = 390px 视口下设置正文列宽 ≥280px。
