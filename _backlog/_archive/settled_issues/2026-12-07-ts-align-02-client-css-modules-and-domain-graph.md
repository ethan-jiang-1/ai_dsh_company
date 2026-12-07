---
status: 已结
opened: 2026-12-07
closed: 2026-12-08
---

# 推敲：[2/3 · Phase 2] Client 反膨胀架构收敛：styles.ts（3,374L）迁 CSS Modules（lightningcss）与清零 151 条跨域依赖及 10 对环

> 立卡：2026-12-07 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 审查：agent — `0dd977e2-e1bd-4d69-97a7-a972355dbbf1` APPROVE（0 Blocker） ｜ 可关闭：是
>
> **结论/去向**：note — [TS对齐阶段 2 Note](../../../notes/implemented/architecture/2026-12-08-ts-align-phase2-client-css-modules-and-domain-graph.md)

**问题与期望结果：** 实盘扫描揭示 [packages/company-pack](../../../packages/company-pack/AGENTS.md) 客户端存在比常规认知重得多的结构反膨胀债务：① 原 `styles.ts`（已拆为 [global.css](../../../packages/company-pack/src/client/ui/global.css) + 29 份 `*.module.css`）曾膨胀至 `3,374` 行（含 `3,311` 行内联 CSS-in-JS 字符串 + `41` 个宿主 DOM/根选择器/@keyframes），根虽已安装 `lightningcss` 但 [tsdown.config.ts](../../../packages/company-pack/tsdown.config.ts) 未接入 `*.module.css` 与 `data-plugin` 卸载管线；② 按 [`verify-client-domain-graph.ts`](../../../vendor/dsh/scripts/verify-client-domain-graph.ts) 扫描 `src/client/` 96 个文件（9 个域目录），存在 **`151` 条跨兄弟域引用**（50 条纯类型 + 101 条值引用）与 **`10` 对直接双向环**（`cultivation <-> tabs/data/ux`、`data <-> wiring/ux`、`startup <-> ux`、`tabs <-> ui/ux`、`ui <-> ux`、`ux <-> wiring`）。期望在**硬前置依赖 [1/3 卡（已结）](./2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md)** 已结归档且不改变对外 UI/UX 行为、不改动 `vendor/dsh/` 一字节的前提下，将 `tsdown` 接入 `lightningcss`（保持 `sourcemap: false` 防 BUG-220），把 `styles.ts` 拆解为 `global.css` + 域级 `*.module.css`，建立 `src/client/contract/` 并通过依赖倒置将 `src-layering` 冻结的 `151` 条跨域边与 `10` 对环一次性清零。
**当前情况：** 已完成全部 Step 1–Step 7（Slice 2A–2D）落地、双语三路真 Chromium 验证、5 项实树造红→绿反证及二轮独立只读 P5 盲审（首轮发现 2 Blocker / 1 Major / 2 Minor 后全部修正，二轮实查 `BLOCKER: 0 / VERDICT: APPROVE`），并完成收口 Note 与本卡双归档。
**未决问题：** 无（卡 3 按序接棒；架构收口细节：`read-limits.ts`、`team-tool-keys.ts` 及原 `data/`、`presence/` 客户端共享模块统一收归 `src/client/contract/` 而非新增 `src/lib/shared/` 文件，7 个互斥业务域零跨域边/环）。
**下一步：** 已结归档；下一步推进 [3/3 维护脚本迁 TS/tsx 卡](../../issues/2026-12-07-ts-align-03-maintenance-scripts-to-ts.md)。

---

## 范围与排除项

### 纳入本卡（Phase 2 · Client CSS Modules + 域分层拓扑清零）
1. `packages/company-pack/tsdown.config.ts` 接入 `lightningcss` CSS Modules 与全局样式注入管线（`data-plugin="dsh-company-pack"` 对接 DSH [`entry-lifecycle.ts`](../../../vendor/dsh/packages/client/modules/src/client/entry-lifecycle.ts) `removeOwnedStyles`，保持 `sourcemap: false`），新增 `css-modules.d.ts`（在 `src/client/` 内）并在 `tools/lib/core/client-bundle.mjs` 将 `.css` 纳入构建指纹；
2. 建立 Layer 0 `src/client/contract/`（位于 `packages/company-pack/` 内），沉淀 50 条纯 `import type` 接口与客户端横切共享原语（含合并原 `data/`、`presence/`、`read-limits.ts`、`team-tool-keys.ts`），跨端纯逻辑保留在 `src/lib/`；
3. 通过依赖倒置 + Layer 2 `src/client/index.ts` 唯一装配，解除全部 10 对双向环与 151 条跨兄弟域引用，清空并删除卡 1 冻结的跨域白名单基线（永久 0 债）；
4. 拆解 `src/client/ui/styles.ts`（3,374L）：全部全局/宿主 DOM/`:root`/`@keyframes` 规则迁入 `src/client/ui/global.css` + 域级 `@keyframes`，29 份域级 `*.module.css`（保持全部 `--dsw-*` token、`@media (hover: hover)` 与 WCAG AA 对比度），移除 `checks/lib/company-static-audit.mjs` 对 `styles.ts` 的硬编码特判；
5. 迁移全部依赖 `styles.ts` 的 UI/对比度/HMR 测试，并以 `coverage-ratchet --rename/--drop` 守住覆盖率只升不降，完成双语双主题真 Chromium 与五重门禁验证。

### 明确排除项
- **严禁改动 `vendor/dsh/` 受控文件一字节**（[policy.md §P0](../../../docs/policy.md)）；
- 不在本卡改写 [company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx)（2,032L）与 [company-resources.tsx](../../../packages/company-pack/src/client/ux/company-resources.tsx)（1,509L）的业务交互语义（仅在确需解环时抽离无状态类型/小组件，绝不为压行拆出浅模块）；
- 不在本卡批量迁移 `248` 份存量维护脚本（留给 [3/3 卡](../../issues/2026-12-07-ts-align-03-maintenance-scripts-to-ts.md)）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同与实现 Note：[docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md)、[packages/company-pack/src/README.md](../../../packages/company-pack/src/README.md)、[2026-11-23-client-static-guards-and-contract-sweep.md](../../../notes/implemented/testing/2026-11-23-client-static-guards-and-contract-sweep.md)、[2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md](../../../notes/implemented/testing/2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md)；
  - `notes/rejected/` 全树（5 篇）：无冲突禁区（CSS Modules 原在 `styles.ts` 头注记作「样式量增长到确需作用域隔离时再回头接」，如今已达 3,374L 明确触发该重评条件）；
  - 本仓一手工况解剖（41 个全局选择器与 Top 25 跨域目标模块表）：[实盘审计 §5](../../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-language-and-engineering-audit.md)。

---

## 详细重构步骤与实施细则

> 硬前置条件：确认 [1/3 卡](./2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md) 已结归档。按 Step 1 → Step 7 顺序推进。

### Step 1 · `tsdown.config.ts` 接入 `lightningcss` CSS Modules + 构建指纹纳管 `.css`
1. **升级 [packages/company-pack/tsdown.config.ts](../../../packages/company-pack/tsdown.config.ts)**：
   - 对照 [`vendor/dsh/packages/client/tsdown.client.ts:866-926`](../../../vendor/dsh/packages/client/tsdown.client.ts) 接入三枚轻量化内联插件（仅在本包 `client` 构建半启用）：
     - `dsh-css-modules-inline`：解析 `*.module.css`，经 `lightningcss` `transform({ cssModules: { pattern: '[hash]_[local]' }, minify: true })` 编译作用域类名，并产出运行期 `<style data-plugin="dsh-company-pack" data-plugin-css="...">` 注入代码与有序 export classMap；
     - `dsh-css-text-inline`：解析 `*.css?inline` 产出压缩字符串，供 `installGlobalStyles` 经 Cordis `ctx.effect` 挂载；
     - `dsh-css-global-inline`：解析非 module 的 `*.css`，压缩并以 `data-plugin="dsh-company-pack"` 注入；
   - **严守 BUG-220 与 `client-halves` 契约**：保持 `sourcemap: false`（`CLIENT_BUILD_SOURCEMAP = false`，tarball `files` 不带 `.map`）；保持 `window.__ModuleLoader__.load({ id: 'dsh-company-pack', factory })` 外壳与 `external` 白名单不变；验证当 DSH [`entry-lifecycle.ts`](../../../vendor/dsh/packages/client/modules/src/client/entry-lifecycle.ts) 调用 `removeOwnedStyles('dsh-company-pack')` 或插件 `dispose()` 时，全部注入 `<style>` 自动卸载零残留。
2. **补齐客户端 CSS 类型声明**：在 `src/client/`（`packages/company-pack` 内）新建 `css-modules.d.ts`（`declare module '*.module.css'`、`*.css?inline` 与 `*.css`），确保 [`tsconfig.client.json`](../../../packages/company-pack/tsconfig.client.json) 与 Vitest `*.spec.ts` 零报错解析 CSS 导入。
3. **升级 [tools/lib/core/client-bundle.mjs](../../../tools/lib/core/client-bundle.mjs)**：
   - 修改 `walkSources` 新增 `.css` 文件纳入 SHA-256 输入指纹，并在 `tests/tools/client-bundle.spec.ts` 补写负例单测验证未重编即报 `stale`（杜绝 BUG-296 复发）。

### Step 2 · 建立 Layer 0 共享契约层 `src/client/contract/`
1. 将 50 条纯类型跨域引用及客户端高扇入基础设施模块（原 `data/`、`presence/`、`read-limits.ts`、`team-tool-keys.ts`、`workspace-text.ts`、`RoleBadge.tsx` + `RoleBadge.module.css`、`workshop-sessions.ts`、`company-slot-register.ts`、`sidebar-right-guard.ts`、`attention-history.ts`、`list-separator.ts`、`pane-role.ts`、`global-style-mount.ts` 等）收归 Layer 0 `src/client/contract/`；跨端共享纯逻辑仍保留在 `src/lib/`。

### Step 3 · 依赖倒置解开全部 `10` 对双向环与剩余跨域边，清零跨域债务
1. 7 个互斥业务域（`cultivation/`、`preset-picker/`、`startup/`、`tabs/`、`ui/`、`ux/`、`wiring/`）之间零相互导入，所有跨兄弟域调度通过 `contract/` 契约回调由 Layer 2 [`packages/company-pack/src/client/index.ts`](../../../packages/company-pack/src/client/index.ts) 唯一装配；
2. 删空并永久移除原跨域白名单文件 `client-domain-graph-baseline.json`，锁定 `src-layering` 永久 0 跨域边 / 0 环。

### Step 4 · 拆解 `styles.ts`（3,374L）为 `global.css` + 29 份域级 `*.module.css`
1. 全局与宿主选择器精确分流至 `src/client/ui/global.css`；
2. 全部组件私有 `.wk-*` 类拆入 29 份域级 `*.module.css`（保持全部 `16` 处 `@media (hover: hover)`、`4` 组 `@keyframes` 与 `--dsw-*` token）；
3. 删除 `styles.ts` 与 [`checks/lib/company-static-audit.mjs`](../../../checks/lib/company-static-audit.mjs) `styles.ts` 特判，保留稳定 `data-*` 属性与 `[hash]_[local]` 词界 regex 供浏览器审计消费。

### Step 5 · 迁移样式/对比度/HMR 测试并守住覆盖率棘轮
1. 迁移 `tests/client/**`、`tests/tools/**` 与 `tests/support/client-css-sources.ts`，升级 `style-lifecycle.spec.ts` 直调 `tsdown.config.ts` `clientCssPlugins` 与真实上游 `removeOwnedStyles('dsh-company-pack')`，修通 `global-style-mount.spec.ts`、`role-badge.spec.ts`、`cultivation-view.spec.ts`、`deliverables-tab-states.spec.ts` 等；同步 `coverage-ratchet`（303 文件，零降低地板）与 `static-audit-baselines.json`。

### Step 6 · 五重真实 UI/UX 验收 + 文档更新
1. 同步更新 [`packages/company-pack/src/README.md`](../../../packages/company-pack/src/README.md)、[`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)、[`docs/architecture.md`](../../../docs/architecture.md) 与 Phase 2 Note；
2. 跑通 `build-client.mjs`、`typecheck`、`lint`、`dup`、`verify`、`notes:audit --strict`、`coverage:ratchet`、`test:checks`、`release.entry.mjs`、`client-load.entry.mjs` 与双语 `ui-scene.entry.mjs`。

### Step 7 · P5 独立盲审与落 Note 归档
- 独立只读 `research` 子代理 `0dd977e2-e1bd-4d69-97a7-a972355dbbf1` 两轮盲审（首轮 REJECT 2 Blocker / 1 Major / 2 Minor 全数修通并补齐红→绿反证；二轮 APPROVE 0 Blocker），写入 `notes/implemented/architecture/` Note 并归档本卡。

---

## 方案与取舍

- **为什么同时拆分 `styles.ts` 与清零 151 跨域边，而不是分两张卡**：抽离 `*.module.css` 后组件必须改由各自域直接导入样式而非共同依赖 `ui/styles.ts`，顺手建好 `contract/` 一次性把 `ui/`/`data/`/`cultivation/`/`tabs/`/`ux/` 互相缠绕的 import 剪断并由 `index.ts` 重装配，只需调整一次全仓 Client 测试与覆盖率基线键。
- **为什么保留 `global.css` 而非全塞入 `*.module.css`**：`:root`、`:root[data-wk-role] body::before`、`[data-slot='sidebar.brand.name']`、`span:has(...)` 与 `[data-sidebar-right-guide]` 作用于宿主平台元素，若进 CSS Modules 会被加哈希后缀导致平台 DOM 选择器静默失效。

---

## 事实与读者

- **事实（新增/修改）**：`packages/company-pack/tsdown.config.ts`、`src/client/css-modules.d.ts`、`src/client/ui/global.css`、29 份域级 `*.module.css`、`src/client/contract/`（含合并的原 `data/`、`presence/`、`read-limits.ts`、`team-tool-keys.ts`）、7 个互斥业务域重构、删除单体 `styles.ts`、`tools/lib/core/client-bundle.mjs`、`tools/lib/probe/browser-audit.mjs`、`checks/gates/src-layering.mjs`（删除 `client-domain-graph-baseline.json`）、`checks/lib/company-static-audit.mjs`、`checks/lib/{coverage-baseline,no-unknown-casts-baseline,static-audit-baselines}.json`、`tests/client/**`、`tests/tools/**`、`probes/browser-visual/cdp-probe.mjs`、`checks/lanes/{client-load,ui-scene}.entry.mjs`、文档与 Phase 2 Note。
- **唯一入口**：`packages/company-pack/src/client/index.ts`（Layer 2 装配）、`src/client/contract/`（Layer 0 共享基座）、`packages/company-pack/tsdown.config.ts`（CSS 构建管线）。
- **读载体 / 写载体**：构建由 `tsc -b` + `tsdown` + `lightningcss` 完成；浏览器由 DSH `window.__ModuleLoader__.load` 与 `installGlobalStyles` 注入 `<style data-plugin="dsh-company-pack">` 并由 `removeOwnedStyles` 回收。
- **环境坏法**：若 `tsdown.config.ts` 漏设 `sourcemap: false` 会触发 BUG-220；若 `client-bundle.mjs` 漏扫 `.css` 会导致修改样式后真浏览器车道跑在旧字节上（BUG-296）。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `node tools/dev/build-client.mjs` | 干净编译 + `tsdown` 输出单包产物（含 scoped CSS Modules 与 global CSS 注入、`sourcemap: false` 无 `.map` 引用），刷新 `.build-fingerprint` | 漏接 `lightningcss` 或 CSS 类型声明缺失时构建报错 |
| `pnpm typecheck && pnpm lint && pnpm dup` | 双编译面 `tsconfig` 与全路测试 0 错，`oxlint` 0 错，`company-static-audit --strict` 0 违规，`jscpd 60/6` `src/` 0 克隆 | 存在循环类型错误或 CSS Modules 导入未声明类型时 `tsc` 红灯 |
| `pnpm verify` | `src-layering` 报 **0 跨域违规 / 0 环**（存量白名单已删除）；`72/72` 全绿；`git -C vendor/dsh status --porcelain` 为空 | 人为在两个兄弟域间加一条互相 `import` 时 `src-layering` 立即红灯 |
| `pnpm coverage:ratchet && pnpm test:checks` | 全量 unit spec（含样式注入/`removeOwnedStyles` HMR/WCAG 对比度/双语）全绿；`coverage-ratchet` 无覆盖率倒退 | `dispose()`/`removeOwnedStyles` 未卸载 `data-plugin` 样式节点或改名未 `--rename` 时单测/棘轮红灯 |
| `source tools/dev/env.sh && node checks/lanes/release.entry.mjs && node checks/lanes/client-load.entry.mjs && node checks/lanes/ui-scene.entry.mjs` | 真实安装与 Chromium 无 `console.error`/`pageerror`，`style[data-plugin="dsh-company-pack"]`（global×1/module×28）及双语双主题视觉对比度/裁剪/纵滚/WS 全绿 | 任一全局选择器被哈希、`.css` 漏进指纹或缺 `data-plugin` 时车道立即失败 |

---

## 关闭条件

卡 1 已先行结项归档；本卡全部验收标准在隔离环境与真 Chromium 实跑全绿、经 [policy.md §P5](../../../docs/policy.md) 独立只读子代理盲审（`0dd977e2-e1bd-4d69-97a7-a972355dbbf1` 二轮 `APPROVE / 0 Blocker`）并落 `notes/implemented/architecture/` Note 后，同变更更新卡头并归档。

## 落地证据

- **交付提交锚点**：
  - Slice 2A (`6334e786`)：`tsdown.config.ts` `lightningcss` CSS Modules 接入 + `css-modules.d.ts` + `client-bundle.mjs` `.css` 指纹纳管；
  - Slice 2B (`3265df7f`)：建 Layer 0 `src/client/contract/`、依赖倒置并删空 `client-domain-graph-baseline.json`（151 跨域边 & 10 对双向环永久清零）；
  - Slice 2C (`f74bf35d`)：3,374L `styles.ts` 拆为 `ui/global.css` + 29 份 `*.module.css`、全量 TSX 接线与测试/Chromium 探针迁移（双语三路全绿）；
  - Slice 2D（本提交）：修补 P5 首轮 2 Blocker / 1 Major / 2 Minor 实测、同步活文档与 Note、二轮盲审 APPROVE 并归档本卡。
- **实树 prove-it-red（5 项全部造红→还原→复绿）**：
  - `(a)` 跨域 `import`（`Brand.tsx` → `../startup/StrategyButton.tsx`）：`node checks/run-gates.mjs` 立即 `FAIL src-layering`（超出冻结基线 0），还原 PASS；
  - `(b)` 两文件导入环（`StrategyButton.tsx <-> Brand.tsx`）：`node checks/run-gates.mjs` 立即 `FAIL src-layering`（循环依赖），还原 PASS；
  - `(c)` 未重编 `.css` 改动（向 `ui/global.css` 追加注释）：`node checks/lanes/client-load.entry.mjs` 立即报指纹过期 `stale`（`47a297f45880 ≠ 9b94c5e5eec7`），还原 PASS；
  - `(d)` 破坏 `COMPANY_PLUGIN_ID`（`global-style-mount.ts:8`）：`global-style-mount.spec.ts` 立即 `AssertionError` 失败（`exit 1`），还原 2/2 PASS；
  - `(e)` 移除 `tsdown.config.ts:76` `tag.dataset.plugin` 注入：`style-lifecycle.spec.ts` 立即失败（预期 2 枚 `style[data-plugin="dsh-company-pack"]` 实得 1，`exit 1`），还原 4/4 PASS。
- **全链验收与 P5 盲审（最终改动后实跑全绿）**：
  - 构建与门禁：`node tools/dev/build-client.mjs`（`lib/client.js` 1.27 MB、`lib/index.js` 613.45 kB、指纹 `a43692a50d4a`、根产物 `.map` 0 份）、`pnpm typecheck`（6/6 tsconfig 0 错）、`pnpm lint`（586 文件 0 warnings / 0 errors + `company-static-audit --strict` 220 文件 0 violations）、`pnpm dup`（274 文件 0 clones）、`pnpm verify`（72/72 ALL PASS，含 `src-layering ×213` `client 0 跨域边 / 0 环`）、`pnpm notes:audit --strict`（0 硬项）；
  - 单测与棘轮：`VITEST_MAX_WORKERS=2 pnpm coverage:ratchet`（338/338 文件，3,547/3,547 用例 PASS；303 文件基线无倒退）与 `VITEST_MAX_WORKERS=1 pnpm test:checks`（19/19 文件，178/178 用例 PASS）；
  - 真打包与 Chromium 三路：`node checks/lanes/release.entry.mjs`（ALL PASS，488 KB tarball / 135 entries / NodeNext `tsc --noEmit` PASS）、`node checks/lanes/client-load.entry.mjs`（ALL PASS，含 `data-plugin="dsh-company-pack"` `global=1 / module=28`）、`node checks/lanes/ui-scene.entry.mjs --isolated --seeded`（Slice 2D 后 ALL PASS）；Slice 2C 同套 CSS 上 `--audit-layout --slash-check` 与 `--seeded --lang en` 亦均 ALL PASS；
  - 铁律与盲审：`git -C vendor/dsh status --porcelain` 与 `git diff -- vendor/dsh` 均为空；P5 只读子代理 `0dd977e2-e1bd-4d69-97a7-a972355dbbf1` 二轮输出 `VERDICT: APPROVE`（`BLOCKER: 0 | MAJOR: 0 | MINOR: 0`）。
- **Close-out 六行回执**：
  1. 外部行为与影响面（含 owner）：对外 UI/UX 行为零变化；内部把客户端样式拆为 `packages/company-pack/src/client/ui/global.css` + 29 份 `*.module.css`（owner：`packages/company-pack/tsdown.config.ts` & `src/client/contract/global-style-mount.ts`），并将 `src/client/` 收敛为 Layer 0 `contract/` → 7 互斥域 → Layer 2 `index.ts`（owner：`checks/gates/src-layering.mjs`）。
  2. 四链证据（实跑检查）：挂得上（`tests/client/company-client-{composition,lifecycle-and-surface}.spec.ts` + `client-load.entry.mjs` / L0-L3 / 失败类 #1、#4 / 负控 `(c)(d)(e)`）、行为对（`tests/client/ui/{client-css,role-badge,styles-contrast,style-lifecycle}.spec.ts` + `cultivation-view.spec.ts` + `deliverables-tab-states.spec.ts` + `ui-scene.entry.mjs` / L0-L3 / 失败类 #3、#4 / 负控 `(a)(b)(d)(e)` + `browser-audit.spec.ts`）、装得上（`release.entry.mjs` 含 clean init + tarball + NodeNext CLI + live RPC / L2 / 失败类 #1、#6）、批准（P5 盲审 `0dd977e2-e1bd-4d69-97a7-a972355dbbf1` Round 2 APPROVE）。
  3. 语义审结论：覆盖 `0fb44615..HEAD` + Slice 2D 全改动面；首轮提出 2 Blocker（`role-badge` 残余切片/`cultivation-view` 裸 `'dragging'`；`style-lifecycle` 未跑 `tsdown` 插件与 `removeOwnedStyles`）、1 Major（`7` vs `8` 域与 `src/lib/shared/` 误述/`src/README.md` 滞后）、2 Minor（`s['wk-dag-status']` 空键、`.wk-catalog-search` 死查）及 1 历史 Note 描述更新，已逐项根治；二轮独立核验 `0 Blocker / 0 Major / 0 Minor / VERDICT: APPROVE`。
  4. 资产增量：新增/升级 `tests/support/client-css-sources.ts`（`readClientCssFile`）、`tests/client/ui/style-lifecycle.spec.ts`（直跑真实 `clientCssPlugins` + `removeOwnedStyles('dsh-company-pack')`）、`global-style-mount.spec.ts`、`browser-audit.spec.ts`（hashed `[hash]_[local]` 对比度）及 `client-load.entry.mjs` `style[data-plugin]` 实浏览器断言，删空 `client-domain-graph-baseline.json`。
  5. 未验证面与恢复环境线索：UI 样式切片 Slice 2D 仅改动 `tsdown.config.ts`（导出常量/Vite `SOURCE_ROOT` 守卫）与 `company-panels.tsx:382` 死类键，未再重复 `--audit-layout --slash-check` 与 `--lang en`（已在 Slice 2C `f74bf35d` 同套 CSS/TSX 上实跑 ALL PASS）；归档后需复跑 `pnpm verify && pnpm notes:audit --strict && live-pointer-paths.spec.ts`。
  6. 下一脚建议：继续推进卡 3（`2026-12-07-ts-align-03-maintenance-scripts-to-ts.md`：248 份维护脚本 Wave 3A/3B 全迁 TS + `tsx`）。
