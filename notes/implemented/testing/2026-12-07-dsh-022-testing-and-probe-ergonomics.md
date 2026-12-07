# Agent Note: DSH 0.2.2 测试与探索探针顺滑度、满载世界与真实装配保真度增强

Status: implemented

> Owns: `tools/drivers/explore-session.mjs`
> Pin: `tests/tools/browser-audit.spec.ts`
> Supersedes: 无

> （2026-12-07）

## 问题

在 [DSH 0.2.2 原生测试与观测收割](./2026-12-07-dsh-022-native-testing-and-observability-harvest.md) 落地后，第二轮 DSH 0.2.2 UI/UX 真实浏览器探索实测仍暴露出 5 类影响发现效率与防线保真度的短板：
1. **隔离引导遮罩超时脆性**：无凭据隔离盘在 `page.reload()` 后常晚弹「开始使用 / Get started」全屏遮罩，仅靠局部临时关闭逻辑易导致侧栏点击超时。
2. **一次性探索脚本样板冗余**：多轮 Chrome 探索均重复编写读取 `<DSH_HOME>/tmp/window/last.json`、关闭引导遮罩、`pageerror`/`console.error`/DSH wire/`HTTP>=400` 绊线以及 WCAG 对比度与横向溢出扫查。
3. **`seed-session.mjs` 满载世界场景偏窄**：缺少「`delivered` 阶段后再追问遇阻（`deliverables/presented` + `continuable`/`one-shot` 子代理 + depth-2 孙代理）」与非 `zh` 语言叠加出厂中文样例底牌等高危逃逸形态。
4. **`--audit-layout` 对比度巡检存在选择器盲区**：白名单抽查漏掉未列举组件及透传 Markdown 文本继承的低对比度问题（仅禁用控件豁免 WCAG AA）。
5. **Whole-Client 挂载顺序瀑布验证缺口**：先前 `attention-observers` 单测用孤立 mock 测 `remote.$on`，未按真实 `web-app/cordis.patch.yml` 顺序先挂上游 UI 插件再挂公司包，放过了被上游短路后的真实生产断链风险。

## 决定

严守 `vendor/dsh/` 零字节改动、维持现有静态门禁配额、不占用 `probes/` 上限且不引入重型外部依赖，从低到高补齐五层增强：

1. **纯无副作用审计内核 + 可复用探索脚手架**：在 [browser-audit.mjs](../../../tools/lib/probe/browser-audit.mjs) 沉淀 WCAG AA 对比度数学、`[class*="wk-"]`/预览/数据属性泛化对比度扫描脚本（豁免 `button:disabled` 与 `[aria-disabled="true"]`）、横向溢出审计脚本、绊线白名单过滤与活实例状态解析（由 [browser-audit.spec.ts](../../../tests/tools/browser-audit.spec.ts) 秒级单测钉死）；在 [explore-session.mjs](../../../tools/drivers/explore-session.mjs) 封装极薄 Playwright 会话驱动（连活窗、关遮罩、挂绊线、调扫查）。
2. **`--audit-layout` 单一对比度源收敛**：[cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs) 删去内联对比度实现，直接消费 `buildContrastAuditScript` 完成对比度扫描同源化；首跑泛化 `[class*="wk-"]` 扫描即捕修 `TabTitle`（`tab-icons.tsx`）把 `wk-tone-*` 错挂外层容器导致页签文字泛彩低对比的真缺陷（迁移到仅图标包裹元素 `.wk-tab-icon`），并按 `[data-tone]` / `[data-ref-chip]` / `[data-disclosure-row]` 语义属性把上游只读 `ui-primitives` 控件计入 `upstreamTagTelemetry`，保持公司组件与 `MarkdownText` 正文 AA 门禁不退让。
3. **可组合满载世界扩充与 `--seeded` 语义收口**：[seed-session.mjs](../../../tools/drivers/seed-session.mjs) 新增可组合 `buildDeliveredThenBlockedSessionSpecs` 并并入 `buildSeededEscapeWorldSpecs`（`deliverables/presented` 带 `files` 载荷 + `mode: 'continuable'`（v3）与 `mode: 'one-shot'`（v1）子代理 + depth-2 孙代理）；[ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs) 直接复用 `explore-session.mjs` 关遮罩、绊线、溢出与可见对比度能力，新增已交付后遇阻态、泛化对比度与英文出厂词标断言（并在首次实跑中当场捕修 `huddle-ribbon.tsx` 的 `reconcilePulseDelegations` 对目录合成无投影冷子会话误判为 `done` 的真生产边界）。
4. **真实装配顺序瀑布与 HMR 共存契约**：[company-client-lifecycle-and-surface.spec.ts](../../../tests/client/company-client-lifecycle-and-surface.spec.ts) 新增 `WATERFALL_COEXIST_ROSTER`，验证 `ui-sidebar-right` / `ui-approval` / `ui-user-questions` 先于 `dsh-company-pack` 挂载时，`$events` 真实 `approval/request` 瀑布虽被上游短路仍可经 `uiSession.sessionStatus` 实时同步到 `headerAttention` 并在 `cancel` 后清零，同时守住 `sidebar.right.tab.guide` 的两半 HMR 卸载与重载零残留。

## 备选方案

1. **把 `explore-session.mjs` 放入 `probes/` 或引入 `@axe-core/playwright`**：被否。放入 `probes/` 会挤占常驻探针预算且易与一次性 `runtime/tmp/scratch/` 剧本混淆；引入外部无障碍包违背零重包约束，本仓自闭纯函数即可精确审计 `[class*="wk-"]` 与自定义设计 token。
2. **让 `ui-scene --seeded` 为兼容旧版中文底牌而在 `--lang en` 彻底关闭 HQ CJK 检查**：被否。仅在 `--seeded` 的 HQ 页签文本检查前剔除明确种入的两处样例字面量，其余所有页签与 UI Chrome 仍严格禁绝中文残留。

## 后果

- **买到**：一次性探索剧本与 `ui-scene --seeded` 共用同一套关遮罩/绊线/对比度/溢出脚手架；`cdp-probe --audit-layout` 与探索剧本共享同一套泛化 WCAG AA 扫描源，消灭公式与选择器双份漂移；Whole-Client 挂载顺序测试能在秒级无头环境中捕获上游 `$on` 短路导致的跨盘待办断链。
- **付出**：`tools/drivers/seed-session.mjs` 的 `one-shot` 历史节点按 DSH v4 校验规范使用 `version: 1` 目录事实，若后续上游开放 native v4 `one-shot` 目录格式需同步对拍更新。

## 验证

- **纯审计原语与真实装配**：[browser-audit.spec.ts](../../../tests/tools/browser-audit.spec.ts)、[company-client-lifecycle-and-surface.spec.ts](../../../tests/client/company-client-lifecycle-and-surface.spec.ts)。
- **真浏览器满载世界与布局审计**：`checks/lanes/ui-scene.entry.mjs --isolated --seeded`、`--isolated --seeded --lang en`、`--isolated --audit-layout --slash-check`。
- **文档锚点**：已由 [testing.md](../../../docs/testing.md) `防线演进` 入链。
