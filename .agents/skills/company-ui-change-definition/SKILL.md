---
name: company-ui-change-definition
description: Use when adding or changing any company Web UI string, panel, tab, card, layout rule, interaction, or host client-visible error. Enforces the 6-Axis UI/UX Definition of Done (States, Geometry, Isolation, Interaction, Seams, Vendor Boundary) + vertical-slice sizing.
---

# Company UI/UX 改动的完成定义（6 轴 DoD）

适用：任何触碰 `packages/company-pack/src/client/**`（面板、页签、卡片、样式、交互接线、文案字典）或面向客户端的 `src/lib/` / `src/host/` 报错文本的变更。

> 规则家 = [client-ui.md](../../../docs/contracts/client-ui.md) · [testing.md](../../../docs/testing.md)；收尾 = [close-out-definition](../close-out-definition/SKILL.md)。

## 1. 垂直切片规模护栏（防大爆炸）

- 单个 UI/UX 提交在 `packages/company-pack/src/client/` 建议 **≤ 15 个文件** 且 **≤ +800 行**。若触及更大范围，按「Host/Lib 读模型 → Client 槽位接线 → 样式与真浏览器验证」拆为独立可验收的垂直小切片。

## 2. 六轴核对清单（缺一不可）

1. **① 多态与旧数据矩阵（States）**：
   - 验证冷启动 **0 工作区 / 0 会话**（不静默跳走）、读盘失败不卡在 `加载中…`/`Reading…`、空白会话命令回执、以及真实旧盘中文键 `meta.md`（`类型`/`结果`/`一句话结论`）与日期前缀 slug（`YYYY-MM-DD-foo` ↔ `foo`）。
2. **② 视口、对比度与几何（Geometry）**：
   - `1440×900`、`1024×800`、`390×844` 与窄右栏（`300–338px`）下 Light + Dark 双主题：零横向溢出、长不可断行字符串换行（`min-width: 0; overflow-wrap: anywhere`）、flex 列头部 `flex: none`、`[role="tablist"]` 禁自身 `overflow-x: auto`、WCAG AA 对比度 `>= 4.5:1`、全局 `z-index < 1000`。
3. **③ 四维隔离与保活（Isolation）**：
   - 非公司 `standard` 会话零公司菜单/`@` 补全/Chrome 泄漏；次工作区（`ws-secondary`）全链路锚定本盘；子代理沿父链判根（含 `preset: 'subagent'` 与 `agentTeam.members` 身份覆盖）；已归档父会话整棵子树退出消费面；`keepMounted: true` 面板切会话/地址重置局部状态。
4. **④ 键盘、焦点与防呆交互（Interaction）**：
   - 动作不拦截未发送草稿（覆盖前确认）；Menu 插值 / 空白会话点「新建会话」后焦点归还 composer；`StrategyPanel` 保存失败后点重置清空脏草稿；树/菜单支持键盘方向键；`en` 模式下包含 Host 错误回执零 CJK 残留。
5. **⑤ 单一架构缝合规（Seams）**：
   - 文案 `zh`+`en` 对称住 `locales.ts`（`src/lib/` 返 `{ key, params }`，Host 返 `CompanyLanguage.text`）；新槽位走 `registerCompanySlot` + `withCompanySessionGuard`；工作区/会话仓走 `createScopedStore`；`resources.register` `open()` 禁调 `locale.bind()` 且失败携带 `companyKey`；禁写 `.tsx`/`.ts` 内联 `position: fixed` / 裸 hex / 高 `zIndex`。
6. **⑥ 平台边界（Vendor Boundary）**：
   - **绝对铁律：`vendor/dsh/` 零字节改动**；遇上游缺口走包内只读降级并在 `docs/contracts/client-ui.md` §3 登记退役条件，确认其依赖的 DOM 钩子心跳未破。

## 3. 必跑验证与完成判据

1. `set -o pipefail && pnpm lint && pnpm typecheck`（覆盖 R2/R3/R4/R5 架构缝与 TS 契约）。
2. `set -o pipefail && pnpm test tests/client`（含 `client-css.spec.ts`、`company-panel-contract-generator.spec.ts`、`company-ui-journeys.spec.ts`）。
3. 触及布局/交互/页签时实跑隔离真浏览器：`source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check && node checks/lanes/ui-scene.entry.mjs --isolated --lang en`。
4. 修改注册/文案若涉及 `ui-expected` 金样，同 diff 核对 `--isolated --expected`；只报告实际跑通的命令。
