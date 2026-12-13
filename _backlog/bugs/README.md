# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN>-<slug>.md`，新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 669；已分配 BUG-001..668。本目录、[已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) `watermark.maxPrunedBugId` 一起算，取最大号加一（单调不复用已剪枝旧号）；编号在本文件维护。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
（2026-12-10 本轮唯一一张：BUG-668 已修归档——作战室「推门直聊」页签空白，根因 = `extension` 接管 `subagentchat` kind 时 body 也按接管者 id 派发；修法撤销接管、标题改走 title 座位，提交 `cd630dee`，卡见[已修缺陷](../_archive/fixed_bugs/BUG-668-subagent-chat-blank-body-after-title-takeover.md)。）


（历史）— 2026-12-08/09 批 24 张全部已修并归档（`BUG-637` 见 `34dd2a74`、`BUG-638` 见 `49ecfa7c`、`BUG-639` 见 `ab4b54d5`、`BUG-640` 见 `279e1f72`、`BUG-641` 见 `317e9536`、`BUG-642` 见 `3125f0ad`、`BUG-643` 见 `09a5d3cf`、`BUG-644` 见 `19deb16f`、`BUG-645` 见 `8881a0d7`、`BUG-646` 见 `dd47c862`、`BUG-647` 见 `7cf97bb3`、`BUG-648` 见 `8abe25f2`、`BUG-649` 见 `6900600d`、`BUG-650` 见 `bb0a252a`、`BUG-651` 见 `6374f25d`、`BUG-652` 见 `dbf788a8`、`BUG-653` 见 `460d0503`；上一批 7 张见下）：`BUG-630/631/632/633/635`（commit `d76e6c2f`）、`BUG-634`（`b8539a53`）、`BUG-636`（`850e99e4`）。


## 口径与计数 · 2026-12-09 第三轮收口

**本批实际产出**：`BUG-630..666` 共 **37 张**，全部已修并归档。

| 严重级 | 张数 | 说明 |
|---|---|---|
| P0 | 2 | 车道导入期崩（`rrule` interop）、对比度守卫恒零命中（`__name`） |
| P1 | 6 | 会话菜单断言恒红、种子子代理历史读不到、截图档假红、子代理页签裸 id、指南入口越权、onboarding 遮罩吃点击 |
| P2 | 29 | 文案/路径泄漏 12 处、覆盖与门禁 4 处、种盘与探针 6 处、CSS/死代码 4 处、其它 3 处 |

**P0/P1 未达「≥20」的原因（如实）**：

1. **可测面见底**——命令回执族、状态机边界、归档搬运、幂等/并发、页签/分屏/浮窗归属、面板零态、门禁链，逐项实测为零缺陷；已验清单见 [探索底座 Note](../../notes/implemented/testing/2026-12-09-exploration-chain-anchoring.md)「已验清单」。
2. **模型侧不可测**——长会话、失败重试、子代理运行时需要凭据；`smoke:all` 的 10 条 SKIP 即这批面。
3. **上游两处不归本包**——会话行无 tooltip、页签拖出得 `0×0` 浮窗；公司页签与上游页签行为一致（有对照实验），按 `policy §P0` 只记录。

**口径决定（用户 2026-12-09 确认）**：按「**本批闭环**」收口——判据 = 37 张全部已修归档 + `typecheck`/`lint`/`dup`/`test`/`verify`/`coverage:ratchet` 全绿，不再追「≥20 个 P0/P1」。此前的 P0/P1 缺口（8 个）与三条原因一并留档，供下一批（有凭据或换面时）接手。

## 探索结论 · 2026-12-09 第二轮（无可再报的 P0/P1）

本批 24 张全部修毕归档后，又用四轮（第 27–30 轮）把可及面重新犁了一遍，**没有新的 P0/P1**。为免后来者重复劳动，把「已核实健康」的面记在这里：

- **产品面**：会话列表/指南/作战室/档案室/卷宗/HQ 四空间；5 档视口（1440·1024×800·1024×500·960·390×844）与亮/暗；zh/en 双语言；超长标题/超长交付物名/超长记录正文（21k 字符、63KB 落盘完整）；会话置顶/归档/撤销；培养状态机（correct/adopt/reject/verify/revoke/archive/purge 及其互斥与回执）；跨窗语义（重命名实时同步、焦点唤醒 + 30s 轮询、并发 adopt 单赢家）；三档分屏与页签菜单（按 kind 分流）；键盘焦点（进 HQ 焦点留在触发按钮，无陷阱）；只读盘四种破坏下的回执；治理导出随审计刷新；`/req check`（含 `numbering: identity`）与 `/prd check` 的通过态。
- **工具链**：七站点写入失败文案统一（见 [失败文案 Note](../../notes/implemented/bug-fix/2026-12-09-write-failure-messages-are-path-free.md)）；探针/车道/种子/CI 五档组合（含 `--seeded --audit-layout --lang en`）；EN 清洁度 10 视图。
- **打不到**（不是"没缺陷"，是**无法观测**）：真模型侧——长会话、失败重试、子代理运行时行为；需要凭据的实例。若将来拿到凭据，从这些面重开探索。
- **上游两处**（不归本包改，证据在 [判据锚定 Note](../../notes/implemented/testing/2026-12-09-exploration-chain-anchoring.md)）：会话行标题截断后无 `title`/`aria-label`；任意页签拖出停靠区得到 `0×0` 浮窗且从 dock 消失。

## 修复交接 · 2026-12-08 TS 对齐后探索工具链与 CSS 迁移缺陷批（7 张，已结）

**授权与流转**：用户 2026-12-08 先令「只报不修」，随后改为「先修后报」（因 `BUG-630/631` 挡住整条真浏览器观测链，
不修则后续探索全盲）。本批 7 张**全部落修并归档**，证据提交 `d76e6c2f` / `b8539a53` / `850e99e4`。

| 组 | 卡 | 共同根因（证据） | 落修（唯一事实源） | 提交 |
|---|---|---|---|---|
| A 加载/序列化语义 | [630](../_archive/fixed_bugs/BUG-630-ui-scene-lane-dies-on-vendor-cjs-require-under-tsx.md) / [631](../_archive/fixed_bugs/BUG-631-contrast-audit-script-carries-transpiler-name-helper.md) | `.mjs→.ts` 后加载器换成 tsx：① `createRequire` 载入的 vendor 构建产物被 tsconfig `paths` 换成 vendor TS 源并按 CJS 编译（`rrule` default 互操作崩）；② `fn.toString()` 序列化进页面的脚本带上 esbuild `keepNames` 的 `__name` helper（页面 ReferenceError ⇒ 对比度零检查） | ① `seed-session` 改惰性动态 ESM `import()`；② `browser-audit` 去掉具名内层函数（内联算式）+ 构建期 `assertNoTranspilerHelpers` fail-loud + spec 反例守卫 | `d76e6c2f` |
| B 0.2.2 扩展面 | [633](../_archive/fixed_bugs/BUG-633-session-menu-session-id-leak-and-unsatisfiable-layer0-assertion.md) | `session-id` 迁进 additive-only `ctx.contextMenus`（无 priority/shadow，重复 id 即 throw），本包层不可再抑制 ⇒ 旧「零泄漏」断言恒红 | 断言降为遥测 + 换成可满足的 fail-closed 正向断言（菜单必须带 Pin/Rename/Archive） | `d76e6c2f` |
| C 夹具保真 | [635](../_archive/fixed_bugs/BUG-635-seeded-subagent-headers-miss-origin-so-history-never-loads.md) | 种子子代理缺 `origin: 'subagent'`（→ `subagent/unauthorized`）与 `subagent/descriptor` v3（→ `descriptor is corrupt`）；普通 fork 不能写 origin | `makeSessionHeader` 显式 `origin` 参数 + `withSubagentDescriptor`；one-shot 目录条目保持 v1（v3 需 `name`） | `d76e6c2f` |
| D 迁移残留 | [632](../_archive/fixed_bugs/BUG-632-css-double-escape-leaks-literal-25b8-text.md) | `styles.ts`（JS 模板串）→ `.module.css` 时转义未降档，页面露出字面 `\25B8` | `content: '\25B8'` + 「真实 .css 不许出现 JS 双反斜杠转义」守卫 | `d76e6c2f` |
| E 探针前置 | [634](../_archive/fixed_bugs/BUG-634-evidence-shots-skips-demo-seeding-and-fails-on-empty-shell.md) | 截图档在窄屏块之后回到 1440 时左栏仍是收起态（`[data-row-key]`=0）⇒ `active-chat` + 三条 `vendor-dom-hook` 假红 | Phase B 前置卫生：关弹层/清草稿/UI 自愈展开侧栏（reload 仅兜底，reload 的重连浮层会压住页签命中测试） | `b8539a53` |
| F 标题回退 | [636](../_archive/fixed_bugs/BUG-636-subagent-chat-tab-falls-back-to-raw-session-id.md) | 上游 `subagentchat` 标题 `?? childSessionId`，冷启时页签标题永久裸 id | 用上游 `sidebarRightTabs` 的 `extension` 覆盖 `builtin` 同 kind，四级回退 + 中性词 | `850e99e4` |

**本批核验**：`pnpm typecheck` / `lint` / `dup` / `test`（342 文件 3559 用例）/ `verify`（72/72）全绿；真浏览器
`ui-scene --isolated --seeded`、`--seeded --lang en`、`--audit-layout --slash-check`、`--evidence-shots`、`client-load` 全绿；
`vendor/dsh` 零字节改动。新增具名守卫 4 份（seed-session 加载/夹具、cdp-probe 会话菜单与 Phase B 前置、subagentchat 标题）。

（历史已修批次：`BUG-610..629`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批 20 张 / 3 P0 + 17 P1，commits `35239a81` / `34644c26` / `604409a4` / `2a48e001` / `6cf19a2b` / `30c571c6`，2026-12-07）、`BUG-597..609`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷批 13 张 / 1 P0 + 12 P1，commit `01319ad8`，2026-12-07）、`BUG-581..596`（DSH 0.2.2 升级后 UI/UX 探索缺陷批 16 张全 P1，commit `b0114c90`，2026-12-07）、`BUG-576..580`（DSH 0.2.2 迁移后全量测试资产与打包对账缺陷批，commit `a425fe02`，2026-12-07）、`BUG-575`（`pnpm window --detach` 独立常驻观察窗，commit `21b71132`，2026-12-06）、`BUG-574..568`（vendor 客户端缺口批，2026-12-05）、`BUG-567`、`BUG-566`、`BUG-544..565`、`BUG-523..543`、`BUG-473..522`、`BUG-448..472`、`BUG-432..447` 已修毕归档至 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md)。）

## 修复交接 · 2026-12-07 DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批（已结）

**授权**：用户 2026-12-07 指令「第三轮借助刚升级的探索工具与 `plugin-migration-0.2.1-to-0.2.2` / `re-03` 手法排查 UI/UX P0/P1 bug（至少 10 个），及时显性化报 bug 并自主酝酿计划全部修复归档」= 显式授权本批 20 张（3 P0 + 17 P1）按根因聚类 TDD 落地；严守 `vendor/dsh/` 零字节改动铁律。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-610 / BUG-611 / BUG-612 / BUG-613 / BUG-614 / BUG-615 | DSH 0.2.2 壳层、右栏 `.tabBody`、标题与原语 DOM/CSS 契约演进未全量适配：`ui-brand-official` 未禁用且同 `priority:0`；`.tabBody{overflow:hidden}` 截死 3 面板滚动；`DocumentTitle` `useEffect` 覆写标题；工坊 `justify-content:flex-end` 截断顶部；`styles.ts` `:focus-within` 无模态门槛与 `.rowResting` 冲突；`Modal`/`Input`/`Button` 与窄桌面布局失配 | 禁用 `ui-brand-official` 并置 `priority:-1`；`.wk-resource-pane`/`.wk-guide-hub` 补内滚；`<title>` `MutationObserver` + 清理 `wkRole`；改 `margin-top:auto`；加 `data-input-modality='keyboard'` 与隐藏 `.rowResting`；补 `Modal` 限高滚、`flex-wrap`、`> :first-child` 与 `@container` | 1 | commit `35239a81` / `30c571c6` |
| B | BUG-616 / BUG-617 / BUG-618 | DSH 0.2.2 异步子代理/结构化工具回执与原生快捷键/指南槽隔离缺口：`DelegationCard` 把激活态标成绿色「已交稿」；`TeamToolCard` 跨 `standard` 译 `lead→CEO` 且未解结构化 JSON；快捷键无会话门控、`Guide` 走全局开终稿毁浮窗且 `select` 困死 `standard` | `DelegationCard` 识别 `activation` / `started subagent` 为 `dispatched` 蓝态；`TeamToolCard` 按 `isCompanySession` 隔离并结构化解析 `wait_agent`/`team_task_*`；快捷键加 `canOpen`、`Guide` 优先 `openResource({replaceTab:true})` 并修正 `select` | 2 | commit `34644c26` |
| C | BUG-619 / BUG-620 | 内嵌培养工坊与隐藏行生命周期未适配 DSH 0.2.2：`HqCultivationWorkshop` 在 `<SessionProvider>` 未卸时调 `release()` 抛错、吞 `openState==='error'`、取消泄未命名会话；CSS 隐藏行阻塞键盘且被归档回落带入主视图 | 同步 `scopeKey` 门控与延迟 `release()`、校验 `openState==='error'`、成功后再写存储且取消必命名；`rowsOf` 过 `display:none` 且 `archiveFallback` 排除工坊 | 3 | commit `604409a4` |
| D | BUG-621 / BUG-622 / BUG-623 / BUG-624 | DSH 0.2.2 子代理谱系、多跳追踪与数据面竞态：普通 fork（`origin!=='subagent'`）误归子代理且未知模式强转 `continuable`；子代理主视图 7 处丢 `leadOf`/工作区；`presence.ts` 继承 `'ceo'` 压过名册；depth-2 漏扫且 `AttentionTab`/`useWorkspaceText` 缺 `loadSeq` 与切盘清 `boundaries` | 按 `origin==='subagent'`/名册区分 fork 与子代理并默认 `'unknown'`；7 处补 `leadOf`/父链归根；`presence.ts` 按名册优先并并活体投影；BFS 扩至 depth-2 并补 `loadSeq` 与切盘重置 | 4 | commit `2a48e001` |
| E | BUG-625 / BUG-626 / BUG-627 / BUG-628 / BUG-629 | 决策桌、签字格式、卷宗、策略/Toast 与培养契约细节：`BoardDecisionCard` 挂载强锁倒计时与早清草稿；`parseSignoffReason` 剥掉无 `detail` 末尾括号；`MotionDossierTab` 无终稿白屏/取消重发/不刷新；`productized` 漏译/假 500 行提示/Toast 无序号；培养中文回执正则/IME/`en` 错 | `BoardDecisionCard` 改为聚焦持焦+真闭合清草稿+提交中禁隐+多题进度；`signoffReason` 末尾括号用 `[detail]` 隔离；卷宗首草稿兜底+ref 解耦+`bindCommands.refresh`；补 `productized`/分拆 24 条提示/`seq` 守卫；收紧正则+`isComposing`+`messageEn`/`problemEn` | 5 | commit `6cf19a2b` |

**本批核验**：20 卡按 A–E 五组逐组先红后绿（D 10 failed→228/228 PASS；E 10 failed→198/198 PASS）；全量 `pnpm typecheck` / `pnpm lint`（0 warning/0 error、`company-static-audit` 0 violation、`failOpenUndefined` 降至 51）/ `pnpm dup`（0%）/ `pnpm test`（335 文件 3497+ 用例全绿）/ `pnpm test:checks`（19/19 PASS）；真挂载 `preset.entry`、`client-load.entry`、`replay.e2e`、`ui-scene.entry --isolated`（`--audit-layout --slash-check` / `--seeded` / `--seeded --lang en`）ALL PASS；独立只读盲审（`b8d973e0`）确认 0 代码阻断并完成 `doc-budget`/`package-catalog` 收口；`vendor/dsh` 零字节改动。

## 修复交接 · 2026-12-07 DSH 0.2.2 升级后 UI/UX 探索二轮缺陷批（已结）

**授权**：用户 2026-12-07 指令「二轮探索测试找到 P0/P1 UI/UX bug（至少 10 个）显性化报 bug 并酝酿计划全部修复归档」= 显式授权本批 13 张（含 P0 `BUG-597` + 12 张 P1）落地；严守 `vendor/dsh/` 零字节改动铁律。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-597 / BUG-598 / BUG-599 | DSH 0.2.2 实时事件/投影与交付物回合数据脱节：`attention-observers` 挂在 `remote.$on` FIFO 瀑布下游被 `ui-approval`/`ui-user-questions` 短路致 HQ 跨盘待批全灭；`HuddleRibbon` 漏判 `stage === 'delivered'` 且委派读面仅读冷 `byId` 忽略活 `projectionsBySession`；`CompanyTurnTailCard` 漏查 `turn.data.get('deliverables')` | 桥接官方 `uiSession.sessionStatus` 实时待办（兼容 `remote.$on` 退路并去重）；`HuddleRibbon` 放宽至 `stage !== 'normal'` 且全量委派读面合并 `projectionsBySession`；`CompanyTurnTailCard` 读取 `turn.data.get('deliverables')` 触发紧凑去重 | 1 | commit `01319ad8` |
| B | BUG-600 / BUG-601 / BUG-602 | `BUG-584`/`BUG-585` 子代理身份、多层父链与外置代理门控未全仓收口：4 处客户端读面先读继承 `'ceo'` 且 HQ `roleStatusMap` 漏 `cwd` 隔离；`createLeadLookup` 单跳断 depth-2 且 HQ 工坊收原始 `archivedSet`；`openMemberAside`/`DagTab`/`PresenceTab` 强转 `external`/`one-shot` 成 `continuable` | 抽出共享 `resolveSessionDisplayRole` 接管 4 处身份读面并沿父链隔离 `roleStatusMap` `cwd`；`createLeadLookup` 全链防环回溯且工坊改传 `expandedArchivedSet`；`openMemberAside`/`DagTab`/`PresenceTab` 拦截 `external` 并透传真实 `mode`/`parentId` | 2 | commit `01319ad8` |
| C | BUG-603 / BUG-604 / BUG-605 | 跨视图交接与原生指南隔离缺口：`prefillPromptToMain`/`relayMentionToMain` 在 `switched === false` 或 >50ms 冷挂载丢草稿；`BoardDecisionCard` 选型与批示未持久化；`GuideEntryWithTabInfo` 漏 `tab.actions.close()` 且 `standard` 会话原生指南泄漏公司页签 | 抽出有界重试 `deliverToLeadComposer`（配 per-apply `cancelKey` 与 `cancelPendingLeadDelivery`）统一覆盖跨视图/冷会话预填；为活体 `BoardDecisionCard` 按 `matched.key` 持久化草稿并在提交/关闭清除；`GuideEntryWithTabInfo` 补 `close?.()` 并对非公司 `standard` 会话隐藏公司入口 | 3 | commit `01319ad8` |
| D | BUG-606 / BUG-607 / BUG-608 | DSH 0.2.2 平台交互/桌面/多语细节：`new-session-focus-return` 漏工作区 `+` 按钮且 `sidebar-tree-keyboard` 树外不追随 `aria-selected`；`CompanyHqPage` 顶栏缺 `data-window-drag`；出厂样例品牌 `DSH 梦之队` 在非 `zh` 语言下未退回字典 | 动态解析 `workspace` 字典 `actions.newSession.aria` 匹配工作区 `+`（capture 阶段监听）并修树外 roving 同步；`.wk-hq-header` 补 `data-window-drag=""`；`Brand.tsx` 识别未定制出厂样例品牌退回 `t('brand.name')` | 4 | commit `01319ad8` |
| E | BUG-609 | 浅色主题文本对比度不足：`styles.ts` 可读文本误用 `--dsw-alias-label-tertiary`（3.71:1），且 `MotionDossierTab`/`DeliverablesTab` 正文预览使用 `MarkdownText variant="compact"` 继承 3.71:1 浅灰 | 全部可读文本升级 `--dsw-alias-label-secondary`（仅保留 SVG 图形连线），成品/卷宗预览显式覆写为 `--dsw-alias-label-primary`，并落静态对比度守卫单测 | 5 | commit `01319ad8` |

**本批核验**：13 卡按 A–E 五组逐组先红后绿（A 4 failed→33/33 PASS；B 6 failed→59/59 PASS；C 3 failed→22/22 PASS；D 4 failed→60/60 PASS；E 1 failed→35/35 PASS）；全量 `pnpm typecheck` / `pnpm lint`（0 warning/0 error、`company-static-audit` 0 violation）/ `pnpm dup`（0%）/ `pnpm test`（334 文件 3458 例全绿）/ `pnpm test:checks`（19/19 PASS）；真挂载 `client-load.entry.mjs` ALL PASS、`ui-scene.entry.mjs --isolated --seeded` ALL PASS（含 `--audit-layout --slash-check` 与 `--lang en`）；独立只读盲审（`4b344850`）三轮收口 6+1 阻断（`attention-observers` 回看/displayReason/去重、`delegation-tree` 旧 members 合并、`PresenceTab` external 与 `DagTab` lead 回落、`live-matter-desk`/`index.ts` `cancelKey`、`styles.ts` 指南折叠、`GuideEntry` 运行面等）后终审 APPROVE；`vendor/dsh` 零字节改动。

## 修复交接 · 2026-12-07 DSH 0.2.2 升级后 UI/UX 探索缺陷批（已结）

**授权**：用户 2026-12-07 指令「借助 exploratory test 找到 UI/UX P0/P1 bug（至少 12 个）显性化报 bug 并酝酿计划全部修复归档」= 显式授权本批 16 张 P1 落地；严守 `vendor/dsh/` 零字节改动铁律。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-581 / BUG-582 | DSH 0.2.2 `session/list` 将冷会话与非活跃 Lead 投影写入 `byId[id].projectionValues`，5 处 client 读面仅查 `projectionsBySession` 漏合并 `byId` | `workspace-text` 新增 `mergeSessionProjectionValues`/`readSessionProjectionValues`，`RoleBadge`、`session-chrome`、`StrategyButton`、`useCompanyData`、`TasksPanel`、`ambient-chrome`、`company-hq`、`attention-source`、`AttentionTab` 统一合并 | 1 | commit `b0114c90` |
| B | BUG-583 / BUG-584 / BUG-585 | 多高管在场与委派树未按 DSH 0.2.2 权威子会话态收敛：过时 `pulse`/`rows` 盖过 `inactive`+`interrupted` 致计时暴走；`delegation-tree` 先读继承 `'ceo'` 再读名册角色；`external` 代理漏滤推门 | `HuddleRibbon` 增 `reconcilePulseDelegations`、`LiveMatterDesk` 增 `authoritativeTreeSeatStatus` 按权威状态收敛；`delegation-tree` 对 `depth > 0` 子代理优先取名册角色；两处推门拦截 `mode === 'external'` 并补 `delegation.mode.external` | 2 | commit `b0114c90` |
| C | BUG-586 / BUG-587 / BUG-588 / BUG-589 / BUG-590 / BUG-591 | 0.2.2 响应式与窄容器 CSS/几何冲突：`BUG-571` 旧 Flex 规则冲突 0.2.2 CSS Grid 设置页；`:root[data-wk-role]` 遮蔽泄漏 `standard` 分栏；`540px` 隐藏整块角色标；`dock-tab-strip` 宽 chip 左裁；`turn-tail` 窄分栏一字一行；`CultivationInbox` `PathLabel` 单行挤残 | 退役 `BUG-571` 过期 CSS 并同步合同与降级 Note；按窗格同步 `[data-conversation-content][data-company-role]` 取代全局遮蔽；`540px` 仅隐 `.wk-preset-header-text` 保留紧凑色标；`activeChipScroll` 宽 chip 左对齐与对称渐隐钳位；`.wk-turn-tail` 加容器查询与按钮不换行；`CultivationInbox` 拆分路径尾注并换行 | 3 | commit `b0114c90` |
| D | BUG-592 / BUG-593 | 旧盘兼容与 0.2.2 Guide 契约缺口：`parseCompanyCharter`/`parseCompanyIdentity` 拒旧版无 frontmatter 中文键 `company.md`；`CompanyGuideHub` 缺 `tab.actions.close()` 且链式槽位劫持 `standard` 会话 | 新增共享 `parseLegacyCharterFields`（严格布尔样例判定、first-wins、`.trimStart()`）；`openEntry`/`openFinal` 补 `tab.actions.close?.()` 且 `sidebar.right.tab.guide` 链式 `select` 对 `standard`/工坊返回 `null` 透传原生指南（经 `renderSlotChain` 实测） | 4 | commit `b0114c90` |
| E | BUG-594 / BUG-595 / BUG-596 | 跨面直达导航与工作区锚定缺口：`StrategyButton` 跳 HQ 未滚至策略卡；`HqCultivationWorkshop`/`RoleProfileTab` 丢 `workspaceId` 且 `workspacesListOf(ctx)` 漏 return；`LiveMatterDesk` 忽略 `attention`/`presence` 子视图定位 | `openHq` 支持 `focus: 'strategy-panel'` 滚至 `[data-hq-strategy-section]`；补齐两处 `workspaceId`、修 `workspacesListOf(ctx)` 返回 `ws?.list` 与零盘 Toast 守卫；`hubSubViewStore` 增一次性 `opsFocusPending`/`consumeOpsFocus()` 驱动 `LiveMatterDesk` 三段定位（重挂载不重滚） | 5 | commit `b0114c90` |

**本批核验**：16 卡按 A–E 五组逐组先红后绿（A 5 failed→55/55 PASS；B 5 failed→38/38 PASS；C 5 failed→84/84 PASS；D 4 failed→24/24 PASS；E 4 failed→53/53 PASS）；收尾全量 `pnpm typecheck` / `pnpm lint`（0 warning/0 error、`company-static-audit` 0 violation）/ `pnpm dup`（0%）/ `pnpm test`（330 文件 3429 例全绿）/ `pnpm test:checks`（19/19 PASS）；真挂载 `client-load.entry.mjs` ALL PASS、`ui-scene.entry.mjs --isolated --audit-layout --slash-check` ALL PASS 与 `--lang en` 零中文残留 ALL PASS；重启真浏览器 dev 实例对 `BUG-581/583/587/588/589/590/592` 现场复测 0 `pageerror`；独立只读盲审（`419ea5ef`）两轮收口 2 阻断（`BUG-593` `select` 返 `null` 与 `EMPTY_ATTENTION_OBSERVABLE` 稳定引用、`BUG-596` 一次性消费令牌防重挂载重滚）后终审 APPROVE；`vendor/dsh` 零字节改动。

## 修复交接 · 2026-12-05 vendor 客户端缺口批（已结）

**授权**：用户 2026-12-05 指令「把 `_backlog/bugs` 系统梳理、找 root cause、分组、按流程全部解决」= 显式授权本批 7 张 P1（材料性按 §P1-B 报留痕）。**约束**：6 张卡的运行面在 vendor（`vendor/dsh` 只读），采用「包内降级 + 上游提案留在卡内」，vendor 零字节改动；每条的接缝登记在 [client-ui §3](../../docs/contracts/client-ui.md)、退役条件住降级层 Note 的「后果」节；dev 公司盘的 git 作用域规则住 [bootstrap](../../docs/guides/bootstrap.md) 与 `BUG-574` 卡的已修判定。留痕 = 两篇 Note：[旧盘 meta 归一](../../notes/implemented/bug-fix/2026-12-05-legacy-meta-key-normalization.md)（`BUG-568`）+ [vendor 客户端降级层](../../notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md)（其余 6 张）。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-568 | 旧盘 meta 写中文键/词，生成器/面板/审计只查英文键 ⇒ 62/62 份合法 meta 被判「缺行 type」 | `metaFieldOf` + `normalizeMetaType/Result` 单一归一入口（值表 = zh 标签反表；词表外仍判红），形状检查与取值共用 | 1 | commit 297da8d4 |
| B | BUG-569 | dockkit `useActiveChipInView` 只依赖 `activeTabId`/页签数组；容器收窄不重跑 | `ResizeObserver` 补几何响应（同一套 24px 渐隐带写 `scrollLeft`；不接管激活） | 2 | commit 41cf4183 |
| C | BUG-570 | ui-workspace 行有 `role=treeitem` 却无 `tabindex`/按键处理；行内动作只在 hover 显形 | roving tabindex 适配器（`↑↓/Home/End/←→/Enter`，整树一个 Tab 位）+ 搜索框 ↓ 入口 + `:focus-within` 显形行内动作 | 3 | 同上 |
| D | BUG-571 | 设置弹窗两栏无窄屏断点：188px 导航恒定，390px 下正文列 154px | `@media (max-width: 480px)` 对准 `[data-shortcut-modal='settings']` 改单列（正文内宽 310px） | 4 | 同上 |
| E | BUG-572 | 新会话复用空白会话时 `sessionId` 不变 ⇒ composer 焦点 effect 不重跑 | 点击后判「会话未变 + 焦点仍在触发按钮」再经公开 `conversation.input.for(...).focus()` 还焦 | 5 | 同上 |
| F | BUG-573 | 归档当前会话清空选中；撤销只恢复实体；Host 同笔写丢 pin | 公开快照观察器：同工作区下一条落点 + 撤销恢复选中（用户另选则不抢）+ 恢复 pin（5 分钟窗口） | 6 | 同上 |
| G | BUG-574 | 回合快照按 git work-tree 取差集，dev 公司盘嵌在仓根 ⇒ 父仓库/并发会话写入算进本回合 | dev 盘收成自己的 git root + 盘内忽略 `.dsh-company/`（摘要只由 recorder 逐写捕获供给） | 7 | commit f6af44bd |

**本批核验**：7 张卡逐卡回退源码复跑新守卫均红（A 3 / B 5 / C 3 / D 2 / E 2 / F 3 / G 3 条失败），接回后同一批 7 个 spec 全绿（22 + 7 + 10 + 2 + 5 + 8 + 7 例）；`pnpm verify` / `pnpm test` / `pnpm typecheck` / `pnpm lint` 全绿；`vendor/dsh` 零字节改动（`git -C vendor/dsh status --short` 空、pin 一致）。真浏览器面（`pnpm window` 起的 dev 实例）：页签条 648→338px 后活动 chip 与关闭 X 均在可视区（修前 false/false）；树行 roving tabindex 0/-1、`↓` 换行、`Enter` 换会话、搜索行可 Tab 到；390×844 设置正文列 342px（修前 154px；外观三选一仍是 vendor 纵向选项行，见 Note 后果）；空白会话点「新建会话」还焦 composer 且键入不丢；归档当前会话落到同工作区下一条、撤销后重新选中并恢复置顶；树行获焦时行内动作由 `display:none` 变 `flex`。独立只读盲审两轮：首轮 8 阻断（Note 三边格式 / spec 里的子进程 import / 571-574 判定过宽 / 收尾声明早于事实 / 搜索输入劫持 / 调试残留）、复审 4 阻断（`bundle:init` 注入键漂移 / 退役条件指回空处 / 571 外观条款与截图不符 / 收尾声明早于归档与错误 owner）全部修复后归档。

## 修复交接 · 2026-12-05 UI/UX 全批（已结）

**授权**：用户 2026-12-05 指令「盘算并全面修复，直到所有 bug 被修复」= 显式授权本批 22 张（含 P0 `BUG-559`）落地；材料性按 §P1-B 报留痕，批次记本表。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-559 / BUG-545 / BUG-560 / BUG-561 / BUG-551 | 客户端 flex/滚动容器契约缺失：`.wk-hub-bar` 未 `flex: none` 被压缩；`[role="tablist"]` 自身成为滚动视口使 `SegmentedControl` 滑块按 `clientWidth` 错位；空白培养会话无 `.viewArea` 时 composer 吸顶；7 处长串容器缺 `min-width: 0` / `overflow-wrap: anywhere`；`instance-guard` 内联旧令牌且 `fixed; top:0` 遮挡 | `styles.ts` 加 hub-bar 非收缩、抽出 `.wk-tablist-scroll` 滚动壳、空会话槽 `flex: 1 0 auto`、补齐断词与 trigger 换行；`instance-guard` 样式迁入 `styles.ts` 改底部高对比浮层；`company-hub-tabs.tsx` / `company-hq.tsx` 包滚动壳 | 1 | commit 42b4f8f1 |
| B | BUG-544 / BUG-550 / BUG-565 | 组合接线丢参：`openHq` 丢弃 `options`；`MotionCommandDock` 只 `setDraft` 不还焦点；`openRoleProfile` / `startRoleSession` 零会话时先关 HQ 且 `openOnSessionSurface` 无 `onError` | 两参透传 `openHq`；选中后经 `sessions.binding().ctx.conversation.input.for().focus()` 还焦点；零会话/零工作区前置守卫 + 统一 `toast` 错误回执 + 档案按 HQ `primarySession` 定会话 | 2 | commit ec0487e5 |
| C | BUG-549 / BUG-547 / BUG-558 / BUG-563 / BUG-557 | 公司/非公司、归档、子代理与工作区边界判据分散且未沿父链传播：`@` 源不看会话预设；`company-role` 不返回实读 `sessionId`；`collectNonCompanySessionIds` 把公司父会话下 `subagent` 子代理误排除；`archivedSet` 不展开子代理、`livePendingItems` 不过 `cwd`；`pendingQuestions` 忽略 `turn/end` | `register-s2` 注入 `sessions` 按 `readPresetOf` 门控；`CompanyRoleResourceData` 增 `sessionId` 并由 provider 回填；子代理按父链公司根判定；`workspace-text` 增归档沿父链展开 + `filterLivePendingByWorkspace`（未知工作区 fail-closed，HQ/AttentionTab/合并角标共用）；`pendingQuestions` 区分 `open` / `continued` 并在 `turn/end` 清 `open` | 3 | commit e9b51358 |
| D | BUG-555 / BUG-556 | 身份与能力判据用错来源：委派树读继承的 `agentPreset:'ceo'` 而非 `agentTeam.members`/`subagentCatalog.label`，`DagTab.inspectAssignee('ceo')` 回落任意子节点；`openSplitPreset` 只看视口宽度、不查真实分栏能力 | 委派树按父会话成员名册覆盖显示身份、Dag 排除 `lead/ceo` 的 depth>0 回落；分屏改用 `ISidebarRight.split()` 返回的 paneId 显式落位；分不开（含双栏预算已满）时保留源页签、不做破坏性降级（平台无窗格枚举 API，双栏落第二格不在本卡范围，见卡内限制） | 4 | commit 6e125dd3 |
| E | BUG-546 / BUG-548 / BUG-552 / BUG-554 | 资源与命令层的键/语言/回执契约断裂：动议 slug 与目录名不归一；失败文案在 `open()` 闭包内固化成译文；`/deliverables audit` 与 ledger/catalog 无 `lang`、用中文正则判写败；空白会话斜杠命令执行后无 `command/executed` 回执 | 动议按 `<YYYY-MM-DD>-` 前缀双向归一并用台账 `date` 探测目录；失败改携带 `CompanyKey` 渲染期翻译；host 函数加可选 `lang` + 结构化写败；客户端订阅 `command/executed` 对空白公司会话发结果 Toast | 5 | commit 373a1240 |
| F | BUG-562 / BUG-553 / BUG-564 | 前端表单/读态状态机漏字段：`cardFromSession` 不把 `turn` 写入 `ref`；`CultivationAdopted` 不接 `recordsProblem`；`StrategyRow` 只在 `row.value !== synced` 时同步 `draft` | `ref` 写入 `turn`；`recordsProblem !== null` 显示不可读态；`resetNonce` 成功后无条件把 `draft` 对齐 `row.value ?? ''` | 6 | commit d5df99ea |

**本批核验**：22 卡逐批回退源码复跑新回归用例均红（A 2 / B 4 / C 8 / D 2 / E 7 / F 3 条失败），恢复后同一批 17 个 spec 文件 264 例全绿；每卡红→绿命令与改动面见卡 `## 修复证据`。收口：`pnpm verify` ALL PASS（72/72 门禁）、`pnpm test` 313 文件 / 3263 例全绿、`pnpm typecheck` / `pnpm lint` / `pnpm dup` 全绿；真挂载 `client-load` PASS、`ui-scene --isolated --expected --audit-layout --slash-check` PASS（zh 金样 + 双主题 WCAG 10 项 0 issue）与 `ui-scene --lang en` 零中文残留 PASS。`cdp-probe --audit-layout` 在真实窗口新增并实跑：`hub-bar` 1440/1024 均高 49 / `flex-shrink:0` / body 零重叠、`hq-segments`（含 390）滑块 `deltaLeft=0` 且 tablist 不自滚、`chat-cards-390` 右缘 363/361 且零横向溢出、`company-css` 横幅对比度 18.9:1/无内联/`pointer-events:none`、空白培养滚动列 `justify-content:flex-end` 且 composer 沉底；该实例另有两处**既有非本批**低对比（`.wk-hub-body [data-tone]` 3.71、`[data-company-turn-tail] span` 2.09），已单列为后续项。独立只读盲审两轮：首轮 5 阻断（552 中文诊断串 / 556 判据诚实 / 563 三面证据 / 视觉证据选层 / 盲审措辞）已全部修复；终审唯一阻断（567 缺具名守卫）由 `bug-coverage` 门禁闭环，0 阻断归档。

## 修复交接 · 2026-12-05 全批（已结）

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-523 | `forEachAgentSession` 摘除 `'tools/change'` 监听导致 `agentPresets.recompose` 后守卫/工具与提示冻结在创建期预设 | `forEachAgentSession` 监听 `'tools/change'` 按目标预设变更重建 fiber，`compliance-guards` 与 `team-seat-guard` 实时读当前预设 | 1 | commit `46bc57a1` |
| B | BUG-524 / BUG-525 / BUG-526 | `companySessionPulse` 错读 `member.id` 丢弃待决调用期 `team/member`、`turn/end` 误清后台 `wf:*`、两处投影未跳过 fork 继承前缀 `inheritedEventCount` | `teammateActivationMemberId` 映射 `member.target` 并预登记 `member:<id>`；区分 `bgwf:*` 与 `workflowChildren`；共享 `parseInheritedEventCount` 跳过 `seq < inheritedEventCount` | 2 | commit `46bc57a1` |
| C | BUG-527 / BUG-528 / BUG-530 / BUG-536 | 围栏以可变 `workingDirectory` 为界且漏拦 `working_directory`、`prd-gate`/`compliance-guards` 词法判路径被 symlink 绕过、`deliverables` 对 macOS `/tmp` 别名误拒 | 锚定创建期 `header.cwd` 并纳管 `working_directory`；共享 `resolvePhysicalPath` / `findCompanyWorkspaceRoot` 解引用 symlink；`auditRelPath` 仅对齐物理盘根 | 3 | commit `46bc57a1` |
| D | BUG-529 / BUG-542 / BUG-532 | `runtime-guard` 仅置 `dataBlocked` 未锁进程级 `write-gate`、`removeMethod`/`cultivation` 漏查运行时停写、`startup` 在非公司/子目录建 `.dsh-company` | 全部 `dataBlocked` 分支激活 `blockCompanyWrites()`；`verdict-hash` 与 `cultivation` 存储/命令接入实时写守卫；`hasSyncableCompanyRoot` 收紧 startup 作用域 | 4 | commit `46bc57a1` |
| E | BUG-535 / BUG-540 / BUG-541 | subagent 主视图以 `cwd=undefined` 为基准致待办全灭、跨会话子代理待办传裸 ID 致 `unknown session`、培养意图丢上下文并提前弹成功 toast | 沿 `parentId` 归一根会话；保留 `targetSession` 并经 `resolveAttentionOpenTarget` 打开；补全 `sessionId`/`parentSessionId`/`mode`/`roleId` 并按加载 outcome 发 Toast | 5 | commit `46bc57a1` |
| F | BUG-533 / BUG-534 | `HqCultivationWorkshop` 解构脱靶调用 `session.rename` 丢 `this`，失效 key 恢复清键未置 `setStartedSession` 重渲染中断新建 | `sessionRename.call(boundSession, ...)` 绑定实例；两处失效 key `catch` 分支均先 `setStartedSession(storageKey)` 再移除过期键 | 6 | commit `46bc57a1` |
| G | BUG-537 / BUG-531 / BUG-538 / BUG-539 | `startWeb()` 缺省走 `web` profile 断 4 条公司车道、`cdp-probe` 缺轮询/未命名冷启兜底、`attention-e2e`/`human-loop-e2e` 选择器与第 4 轮断言/清理漂移 | `startWeb()` 默认对齐 `'company'`（`replay.e2e` 显式 `'web'`）；补 `cdp-probe` 轮询与冷启回落；更新 OpsHub tab、弹窗关闭、清 `JOURNAL_GAP` 与 `>= 4` 增量断言 | 7 | commit `46bc57a1` |
| H | BUG-543 | `jsonLedgerDefinitions` 对 `null`/非对象层缺守卫致 `/req check` 崩，并穿透 `prd-gate` 外层 `catch` 放行不良交付 | 接入 `isRecord`/`Array.isArray` 与结构化 `ledgerError`，`prd-gate` 与 `req-command` 捕获内部异常转阻断/错误 | 8 | commit `46bc57a1` |

**本批核验**：72/72 门禁与全部 keyless 测试绿；`ui-scene --isolated --expected` / `--slash-check` 21/21 步、`preset` 与 `client-load` 真挂载绿；独立只读盲审 0 阻断通过；`vendor/dsh/` 零改动。

## 修复交接 · 2026-12-04 新界面探索三批（已结）

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-503 / BUG-502 / BUG-492 / BUG-504 / BUG-505 / BUG-491 / BUG-495 / BUG-506 | `markdown-shape-core` 跨行注释吞尾、`deliverables-catalog` 裸 `split`、需求/PRD 解析切片与 `tcScope` 传递/相邻层覆盖断裂、GFM 对齐与空行/双语漏接 | 修 `markdown-shape-core` 闭合行切片并让 `parseMeta` 复用 `scanDocumentDetailed`；收口 `requirements-check` 标题截断、`V&V` 首列 `TC` 识别、`layers:` 坏标量与正交传递 `tcScope`；`prd-check` 认 GFM 对齐分隔行、跳过 `acceptance`/列表块内空行并补齐 `tr` | 1 | commit `fe808030` |
| B | BUG-475 / BUG-476 / BUG-480 | `workspace_doors`、`compliance-guards` 与 `cultivation` `sessionFaceOf` 读冻结创建头 `header.agentPreset`/`header.cwd` 并漏滤归档会话 | 对齐 `composedPresetOf`、`agent-preset/selected` 投影、`workingDirectory` 实时工作目录与 `archivedSessionIds` | 2 | commit `71f8ed42` |
| C | BUG-474 / BUG-481 / BUG-508 / BUG-509 | 次工作区与子目录同步/事件路径绕开 v3 `ledgerForWorkspace`、`bundle.json` 损坏/高版本守卫、`.dsh-company` 驻留校验与祖先工作区归位 | 次盘补建目录接入 `ledgerForWorkspace`；`syncSecondaryCompanyWorkspace` 加驻留与 `readBundleManifestState` 守卫；`resolveEventWorkspace` 与 `companyScopeOf` 对齐合法次盘与子目录归位 | 3 | commit `7de4815d` |
| D | BUG-477 / BUG-479 / BUG-514 | 运行期 `write-gate` 锁态与 `!lease.acquired` 卸载脱节、catalog 写败假成功，以及异步打开/语言订阅回调在 Cordis `UNLOADING` 期触发 `INACTIVE_EFFECT` | 为 `write-gate` 加 owner token 并全链路实时校验、catalog 写败报 error；`presented-domain` 与 `localized-command`/`signoff-tool` 同步注册 `effect` 清理与活跃守卫 | 4 | commit `9cc47fc0` / `26f72395` |
| E | BUG-507 / BUG-512 / BUG-513 / BUG-494 / BUG-510 / BUG-511 | `bootstrap`/斜杠命令用 `existsSync`/`readTextInside` 折叠 `unsafe` 为 `missing`/`EISDIR`、`prd-gate` 漏传 `productType` 规则、5 命令漏 `blockedReasonEn` 及 `/company-settings` 状态与回显失真 | `bootstrap`/命令统一改用 `lstat`/边界安全读（`readCompanyFileAt`）与 `{ lang }`；抽取 `prd-gate` 与 `/req check` 共享规则选项构建；全量接入 `blockedReasonEn` 并修 `settings-command` `unsafe` 与 `<placeholder>` 一致性 | 5 | commit `43c802c8` |
| F | BUG-493 / BUG-501 | `company-session-pulse` 孤儿 `wf:*` 阻塞 `subagent/catalog` 且缺 `team/member` 追踪；`subagent-retry` 重试异常继承旧 `last` 且虚增失败启动 `attempts` | 移除 `hasActiveWorkflow` 阻塞并按 `team/member` 状态追踪活跃成员；`subagent-retry` 每轮清零 `last` 并在 `startActivation` 成功后再计 `attempts` | 6 | commit `d24c23fb` |
| G | BUG-497 / BUG-498 / BUG-499 / BUG-500 | `cultivation` 漏抓 `UnsafeCompanyPathError` 且读路径绕过 `.dsh-company` symlink、`readSessionContext` 漏放 `observeSession` 租约、`readDeliverableContext` 空白 `label` 写入空 `title`、`collectSessionTurns` 丢数字时间戳 | 统一转译/捕获 `UnsafeCompanyPathError` 并守卫读路径 `.dsh-company`；`try/finally` 释放租约；`trim()` 判空回退与 `eventTimeIso` 兼容数字毫秒时间 | 7 | commit `08ca1ed5` |
| H | BUG-473 / BUG-486 / BUG-518 / BUG-482 / BUG-484 / BUG-485 / BUG-490 / BUG-483 / BUG-489 / BUG-517 / BUG-516 | 客户端读 `parentSessionId` 假字段与硬编码 `continuable`/`leadOf`、跨盘品牌串台/标题滞留、工坊创建与取消竞态、`capped > 0` 丢消息上下文、`baseHubInject` 覆盖响应式 `t`、`keepMounted` 状态/锁/过滤残留 | 对齐 `parentId`/真实 `node.mode`/`node.parentId` 与工作区绑定的品牌/标题还原；修 `openContext`/`HqCultivationWorkshop`/`CompanyHqPage`/`CultivationCompose`/`hasActiveCompanySession` 竞态与筛选；移除 `baseHubInject` `t` 覆盖并按 `address`/`sessionId`/`matched.key` 重置 | 8 | commit `8def1831` / `f3c73ffd` / `a6ce9253` / `64507491` |
| I | BUG-487 / BUG-488 / BUG-515 / BUG-522 | `.wk-hq-cultivation-chat` 缺有限高度 flex 布局、`.wk-session-pulse-tag-outline` CSS 特异性不足、`TeamToolCard` 错读 `args.name` 与漏译动作、`RoleProfileTab` 漏 `ROLE_SHORT`/中文别名 | 补齐 `.wk-hq-cultivation-chat` flex 限高与 `.wk-session-pulse` 高权重选择器；`TeamToolCard` 读 `target` 并补双语枚举；`RoleProfileTab` 复用 `ROLE_COPY`/`ROLE_SHORT` 全别名匹配 | 9 | commit `7235e2b6` |
| J | BUG-519 / BUG-496 / BUG-520 / BUG-521 | `content/AGENTS.md` 字段名错写 `type`、preset/技能文稿残存已卸载 `session_search`/`tool-bash` 与过时 8 人编制 | 修正 `content/AGENTS.md` 为 `productType`（守预算）、清理 `worker-researcher` 与 `tech-feasibility-review` 过时引用、提供无 shell 的 `quality_loop` 校验工具/技能指引并同步 replay sidecar | 10 | commit `63ff7e62` / `0d2cedbe` / `b2eb2b42` |

## 修复交接 · 2026-12-04 新界面探索二批（已结）

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-470 / BUG-448 / BUG-455 | Host `handbook`/`startup-prompt`/`seat`、Client `company-user-text` 与 `createMergedAttentionObservable` 仅排除 support 黑名单或在预设实时切换 `standard` 时漏调 `recompute()` | 宿主与用户文本统一收口为 `isRoleId` 公司角色白名单（`handbook` 自定义 `skipPresets` 下亦拒 `standard`）；`attention-source` 在排除集变更或扫描清单归零时同步清空历史并调用 `recompute()` | 1 | commit `abe11223` / `a99be0ca` |
| B | BUG-451 / BUG-452 / BUG-465 / BUG-466 / BUG-471 | `StartupStore` 与 `useCultivationPanelData` 缺会话/工作区隔离键，Host `/req`/`/prd`/`/delivery`/`/deliverables`、live `deliverables/presented` 事件与次盘 `startup-options.json` 仍假设单启动主盘 | `StartupStore` 按 `sessionId` 键控并异步清空、`useCultivationPanelData` 按 `syncedSessionId` 原子切换；`commandWorkspace` 优先安全会话 `cwd`，新增 `createPresentedLedgerOpener` 隔离多工作区单 Domain 句柄，并在次工作区冷启接入 `startupWatch.sync` | 2 | commit `f0c9d520` |
| C | BUG-449 / BUG-453 / BUG-454 / BUG-468 / BUG-469 | `HqCultivationWorkshop` 对假 `'hq-none'` 调轮询 RPC、缓存键缺 `viewerRole`、工坊新建未命名暴露侧栏、消息培养忽略 `messageId` 且无活跃主会话仍发孤立意图并报 `success` | 门控 `enabled: mainSessionId !== undefined`、缓存键 `dsh-company-hq-cultivation:<mainSessionId>:<viewerRole>` 并校预设/归档；工坊命名持久化且分 owner 维护 `#wk-hidden-workshop-rows`；新增 `pickSessionTurnByMessageId`；双入口复用 `archivedSessionIdsFromContext` + `hasActiveCompanySession` 拦截孤立意图 | 3 | commit `98aad91d` / `a99be0ca` |
| D | BUG-450 / BUG-456 / BUG-458 / BUG-463 | 跨会话待办扫查排除 `subagent`、把 0 事件空白根会话 `past cursor -1` 当 I/O 失败、`companySessionPulse` 对后台 `workflow` `subagent/catalog` 重复计次与泄漏 `child:*`、`teamWithEventTasks` 漏 `lead` 并复用前任名字 | 纳入 `subagentHistoryTargets`/`subagentCatalogLabels`（`pulseSig` 兼容summary 回退）；`cursor < 0` 视作合法空事件流并排除 `blank: true`；`subagent/catalog` 守卫 `!hasPendingCall && !hasActiveWorkflow`；`teamWithEventTasks` 映射 `teamId -> 'lead'` 且仅同 `ownerId` 复用名字 | 4 | commit `8e2a094c` / `a99be0ca` |
| E | BUG-457 / BUG-459 / BUG-462 / BUG-467 | `presented-domain`/`mergePresented` 丢失 `dirVeto`/`dirSlugs`、`workspace-fence` 永久缓存 `wikiRoot`、`workspace_doors` 漏冷会话/`agent-preset/selected`/未规范 `cwd`、`compliance-guards`/`prd-gate` 大小写敏感 | 补齐 domain schema/`applyAuditToLedger`/`mergePresented` 的 `dirSlugs`/`dirVeto`；`wikiCache` 绑定 `startup.json` lstat 与目录存在性；`workspace_doors` 规范化 `cwd`、监听 preset 重选、去重合并冷会话；交付围栏统一大小写比对且保留 `prd-gate` symlinkTraversal 校验 | 5 | commit `96a1a2b1` / `c2b6ce6a` / `a99be0ca` |
| F | BUG-460 / BUG-461 / BUG-464 / BUG-472 | `GuideEntry` 未用 `useTabInfo(..., { replaceTab: true })` 且无视 `> 4` 省略、`openOnSessionSurface` 异步返回 `void` 使 `openContext` 假报 `ok:true`、`company-ops`/`archive` 跳转不关 HQ 遮罩、`DreamTeamBrandName` 无单行省略 | `GuideEntryWithTabInfo` 消费原窗格动作且有 `entryId` 时遵守紧凑折叠；`openOnSessionSurface` 返回 Promise 传递异常与 1500ms 超时；`company-ops`/`archive` 及 `makeOpenMember` 统一接 `returnToMain`；`Brand.tsx` 与 `styles.ts` 补 `.wk-sidebar-brand-name` 单行省略与 `title` | 6 | commit `d9edecdc` |

## 修复交接 · 2026-12-04 新界面探索批（已结）

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| 1 | BUG-432 / BUG-433 / BUG-434 / BUG-435 / BUG-436 / BUG-437 / BUG-446 | `attention.ts`、`company-session-pulse.ts` 与 `workspace-text.ts` 对 DSH v4 `tool/result`/`user-question-reply`/`subagent-settled`、`mode: timed`、`activation`/异步委派生命周期、`turn/end` 审批清算及 `signoffCount` 未对齐 | 抽共享 DSH v4 事件解析原语 `src/lib/presence/session-events.ts`，统一 `pendingQuestions`/`pendingApprovals`/`companySessionPulse` 与 `deriveCompanySessionStage` | 1 | commit `690ef1c1` / `d07067bd`（见归档各卡） |
| 2 | BUG-438 / BUG-439 / BUG-444 / BUG-445 / BUG-446(part1) | 跨会话历史扫描漏 `archivedSessionIds`、`StrategyButton`/HQ/AttentionTab 漏 `isRoleId` 守卫、非启动工作区冷启漏 `deliverables-index.json`、非 CEO 阶段徽标覆盖角色标且菜单与 HQ 谓词分叉 | `historyCandidates` 增加 `excludeIds` 并全链路接入、`StrategyButton`/HQ/`AttentionTab` 严守 `isRoleId`、Host 补建多工作区成品索引、`RoleBadge` 保留角色身份且 `SessionRowHqMenuItem` 对齐 HQ | 2 | commit `45b3d56c` / `1e335683` |
| 3 | BUG-440 / BUG-441 / BUG-447 | 侧栏信号与固定深底 HoverCard `Tag[tone=info]` 对比度不足、窄屏左槽缺 `min-width: 0` 与 `28px` 齐高、`RoleBadge`/`CommandScopeHint`/HQ 缺 ARIA、双语文案与死键未收口 | `styles.ts` 用自适应高对比令牌与弹性缩略、`RoleBadge`/`CommandScopeHint`/`ambient-chrome`/`company-hq` 补 ARIA、`locales.ts` 补单复数并清理 14 个死键与旧黑话 | 3 | commit `d7d225e7` |
| 4 | BUG-442 / BUG-443 | 除 CEO 外 5 位高管仍强制每轮读 `CHARTER`+3 篇日记并写纪要；行为评估语料 `ceo-no-ghostwriting-cmo*`/`ceo-product-def-two-piece*` 与现行单职能 `vp_cmo` 及合法过程稿规则冲突 | 5 位高管 persona 同步轻重自适应分流并刷新 replay sidecars；对齐语料单职能委派里程碑与按用例过程稿/MCP 运行态白名单（严守 `kb/`/`org.md` `Mb>=1`） | 4 | commit `f2d673e4` |

（历史已结：`BUG-432..447` 已修毕带证迁入 `fixed_bugs/`，共享机制见 [Note](../../notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md)；`BUG-425..430` 已修毕带证迁入 `fixed_bugs/`，`BUG-431` 误报已结；`BUG-412..423` 共 12 张已修毕迁入 `fixed_bugs/`，去向 = [批次 Note](../../notes/archived/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)。）


历史已结批次交接日志（2026-11-12 至 2026-12-01）与 L0 清单归档于 [`_archive/fixed_bugs/README.md`](../_archive/fixed_bugs/README.md)（历史原文按需运行 `pnpm backlog:history`）。

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序。活跃状态 = `调查中`（原 `活跃`，2026-10-12 改名——与「活跃清单」撞词）/ `修复就绪` / `修复已落地` / `等人拍板`，出口值 `已修`/`待修`；翻转法与修复授权边界唯一家 = 章程「双轨状态生命周期」「缺陷的通道」。严重级为 `P0` 阻断 / `P1` 重要 / `P2` 次要——哪个级别走哪条通道见章程（severity 的消费者）。迁档时仅改 `status`，其余字段保留，状态行补 `审查：agent｜用户｜跳过 — 理由`。

```markdown
---
status: 调查中
severity: P1
opened: YYYY-MM-DD
---

# BUG-<NNN>：<一句话标题>

> 严重级别：P1（重要）｜发现：YYYY-MM-DD｜状态：调查中
>
> **留痕**：（归档时写三选一：`Note <notes/ 下真实路径>` ｜ `commit <sha>` ｜ `none — 理由`；判据 = 章程「缺陷的通道」的材料性）

## 症状
可观察的偏差、触发条件与影响面（host / client / preset / content / composition / tooling / release / vendor / environment）。

## 运行面
本缺陷落在哪个 DSH 面；这决定复现命令与证据档。面不明 = 还没到 `修复就绪`。

## 复现
最小、确定、可复跑的一条命令（**放进围栏或行内 code**；裸行不算）；修复前必须真红。贴命令与关键输出（脱敏）。

## 根因与证据
假设（可多条）→ 确认证据（会话日志 / `--dump-config` / bundle / git 历史 / 对照实验 / 真挂载）。未确认的假设留在卡上，不写成事实；翻 `修复就绪` 前必须已确认。

## 失败类与同类排查
本缺陷代表哪类失败（见 [failure classes](../../tests/failure-classes.md)）；同类调用点/载体扫了什么、结论是什么；不扫写理由。

## 修复方案与范围
根因修法（不是症状补丁）、改动面、明确不改的面、vendor 边界、材料性判断与留痕建议。

## 已修判定
修成什么算修好；可点名验证搭载的工作（其验证随那次运行给出真实答案才动）。翻转到 `修复就绪` 前必须写好——该翻转即门票且授权（限 P1/P2 修复型；排除项见[章程](../README.md)「缺陷的通道」，此处不列）。`修复就绪`/`修复已落地` 缺这一节 = `pnpm verify` 红（门禁查形状，不查判据写得对不对）。

## 修复证据
（`status: 已修` 且 `opened` ≥ 2026-11-14 必填；缺一即 `pnpm verify` 红——判据唯一家 = [章程](../README.md)「缺陷的通道」）

- 改动面：`path/to/changed`（存在，或在证据提交里被删除/重命名；不落在 `_backlog/`、`notes/`、`vendor/`）
- 红：还原什么 → 哪条断言红（实跑过的命令与结果；命令须可解析且非空操作：pnpm 脚本在 package.json、npx bin 在本地、路径存在；`sh -c`/`git` 不算）
- 绿：接回什么 → 哪条断言绿（同一命令）
- 提交：commit <sha>（红→绿所在提交；门禁对账：该提交必须真改到改动面）
```

`2026-11-15` 前的卡沿用旧节名（`根因（假设）` / `暴露的失败类` / `修复关联`），不追改；新卡按本模板。旧卡若要从 `调查中` 翻 `修复就绪`，先按新节名补齐——旧节名只在归档历史里保留。

## 修复批次模板（多卡同轮）

批次 = 本轮选择一起修的子集，不是所有活跃卡。先写这张表，再逐卡修；批次记录写进上方「修复交接」节（按日期加节），本表只是模板，卡仍是每 bug 的合同。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… / BUG-… | … | … | 1 | 同一命令 / commit … |

一个组一个根因；一张卡只进一个组；组内一提交可服务多卡，但每卡的 `## 已修判定` 与 `## 修复证据` 必须各自成立。**一个共享机制决定一篇批次 Note（多机制可伞 Note 分节）；独立机械修复用 commit。**
