---
name: company-ui-change-definition
description: Use when adding or changing any company Web UI string, panel, tab, card, layout rule, interaction, or host client-visible error. Enforces the 6-Axis UI/UX Definition of Done (States, Geometry, Isolation, Interaction, Seams, Vendor Boundary) + vertical-slice sizing.
---

# Company UI/UX 改动的完成定义（6 轴 DoD）

适用：任何触碰 `packages/company-pack/src/client/**` 或面向客户端的 `src/lib/` / `src/host/` 报错文本的变更。规则家 = [client-ui.md](../../../docs/contracts/client-ui.md) · [testing.md](../../../docs/testing.md)；收尾 = [close-out-definition](../close-out-definition/SKILL.md)。

## 1. 垂直切片护栏

单提交 `packages/company-pack/src/client/` 建议 **≤ 15 文件且 ≤ +800 行**；更大改动按「Host/Lib 读模型 → Client 槽位接线 → 样式与真浏览器验证」垂直拆片。

## 2. 六轴核对清单

1. **States（多态与旧数据）**：0 工作区/0 会话冷启不静默跳走；读盘失败不卡加载态；兼容旧中文键 `meta.md` 与日期前缀 slug。
2. **Geometry（视口/对比度/几何）**：`1440×900`/`1024×800`/`390×844` 与窄右栏（`300–338px`）Light+Dark 零横向溢出；长串 `min-width: 0; overflow-wrap: anywhere`；flex 头 `flex: none`；`[role="tablist"]` 禁自身 `overflow-x: auto`；WCAG AA `>= 4.5:1`；`z-index < 1000`。
3. **Isolation（四维隔离与保活）**：`standard` 零公司泄漏；次盘 `ws-secondary` 全链路锚定本盘；子代理沿父链判根；已归档父子树退出消费面；`keepMounted: true` 面板切会话重置局部状态。
4. **Interaction（键盘/焦点/防呆）**：未发送草稿覆盖前确认；插值/新建会话后焦点归还 composer；`StrategyPanel` 失败后重置清脏草稿；树/菜单支持方向键；`en` 模式（含 Host 错误）零 CJK 残留。
5. **Seams（单一架构缝）**：文案 `zh`+`en` 对称住 `locales.ts`；新槽位走 `registerCompanySlot` + `withCompanySessionGuard`；仓走 `createScopedStore`；`resources.register` `open()` 禁调 `locale.bind()` 且失败带 `companyKey`；禁内联 `position: fixed`/裸 hex/高 `zIndex`。
6. **Vendor Boundary**：**`vendor/dsh/` 绝对零改动**；上游缺口走包内只读降级并在 `docs/contracts/client-ui.md` §3 登记退役条件。

## 3. 必跑验证

1. `set -o pipefail && pnpm build:client && pnpm lint && pnpm typecheck`
2. `set -o pipefail && pnpm test tests/client`
3. 触及布局/交互/页签时跑 `source tools/dev/env.sh && tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check && tsx checks/lanes/ui-scene.entry.ts --isolated --lang en`（涉金样另跑 `--isolated --expected`）。
