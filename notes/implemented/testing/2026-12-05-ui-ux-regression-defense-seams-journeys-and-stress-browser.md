# Agent Note: UI/UX 变更防回归四层体系 — AST 架构缝、全槽位交互旅程与真实压力浏览器审计

Status: implemented

> Owns: `tests/client/company-ui-journeys.spec.ts`
> Pin: `tests/client/company-ui-journeys.spec.ts`
> Supersedes: 无

> （2026-12-05）

## 问题

Wave 1–3 防线落地后，仓库复盘历史 UI/UX 改动与后续逃逸的 `BUG-544..574`（详见 [ui-ux-change-regression-prevention](../../../_backlog/_archive/research/ui-ux-change-regression-prevention/README.md)），识别出四类结构性缺口：
1. **架构缝建成未强制**：客户端裸 `slots.register`、模块顶层 `new Map()`/`new Set()` 单例、以及省略 `open()` 的 `resources.register` 未在 AST 层锁死上限，容易在 HMR 与多会话下引发状态串联或坏链；
2. **契约矩阵与端到端交互旅程真空**：契约生成器未覆盖 23 个客户端注册槽位的完整 HMR `dispose()` 与六维世界矩阵（含 `ResourceRegistry` 和 `inputTriggers`），且缺少零 `src/host/`、零 `as never`/`as unknown as` 类型擦除的全客户端真实交互旅程测试；
3. **真浏览器审计停留在空盘浅测**：`ui-scene` / `cdp-probe` 长期跑在空工作区单标签，缺少多会话/多成品压力盘、HQ 与 Hub 子页签异步提交后 `elementFromPoint` 命中与溢出检查、双主题 WCAG AA 对比度巡检、390px 窄屏设置弹窗、`ArrowDown` 键盘树遍历、空新会话焦点回归与 vendor DOM 钩子心跳；
4. **流程与 UI 完成定义脱节**：缺少围绕状态/几何/隔离/交互/架构缝/vendor 边界 6 轴清单及垂直小切片护栏。

## 决定

在零新增 `checks/gates/`（72/72 封顶）、零新增 `checks/lanes/`（20/20）、零新增 `probes/`（6/6）且严守 `vendor/dsh/` 零字节改动的前提下，按四层组合防回归架构落地：

1. **第一层（AST R5 架构缝与 CSS 原语特异性拓展）**：
   - 在 [company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) 配合 [static-audit-baselines.json](../../../checks/lib/static-audit-baselines.json) 启用 `R5:raw-slot-register`（仅降不升基线锁死存量裸 `slots.register`，迫使新槽位走 `registerCompanySlot`）、扩展 `R5:no-client-module-singleton` 拦截顶层 `new Map()`/`new Set()` 集合，以及 `R5:no-resource-static-t` 禁止 `resources.register` 漏传 `open()`；
   - 在 [client-css.spec.ts](../../../tests/client/ui/client-css.spec.ts) 扩展原语特异性守卫至 `SegmentedControl` / `Tabs` / `Popover` / `Tooltip`，同步校齐 [test-census.spec.ts](../../../tests/repo/budget/test-census.spec.ts) `MAX_GATES` 门禁上限。
2. **第二层（23 槽位世界矩阵与 8 条零擦除 Golden UI Journeys）**：
   - 升级 [company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts) 覆盖 23 个注册槽位的完整 HMR `dispose()`、`ResourceRegistry` 与 `world-matrix`（含 `inputTriggers` 行为检查）；
   - 新增 [company-ui-journeys.spec.ts](../../../tests/client/company-ui-journeys.spec.ts)，以无头 `clientTest` + `SlotTestRuntime` 运行 J1–J8 八条端到端交互旅程（零 `src/host/` 引用、零 `as never`/`as unknown as`）。
3. **第三层（真浏览器压力盘、双主题 WCAG AA 与真实缺陷根治）**：
   - 增强 [cdp-driver.mjs](../../../tools/drivers/cdp-driver.mjs)（`typeText`/`clickAt`）、[ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs)（仅 `--audit-layout`/`--slash-check` 模式灌入 2 个含超长不可折行 URL 会话与 15 份跨前缀/旧中文元信息压力交付物，`--expected` 保持洁净）及 [cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs)（HQ 4 页签与 Hub 子页签异步等待 `aria-selected="true"` 与面板提交后做 `elementFromPoint` 命中和溢出检查、双主题 `getAnimations().finish()` 过渡落定后测 WCAG AA、390px 设置菜单经 `AccountMenu` 入口打开、1024px DockKit 条、`ArrowDown` 焦点推进、新会话 `typeText` 焦点回归与 vendor DOM 钩子心跳）；
   - 修复巡检暴露的真实 Light 主题对比度缺陷：在 [DelegationFlowPanel.module.css](../../../packages/company-pack/src/client/tabs/DelegationFlowPanel.module.css)（原 `ui/styles.ts`）将 `.wk-delegation-flow-depth` 由 `--dsw-alias-label-tertiary` 调整为 `--dsw-alias-label-secondary`；上游 `Tag[data-tone]` 原生样式保持零覆写，其对比度观测拆入 `upstreamTagTelemetry`。
4. **第四层（6 轴 UI 完成定义与独立盲审收口）**：
   - 将 [company-ui-change-definition](../../../.agents/skills/company-ui-change-definition/SKILL.md) 升级为状态/几何/隔离/交互/架构缝/vendor 边界 6 轴完成定义，并在 [dev-loop.md](../../../docs/guides/dev-loop.md) 落地垂直小切片尺寸约束；
   - 按 `policy §P5` 执行独立只读子代理盲审（首轮发现 `cdp-probe.mjs` 3 处同步/空置放水与 1 处 Hero 返回静默跳过），全部改成 fail-closed 异步等待并经独立复审 `PASS`（零遗留阻塞项）后才归档研究目录。

## 备选方案

1. **新增独立 `checks/gates/` 或 `probes/` 文件承载 UI 防线**：被否。门禁、冒烟、探针均已达上限（`policy §P2`），在现有 `company-static-audit.mjs` 与 `cdp-probe.mjs` / `ui-scene` 内聚升级零膨胀。
2. **用截图像素 Diff 作为门禁阻断条件或硬覆写上游 `<Tag>` 样式**：被否。跨字体平滑像素 Diff 极易假红，且擅改 `<Tag>` 破坏设计语言对齐与上游维护边界；改用计算样式 WCAG AA + `elementFromPoint` 命中 + 几何溢出断言，并在探测侧分离 `upstreamTagTelemetry`。
3. **一次性清空全部历史测试里的 `as never` 与裸注册基线**：被否。存量由 `static-audit-baselines.json` 只降不升棘轮锁死，先封住新文件与关键交互路径，避免噪声重构。

## 后果

- **买到**：新增静态 R5 缝阻止裸注册/顶层可变集合/`resources.register` 漏 `open()` 回归；23 槽位世界矩阵与 J1–J8 旅程可在 keyless 本地秒级拦住全客户端交互断裂；真浏览器压力巡检能在离线真实 Chromium 中拦下遮挡、过渡期误判、窄屏弹窗、`ArrowDown` 失焦与 WCAG 对比度退化。
- **付出**：后续客户端新槽位必须走 `registerCompanySlot`，新测试严禁引入 `as never`/`as unknown as`，修改 Web UI 须走 6 轴清单与小切片提交；`ui-scene` 默认 `--expected` 与压力布局巡检通过标志位显式分轨维护。
- **显式未覆盖缺口**：`client-css.spec.ts` 原语特异性尚未纳入 `Button`/`Input` 且 `findInlineStyleViolations` 未扫 `.style.color`/`.style.background` 十六进制赋值；`cdp-probe.mjs` 暂未覆盖 `300–338px` 极窄右栏及 `HoverCard`/`Modal` 对比度；Host `/deliverables audit` 仍留在 Host 侧契约测试而不混入客户端 J8。

## 验证

- **静态 R5 与 CSS 特异性**：[company-static-audit.spec.ts](../../../tests/tools/company-static-audit.spec.ts)（向虚拟程序注入裸 `slots.register`、模块顶层 `new Map()`、漏 `open()` 的 `resources.register` 即红）与 [client-css.spec.ts](../../../tests/client/ui/client-css.spec.ts)（新增 `SegmentedControl`/`Tabs`/`Popover`/`Tooltip` 裸单类覆写或十六进制颜色即红）。
- **契约矩阵与 Golden Journeys**：[company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts)（删去 `dispose()` 清理或破坏 `inputTriggers` 行为即红）与 [company-ui-journeys.spec.ts](../../../tests/client/company-ui-journeys.spec.ts)（任何一条 J1–J8 状态守卫、草稿保护或诊断清理退化即红）。
- **真浏览器压力与独立复审**：`checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check` / `--lang en` / `--expected`（遮挡 `[role="tab"]`、删除 `[role="tabpanel"]` 提交、或对比度跌破 4.5:1 即红）、`pnpm verify` / `pnpm test` / `pnpm typecheck` / `pnpm lint` / `pnpm dup` / `pnpm test:checks` / `pnpm notes:audit --strict` / `pnpm coverage:ratchet`；经独立盲审复核后零阻塞归档。
