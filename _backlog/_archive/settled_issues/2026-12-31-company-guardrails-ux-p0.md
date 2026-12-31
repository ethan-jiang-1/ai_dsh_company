---
status: 已结
opened: 2026-12-31
---

# 推敲：公司与红线页协作分层重构、角色联动与交互去噪（P0 · 纯前端切片）

> 立卡：2026-12-31 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent (Standards+Spec)
>
> **结论/去向**：note — [2026-12-31-company-guardrails-collaboration-ux.md](../../../notes/implemented/feature/2026-12-31-company-guardrails-collaboration-ux.md)（部分取代 [`2026-12-31-hq-full-screen-ux.md`](../../../notes/implemented/feature/2026-12-31-hq-full-screen-ux.md)）

**问题与期望结果：** 2026-12-31 现场走查暴露「底牌与红线」页把公司身份、跨角色联签红线、单职能护栏与项目运行策略混堆一屏，且出现 3 个同名「打开原文件」、2 个重复「让 CEO 协助更新」、出厂运维注释裸奔、红线悬停隐身且全扔给 CEO、`locales.zh.ts:688` 硬编码 `9 折` 双源漂移、以及 `StrategyPanel` 4px 横向溢出与字段撞车。期望（P0）：在不新增 Host 写通道的前提下，完成左栏正名「公司与红线」、职责四层清晰归位、角色页只读动态投影、页内只读源文件预览抽屉、按主责高管定向商议，以及底部工作区运行覆盖降级折叠与溢出修复。

**当前情况：** 已完成三方（蓝方/红方/黑方）两轮红蓝对抗研究（见 [`charter-and-guardrails-ia`](../research/charter-and-guardrails-ia/README.md) 与 [对抗实录](../research/charter-and-guardrails-ia/2026-12-31-red-blue-debate.md)），Repo Owner 已裁决采用「P0（纯前端架构与体验重构）→ P1（极窄 CAS 就地直改 + 零会话直读）」两片推进，并将入口更名为「公司与红线 / Company & Redlines」（核查爆炸半径仅 2 处探针文本选择器，零底层 ID 变更）。

**未决问题：** 无（方案已定性，待用户口头授权开工实施）。

**下一步：** 获得实施授权后先落 P0 并过全量 6 轴 UI 验收（`build:client` + `lint` + `typecheck` + `tests/client` + `ui-scene`），紧接推进 [P1 卡](2026-12-31-company-guardrails-cas-edit-p1.md)。

## 范围与排除项

- **范围（纯 Client + `src/lib` 纯解析，零新 Host 写面）**：
  1. **入口正名（`zh` + `en` 对称）**：`底牌与红线` → `公司与红线`（`Charter & Redlines` → `Company & Redlines`），同步更新 `cdp-probe.ts:1572`、`ui-scene.entry.ts:1250` 与 `docs/contracts/client-ui.md` / `packages/company-pack/src/README.md`；底层 `panelId`、`data-hq-space="charter"` 不变。
  2. **动作去重 + 页内源文件预览抽屉**：3 个「打开原文件」收敛为页头唯一「查看源文件 ▾」（`company.md` / `policy-lines.md` / `startup.json`），点击在页内只读抽屉原位预览（复用既有只读 loader），仅抽屉内提供 opt-in「在右侧工作区打开」；移除左卡底重复按钮。
  3. **公司事实档案清理**：`charter-docs.ts` 剥离 `company.md` 中给部署维护者看的 `>` 注释（如哈希判定说明）；去除左卡大标题与 `<dl>` 自重复；出厂示例态给清晰引导提示。
  4. **零注释红线双维度解析与协作分组**：`charter-docs.ts` 从 `policy-lines.md` 可见正文派生执行力度（`signoff` 双签审批卡 / `cosign` 书面会签 / `guardrail` 职能护栏）与关联角色数组 `roles: RoleId[]`（跨角如 `[CFO][CEO]` 全标出，`SRE` 归口 `VP-Eng`，无匹配标「全公司通用」）；本页拆为「全公司审批门禁」与「各职能护栏与上限」两组；扩展 `sanitizePolicyDetail` 将「文件层会签」转译为「书面会签」。
  5. **移除悬停捉迷藏 + 按归属定向商议**：移除红线 `wk-hq-hover-reveal`，按钮常驻并明示路由目标（`找 COO 商议 →` / `找 CFO 商议 →` / `找 VP-Eng 商议 →`），且预填人话需求不再暴露 `.dsh-company/kb/...` 内部路径。
  6. **角色页只读联动 + 清零双源违规**：`useHqCharterData` 补 `section === 'cultivation'`，将匹配红线只读投影至「公司角色」各高管页；删除 `locales.zh.ts:688` 硬编码「如低于 9 折」；明确分栏「其守护的公司红线（只读联动）」与「本角色已立规矩（日常培养）」。
  7. **`StrategyPanel` 降级折叠 + 消除字段撞车 + 修溢出**：保留 `StrategyPanel` 唯一宿主，收为底部单行可折叠「本工作区运行覆盖」摘要条（`hqFocus` 深链自动展开）；统一术语为「默认业务形态」vs「本工作区覆盖 · 业务形态」，未覆盖显「沿用公司默认（<值>）」替代“自动 / 不设限”；补齐 `StrategyPanel.module.css` `box-sizing: border-box` 修复 4px 横向滚动条，并补齐 Wiki 路径回车与 `index.md` 引导。
- **排除项**：不新增 Host 写命令与 `carrier-registry` 写面（归 [P1 卡](2026-12-31-company-guardrails-cas-edit-p1.md)）；不改零会话 Host 直读（归 P1 卡）；不拆 `policy-lines.md` 单事实源；不动 `vendor/dsh/`。

## 已知与未决

- 历史 ADR 与否决边界核对：
  - 关联 [`2026-12-30-hq-whole-screen-ia.md`](../../../notes/implemented/feature/2026-12-30-hq-whole-screen-ia.md)、[`2026-12-31-hq-full-screen-ux.md`](../../../notes/implemented/feature/2026-12-31-hq-full-screen-ux.md)、[`2026-11-12-startup-settings.md`](../../../notes/implemented/feature/2026-11-12-startup-settings.md)。
  - `notes/rejected/` 核对无冲突；严守 `src-layering`（零兄弟域依赖）、`content-single-home`（不硬编码政策数字）、`company-ui-change-definition` 6 轴 DoD。

## 方案与取舍

详见 [三方红蓝对抗记录](../research/charter-and-guardrails-ia/2026-12-31-red-blue-debate.md)。核心取舍：放弃 `<!-- @owners=... -->` 机器注释改用零注释可见词派生；保留 `StrategyPanel` 唯一宿主但降级折叠保活 `StrategyButton` 回跳链；把 Host 写面与零会话直读严格切入 P1，防止大泥球。

## 事实与读者

- 事实（新增/修改）：`charter-docs.ts` 派生只读视图字段（`gate` / `roles` / 过滤运维注释正文），不增新落盘格式。
- 唯一入口：`parseCompanyCharter`、`parsePolicyLinesWithMeta`（`src/lib/company/charter-docs.ts`）。
- 读载体 / 写载体：读复用现有 `remote.workspaceFiles`（`useHqCharterData`）；写不变（P0 不引入新写载体）。
- 环境坏法：内容（中英文/自定义手写红线未命中关键词时诚实回退「全公司通用」）、生命周期（切会话/切公司盘按 `charterScopeKey` 重置预览抽屉与折叠态）。

## What 契约

- **Current -> Desired**：混堆一屏、3 个重复「打开原文件」、2 个「让 CEO 协助更新」、运维注释裸奔、红线全扔 CEO、角色页硬编码 `9 折` 漂移、4px 横向溢出 → 「公司与红线」单源双面协作页：页头 1 个页内预览源文件菜单、去黑话公司档案、审批门禁/职能护栏两级分组 + 按高管定向商议、角色页只读联动同步清零硬编码、底部可折叠「本工作区运行覆盖」零溢出且明示继承关系。
- **失败路径 User Stories**：① 自定义红线未提及任何高管名 → 归入全公司通用并可向 CEO 商议，绝不崩溃或硬塞错人；② `company.md` 无有效正文（全是运维注释）→ 隐藏空正文区，不显示空框；③ 英文模式切换 → 全四页与新抽屉/标签零 CJK 残留。
- **Schema / 硬不变量**：`policy-lines.md` 继续为数字唯一真相源；`locales.{zh,en}.ts` 零硬编码政策数字；`src-layering` 零跨域边；1440/1024/390 视口零横向溢出。
- **预约定公开 Seam**：`tests/lib/company/charter-docs.spec.ts` + `tests/client/ux/company-hq-full-screen-ux.spec.ts` + `checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` & `--lang en`（抓解析/投影/去重/双语/真实浏览器溢出与对比度；耗时单测 <5s、真浏览器 ~30s）。
- **Out of Scope**：就地行内写回 `company.md` / `policy-lines.md` 与零会话 Host 直读（均在 P1 卡）。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm test tests/lib/company` | `charter-docs` 剥离 `>` 部署运维注释、准确派生执行力度与多角色数组（跨角不丢人、`SRE→vp-eng`、未知回退通用） | 删掉注释过滤或多角色解析即红 |
| `pnpm test tests/client` | 本页仅 1 个源文件入口且支持页内只读预览；红线分组常驻且按归属路由到 COO/CFO/VP-Eng；角色页只读投影红线且 `locales.zh.ts` 零 `9 折` 硬编码；`StrategyPanel` 折叠摘要与继承文案正确；`en` 模式零 CJK | 恢复重复按钮、恢复 `hover-reveal`、恢复硬编码数字或漏译英文即红 |
| `pnpm build:client && pnpm lint && pnpm typecheck && pnpm verify` | 客户端构建、lint、类型检查与全仓门禁（含 `src-layering`、`content-single-home`）全绿 | 跨域引用或硬编码数字即红 |
| `source tools/dev/env.sh && tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check && tsx checks/lanes/ui-scene.entry.ts --isolated --lang en` | 真浏览器「公司与红线」页零横向溢出、WCAG 对比度达标、英文无中文残留 | 去掉 `box-sizing: border-box` 或入口名不同步即红 |

## 关闭条件

- P0 全部验收标准真红→真绿、完成独立盲审、写好 implemented Note 并同变更归档至 `_archive/settled_issues/`。

## 落地证据

- 改了哪些系统面（路径）：`packages/company-pack/src/lib/company/charter-docs.ts`、`packages/company-pack/src/client/locales.{zh,en}.ts`、`packages/company-pack/src/client/startup/StrategyPanel.{tsx,module.css}`、`packages/company-pack/src/client/ux/{company-hq.tsx,company-hq.module.css,hq-governance-sections.tsx,hq-loaders.ts,hq-state.ts}`、`probes/browser-visual/cdp-probe.ts`、`checks/lanes/ui-scene.entry.ts`、`docs/contracts/client-ui.md`、`packages/company-pack/src/README.md`。
- 实跑命令与结果：`pnpm build:client && pnpm lint && pnpm typecheck` 全绿、`pnpm test tests/lib/company tests/client/ux/company-hq-full-screen-ux.spec.ts tests/client/ui/client-css.spec.ts` 全绿、`source tools/dev/env.sh && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --lang en` 中英文双过、Standards+Spec 双轴盲审均为 `BLOCKER=0`。
