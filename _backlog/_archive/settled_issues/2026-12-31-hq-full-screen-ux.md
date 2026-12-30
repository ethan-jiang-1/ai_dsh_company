---
status: 已结
opened: 2026-12-31
---

# 总部整屏空间与左栏热冷重构：档案室归左下，四屏按整屏空间重排

> 立卡：2026-12-31 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent (Standards+Spec)
>
> **结论/去向**：note — [2026-12-31-hq-full-screen-ux.md](../../../notes/implemented/feature/2026-12-31-hq-full-screen-ux.md)（同 diff 已更新 `docs/contracts/client-ui.md`、`packages/company-pack/src/README.md` 与 `README.md`）

**问题与期望结果：** 迁移为四个一级入口后，档案室作为历史数据仍占据左上热区，且总部、公司角色、底牌与红线、档案室仍沿用旧页签的窄卡片家具，存在大量白板与跨页踢人。本卡按 [Review 02 研究报告](../research/hq-full-screen-ux/2026-12-31-hq-full-screen-ux.md)（§7）与 [交互原型](../research/hq-full-screen-ux/ux/proposal-02.html) 的 D1–D5 拍板结论分 4 个垂直切片落地：左栏热冷分区（档案室迁 `sidebar.footer.action`）、全局极薄顶栏与宽幅画布、档案室双栏原位阅卷、总部直达交办条与非对称双栏（规矩就地采纳）、角色宽屏专页（原位档案）与底牌章程室（正文展开 + 红线定向调整 + 3 列水平策略）。
**当前情况：** `sidebar.panellist` 注册 4 条（order 20–23）；`sidebar.footer.action` 零占用；四页共享 `max-width: 960px` 与三层矮页头；档案室裸套 `DeliverablesTab`/`LedgerTab` 且点开踢回聊天；总部均分窄格且待办拆成两张卡；角色专页头顶复读“核心高管团队”且看档案踢回聊天；底牌丢弃 `company.md` 正文且 `StrategyPanel` 限宽 `560px` 留白。
**未决问题：** 无（用户 2026-12-31 显性定稿 Review 02 D1–D5 并授权自主分片推进）。
**下一步：** 按 4 个垂直切片依次落地客户端代码、双语字典、测试与浏览器探针，跑双轴只读盲审与全量验证后同变更归档本卡与研究目录。

## 范围与排除项

- **纳入**：
  - Slice 1：左栏热冷重构（「档案室」从 `sidebar.panellist` 迁至 `sidebar.footer.action`，保留独立 `main` key、`usePanelInfo` 选中高亮与 56px 折叠态 Tooltip）；`HqHeader` 收紧为 40px 极薄顶栏（上下文返回链接 + 公司盘 + `?` 速查图标）与分级画布宽（1120px / 1320px）。
  - Slice 2：档案室升级为整屏左 38% 检索目录/台账 + 右 62% 原位阅卷台（置顶一分钟摘要、溯源胶囊跳草稿高亮、终稿/过程稿切换、`◨ 专注阅读`、`↑/↓` 与 `/` 快捷键，不踢回聊天）。
  - Slice 3：梦之队总部改「一行语义脉搏 + 高管直达交办条 + 65/35 非对称双栏」；合并审批/提问/规矩建议（规矩建议就地一键采纳带撤销）；0 待办单行化；右栏 6 高管点名直聊；Day 0 精简。
  - Slice 4：公司角色总览默认角色入页头 + 卡片 `[默认]` 标 + 整卡下钻 + Hairline 规矩库；单角色专页 6 角色快切入顶栏 + Hero 并入页头 + 50/50 独立双滚（左切规矩/原位职责档案与近期动议，右满高培养工坊与可点击开场白）；底牌页展示 `company.md` 正文展开 + 红线悬停定向「调整」+ `StrategyPanel` 宽屏 3 列水平排布。
- **排除**：
  - 严禁改动 `vendor/dsh/` 一字节（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）。
  - 0 会话按工作区根只读 `.dsh-company/` 仍属独立 Host 切片，本卡保持诚实单按钮空态。
  - 不改动工作树既有未提交的 5 个 window-handoff 文件。

## 已知与未决

- 历史 ADR 与否决边界核对：`pnpm notes:for packages/company-pack/src/client/ux/company-hq.tsx`；本卡部分取代 [2026-12-30 整屏 IA Note](../../../notes/implemented/feature/2026-12-30-hq-whole-screen-ia.md) 中「四条一级入口均注册在 `sidebar.panellist`（order 20–23）」的决定，保留其四独立 `main`、去页内四页签、规矩归角色、待批汇总部与常驻 headless observer 计数决定；`notes/rejected/` 无冲突项。
- 平台硬边界核对：`vendor/dsh/packages/client/ui-sidebar/src/client/SidebarRoot.module.css:878` 的 `.footerActions` 为横向 `display: flex`，因此左下 `sidebar.footer.action` 只注册 1 条全宽「档案室」以完美对齐下方 `Settings`。

## 方案与取舍

采用 Review 02（D1–D5）推荐方案，详见 [研究报告 §4 & §7](../research/hq-full-screen-ux/2026-12-31-hq-full-screen-ux.md)。

## 事实与读者

- 事实（新增/修改）：`lib/company/charter-docs.ts` 扩展 `CompanyCharterInfo.bodyMarkdown`（剥离 frontmatter/legacy KV 后的正文）；client 新增左下档案室入口 `HqArchiveFooterAction`、档案室原位阅卷视图（复用 `motion-resource-text.ts`）、总部交办条与就地采纳、角色单页原位档案与快切、宽屏 3 列 `StrategyPanel`。
- 唯一入口：导航与面板注册 = `register-s3-ux.ts`；底牌解析 = `lib/company/charter-docs.ts`；动议卷宗纯文本解析 = `client/contract/motion-resource-text.ts`。
- 读载体 / 写载体：读走 `remote.workspaceFiles` / `useSessions` / `useWorkspaces`；写走既有 `remote.commands.execute`（`/cultivation adopt|revoke|verify`、`/company-settings`）与 `startStarterMotion`。
- 环境坏法：0 会话空态、读盘截断（`!eof`）、单份草稿不可读、multi-node 缺 `selfSessionId`、390px 窄屏与 56px 折叠态。

## What 契约

- Current -> Desired：
  1. 左上 4 条 `sidebar.panellist` → 左上 3 条（总部 / 角色 / 底牌，order 20–22）+ 左下 1 条 `sidebar.footer.action`（档案室，紧挨设置，支持 `usePanelInfo` 高亮与 56px rail）。
  2. 档案室 6 层堆头 + 点开踢回聊天 → 单行工具条 + 左 38% 列表 / 右 62% 原位阅卷（摘要、终稿/过程稿切换、溯源高亮、专注阅读、`↑/↓` 与 `/` 快捷键）。
  3. 总部等宽窄格 + 待办拆分 + 无发令口 → 一行脉搏 + 高管直达交办条 + 65/35 非对称双栏（待办合并、规矩建议就地采纳、0 态单行化、右侧 6 高管点名直聊）。
  4. 角色专页叠 4 层壳 + 看档案踢回聊天 + 卡无默认标 → 页头默认选择器 + 卡 `[默认]` 标 + 整卡下钻 + 顶栏 6 角色快切 + 满高双栏（原位职责档案与近期动议 + 培养空态可点击开场白）。
  5. 底牌 4 行 KV 丢正文 + 策略 560px 留白 → 书页底牌卡（含 `company.md` 正文展开）+ 红线悬停「调整」+ 3 列水平协作策略条。
- 失败路径 User Stories：
  - 0 会话进入档案室/底牌：显示诚实单按钮空态，不崩溃、不报错。
  - 档案室某份过程稿不可读或无 `final.md`：右栏原位展示降级提示，不阻塞左侧列表继续切换。
  - 总部交办条存在未发送草稿：复用 `HqStarterConflictModal` 确认后才覆盖。
  - multi-node 缺 `selfSessionId` 时点击就地采纳：走既有 fail-closed 提示，不回退到 `primaryId`。
- Schema / 硬不变量：
  - `vendor/dsh/` 零字节改动；`sidebar.panellist` 恰好 3 条（20–22），`sidebar.footer.action` 恰好 1 条（档案室）；四页独立 `main` key 与 `shell.overlay` headless observer 保持不变。
  - 所有可见文本 `zh` + `en` 对称住 `locales.zh.ts` / `locales.en.ts`，`en` 档零 CJK 残留。
  - CSS 守 `0.5px`、`<= 500` 字重、零裸 hex、零 `--dsw-alias-bg-layer-2`、WCAG AA `>= 4.5:1`。
- 预约定公开 Seam（抓什么 / 漏什么 / 耗时）：
  - `tests/client/ux/company-hq-ia-02.spec.ts` + `tests/client/ux/company-hq-full-screen-ux.spec.ts`（抓左栏 3+1 注册/HMR 卸载、原位阅卷、就地采纳、交办条、角色快切与原位档案、底牌正文与红线调整、3 列策略；~5s）。
  - `checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check`（zh & en，抓真浏览器几何、对比度、左下档案室点击与 EN 清洁度；~90s）。
- Out of Scope：0 会话 Host 按工作区根读 `.dsh-company/`；改动上游 `ui-sidebar` CSS；改动既有 5 个未提交 window-handoff 文件。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm exec vitest run tests/client/ux/company-hq-full-screen-ux.spec.ts tests/client/ux/company-hq-ia-02.spec.ts` | 左上 `sidebar.panellist` 恰好 3 条、左下 `sidebar.footer.action` 注册档案室且 `dispose()` 零残留；档案室原位阅卷与溯源/专注阅读可用且不调 `openFinal`/`openMotion` 踢人；总部交办条与就地采纳可用；角色卡 `[默认]` 标、专页 6 角色快切与原位档案可用；底牌正文展开与红线定向调整可用 | 档案室仍留在 `sidebar.panellist`、点成品仍强踢回聊天、规矩建议无就地采纳、底牌丢失正文或缺少 `[默认]` 标时测试红 |
| `pnpm build:client && pnpm typecheck && pnpm lint && pnpm verify && pnpm test` | 全部 client/host/repo 单测、类型检查、lint 静态审计与 56 门 verify（除既有 dist-freshness 警告）全绿，`vendor-clean` PASS | 任一单测、类型、样式守卫或门禁失败 |
| `source tools/dev/env.sh && tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check && tsx checks/lanes/ui-scene.entry.ts --isolated --lang en` | 真浏览器 zh/en 全通过：左下档案室可点且原位渲染、390/1024/1440 零溢出、对比度合规、EN 零 CJK 残留 | 任一页面溢出、命中失败、对比度不达标或 CJK 泄漏即 FAIL |

## 关闭条件

- 4 个垂直切片全部落地、测试与真浏览器 zh/en 全绿、独立双轴盲审（Standards+Spec）均 `BLOCKER=0`、`notes/implemented/feature/2026-12-31-hq-full-screen-ux.md` 与活文档同 diff 更新、本卡与研究目录同变更归档。

## 落地证据

- 改了哪些系统面（路径）：`packages/company-pack/src/lib/company/charter-docs.ts`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/locales.{zh,en}.ts`、`packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts`、`packages/company-pack/src/client/startup/StrategyPanel.{tsx,module.css}`、`packages/company-pack/src/client/ux/{company-hq-slots.tsx,company-hq.tsx,company-hq.module.css,hq-archive-reader.tsx,hq-governance-sections.tsx,hq-loaders.ts,hq-overview-sections.tsx,hq-workshop.tsx,register-s3-ux.ts}`、`probes/browser-visual/cdp-probe.ts`、`tests/client/ux/company-hq-full-screen-ux.spec.ts`、既有 `tests/client/**`、`docs/contracts/client-ui.md`、`packages/company-pack/src/README.md`、`README.md`、`notes/implemented/feature/2026-12-31-hq-full-screen-ux.md`。
- 实跑命令与结果：`pnpm exec vitest run tests/client/ux/company-hq-full-screen-ux.spec.ts tests/client/ux/company-hq-ia-02.spec.ts`、`pnpm build:client && pnpm typecheck && pnpm lint && pnpm verify && pnpm test`、`source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check`、`source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --lang en --audit-layout`。
