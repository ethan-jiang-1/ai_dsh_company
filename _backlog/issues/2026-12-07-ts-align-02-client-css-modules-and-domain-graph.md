---
status: 待落地
opened: 2026-12-07
---

# 推敲：[2/3 · Phase 2] Client 反膨胀架构收敛：styles.ts（3,374L）迁 CSS Modules（lightningcss）与清零 151 条跨域依赖及 10 对环

> 立卡：2026-12-07 ｜ 状态：待落地 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否
>
> **结论/去向**：note — `notes/implemented/architecture/<YYYY-MM-DD>-ts-align-phase2-client-css-modules-and-domain-graph.md`（待授权实施，交付时同 diff 落盘）

**问题与期望结果：** 实盘扫描揭示 [packages/company-pack](../../packages/company-pack/AGENTS.md) 客户端存在比常规认知重得多的结构反膨胀债务：① 原 `styles.ts`（已拆为 [global.css](../../packages/company-pack/src/client/ui/global.css) + 29 份 `*.module.css`）曾膨胀至 `3,374` 行（含 `3,311` 行内联 CSS-in-JS 字符串 + `41` 个宿主 DOM/根选择器/@keyframes），根虽已安装 `lightningcss` 但 [tsdown.config.ts](../../packages/company-pack/tsdown.config.ts) 未接入 `*.module.css` 与 `data-plugin` 卸载管线；② 按 [`verify-client-domain-graph.ts`](../../vendor/dsh/scripts/verify-client-domain-graph.ts) 扫描 `src/client/` 96 个文件（9 个域目录），存在 **`151` 条跨兄弟域引用**（50 条纯类型 + 101 条值引用）与 **`10` 对直接双向环**（`cultivation <-> tabs/data/ux`、`data <-> wiring/ux`、`startup <-> ux`、`tabs <-> ui/ux`、`ui <-> ux`、`ux <-> wiring`）。期望在**硬前置依赖 [1/3 卡（已结）](../_archive/settled_issues/2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md)** 已结归档且不改变对外 UI/UX 行为、不改动 `vendor/dsh/` 一字节的前提下，将 `tsdown` 接入 `lightningcss`（保持 `sourcemap: false` 防 BUG-220），把 `styles.ts` 拆解为 `global.css` + 域级 `*.module.css`，建立 `src/client/contract/` 并通过依赖倒置将 `src-layering` 冻结的 `151` 条跨域边与 `10` 对环一次性清零。
**当前情况：** 本卡源自已定性调研 [typescript-alignment-with-vendor-dsh](../research/typescript-alignment-with-vendor-dsh/README.md)（[实盘审计](../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-language-and-engineering-audit.md) · [重构蓝图](../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-alignment-architecture-and-roadmap.md)）；**硬前置依赖 [1/3 工具链/Lint/停血卡](../_archive/settled_issues/2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md) 已结归档**（已冻结 `151` 条跨域债务且完成 Vitest `forks` 底座）。全仓有 10+ 份单测直接导入或正则检查 `styles.ts`，且 [client-bundle.mjs](../../tools/lib/core/client-bundle.mjs) 当前只哈希 `.ts`/`.tsx`。
**未决问题：** 待用户确认授权启动卡 2，以及确认 [重构蓝图 §6](../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-alignment-architecture-and-roadmap.md) D3（`41` 处宿主 DOM/根选择器收敛到 `global.css`，组件私有 `.wk-*` 迁入 `*.module.css`）。
**下一步：** 卡 1 归档并获批后按 Step 1–Step 7 推进；严守“按纠缠子状态机拆模块，不为凑 400 行浅拆 `company-hq.tsx` / `company-resources.tsx`”。

---

## 范围与排除项

### 纳入本卡（Phase 2 · Client CSS Modules + 域分层拓扑清零）
1. `packages/company-pack/tsdown.config.ts` 接入 `lightningcss` CSS Modules 与全局样式注入管线（`data-plugin="dsh-company-pack"` 对接 DSH [`entry-lifecycle.ts`](../../vendor/dsh/packages/client/modules/src/client/entry-lifecycle.ts) `removeOwnedStyles`，保持 `sourcemap: false`），新增 `css-modules.d.ts`（在 `src/client/` 内）并在 `tools/lib/core/client-bundle.mjs` 将 `.css` 纳入构建指纹；
2. 建立 Layer 0 `src/client/contract/`（位于 `packages/company-pack/` 内），沉淀 50 条纯 `import type` 接口与客户端横切共享原语，分流零 DOM 常量进 `src/lib/`；
3. 通过依赖倒置 + Layer 2 `src/client/index.ts` 唯一装配，解除全部 10 对双向环与 151 条跨兄弟域引用，清空并删除卡 1 冻结的跨域白名单基线（永久 0 债）；
4. 拆解 `src/client/ui/styles.ts`（3,374L）：41 处宿主 DOM/`:root`/`@keyframes` 规则迁入 `src/client/ui/global.css`，20+ 组 `.wk-*` 组件样式拆入对应域目录的 `*.module.css`（保持全部 `--dsw-*` token、`@media (hover: hover)` 与 WCAG AA 对比度），移除 `checks/lib/company-static-audit.mjs:647` 对 `styles.ts` 的硬编码特判；
5. 迁移全部 10+ 依赖 `styles.ts` 的 UI/对比度/HMR 测试，并以 `coverage-ratchet --rename/--drop` 守住覆盖率只升不降，完成双语双主题真 Chromium 与五重门禁验证。

### 明确排除项
- **严禁改动 `vendor/dsh/` 受控文件一字节**（[policy.md §P0](../../docs/policy.md)）；
- 不在本卡改写 [company-hq.tsx](../../packages/company-pack/src/client/ux/company-hq.tsx)（2,032L）与 [company-resources.tsx](../../packages/company-pack/src/client/ux/company-resources.tsx)（1,509L）的业务交互语义（仅在确需解环时抽离无状态类型/小组件，绝不为压行拆出浅模块）；
- 不在本卡批量迁移 `248` 份存量维护脚本（留给 [3/3 卡](./2026-12-07-ts-align-03-maintenance-scripts-to-ts.md)）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同与实现 Note：[docs/contracts/client-ui.md](../../docs/contracts/client-ui.md)、[packages/company-pack/src/README.md](../../packages/company-pack/src/README.md)、[2026-11-23-client-static-guards-and-contract-sweep.md](../../notes/implemented/testing/2026-11-23-client-static-guards-and-contract-sweep.md)、[2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md](../../notes/implemented/testing/2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md)；
  - `notes/rejected/` 全树（5 篇）：无冲突禁区（CSS Modules 原在 `styles.ts` 头注记作「样式量增长到确需作用域隔离时再回头接」，如今已达 3,374L 明确触发该重评条件）；
  - 本仓一手工况解剖（41 个全局选择器与 Top 25 跨域目标模块表）：[实盘审计 §5](../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-language-and-engineering-audit.md)。

---

## 详细重构步骤与实施细则

> 硬前置条件：确认 [1/3 卡](../_archive/settled_issues/2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md) 已结归档。按 Step 1 → Step 7 顺序推进。

### Step 1 · `tsdown.config.ts` 接入 `lightningcss` CSS Modules + 构建指纹纳管 `.css`
1. **升级 [packages/company-pack/tsdown.config.ts](../../packages/company-pack/tsdown.config.ts)**：
   - 对照 [`vendor/dsh/packages/client/tsdown.client.ts:866-926`](../../vendor/dsh/packages/client/tsdown.client.ts) 接入两枚轻量化内联插件（仅在本包 `client` 构建半启用）：
     - `dsh-css-modules-inline`：解析 `*.module.css`，经 `lightningcss` `transform({ cssModules: { pattern: '[hash]_[local]' }, minify: true })` 编译作用域类名，并产出运行期 `<style data-plugin="dsh-company-pack" data-plugin-css="...">` 注入代码与 export classMap；
     - `dsh-css-global-inline`：解析非 module 的 `*.css`（如 `global.css`），压缩并同样以 `data-plugin="dsh-company-pack"` 注入；
   - **严守 BUG-220 与 `client-halves` 契约**：保持 `sourcemap: false`（tarball `files` 不带 `.map`）；保持 `window.__ModuleLoader__.load({ id: 'dsh-company-pack', factory })` 外壳与 `external` 白名单不变；验证当 DSH [`entry-lifecycle.ts`](../../vendor/dsh/packages/client/modules/src/client/entry-lifecycle.ts) 调用 `removeOwnedStyles('dsh-company-pack')` 或插件 `dispose()` 时，全部注入 `<style>` 自动卸载零残留。
2. **补齐客户端 CSS 类型声明**：在 `src/client/`（`packages/company-pack` 内）新建 `css-modules.d.ts`（`declare module '*.module.css' { const classes: Readonly<Record<string, string>>; export default classes }` 及 `*.css` 模块声明），确保 [`tsconfig.client.json`](../../packages/company-pack/tsconfig.client.json) 与 Vitest `*.spec.ts` 零报错解析 CSS 导入。
3. **升级 [tools/lib/core/client-bundle.mjs](../../tools/lib/core/client-bundle.mjs)**：
   - 修改 `walkSources`（原第 48 行仅收 `.ts`/`.tsx`），新增 `.css` 文件纳入 SHA-256 输入指纹；
   - 补写负例单测验证：修改任意 `*.module.css` 或 `global.css` 后未重跑 `node tools/dev/build-client.mjs` 时，`clientBundleProblem` 必须报 `stale`（杜绝 BUG-296 复发）。

### Step 2 · 建立 Layer 0 共享契约层 `src/client/contract/`（削减 ~115 条跨域边）
1. **将 50 条纯类型跨域引用全部收归 `src/client/contract/`**（仅导出 TypeScript `interface`/`type` 与纯常量标签，绝不引入 React 组件状态或跨领域运行时实现）：
   - `Cultivation` 相关接口（`cultivation-data.ts` 10 条类型引用、`cultivation-context-data.ts` 4 条类型引用、`compose-intent-store.ts` 3 条类型引用）；
   - `Data` / `Tabs` / `Wiring` / `Startup` / `UI` 相关契约接口（`float-geometry.ts` 7 条类型、`deliverables-focus-store.ts` 3 条类型、`hub-subview-store.ts` 4 条类型、`attention-registry.ts` 4 条类型、`startup-store.ts` 2 条类型、`company-slot-register.ts` 2 条类型、`attention-history.ts` 2 条类型、`use-company-data.ts` 2 条类型等）。
2. **分流 8 个高扇入运行时共享模块**（遵循「零 DOM 归 `src/lib/`、Client 横切原语归 `src/client/contract/`」）：
   - 迁移纯数值/常量模块（如 `data/read-limits.ts` 7x 引用）至 `src/lib/shared/`（不依赖浏览器 DOM）；
   - 将真正横跨 `>=3` 个 Client 域的底层客户端基础设施迁入 `src/client/contract/`：
     `workspace-text.ts`（17x 引用）、`RoleBadge.tsx`（12x 引用，或将其纯角色徽标原子视图下沉 `contract/role-badge.tsx` + `role-badge.module.css`）、`workshop-sessions.ts`（6x 引用）、`company-slot-register.ts`（4x 值引用）、`sidebar-right-guard.ts`（6x 引用）、`attention-history.ts`（4x 值引用）、`list-separator.ts`（5x 引用）、以及从原 `styles.ts` 抽出的无 CSS 模板纯 DOM 属性同步函数 `syncConversationPaneRole` / `clearConversationPaneRoles`（迁至 `contract/pane-role.ts`）。

### Step 3 · 依赖倒置解开全部 `10` 对双向环与剩余 `~36` 条值边，清零跨域债务
1. **逐对拆除全部 10 对双向环**（`cultivation <-> tabs`、`cultivation <-> data`、`cultivation <-> ux`、`data <-> wiring`、`data <-> ux`、`startup <-> ux`、`tabs <-> ui`、`tabs <-> ux`、`ui <-> ux`、`ux <-> wiring`）：
   - **原则**：兄弟域（Layer 1）之间禁止互相 `import` 运行时动作/弹窗/Tab 组件；所有跨兄弟域跳转与动作（例如：`ux/company-hq` 调用 `cultivation` 面板/动作、`tabs` 打开 `ux/company-resources` 动议、`cultivation` 打开 `tabs` 交付物、`startup/StrategyPanel` 跳转 `ux` HQ、`ui` 调用 `data` 或 `ux`）全部改为接收 `contract/` 定义的动作回调或槽位句柄；
   - 由 **Layer 2 唯一装配入口 [`packages/company-pack/src/client/index.ts`](../../packages/company-pack/src/client/index.ts)** 注入并连线各兄弟域实例。
2. **清零并删除卡 1 冻结的跨域白名单基线**：运行 `pnpm verify`，确认 `src-layering` 中的 `verify-client-domain-graph` 实测跨越边数从 `151 → 0`，删除卡 1 暂留的跨域白名单文件或清空锁定为永久 `0` 条豁免。

### Step 4 · 拆解 `styles.ts`（3,374L）为 `global.css` + 域级 `*.module.css`
1. **全局与宿主选择器精确分流至 `src/client/ui/global.css`**：
   - 迁移 `styles.ts` 中实测的 **`41` 个全局 / 宿主 DOM / `@keyframes` 规则**：`:root` 布局变量、`body::before` 顶栏角色色条（`:root[data-wk-role]`）、`[data-slot='sidebar.brand.name']`、`span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand])` 隐藏官方 Hero 副标题、`[data-sidebar-right-guide]` 空态引导隐藏、`[data-conversation-content][data-conversation-session]` 分屏角色隔离、`@keyframes wk-edge-draw|wk-edge-flow|wk-node-in|wk-slide-in`、`@media (prefers-reduced-motion: reduce)` 等；
   - **严禁丢失**：保留全部 `16` 处 `@media (hover: hover)` 包装（BUG-611 防触摸粘滞悬停）与全部 `--dsw-*` 平台令牌（零硬编码十六进制色值，守 [`client-ui.md`](../../docs/contracts/client-ui.md) 红线）。
2. **20+ 组组件私有样式按所属域拆入 `*.module.css`**：
   - 按域归位（保持作用域隔离类名替换手写 `.wk-*` 字符串拼接）：`ux/company-hq.module.css`（`.wk-hq*`）、`ux/board-decision-card.module.css`（`.wk-decision*`）、`ux/signoff-card.module.css`（`.wk-signoff*`）、`ux/company-resources.module.css`（`.wk-resource*`）、`ux/company-turn-tail.module.css`（`.wk-turn*`）、`ux/session-chrome.module.css`（`.wk-session*`）、`cultivation/cultivation.module.css`（`.wk-cultivation*`/`.wk-cult*`）、`tabs/ops-hub.module.css`（`.wk-ops*`/`.wk-dossier*`/`.wk-task*`）、`tabs/dag-panel.module.css`（`.wk-dag*`/`.wk-node*`/`.wk-edge*`）、`tabs/company-tabs.module.css`（`.wk-tab*`/`.wk-row*`）、`preset-picker/preset-picker.module.css`（`.wk-preset*`）、`startup/strategy.module.css`（`.wk-strategy*`）、`ui/tool-cards.module.css`（`.wk-delegation*`）等；
   - 注意：部分测试或浏览器审计脚本（如 [`probes/browser-visual/cdp-probe.mjs`](../../probes/browser-visual/cdp-probe.mjs)）若按 `[data-company-*]` 属性或 `.wk-*` 定位节点，迁移前逐一排查测试与探针依赖——**优先把定位语义挂在稳定 `data-company-*` 属性而非耦合哈希类名**，同时守住 [`testing.md`](../../docs/testing.md) 禁组件单测锁类名纪律。
3. **清理 `styles.ts` 与静态审计特判**：删除旧 `styles.ts` 单体字符串，移除 [`checks/lib/company-static-audit.mjs:647`](../../checks/lib/company-static-audit.mjs) 针对 `styles.ts` 的硬编码特判。

### Step 5 · 迁移 10+ 样式/对比度/HMR 测试并守住覆盖率棘轮
1. 更新受影响测试套件：
   - `tests/client/ui/style-lifecycle.spec.ts`：证明真实挂载后注入带 `data-plugin="dsh-company-pack"` 的 `<style>`，并在 `dispose()` / `removeOwnedStyles` 时清理干净无残留；
   - `tests/client/ui/styles-contrast.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/ui/brand.spec.ts`、`tests/client/wiring/client-face.spec.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`、`tests/client/tabs/company-tab-registration.spec.ts`、`tests/tools/company-static-audit.spec.ts`：从读 `styles.ts` 改为读 `global.css` + `*.module.css` 源码集合与 `contract/pane-role.ts`，保持 4 项 CSS 不变量、`@media (hover: hover)` 全覆盖与双主题 WCAG AA 对比度断言；
   - 核对 `checks/lib/static-audit-baselines.json` 中如有搬迁文件键同步更新并只减不增；
   - 运行 `pnpm coverage:ratchet -- --rename ... --drop ... --update` 无缝延续 96 个 Client 文件覆盖率地板（新拆 CSS Modules 纯样式不拉低语句覆盖）。

### Step 6 · 五重真实 UI/UX 验收 + 文档更新
1. 同步更新 [`packages/company-pack/src/README.md`](../../packages/company-pack/src/README.md)（登记 `client/contract/` 目录与样式归属）、[`docs/contracts/client-ui.md`](../../docs/contracts/client-ui.md)、[`docs/guides/bootstrap.md`](../../docs/guides/bootstrap.md)（严格守 [`doc-budget.mjs`](../../checks/gates/doc-budget.mjs) 预算）；
2. 运行完整验证矩阵：
   - `node tools/dev/build-client.mjs`（产生产物并刷新指纹，确认打包产物体积无异常膨胀且无 `.map`）；
   - `pnpm typecheck && pnpm lint && pnpm dup && pnpm test && pnpm test:checks && pnpm verify && pnpm coverage:ratchet`；
   - `source tools/dev/env.sh && node checks/lanes/client-load.entry.mjs`；
   - `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --seeded && node checks/lanes/ui-scene.entry.mjs --isolated --seeded --lang en`（双语双主题真 Chromium 几何/对比度/hover/console=0 全绿）。

### Step 7 · P5 独立盲审与落 Note 归档
- 拉起无历史上下文独立只读 `research` 子代理盲审（重点对照 `styles.ts` 原 41 条全局规则有无漏迁、HMR 卸载与双语双主题渲染），0 Blocker 后写入 `notes/implemented/architecture/` Note 并归档本卡。

---

## 方案与取舍

- **为什么同时拆分 `styles.ts` 与清零 151 跨域边，而不是分两张卡**：抽离 `*.module.css` 后组件必须改由各自域直接导入样式而非共同依赖 `ui/styles.ts`，顺手建好 `contract/` 一次性把 `ui/`/`data/`/`cultivation/`/`tabs/`/`ux/` 互相缠绕的 import 剪断并由 `index.ts` 重装配，只需调整一次全仓 Client 测试与覆盖率基线键。
- **为什么保留 `global.css` 而非全塞入 `*.module.css`**：`:root`、`:root[data-wk-role] body::before`、`[data-slot='sidebar.brand.name']`、`span:has(...)` 与 `[data-sidebar-right-guide]` 作用于宿主平台元素，若进 CSS Modules 会被加哈希后缀导致平台 DOM 选择器静默失效。

---

## 事实与读者

- **事实（新增/修改）**：`packages/company-pack/tsdown.config.ts`、`src/client/css-modules.d.ts`、`src/client/ui/global.css`、各域 `*.module.css`、`src/client/contract/`、`src/client/` 96 文件导入拓扑重整、`tools/lib/core/client-bundle.mjs`、10+ UI 测试套件、覆盖率基线与静态审计基线。
- **唯一入口**：`packages/company-pack/src/client/index.ts`（Layer 2 装配）、`src/client/contract/`（Layer 0 共享接口）、`packages/company-pack/tsdown.config.ts`（CSS 构建管线）。
- **读载体 / 写载体**：构建由 `tsc -b` + `tsdown` + `lightningcss` 完成；浏览器由 DSH `window.__ModuleLoader__.load` 注入 `<style data-plugin="dsh-company-pack">` 并由 `removeOwnedStyles` 回收。
- **环境坏法**：若 `tsdown.config.ts` 漏设 `sourcemap: false` 会触发 BUG-220；若 `client-bundle.mjs` 漏扫 `.css` 会导致修改样式后真浏览器车道跑在旧字节上（BUG-296）。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `node tools/dev/build-client.mjs` | 干净编译 + `tsdown` 输出单包产物（含 scoped CSS Modules 与 global CSS 注入、`sourcemap: false` 无 `.map` 引用），刷新 `.build-fingerprint` | 漏接 `lightningcss` 或 CSS 类型声明缺失时构建报错 |
| `pnpm typecheck && pnpm lint && pnpm dup` | 双编译面 `tsconfig`（已关 `allowJs`）与全路测试 0 错，`oxlint`（含 `react-hooks`/`sonarjs`/`max-len: 140`）0 错，`jscpd 60/6` `src/` 0 克隆 | 存在循环类型错误或 CSS Modules 导入未声明类型时 `tsc` 红灯 |
| `pnpm verify` | `src-layering` 中 `verify-client-domain-graph` 报 **0 跨域违规 / 0 环**（存量白名单已清零）；`72/72` 全绿；`git -C vendor/dsh status --porcelain` 为空 | 人为在两个兄弟域间加一条互相 `import` 时 `src-layering` 立即红灯 |
| `pnpm test && pnpm test:checks && pnpm coverage:ratchet` | 全量 unit spec（含样式注入/`removeOwnedStyles` HMR/WCAG 对比度/双语）全绿；`coverage-ratchet` 经 `--rename` 无覆盖率倒退 | `dispose()` 未卸载 `data-plugin` 样式节点或改名未 `--rename` 时单测/棘轮红灯 |
| `source tools/dev/env.sh && node checks/lanes/client-load.entry.mjs && node checks/lanes/ui-scene.entry.mjs --isolated --seeded && node checks/lanes/ui-scene.entry.mjs --isolated --seeded --lang en` | 真实浏览器无 `console.error`/`pageerror`，双语双主题下全部宿主净化、Hero 隐藏、角色色条、HQ 与折叠卡片视觉几何与对比度全绿 | 任一全局选择器被错误哈希化或 `client-bundle.mjs` 指纹漏 `.css` 时真页面几何/对比度立即失败 |

---

## 关闭条件

卡 1 已先行结项归档；本卡全部验收标准在隔离环境与真 Chromium 实跑全绿、经 [policy.md §P5](../../docs/policy.md) 独立只读子代理盲审 0 Blocker 并落 `notes/implemented/architecture/` Note 后，同变更更新卡头并归档。

## 落地证据

> 待授权实施（`status: 待落地` ≠ 授权），以下为预期改动面与交付时实跑落盘命令清单：

- 计划改动面（路径）：`packages/company-pack/tsdown.config.ts`、`packages/company-pack/tsconfig.client.json`、`packages/company-pack/src/client/**`（新建 `contract/`、`ui/global.css`、域 `*.module.css`、`css-modules.d.ts`；解环重构并移除单体 `styles.ts`）、`packages/company-pack/src/lib/shared/`、`tools/lib/core/client-bundle.mjs`、`checks/gates/src-layering.mjs`（清空跨域白名单）、`checks/lib/company-static-audit.mjs`、`checks/lib/coverage-baseline.json`、`checks/lib/static-audit-baselines.json`、`tests/client/**`、`tests/tools/**`、`packages/company-pack/src/README.md`、`docs/contracts/client-ui.md`、`docs/guides/bootstrap.md`、目标 `notes/implemented/architecture/` Note。
- 计划实跑与收口命令：`node tools/dev/build-client.mjs`、`pnpm typecheck && pnpm lint && pnpm dup && pnpm test && pnpm test:checks && pnpm verify && pnpm coverage:ratchet`、`source tools/dev/env.sh && node checks/lanes/client-load.entry.mjs && node checks/lanes/ui-scene.entry.mjs --isolated --seeded && node checks/lanes/ui-scene.entry.mjs --isolated --seeded --lang en`。
