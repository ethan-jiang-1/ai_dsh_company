---
status: 已结
opened: 2026-12-31
---

# 推敲：档案室搜索提示与 390px 单角色专页的容器宽度预算

> 立卡：2026-12-31 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审，Standards+Spec BLOCKER=0）
>
> **结论/去向**：note — [Note](../../../notes/implemented/feature/2026-12-31-hq-container-width-budgets.md)

**问题与期望结果：** 1440×900 下档案室搜索框稳定只有 158px，而 placeholder 全文用同字体量到 ~304px，只露出「搜索成品、结论或高管（」；390×844 单角色专页顶栏的 `.wk-hq-role-crumb` 被挤到 68×229px，6 个角色快切变竖排，`返回公司角色` 折两行、`/` 独占一行，公司盘菜单 234px 侧压、页头高 285px。期望两者都在真实容器宽度内有确定的响应式策略。

**当前情况：** [研究题名页](../research/ui-e2e-adjustment-audit/README.md) C1/C13 有真实浏览器量测截图；`company-hq.module.css` 的 `.wk-hq-archive-search` 为 `flex:1 1 220px; min-width:160px`，`.wk-hq-top-crumb-left` 的 `flex:1 1 auto` 与右列 `flex:none` 在 390 下被压到 68px。两者 `document.documentElement.scrollWidth` 仍等于视口（无横向溢出），所以横向溢出型门禁抓不到内部挤压。

**下一步：** 先做 CSS 注入实验验证两条候选：搜索框能否在不换行的同时获得可用宽度，或把完整提示移到 helper/title；390 顶栏让 crumb 换行 / topLeftExtra 独占一行是否恢复。再落实现与回归。

## 范围与排除项

- **范围内**：档案室工具栏搜索 placeholder/辅助提示与最小宽度；`HqHeader` 在 `max-width:620px` 的 top crumb 换行与单角色专页 `topLeftExtra` 的宽度；对应真实浏览器断言（1440 搜提示、390 角色专页）与 CSS 守卫。
- **排除项**：不改 archive 搜索语义/数据；不改所有其他页面的 390 版式；不引第三方响应式库；不靠隐藏横向溢出掩盖。

## 已知与未决

- 6 轴 DoD 写 `390×844` 属于支持宽度；现有 `ui-scene --audit-layout` 不点亮单角色专页的 390 视图。
- placeholder 的完整 string 承担 `aria-label`；别为了缩短丢掉对读屏/键盘用户的 `/`、↑↓ 提示。候选：短 placeholder + 完整提示放 helper 或用 `title`/辅助可见文本。

## What 契约

- **Current -> Desired**：空 placeholder 在 158px 被切成半句、截图量测 304 vs 158；390 角色专页顶栏 68×229 的竖排 crumb 与 285px 页头 → 搜索框在 1440 的占位符和提示完整可读（或提示不依赖 placeholder）；390 时 top crumb 能按行换行、角色快切换行但横向布局，页头不再被挤成 68px 列。
- **失败路径 User Stories**：① 1440 下用户能看到/读屏能获知 `按 / 聚焦，↑/↓ 连翻`（不丢快捷键）；② 1024/960 时搜索栏不冒出横向滚动；③ 390 从公司角色 → CEO 专页，全部 6 个 switch 仍可点、`返回公司角色` 不拆字；④ 空结果、focusReader 状态不破。
- **Schema / 硬不变量**：保留全部 locale 文案语义（只短的 placeholder 可换，完整 hint 仍 accessible）；`document.documentElement.scrollWidth <= innerWidth`；不新增 `position: fixed`；不改 `role=tablist` 的既有规则；布局不依赖 JS 测量。
- **预约定公开 Seam**：`company-hq.module.css`（search/ toolbar/top-crumb/role-crumb）与 locale 的搜索文案；测试入口 `pnpm test tests/client/ui/client-css.spec.ts tests/client/ux/company-hq-full-screen-ux.spec.ts` + 真实浏览器 `checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check`（补 390 专页断言）。
- **Out of Scope**：其余页面/活动面板的宽度预算；视觉重设计；任何 Host/Server 逻辑。

## 方案与取舍

候选 A：仅加 `min-width` 让搜索框 260px，可能把工具栏折两行（需要实测 1440/1024/960/1380）；候选 B：拆搜索 copy（短 placeholder + title/aria 全 hint + 可见 helper），不改布局。390 顶栏：`@media(max-width:620px)` 让 `.wk-hq-top-crumb` `flex-wrap:wrap` 且 left 占满行，未定价前用注入 CSS 验。选择以「不挤压、不引入新断裂」为准，不保「单行」这个伪约束。

## 事实与读者

- 事实（新增/修改）：搜索 hint 的可读形式与宽度；390 顶栏换行策略。
- 唯一入口：`locales.{zh,en}.ts` 的 `hq.archive.searchHint`；`company-hq.module.css` 的 archive toolbar / top-crumb / role-crumb。
- 读载体 / 写载体：只读界面；无数据写盘。
- 环境坏法：1440/1280/1024/960/390；中文长文案与英文长文案；`focusReader` 切换；键盘 tab 顺序。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm test tests/client/ui/client-css.spec.ts tests/client/ux/company-hq-full-screen-ux.spec.ts` | 短 placeholder / 完整 hint 的可达方式存在；TSX 不再依赖被截断的 placeholder；新 layout hook/class 的 CSS 守卫有断言 | 恢复长的 placeholder 或删完整 hint 即红 |
| `source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` | 1440 搜索框完整显示 hint（若靠 helper）；390 单角色专页 top crumb 不再 68px 竖排；无横向溢出 | 保持旧 CSS 或只测旧 viewport 即红 |
| `pnpm build:client && pnpm lint && pnpm typecheck && pnpm verify` | 构建、lint、typecheck、门禁全绿 | 样式/类型/文档规则破即红 |

## 落地证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.module.css`、`tests/client/ui/client-css.spec.ts`、`docs/contracts/client-ui.md` 与 `notes/implemented/feature/2026-12-31-hq-container-width-budgets.md`。
- 实跑：`pnpm test tests/client/ui/client-css.spec.ts tests/client/ux/company-hq-full-screen-ux.spec.ts`（通过）；`pnpm verify`（ALL PASS）；真窗量测：1440 输入宽 428、1280 为 396（placeholder 304 均完整），390 role-crumb 342×89、页头 179（原 68×229、285），1024/960/768 无横向溢出。

## 关闭条件

- 1440 搜索 hint 与 390 角色专页均有量测/截图与可执行门禁；`pnpm verify` 全绿；独立盲审 `BLOCKER=0`；Note 同 diff 写成并归档。
