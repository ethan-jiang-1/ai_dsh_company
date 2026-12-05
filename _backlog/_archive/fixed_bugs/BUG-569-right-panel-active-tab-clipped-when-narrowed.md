---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-569：右栏收窄后活动页签被裁出可视区且不自动滚入，当前页签不可识别、关闭 X 不可点

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：Note notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md
>
> 审查：agent — 独立只读盲审两轮（首轮 8 阻断 + 复审 4 阻断，全部修复后归档）
>
> 运行面：**vendor**（DSH `ui-dockkit` 页签条 + `ui-sidebar-right`）；公司包只提供页签与内容。修复只能走上游提案或包内降级。

## 症状

1. 在同一会话右栏依次打开「作战室」「开始」「档案室 → 打开一份终稿」，活动页签为 `final.md`（共 3 个页签）。
2. 把右栏向左拖窄（648 → 338px）后：页签条可视宽度 181px、`scrollWidth=320`、`scrollLeft=0`；活动 `final.md` chip 位于 `x=1333–1433`，完全落在可视区 `[1113,1294]` 之外。顶栏只剩「作战室」和半个「档案室」，**内容区却正常显示 final.md**。
3. 用户看不到“当前是哪个页签”，也点不到它的关闭 X；2 个页签且活动为「档案室」时，其关闭 X 同样越过右边界。等待 2s 不自愈，只有点击另一个可见页签后 strip 才 scroll-into-view。

## 运行面

`vendor`：`vendor/dsh/packages/client/ui-dockkit/src/components/TabPanel.tsx`（页签条 scroll-into-view 只在点击/激活时触发）、`vendor/dsh/packages/client/ui-sidebar-right/`（宽度变化路径）。

## 复现

```text
1. 1440×900 打开公司会话 → 打开右侧边栏 → 作战室 → 页签条 + → 开始 → 档案室 →「打开」一份已发布终稿（3 页签，活动 final.md）。
2. 拖右栏左分隔条，把右栏从 648px 收窄到 ~338px。
3. 观察页签条：活动 final.md chip 完全在裁剪区外；内容仍是 final.md。
   DOM 度量：strip clientWidth=181、scrollWidth=320、scrollLeft=0；活动 chip x=1333，strip 右缘 1294。
```

截图：`runtime/uxprobe/shots/panel-002-narrow-after.png`（最直观）、`panel-003-narrow-archive-list.png`。

## 根因与证据

- `TabPanel.tsx` 的页签条在窄栏内是“被裁剪 + 可横向滚动”的容器；代码只在页签点击/激活时把活动 chip 滚入视野，宽度变化（resize / 分隔条拖拽）不会重新计算 `scrollLeft`。
- 实测 `activeInsideStrip=false`、等待 2s 不变；点击任一可见页签后 `scrollLeft` 才变化（`panel-001-narrow-open-resource.png` 的对照）。
- 与 BUG-556（split 顶掉当前页签）、BUG-560（segmented control 窄容器错位）不是同一条：本场未 split，窄栏内两个 segmented 均正常排开。

## 失败类与同类排查

- 失败类：布局变化后状态可见性失效（scroll-into-view 只挂在事件上、不挂在几何变化上）。
- 同类：DockKit 的多 pane 分割条、全屏切换、窗口 resize 都可能触发同一缺口；公司包内 `openTab`/`split` 路径只是调用方。
- 未覆盖轴：float/unfloat 下的窄浮层；1100/900 视口（panel 代理未补跑）。

## 修复方案与范围

- **上游提案**：DockKit 的 tab strip 在 `ResizeObserver`/容器宽度变化时把 `[aria-selected="true"]` 滚入可视区（或提供溢出菜单/保证 close 常驻）。
- **包内降级（可做）**：公司页签打开/激活后经公开 `sidebarRight` API 或一次性 `scrollIntoView` 把活动 chip 拉回；不改 vendor。
- 不改 `vendor/dsh/` 任何字节；需要时提交上游 issue/补丁建议。

**本批落法（2026-12-05，包内降级）**：`packages/company-pack/src/client/wiring/dock-tab-strip-in-view.ts` 用 `ResizeObserver` 观察 `[data-dockkit-strip-tabs]`，活动 chip 越界时按 vendor 同一套 24px 渐隐带写 `scrollLeft`；只补几何响应，不接管点击/激活，页签条仍归 dockkit。上游建议（留在本卡）：`useActiveChipInView` 应把容器尺寸纳入依赖。退役条件见 `notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md` 的「后果」节。

## 已修判定

把右栏拖窄到 300–350px 后：活动页签始终在可视区内（或出现可点开的溢出菜单），其关闭 X 可见可点；无需先点别的页签。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/dock-tab-strip-in-view.ts`、`packages/company-pack/src/client/index.ts`
- 红：`pnpm test tests/client/wiring/dock-tab-strip-in-view.spec.ts`（把 `activeChipScroll` 的两条越界分支改成恒 `undefined` 后实跑：5 failed / 2 passed，活动 chip 与安装器用例红）
- 绿：`pnpm test tests/client/wiring/dock-tab-strip-in-view.spec.ts`（修复后 7 passed）
- 提交：commit 41cf4183
- 真浏览器：`node runtime/uxprobe/panel-17-repro-narrow-tab.mjs`（648→338px 收窄后 `ACTIVE VISIBLE INSIDE STRIP: true`、`ACTIVE CLOSE VISIBLE: true`；修前同探针为 false/false）
