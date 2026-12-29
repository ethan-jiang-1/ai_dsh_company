---
status: 已结
opened: 2026-12-30
---

# 推敲：全界面 UI/UX 缺陷清零、配合逻辑闭环与防回归门禁加固（Wave 1 → Wave 4）

> 立卡：2026-12-30 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent (Standards+Spec)
>
> **结论/去向**：note — [2026-12-30-ui-ux-surface-remediation-and-contrast-guards.md](../../../notes/implemented/feature/2026-12-30-ui-ux-surface-remediation-and-contrast-guards.md)

**问题与期望结果：** 维护者 2026-12-29 实测观察窗后指出界面仍存在明显低级错误与体验粗糙点，并在三轮全站走查（130 张实测截图 + 110+ 源码文件审计 + 8 大配合逻辑簇推敲）后于 2026-12-30 显性授权按 **Wave 1 → Wave 4** 依次自主完成全部修复，同时要求把详尽计划显性化到活跃 issue 中、以真实证据保障落地质量。期望结果：全部 P0/P1 UI 与 UX 缺陷清零、8 大配合逻辑簇贯通、`browser-audit.ts` 5 处对比度盲区补齐并经过真浏览器 Light/Dark 与 ZH/EN 双语复验。

**当前情况：** 三轮研究报告均已完成并通过 `pnpm verify`：
- Round 1（基线与静态审计，`UI-01~31` + 5 大门禁盲区）：[2026-12-29-full-ui-ux-surface-audit.md](../research/full-ui-ux-surface-audit/2026-12-29-full-ui-ux-surface-audit.md)
- Round 2（14 页非破坏性逐页实操，`UX-01~12` + `UI-32~40`）：[2026-12-29-interactive-page-by-page-ux-ui-walkthrough.md](../research/full-ui-ux-surface-audit/2026-12-29-interactive-page-by-page-ux-ui-walkthrough.md)
- Round 3（累计 130 屏盲区补齐 + 隔离 ZH/EN + 3 条真写闭环 + `UX-13~18` / `UI-41~43` + `UI-39` 根因 + 8 大配合逻辑簇）：[2026-12-30-round3-full-coverage-and-logic-architecture.md](../research/full-ui-ux-surface-audit/2026-12-30-round3-full-coverage-and-logic-architecture.md)

**未决问题：** 无阻断拍板项。维护者已于 2026-12-30 授权 Wave 1 → Wave 4 顺序推进，并采纳 **Cluster 1 推荐方案 A**（为 `adopt`/`reject`/`share` 补齐可选 `--role=<target>` 并受 `remoteSeatGateError` fail-closed 护栏保护，彻底消灭进入培养专页自动创建的幽灵 `培养 · <角色>` 会话）。3 处仅活体 RPC / 多节点环境下出现的卡片（`BoardDecisionCard`、`SignoffComposerCard`、`HqFourBucketsCard`）将在 Wave 2–4 中按全源码与 keyless 契约测试核验并补强。

**下一步：** 按本卡 Wave 1 → Wave 4 路线依次实施；每波完成后通过构建/lint/typecheck/单测/门禁/隔离真浏览器 `ui-scene` 验证并在本卡更新状态与 `## 落地证据`，全部四波收口后再做活观察窗重启复验、双轴独立盲审与 Note 沉淀。

## 范围与排除项

- **范围内**：
  - Wave 1：`UI-01~12`、`UI-14~15`、`UI-32~38`、`UI-41~43`（对比度 AA、storage 崩溃守卫、布局错位、CSS 级联自覆、DAG 溢出、Toast 底置、角色芯片去双图标、TurnTail 统一）。
  - Wave 2：`UX-14`、`UX-09`、`UX-03`、`UX-04`、`UX-11`、`UX-15`、`UX-16`、`UX-17`、`UI-13`、`UI-16~22`、`UI-24~25`（`companySessionPulse` v6→v7 单一事实源、作战室作用域收口、成品/台账分段切换+H1 标题+倒序、命令与培养内容净化）。
  - Wave 3：`UX-01`（`@` `order: -10` + 方案 A `--role` + 惰性培养工坊）、`UX-02`（`composeIntentStore` + 稳定 `key`）、`UX-05`（`StrategyButton` 就地 Popover）、`UX-10`、`UX-12`、`UX-13`、`UX-18`、`UI-23`、`UI-26~31`、`UI-39`（交互闭环、键盘/IME/ARIA、故障重试与错误环良性过滤）。
  - Wave 4：`tools/lib/probe/browser-audit.ts` 5 大对比度盲区补齐、高密度/EN/对比度回归测试断言、P2 质感打磨（`UX-06`、`UX-07`、`UI-40` 与死 locale key 清理）、活观察窗重启视觉复验、双轴独立盲审与 Agent Note 沉淀。
- **排除项（Out of Scope）**：
  - **严禁改动 `vendor/dsh/` 一字节**（受控只读铁律）。
  - 不新增任何 host HTTP 端点。
  - 不重写 `packages/company-pack/content/` 或 `presets/` 角色人设文案。
  - 不修改上游 `/api/changes.summary`、上游输入框编程风 placeholder、上游左栏次级标签对比度（均在研究报告 §5 标明上游边界）。

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - `pnpm notes:for packages/company-pack/src/client` 命中 42 篇活跃 Note，核心契约包括：`2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md`、`2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk.md`、`2026-12-09-cultivation-drilldown-and-scene-bubble.md`、`2026-12-11-upstream-dom-anchors-single-home.md`、`2026-12-20-client-duty-projection-and-hq-race-fixes.md`、`2026-12-28-wave1-client-host-seam-deepening.md`、`2026-12-29-r3-deep-seams-and-invariant-tests.md`。本轮全部改动沿既有 Layer 0 `contract/` + 7 互斥域架构缝推进，不引入跨兄弟域边或全局单例。
  - 已核对 `notes/rejected/` 全部 7 篇记录（用户账号权限层、Redis 锁、运行时自改技能、worker workflow profile、平行 ADR 目录、机械删注释/影子预算、pre-push diff 变异门）：零冲突。

## 方案与取舍

### 8 大配合逻辑簇决策摘要

1. **Cluster 1（`UX-01` `@` 置顶 + 惰性培养工坊）**：采纳 **方案 A**——`company-roles` 触发器 `order: 20 → -10`；为 `adopt`/`reject`/`share` 补齐可选 `--role=<target>`（无 `--role` 保持原 `face.role` 仅建议权护栏，有 `--role` 强制经 `remoteSeatGateError` fail-closed 隔离）；移除 `hq-workshop.tsx` 挂载即建会话的 `autoStartArmed`。弃用方案 B（仅推迟建会话，仍污染侧栏与 `@`）。
2. **Cluster 2（`UX-02` 培养上下文/草稿丢失）**：扩展 `composeIntentStore` 携带 `expectation`/`body`/`work`/`sceneText`；`InlineCoachingOverlay` 与 `register-s1-ux.ts` 完整透传 `{ cultivationRole }`；`CultivationBoard` `key` 稳定为 `${mainSessionId}:${viewer}` 消除重挂竞态。
3. **Cluster 3 & 6（`UX-03` / `UX-09` / `UX-14` 状态单一事实源）**：`companySessionPulse` `stateVersion: 6 → 7` 追加可选 `activeMotionSlug` / `motionSlugs` / `presentedAtRevision`；`核对草稿` 与 `交付前复核` 直开 `companyMotionAddress`；作战室草稿与缺料恢复卡严格收窄至 `pulse.motionSlugs`；`HuddleRibbon` 在已交付且无活跃/待拍板/交付后新失败时隐身；`countLiveTeamTasks` 升级 `{ active, completed, total }` 修复 `0/7` 误导；`AttentionTab` 冷启 `hostCwd` 改 fail-closed 并去重完成通知。
4. **Cluster 4（`UX-04` 成品/台账重构）**：`host/ledger/catalog.ts` 在既有的 `readHostTextStrict(finalPath)` 同一次读取中提取可选 `title`（零额外 I/O、schema-1 向后兼容）；HQ `决策与成品` 改为 `SegmentedControl`（`成品 | 台账`）；`DeliverablesTab` 主标题展示 `title || slug`；`LedgerTab` 改日期降序排列并移除 `墙钟未记` 黑话。
5. **Cluster 5（`UX-05` `策略：自动` 就地 Popover）**：`StrategyButton` 与 `StrategyPanel` 同属 `startup/` 域（零跨边），直接注入 `saveStartup`/`resetStartup` 实现原位轻量切换。
6. **Cluster 7（`UX-11` / `UX-15` / `UX-16` / `UX-17` 内容净化）**：`settings-command.ts` 消除重复 `wiki=auto`；命令无参提示不再染红且隐藏 `.dsh-company/` 路径；`CultivationJournal` 按 `viewerRole` 过滤并用中性计数；`CultivationAdopted` 拆出 `[已撤回]`、渲染 Markdown、剥离 CLI 命令串、统一动词「这条有效」；`MotionDossierTab` 消除无 `section` 重复 `<pre>`。
7. **Cluster 8（`UX-10/13/18` + `UI-32/39/41~43` + 门禁回补）**：分屏自动关僵尸 `开始` 页签；`浏览工作区原始文件` 显式说明隐藏点目录并提供文档直达；区分 `Alt+Shift+1/2/3`；`error-ring.ts` 精确过滤上游快切取消良性提示 `Session reference "..." is released`；公司作用域 Tag 与 `.wk-hq-tab-badge` 统一采用 `color-mix` 双主题 AA 配方；修补 `browser-audit.ts` 5 大对比度盲区。

### 四波执行路线表

| 波次 | 范围 | 涉及层 / 主要文件 | 验证配方 | 状态 |
|---|---|---|---|---|
| **Wave 1 · 视觉 P0 与低级错清零** | `UI-01~12`、`UI-14~15`、`UI-32~38`、`UI-41~43` | Client CSS/TSX + `tsdown.config.ts`：`CuratedPresetSeat.*`、`global.css`、`company-hq.module.css`、`primitives.module.css`、`tab-icons.module.css`、`delegation-cards.module.css`、`error-ring.ts`、`PanelFrame.tsx`、`workshop-sessions.ts`、`hq-governance-sections.tsx`、`inline-coaching-overlay.module.css`、`locales.{zh,en}.ts`、`role-profile-tab.tsx`、`tabs.module.css`、`live-matter-desk.module.css`、`company-panels.tsx`、`CuratedPresetHeaderLabel.module.css`、`StrategyPanel.*`、`session-chrome.tsx`、`company-toast.*`、`company-user-text.module.css`、`company-turn-tail.*` | `pnpm build:client && pnpm lint && pnpm typecheck && pnpm test tests/client tests/repo/release/shipped-shape.spec.ts && pnpm verify` + `ui-scene --isolated --audit-layout --slash-check` & `--lang en` | [x] 已完成 |
| **Wave 2 · 单一事实源与内容去噪** | `UX-14`、`UX-09`、`UX-03`、`UX-04`、`UX-11`、`UX-15~17`、`UI-13`、`UI-16~22`、`UI-24~25` | Host + Lib + Client：`company-session-pulse.ts`（`v6→v7`）、`lib/company/session-pulse.ts`、`catalog.ts`、`deliverables-catalog.ts`、`settings-command.ts`、`cultivation.ts`、`live-matter-desk.tsx`、`huddle-ribbon.tsx`、`session-chrome.tsx`、`AttentionTab.tsx`、`DeliverablesTab.tsx`、`LedgerTab.tsx`、`CultivationBoardSections.tsx`、`CultivationCompose.tsx`、`motion-dossier-tab.tsx`、`company-hq.tsx`、`company-guide.tsx` | 同上 + `pnpm test tests/host tests/lib` | [x] 已完成 |
| **Wave 3 · 交互闭环与可靠性** | `UX-01`（方案 A）、`UX-02`、`UX-05`、`UX-10`、`UX-12~13`、`UX-18`、`UI-23`、`UI-26~31`、`UI-39` | Host + Lib + Client：`cultivation-command-codec.ts`、`cultivation-transitions.ts`、`cultivation.ts`、`hq-workshop.tsx`、`CultivationBoard.tsx`、`compose-intent-store.ts`、`register-s1-ux.ts`、`StrategyButton.tsx`、`company-guide.tsx`、`company-triggers-shortcuts.ts`、`error-ring.ts`、`sidebar-tree-keyboard.ts`、`client/index.ts` | 同上 + `pnpm test` + 隔离写闭环验证 | [x] 已完成 |
| **Wave 4 · 门禁回补、质感收口与实证** | `browser-audit.ts` 5 大盲区、P2（`UX-06/07`、`UI-40`）、活窗重启真浏览器复验、双轴独立盲审与 Note 沉淀 | Checks / Tools / Tests / Notes：`tools/lib/probe/browser-audit.ts`、`checks/lanes/ui-scene.entry.ts`、`tests/checks/`、`tests/client/`、`notes/implemented/` | 全量 `pnpm build:client && pnpm lint && pnpm dup && pnpm typecheck && pnpm test && pnpm test:checks && pnpm verify && pnpm notes:audit --strict` + 活观察窗重启复验 | [x] 已完成 |

## 事实与读者

- **事实（新增/修改）**：`companySessionPulse` v7 追加可选 `activeMotionSlug`/`motionSlugs`/`presentedAtRevision`；`deliverables-index.json` 追加可选 `title`；`/cultivation` `adopt`/`reject`/`share` 追加可选 `--role=<target>`；客户端公司面板 Tag 与角标双主题对比度 recipes、底部 Toast 浮层、CSS 级联与 storage 安全读取；`browser-audit.ts` 对比度审计口径。
- **唯一入口**：各域既有单一 owner（`company-session-pulse.ts`、`catalog.ts`、`cultivation-command-codec.ts`、`global.css`、`browser-audit.ts`）。
- **读载体 / 写载体**：DSH `sessionProjections` JSONL 重放、`.dsh-company/kb/deliverables-index.json`、`.dsh-company/cultivation/`、客户端 DOM/CSS、`runtime/harness-home` 诊断日志。
- **环境坏法**：根/叶（`hostCwd` 冷启、`standard` 隔离）、内容（旧 `meta.md`、日期前缀 slug、缺失 `title`）、生命周期（`keepMounted` 切会话竞态、快切释放引用、storage 受限 `SecurityError`、IME 组合态）、来源（多节点远端席位 fail-closed）。

## What 契约

- Current -> Desired：全站观察窗在 `ui-scene`/`cdp-probe` 全绿下仍存在 `UI-01~43` 与 `UX-01~18`（低对比度 1.96:1/2.13:1、CSS 级联失效、跨会话草稿泄漏、状态三方打架、培养流丢草稿、幽灵工坊会话、`browser-audit.ts` 5 处漏检） -> 四波收口后零改 `vendor/dsh/` 实现全部 P0/P1 清零、8 大配合逻辑簇端到端自洽、双主题 Light/Dark 与 ZH/EN 均达 WCAG AA、门禁真实接住同类回归。
- 失败路径 User Stories：
  1. 隐私模式/受限 iframe 访问 `sessionStorage`/`localStorage` 抛 `SecurityError` 时，插件正常挂载且浮出动作不崩；
  2. 切会话或冷启动 `hostCwd` 未知时，作战室不泄漏无关动议草稿/缺料卡、`AttentionTab` 不跨盘泄漏；
  3. multi-node 远端席位带 `--role=<target>` 执行 `adopt`/`reject`/`share` 时仍被 `remoteSeatGateError` fail-closed 拦截；
  4. 中文 IME 组合输入按 `Escape`/`Enter`/`ArrowDown` 不打断选词；
  5. `standard` 预设与轻聊会话零公司 UI 泄漏，深底悬停卡保持高对比。
- Schema / 硬不变量：
  - `companySessionPulse` v6→v7 仅追加可选字段，兼容重放旧事件；
  - `deliverables-index.json` 保持 `schema: 1`，`title` 可选向后兼容；
  - `/cultivation adopt|reject|share` 缺省 `--role` 严格保持 `face.role === record.targetRole` 守卫；
  - `vendor/dsh/` 零字节改动；零跨兄弟域 import；零裸 hex / `z-index >= 1000` / `font-weight > 500` / `<select>` / 无 `@media (hover: hover)` 包裹的 `:hover`；`zh`/`en` 字典 100% 对称且 EN 零 CJK 残留。
- 预约定公开 Seam（抓什么 / 漏什么 / 耗时）：
  - `tests/client/ui/client-css.spec.ts`（抓静态 CSS 令牌/级联/对比度 recipes/z-index/作用域，漏真浏览器几何与运行态渲染，~1s）；
  - `tests/client/**` & `tests/host/**` & `tests/lib/**`（抓组件交互、并发竞态、pulse v7、catalog H1 与 `--role` 安全守卫，漏像素级排版，~10–25s）；
  - `checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` & `--lang en` + 升级后的 `tools/lib/probe/browser-audit.ts`（抓真 Chromium 布局/对比度/溢出/错误环/EN 零残中，漏需活体多节点 RPC 的状态，~60–90s）；
  - 活观察窗重启 + Playwright 多视口审片（抓真实长周期数据盘终态观感与多态配合）。
- Out of Scope：不改 `vendor/dsh/`；不新增 host HTTP API；不重写角色人设与提示词内容；不改动上游 `ui-deliverables` `/api/changes.summary`、上游输入框占位符及上游左栏次级标签色值。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `set -o pipefail && pnpm build:client && pnpm lint && pnpm typecheck` | 客户端构建、oxlint 与全部 tsconfig 面零报错 | 任一构建产物/lint/类型错误退出非 0 |
| `set -o pipefail && pnpm test` | 全部 `tests/client`、`tests/host`、`tests/lib`、`tests/repo` 回归通过（含 Wave 1–4 新增红→绿断言） | 任一单测或结构守卫红 |
| `set -o pipefail && pnpm test:checks && pnpm verify && pnpm notes:audit --strict` | 门禁自身测试、全仓库门禁（含 `vendor-pin`/`backlog-liveness`/`src-layering`/`tracked-portability`）与 Note 审计零阻塞 | 任一门禁 FAIL 或 `vendor/dsh/` 脏 |
| `source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --lang en` | 真 Chromium 隔离中英文全公司页签、布局审计、斜杠检查与浏览器错误环零命中 | 任一对比度/溢出/错误环/EN 残中命中 |
| `source tools/dev/env.sh && pnpm window --restart --detach` | 活观察窗重启成功并输出 `READY <token URL>`；Playwright Light/Dark & `1440/1024/390` 复验截图确认 P0/P1 修复生效 | 未达 `READY` 或截图复现已修 P0/P1 |

## 关闭条件

- Wave 1 → Wave 4 全部标记完成；
- 全部验收标准命令实跑全绿，且活观察窗重启后的多视口 Light/Dark + ZH/EN 真浏览器截图核验通过；
- 独立双轴语义审查（Standards + Spec）`BLOCKER=0`；
- 按 `agent-note-definition` 完成长期机制 Note 沉淀并通过 `pnpm notes:audit --strict`；
- 同步更新研究目录消费者链接并按规范归档至 `_backlog/_archive/settled_issues/`。

## 落地证据

### Wave 1（已完成）
- 改动面（`packages/company-pack/`）：`tsdown.config.ts`（external `'react-dom'`，避免浏览器端二次内联触发 `process is not defined`）、`src/client/preset-picker/CuratedPresetSeat.{tsx,module.css}`、`src/client/preset-picker/CuratedPresetHeaderLabel.module.css`、`src/client/ui/global.css`、`src/client/ui/delegation-cards.module.css`、`src/client/contract/primitives.module.css`、`src/client/contract/tab-icons.module.css`、`src/client/contract/PanelFrame.tsx`、`src/client/contract/workshop-sessions.ts`、`src/client/wiring/error-ring.ts`、`src/client/cultivation/cultivation.module.css`、`src/client/ux/company-hq.module.css`、`src/client/ux/hq-governance-sections.tsx`、`src/client/ux/inline-coaching-overlay.module.css`、`src/client/ux/role-profile-tab.tsx`、`src/client/ux/session-chrome.tsx`、`src/client/ux/company-toast.{tsx,module.css}`、`src/client/ux/company-user-text.module.css`、`src/client/ux/company-turn-tail.{tsx,module.css}`、`src/client/tabs/tabs.module.css`、`src/client/tabs/live-matter-desk.module.css`、`src/client/tabs/company-panels.tsx`、`src/client/startup/StrategyPanel.{tsx,module.css}`、`src/client/locales.{zh,en}.ts`。
- 回归测试：`tests/client/ui/client-css.spec.ts`、`tests/client/wiring/error-ring.spec.ts`、`tests/client/tabs/panel-frame.spec.ts`、`tests/client/ux/company-hq-b3.spec.ts`、`tests/client/ux/company-resources.spec.ts`、`tests/client/ux/session-chrome.spec.ts`、`tests/client/ux/company-hq-wave3-b2.spec.ts`。
- 实跑命令与结果：
  - `set -o pipefail && pnpm build:client && pnpm lint && pnpm typecheck && pnpm test tests/client tests/repo/release/shipped-shape.spec.ts && pnpm verify` → exit 0（`lib/client.js 1.54 MB`，无 `react-dom` 内联告警；`oxlint` + `company-static-audit: scanned=308 violations=0`；6 个 tsconfig 全绿；`105 passed (105), 1384 passed (1384)`；`verify: ALL PASS`，仅既有 `WARN dist-freshness`）。
  - `source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` → exit 0（`ui-scene-smoke: ALL PASS`，含 `client-error-chain` 零异常）。
  - `source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --lang en` → exit 0（`en 页面无中文残留` + `ui-scene-smoke: ALL PASS`）。
- 已知过程收口：`company-user-text.module.css` 改用 `.wk-role-chip-wrap svg`（避开 `cordis-client-seams` 未登记的 `data-ref-chip`）；`PanelFrame.tsx` 绑 `error: unknown` 调 `warnUnlessStorageBlocked`（守 `R4:hygiene-ratchet`）；`company-toast.module.css` `@media (prefers-reduced-motion: reduce)` 设 `transition: none !important; animation: none !important;`（守 `motion-css.spec.ts`）。

### Wave 2（已完成）
- 改动面（`packages/company-pack/` + `checks/` + `tools/`）：
  - Host + Lib：`src/host/delegation/company-session-pulse.ts`（`stateVersion: 6 → 7`，绑定 `motionSlugs`/`activeMotionSlug`、提取 `request_signoff` 输出 `deliverableSlug`、`deliverables/presented` 清零并追踪 `postDeliveryFailedIds`）、`src/lib/company/session-pulse.ts`、`src/lib/presence/attention.ts`（仅对非空具名交付去重，`label: null` 保持独立）、`src/lib/deliverables/deliverables-catalog.ts` + `src/host/ledger/catalog.ts`（同一次读取提取 `final.md` 首个 H1 `title`，`schema: 1` 向后兼容）、`src/host/commands/settings-command.ts`（去重 `wiki=auto`）、`src/host/cultivation/cultivation.ts`（统一「这条有效」并剥除括号命令行尾巴）；同步收紧 `checks/lib/company-static-audit.ts` `HOST_CJK_RATCHET` `216 → 214`。
  - Client：`src/client/contract/huddle-helpers.ts`（`effectiveHuddleFailedCount`）、`src/client/contract/motion-check-intent-store.ts`（新）、`src/client/contract/workspace-text.ts`（`countLiveTeamTasks` 返回 `{ active, completed, total }`）、`src/client/tabs/live-matter-desk.tsx`（以 `motionSlugsKey` 原始键驱动 `allowedMotionSlugs` 引用稳定性 + `motionSlugMatches` 纵深过滤，消除无限重拉循环）、`src/client/ux/huddle-ribbon.tsx`、`src/client/ux/session-chrome.tsx`、`src/client/tabs/AttentionTab.tsx`（冷启 `hostCwd` fail-closed + 真实角色 + 60s 可见性时钟）、`src/client/tabs/DeliverablesTab.tsx`（主标题 `title ?? slug` + 拆开 `focusTick` 订阅/消费解决切会话同步竞态 `UI-24`）、`src/client/tabs/LedgerTab.tsx`（日期降序 + 顶栏去「墙钟未记」收进维护折叠 + EN 单复数）、`src/client/ux/company-hq.tsx`（`决策与成品` 改 `SegmentedTabs` + `bucketFeedback` 分页签隔离与成功态样式）、`src/client/ux/company-guide.{tsx,module.css}`、`src/client/ux/command-views.tsx`（`status: 'usage'` 中性标签 + 剥离摘要 `.dsh-company/` 路径并保留原文 `<pre>`）、`src/client/cultivation/{CultivationBoard,CultivationBoardSections,CultivationInbox,CultivationCompose}.tsx`、`src/client/ux/{register-s1-ux,company-resources-plumbing,company-resources,motion-dossier-tab,hq-state,hq-loaders,hq-overview-sections,hq-governance-sections,company-hq.module.css}`、`src/client/startup/StrategyPanel.tsx`、`src/client/locales.{zh,en}.ts`（零「其它」、EN `Chairman suggestion` / `Loading deliverables…` / `1 executive output ready`）。
  - Probe 对齐：`tools/lib/probe/probe-kit.ts`（按 `UX-11` 将 `/prd`、`/req` 走查特征串更新为语言无关且无内部路径的 `'/prd check <deliverables'` / `'/req check <deliverables'`）。
- 回归测试：对齐 13 份既有 spec 并新增 Wave 2 红→绿断言（`company-session-pulse.spec.ts`、`huddle-ribbon.spec.ts`、`session-chrome.spec.ts`、`company-hub-tabs.spec.ts` 含 `listDrafts` 仅调 1 次防回环、`attention.spec.ts`、`attention-tab.spec.ts`、`company-resources.spec.ts`、`deliverables-catalog.spec.ts`、`catalog.spec.ts`、`deliverables-tab-states.spec.ts`、`ledger-tab.spec.ts`、`settings-command.spec.ts`、`command-views.spec.ts`、`register-s1-ux.spec.ts`、`cultivation-board-actions.spec.ts`、`company-hq-flows.spec.ts`、`probe-steps.spec.ts`）。
- 实跑命令与结果：
  - `pnpm build:client && pnpm lint && pnpm typecheck` → exit 0（指纹 `253e05c045df…`，`lib/index.js 1.15 MB`、`lib/client.js 1.56 MB`；`company-static-audit: scanned=309 violations=0`；6 个 tsconfig 全绿）。
  - `DSH_NO_NICE=1 VITEST_MAX_WORKERS=3 pnpm test tests/client` → exit 0（`104 passed (104), 1320 passed (1320)`）。
  - `DSH_NO_NICE=1 VITEST_MAX_WORKERS=3 pnpm test tests/host` → exit 0（`124 passed (124), 1681 passed (1681)`）。
  - `DSH_NO_NICE=1 VITEST_MAX_WORKERS=3 pnpm test tests/lib` → exit 0（`46 passed (46), 498 passed (498)`）。
  - `DSH_NO_NICE=1 pnpm exec vitest run tests/session/probe-steps.spec.ts && pnpm lint && pnpm typecheck && pnpm verify` → exit 0（`7 passed (7)`；`verify: ALL PASS`，仅既有 `WARN dist-freshness`）。
  - `source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` → exit 0（21/21 交互步通过，`layoutAudit.passed: true`，`client-error-chain` PASS，回执 `ui-scene-smoke-2026-12-29T18-19-27-632Z` / `cdp-probe-2026-12-29T18-23-20-304Z`）。
  - `source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --lang en` → exit 0（`en 页面无中文残留`，`ui-scene-smoke: ALL PASS`，回执 `ui-scene-smoke-2026-12-29T18-23-58-995Z` / `cdp-probe-2026-12-29T18-24-13-520Z`）。
- 已知过程收口：修复 `LiveMatterDesk` 因 `readCompanyPulse` 每次渲染返回新 `motionSlugs` 数组触发的 `useScopedAsyncLoad` 无限重拉循环（改由原始 `motionSlugsKey` 派生）；修复 `DeliverablesTab` `focusStore.subscribe` 同步消费与 `sessionId` 切换同批渲染竞态（拆分 `focusTick`）。

### Wave 3（已完成）
- 改动面（Host + Lib + Client + Checks）：
  - **Wave 3A**：`UX-01` 方案 A（`company-triggers-shortcuts.ts` `@` 触发器 `order: -10`；`cultivation-command-codec.ts`、`cultivation-transitions.ts`、`cultivation.ts` 为 `adopt`/`reject`/`share` 增可选 `--role=<target>` 并经 `remoteSeatGateError` fail-closed；`cultivation-actions.ts`、`hq-views.ts`、`use-cultivation-board.tsx`、`CultivationBoard.tsx`、`CultivationInbox.tsx`、`CultivationBoardSections.tsx`、`CultivationCompose.tsx`、`hq-workshop.tsx` 实现惰性培养工坊 `data-hq-cultivation-start=""` 并以 `mainSessionId` 立即承载动作）；`UX-02`（`compose-intent-store.ts` 保留 `expectation`/`body`/`work`/`sceneText`，`inline-coaching-overlay.tsx` / `register-s1-ux.ts` / `CultivationCompose.tsx` 完整透传与稳定 `composeKey`）；`UX-05`（`StrategyButton.tsx` 原位 `<Menu portal>` 轻量弹出并注入 `saveStartup`/`resetStartup`）；`UX-10`/`UX-13`/`UX-18`（`company-guide.tsx` 分屏清理僵尸 `开始` 页签 + `guide.rawFilesHint` 与文档直达；`Alt+Shift+2` 打开 `overview`；`role-profile-tab.tsx` / `motion-dossier-tab.tsx` 补窄屏关闭按钮）；`UX-12`（`hq-state.ts`/`hq-selectors.ts`/`hq-overview-sections.tsx`/`hq-governance-sections.tsx` 区分 `day0` 与 `starter` 冲突弹窗、可点击展开日常对话、待确认建议直达 CTA）；`UI-39`（`wiring/error-ring.ts` 过滤良性 `Sidebar Session opening failed:` + `Session reference "..." is released`）；`checks/lib/company-static-audit.ts` 收紧 `HOST_CJK_RATCHET` `cultivation.ts: 214 → 213`。
  - **Wave 3B**：`UI-23`（`live-matter-desk.tsx` 接线 `DagPanel.onInspectAssignee`）；`UI-26`（`board-decision-card.tsx` 非 `rpc` 路径解锁提交态；`signoff-card.tsx` `<details>` 展开态保护 `Escape` 不误拒）；`UI-27`（`CultivationContextPicker.tsx`/`StrategyPanel.tsx`/`CultivationInbox.tsx` IME 组合输入守卫 + `disabled`/防重 + `openingContextIds` + `revokingRecordId` 按 `record.id` 精准撤回）；`UI-28`（`preset-picker/types.ts`、`picker-store.ts`、`register-curated-preset-picker.ts`、`CuratedPresetSeat.tsx`、`subagent-chat-title.tsx` 可选占位与热态子代理标题）；`UI-29`（`DelegationFlowPanel.{tsx,module.css}` 语义按钮与无障碍、`company-panels.tsx` SVG `role="group"`、`StrategyPanel.tsx` `aria-labelledby`、`inline-coaching-overlay.tsx` `disabled`/`aria-label`、`cultivation-selection-action.{tsx,module.css}` 与 `cultivation.module.css` `:focus-visible`）；`UI-30`（`workshop-sessions.ts` 引用计数、`company-slot-register.ts`/`tab-icons.tsx` 响应式 `useIsEmbeddedWorkshop`、`company-hq.tsx` `storageTick`、`sidebar-tree-keyboard.ts`/`huddle-ribbon.tsx` 过滤 `MutationObserver`）；`UI-31`（`common.retry` 与 `StrategyPanel`/`LedgerTab`/`LiveMatterDesk` 失败重试按钮）。
- 实跑命令与结果：
  - `pnpm build:client && pnpm lint && pnpm typecheck` → exit 0（指纹 `acf4a851827c…`；`company-static-audit: scanned=309 violations=0`；6 个 tsconfig 全绿）。
  - `DSH_NO_NICE=1 VITEST_MAX_WORKERS=3 pnpm test tests/client tests/host tests/lib` → exit 0（274 文件全绿，含修完 `register-curated-preset-picker.ts` 部分快照缺失 `projectionsBySession` 真 Bug 后复跑的 4 份 spec 64/64 与单跑 `host-loader-composition.spec.ts` 12/12）。
  - `pnpm verify` → exit 0（`verify: ALL PASS`，仅既有 `WARN dist-freshness`）。
  - `source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` → exit 0（21/21 交互步通过，`layoutAudit.passed: true`，`client-error-chain` PASS，回执 `ui-scene-smoke-2026-12-29T19-21-36-355Z` / `cdp-probe-2026-12-29T19-22-57-726Z`）。
  - `source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --lang en` → exit 0（`en 页面无中文残留`，`ui-scene-smoke: ALL PASS`）。
  - `source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded` → exit 0（`PASS seeded-escape-world`，`PASS client-error-chain`，`ui-scene-smoke: ALL PASS`）。

### Wave 4（已完成）
- 改动面（Checks / Tools / Client / Host / Docs / Notes）：
  - **Wave 4A（对比度门禁加固 + 真缺陷修复）**：`tools/lib/probe/browser-audit.ts` 补齐 5 处盲区（移除死选择器 `[data-company-role-chip]`/`[data-company-req-chip]`/`[class*="wk-view-body"]`/`[data-company-signoff]`，补入 `[data-company-signoff-tool]`、`[data-company-signoff-composer]`、`[data-delegation-capsule]` 与 HQ/Hub/Resource/Toast/Portal 根节点及 `[class*="wk-hq-body"]`，`companyScopeSel` 对齐 `global.css` 全部 16 容器 + `[class*="wk-"]`，加入逐层 source-over `opacity < 1` 合成并放行可见公司 `aria-hidden="true"` 徽标，防止公司容器内 `[data-tone]` 降级为上游 telemetry）；由加固门禁新抓并修复 `packages/company-pack/src/client/ui/global.css`（`span[data-tone=...]` `(0,2,1)` 零 `!important` 覆盖上游 `Tag.module.css` + `[data-delegation-capsule]`/`[data-company-toast]`）、`cultivation.module.css`（紧凑 Markdown 与 `PathLabel` 目录三级灰）、`CultivationBoardSections.tsx` 与 `CultivationInbox.tsx`（`ledgerInline` 渲染成对加粗）。
  - **Wave 4B（P2 质感收口与去重）**：`UX-06`（`hq-workshop.tsx`/`company-hq.module.css`/`locales.{zh,en}.ts` 惰性培养工坊示例议题卡片与董事长视角自然中文文案）；`UX-07`（`motion-dossier-tab.tsx`/`company-resources.module.css`/`locales.{zh,en}.ts` 合并重复草稿按钮条、`<span data-motion-archived-badge="">` 外露已归档角标、补充禁用原因）；`UI-40`（`CultivationContextPicker.tsx` `scrollIntoView`、`RoleBadge.module.css` `.wk-role-dot` 替代 `CultivationCompose.tsx` 内联角色文字徽记、统一 `deliverables.clearSearch`/`ledger.full`、清理孤立 `hq.sessionUntitled`/`toast.preDeliveryOpened`）；清理 `jscpd` 14 处重复至 0 clones；刷新金样 `snapshots/visual/company-shell/ui.expected.json`（仅 `其它` → `其他`）。
  - **双轴审查后修复与文档/Note 沉淀**：`cultivation.ts`（`commandAdopt`/`commandReject`/`commandVerify` 将 `remoteSeatGateError` 前移至状态检查之前）；`hq-loaders.ts`（`runBucketAction` 透传可选 `scope`，`need-self-session`/catch/`handleDutyCorrect` 显式传 `{ tone: 'error', scope }`，`handleRequestSignoff` 传 `'cultivation'`）；`StrategyButton.tsx`（`mountedRef`/`sessionEpochRef`/`reloadControllerRef` 卸载与切会话清理）；`company-triggers-shortcuts.ts:230`（补注 `region === 'editable'` 守卫理由）；更新 `docs/contracts/client-ui.md`（5201/5600B）并沉淀长期机制 Note `notes/implemented/feature/2026-12-30-ui-ux-surface-remediation-and-contrast-guards.md`（`> Pin:` 单路径 `tests/host/delegation/company-session-pulse.spec.ts`）。
- 回归测试：`tests/tools/browser-audit.spec.ts`、`tests/client/ui/client-css.spec.ts`、`tests/client/cultivation/cultivation-board-actions.spec.ts`、`tests/client/ux/company-resources.spec.ts`、`tests/host/cultivation/interface-card-and-seat-gate.spec.ts`、`tests/client/ux/company-hq-flows.spec.ts`、`tests/client/startup/strategy-panel.spec.ts`、`tests/client/i18n/locales.spec.ts`。
- 实跑命令与结果：
  - `pnpm build:client` → exit 0（指纹 `c71510622cd9…`，`lib/index.js 1.15 MB`、`lib/client.js 1.59 MB`）。
  - `pnpm lint` → exit 0（`company-static-audit: scanned=309 violations=0`）。
  - `pnpm dup` → exit 0（`Found 0 clones.`）。
  - `pnpm typecheck` → exit 0（全部 6 个 tsconfig 面全绿）。
  - 全量 `pnpm test` + 审查后 5 份定向单测（80/80）全绿；`pnpm test:checks` 32/33 并行通过、`tests/checks/flake-audit.test.ts` 单跑 2/2 通过。
  - 加固 `browser-audit.ts` 后全部 4 路隔离 `ui-scene`（`--expected`、`--audit-layout --slash-check`、`--lang en`、`--seeded`）全绿。
  - 活观察窗 Playwright 多视口复验：**18/19 视图 `coC=0`**（仅 `13-hero-preset-menu-light` 的 2 个分组标题为上游 `vendor/dsh` `Menu.module.css:376` `_8OLYTa_label` 3.71:1 边界，6 位高管描述全部通过 AA）；重启观察窗 `roster 11/11`、新窗口零新增 `company-client-errors.log` 命中。
  - 并行双轴独立盲审：`Standards` `BLOCKER=0`、`Spec + Interrogate` Round 2 `BLOCKER=0`；`pnpm notes:audit --strict` 零硬项（`Owns/Pin/Supersedes 260/260`，死路径 0）。
