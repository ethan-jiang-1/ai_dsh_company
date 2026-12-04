# Agent Note: 防线重构 Wave 1 — 真 `SlotRenderer` 生成器、真浏览器 CI 热路径与 Doc-as-Test

Status: implemented

> Owns: `tests/content/doc-examples-contract.spec.ts`
> Pin: `tests/content/doc-examples-contract.spec.ts`
> Supersedes: 部分 notes/implemented/testing/2026-12-03-front-loaded-escape-prevention.md

> （2026-12-05）

## 问题

12-03 前道防逃逸落地后的 48 小时内仍集中暴露 112 张缺陷卡（`BUG-432`–`543`），三处活跃防线漏口被直接击穿：
1. [company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts) 原实现绕过真实 DSH `SlotRenderer`，手拼 `{ ...injected, t: options.t }` 反转了上游 `{ ...kit, ...injected }` 优先级，亲手掩盖 `BUG-483`（右栏热切语言失灵），且未覆盖 `keepMounted` 切会话/切动议状态重置（`BUG-489/517`）；
2. [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs) 在 `pre-push`、[ci.yml](../../../.github/workflows/ci.yml)（仅跑无报错横幅的 `client-load`）与 [fresh-clone.yml](../../../.github/workflows/fresh-clone.yml)（`keyless-lane --ci` 漏传 `--browser`）中自动运行次数为 **0**，导致 12 个 Light 对比度/窄屏溢出/弹窗缺陷与 4 条 E2E 车道腐烂（`BUG-531/537/538/539`）静默入主干；
3. `content/AGENTS.md` 与模板示例脱离真实解析器（`BUG-519`），[tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts) 仅扫反引号工具名而漏掉自然语言/命令行承诺（`BUG-496/520`）。

## 决定

不新增结构门禁、零改动 `vendor/dsh/`，分三切片升级热路径防线：

1. **全量面板生成器迁入真实 `SlotRenderer`**：[company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts) 改为通过生产 `SlotTestRuntime` 共享真 `LocaleRuntime` 挂载每个动态发现的 `dsh-company-pack/*` 面板，零手拼 `t` 覆盖、零手工重渲染，内置 `t` 引用响应性探针（`enT !== zhT`）与 `mountCounts === 1` 真 `keepMounted` 往返切会话/切动议状态重置断言（覆盖 `DeliverablesTab` 筛选+搜索词 `A → B → A` 重置与 `MotionDossierTab` 检核 `motion-a → motion-b → motion-a` 重置）。
2. **真浏览器视觉/对比度/斜杠与选择器心跳接入 CI**：[cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs) `--audit-layout` 新增 Light/Dark 双主题真实计算 WCAG AA 对比度检查（`>= 4.5:1`，支持 `rgb`/`color(srgb)` 与 Canvas 兜底解色，覆盖公司叶子文案/Tag/页签/面板/Dock 表面并设最低抽检下限）与 `OpsHub → Attention/Inbox` `role="tab"` 选择器心跳；[ci.yml](../../../.github/workflows/ci.yml)（`run_mount == 'true'`，含 `probes/browser-visual/` 路径触发）与 [fresh-clone.yml](../../../.github/workflows/fresh-clone.yml) 显式实跑 `ui-scene.entry.mjs --isolated --audit-layout --slash-check` 与 `--isolated --lang en`。
3. **Doc-as-Test 与自然语言已摘能力守卫**：新增 [doc-examples-contract.spec.ts](../../../tests/content/doc-examples-contract.spec.ts) 校验 `content/AGENTS.md` 字段名、`templates/{meta,mrd,strs,prd}.md` 实例化结果与全量 `content/**/*.md` 围栏 JSON/meta 示例直通真实 `parseMeta`/`metaProblemsOf`/`extractJsonBlock`/`validateProductDocs`/`checkRequirements`（产品类型 ID 动态源自 `content/product-types/`）；[tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts) 新增 `findRemovedCapabilityPromises()` 扫描正文及 shell/无标签围栏块，拦截非反引号 `node`/`sh`/`curl`/`search past sessions` 承诺。

## 备选方案

1. **把 `ui-scene.entry.mjs` 放回 `.githooks/pre-push`**：被否。违背 [prepush-fast-path](../process/2026-11-27-prepush-fast-path-and-test-budget.md)，拖慢日常推送会重新诱发 `--no-verify`；放在已有 Chromium 的 `ci.yml` `run_mount == 'true'` 与 `fresh-clone.yml` 仅增 ~37s 且零脏环境。
2. **把 Doc-as-Test 写成第 73 个 `checks/gates/` 结构门禁**：被否。违背 `policy.md §P2` 封顶且需要复制 TS 解析器成影子正则；放 `tests/content/` 直接导入真实 `src/lib/` 解析器，零影子契约。

## 后果

- **买到**：所有公司面板在毫秒–秒级即经真实 `SlotRenderer` 验证热切语言与 `keepMounted` 重置；每次改动 client/lanes/`probes/browser-visual` 的 CI 都真实跑通双主题 WCAG AA 对比度、390px 几何、斜杠走查、`en` 零中文与 `OpsHub` 选择器心跳（首轮实跑即现场捕获并顺手根治 `styles.ts` 中 `.wk-meta` 与 `.wk-turn-tail-meta [data-tone='info']` 两处浅色模式真实对比度违规）；文档示例与解析器字段漂移或正文/`sh` 围栏已摘能力承诺在毫秒级即红。
- **付出**：`ci.yml` 触及 `packages/company-pack/**` 或 `checks/lanes/**` 时增加约 35–45s 真 Chromium 隔离检查；`content/` 新增 fenced `json` 或 `meta` 示例必须能通过真实解析器。
- **显式未覆盖缺口**：`cdp-probe.mjs` 对比度审计覆盖当前打开的主对话与作战室已渲染叶子元素，仅在悬停/点击时动态挂载的浮层（如侧栏脉冲悬停卡、确认弹窗）未在该单步静态快照中主动触发；测试中 `as never` / `as unknown as` 造假对象与上游 DSH 真契约工厂归 Wave 2；Host 六维正交世界矩阵与双引擎流程/北极星度量归 Wave 3。

## 验证

- Slice 1A 真 `SlotRenderer` 与 `keepMounted` 生成器：[company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts)（向 `baseHubInject` 临时注入常量 `t` 报 stale `t` 引用红；注释 `company-resources.tsx` `setCheckState(null)` 或 `workspace-text.ts` + `DeliverablesTab.tsx` 切会话重置在 `mountCounts === 1` 往返切换下必红）。
- Slice 1B 真浏览器 CI 热路径：[ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs) `--isolated --audit-layout --slash-check` 与 `--isolated --lang en`（含双主题全解色 WCAG AA 对比度、`OpsHub → Attention/Inbox` `role="tab"` 选择器心跳与 390px 几何，已接入 [ci.yml](../../../.github/workflows/ci.yml) 与 [fresh-clone.yml](../../../.github/workflows/fresh-clone.yml)）。
- Slice 1C Doc-as-Test 与自然语言已摘能力守卫：[doc-examples-contract.spec.ts](../../../tests/content/doc-examples-contract.spec.ts) 与 [tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts)（将 `content/AGENTS.md` 字段名改回 `type` 或在正文/`sh` 围栏写已摘命令行即红）。
