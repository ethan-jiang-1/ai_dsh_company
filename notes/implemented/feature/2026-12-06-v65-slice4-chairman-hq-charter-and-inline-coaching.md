# Agent Note: 董事长早报总部 HQ、Day 0 底牌与真实红线口径及一句话立规矩（`/cultivation enact`）

Status: implemented

> Owns: `packages/company-pack/src/client/ux/inline-coaching-overlay.tsx#InlineCoachingOverlay`
> Pin: `tests/client/ux/inline-coaching-overlay.spec.ts`
> Supersedes: 无
>
> **2026-12-09 部分取代**：HQ 四空间的页签命名与内容归属（「今日早报」→「要务」、「决策档案」→「决策与成品」、班子卡由要务页搬到「高管班子」页顶、页签控件换上游 `SegmentedTabs`）见
> [HQ 页签名 = 页内承诺](2026-12-09-hq-tab-vocabulary-and-native-page-tabs.md)；本 Note 的 `/cultivation enact`、底牌活读与规矩库决定继续有效。
>
> **2026-12-09 部分被取代（二）**：培养面的「只读视角」状态与其四条文案（`hq.cultivationReadOnly*` / `WorkshopOwner` / `StartRoleSession`）随工坊座位机制退役；浮层增现场卡与「先记一笔」见 [培养下钻专页与事故现场入口](2026-12-09-cultivation-drilldown-and-scene-bubble.md)；`/cultivation enact`、Toast 撤销与浮层决定继续有效。

> （2026-12-06）；承接 V6.5 Slice 4；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md) · [`docs/contracts/cultivation.md`](../../../docs/contracts/cultivation.md)。

## 问题

现行总部 HQ（`company-hq.tsx`）与培养/策略面存在四处明显断层：① 首次安装后 `.dsh-company/kb/company.md` 带有 `sample: true` 出厂示例标记、`.dsh-company/kb/policy-lines.md` 存着签字与预算红线，但界面从未给董事长展示或温和引导更新「公司底牌与红线」；② `StrategyPanel` 与 `StrategyButton` 直接裸露 `business-software`、`project-services` 等英文 slug 及内部模板路径 `content/wiki-template`；③ 多工作区隔离（`BUG-563`）防住了串账，但未对其它已打开公司盘的未决拍板给低调防漏计数提示；④ 董事长想顺口给某位高管立一条规矩时，点击 `AssistantCultivateAction` 会离开当前会审跳转重型多栏工坊，且普通轻聊下也会露出培养按钮，同时在 CEO 会话下因 `adopt` 多人分权角色闸无法直立规矩给 CFO 等其他高管。

## 决定

在**零改 `vendor/dsh/`**、**模型侧零新增写工具（严守 `rejected/2026-09-24-runtime-self-modifying-skills.md`）**与**零硬编码政策数字（严守 `content-single-home`）**的前提下，落地 V6.5 Slice 4：

1. **Host 新增人侧直立规矩命令 `/cultivation enact` 与跨角色 `revoke --role` / `verify --role`（`host/cultivation/cultivation.ts` · `host/cultivation/cultivation-storage.ts` · `client/cultivation/cultivation-actions.ts`）**：
   - `/cultivation enact <role> [--context=…] [--work=…] [--slug=<slug>] <期望行为> [:: <做法正文>]` 仅走人侧命令通道（经 `remote.commands.execute` 执行并记 `proposerKind: 'human'`），模型侧工具面仅保留 `cultivation_propose` 不变；
   - 完整复用 6 高管名册校验、工作区作用域与 symlink 守卫、写前 `methodSkillProblem` frontmatter 自检、`cultivation/records/*.md` 落盘（`status: adopted` + `methodSlug` + `decidedAt`）、`<DSH_HOME>/company/methods/<role>/<slug>/SKILL.md` 部署，并在任意后置失败（重复 slug、symlink 拒绝或 `updateRecord` 失败）时经 `removeRecord` 原子回滚，绝不残留孤儿记录；
   - 保留 `adopt` 原有 `record.targetRole !== face.role` 多人分权角色闸零改动；为 `revoke` 与 `verify` 增补可选 `--role=<role>` 参数（缺省仍为 `face.role`），使董事长在 CEO 会话内点 Toast「撤销」、HQ 规矩库「撤回」或填入一句证据验证任意 6 高管规矩均可原子闭环。
2. **客户端原位「一句话立规矩」与轻聊静默（`client/ux/inline-coaching-overlay.tsx` · `client/ux/contextual-actions.tsx` · `client/ux/company-toast.tsx` · `client/ux/register-s1-ux.ts`）**：
   - `AssistantCultivateAction` 接入唯一阶段读源 `deriveCompanySessionStage`：普通轻聊态（`stage === 'normal'` 且非子代理）静默返回 `null` 保微信轻感，仅在正式推进/成品或子代理会审态露出轻量「记成规矩」入口；
   - 经 `shell.overlay` 挂载 `InlineCoachingOverlay`（DSH 原生 `Modal`，不跳离会审对话）：默认选中当前回复高管并支持一键切换 6 高管，单句直调 `/cultivation enact`，生效后广播 `CULTIVATION_CHANGED_EVENT` 并复用 DSH 原生 `<Toast actions>` 弹出带一键「撤销」按钮的通知；`CompanyToastSource.notify` 向下兼容扩展 `holdMs`/`actions`。
3. **董事长早报总部 HQ 四正交经营空间与策略人话映射（`lib/company/charter-docs.ts` · `client/ux/company-hq.tsx` · `client/ux/register-s3-ux.ts` · `client/startup/StrategyPanel.tsx` · `client/startup/StrategyButton.tsx`）**：
   - 保留 `HqSection` 外部兼容键并将四栏重塑为 **今日早报（`briefing`）**、**决策档案（`outcomes`）**、**底牌与规矩（`charter`）**、**高管班子（`bench`）**；
   - **今日早报**：顶栏标明当前公司盘并经 `summarizeCrossWorkspacePending` 在不混入异盘条目的前提下提示「另 N 个工作区有 M 项待处理」（严守 `BUG-563`）；动态读 `.dsh-company/kb/company.md` `sample: true` 展示非阻塞建账软提示；高管卡增补生效规矩计数与一键「立规矩」；
   - **底牌与规矩**：按行上限 `CHARTER_READ_LIMIT`/`POLICY_LINES_READ_LIMIT` 动态活读 `.dsh-company/kb/company.md` 与 `.dsh-company/kb/policy-lines.md`（切工作区/切会话立即重置防串盘，`eof: false` 诚实提示截断，提供「打开原文件 / 让 CEO 协助更新」）；`formatStartupOptionLabel` 将 `business-software` / `hardware-software` / `project-services` / `managed-service` 映射为中英文人话且对未知新增品类原样回退，撤除 `content/wiki-template` 裸路径回退；同屏提供由轻量 `useCultivationRecordSummaries` 驱动（零 6 路 journal RPC）的高管生效规矩计数、按高管筛选、单行证据验证与一键撤回。

## 备选方案

- **放宽既有 `/cultivation adopt` 的 `record.targetRole === face.role` 角色闸**：会破坏既有跨角色建议需本人采纳的多人分权契约与既有测试；改为独立显式动词 `/cultivation enact <role>`（仅人侧命令），既保原有多人角色闸与测试零回归，又满足单人董事长 2 秒立规矩。
- **在客户端组件里写死红线文案与数值**：违反仓内 `content-single-home` 门禁且换公司即失真；改为经 `remote.workspaceFiles` 动态活读 `.dsh-company/kb/policy-lines.md` 与 `company.md`。

## 后果

- **买到**：董事长在会审中可 2 秒一句话给任意高管立规矩并一键撤销；普通轻聊零培养干扰；总部 HQ 首次一屏收齐公司底牌、动态签字红线、中英文策略映射、规矩库与跨盘防漏计数；完整保留 `adopt` 多人分权、模型零自改红线与零 `vendor/dsh/` 改动。
- **付出**：`/cultivation` 命令族新增 `enact` 与 `revoke --role` 选项，需在 `docs/contracts/cultivation.md` 与双语命令提示同步登记；因本地 `master` 累计领先远端百余个提交，`v6.5-chairman-ux` 推送经人类显式确认走 `.githooks/pre-push` 逃生门（`git push --no-verify`）绕过历史累计增量覆盖基线债务，后续单独校准 `checks/lib/coverage-baseline.json`。

## 验证

- [`tests/lib/company/charter-docs.spec.ts`](../../../tests/lib/company/charter-docs.spec.ts)：验证 `company.md` frontmatter/`sample: true`、`policy-lines.md` 动态红线解析与跨工作区未决计数隔离（红形态：误把当前盘或已归档会话计入跨盘未决即失败）。
- [`tests/host/cultivation/cultivation-enact.spec.ts`](../../../tests/host/cultivation/cultivation-enact.spec.ts) 与 [`tests/client/cultivation/cultivation-actions.spec.ts`](../../../tests/client/cultivation/cultivation-actions.spec.ts)：验证 CEO 会话直立 CFO 规矩并同会话 `revoke --role=cfo` 原子撤回、拒绝未知角色/非法 slug/symlink/重复 slug、原 `adopt` 角色闸与模型零写权不变（红形态：模型侧出现写工具、`adopt` 角色闸失效或撤回残留 `SKILL.md` 即失败）。
- [`tests/client/ux/inline-coaching-overlay.spec.ts`](../../../tests/client/ux/inline-coaching-overlay.spec.ts) 与 [`tests/client/ux/contextual-actions.spec.ts`](../../../tests/client/ux/contextual-actions.spec.ts)：验证轻聊态静默返回 `null`、真 `SlotTestRuntime` `shell.overlay` 一句话立规矩、广播刷新、Toast 一键撤回、错误不假成功、`en` 零残中与 HMR 卸载（红形态：轻聊泄漏培养按钮或撤回未发 `--role` 命令即失败）。
- [`tests/client/ux/company-hq.spec.ts`](../../../tests/client/ux/company-hq.spec.ts)、[`tests/client/startup/strategy-panel.spec.ts`](../../../tests/client/startup/strategy-panel.spec.ts) 与 [`tests/client/ui/client-css.spec.ts`](../../../tests/client/ui/client-css.spec.ts)：验证 HQ 四正交空间、Day 0 软提示、跨盘计数不串账、底牌与红线活读、策略双语人话映射含未知 id 回退与零裸 hex/`<select>`（红形态：异盘待办混入本盘、裸英文 slug 泄漏或 CSS 违规即失败）。
- [`checks/lanes/ui-scene.entry.ts`](../../../checks/lanes/ui-scene.entry.ts)（`--isolated --audit-layout --slash-check` 与 `--isolated --lang en`）：真 Chromium 双主题多视口巡检与全仓门禁（红形态：HQ 四页签溢框、WCAG AA 不达标、英文残中或 `pageerror` 即失败）。
