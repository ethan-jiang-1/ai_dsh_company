# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN>-<slug>.md`，新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 432；已分配 BUG-001..431。本目录与 [已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 一起算，取已分配最大号加一；编号在本文件维护。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

**活跃缺陷 2 张**：[BUG-431](BUG-431-empty-startup-json-silently-resets-config.md)（空 `startup.json` 被当成「没配置」：用户配置静默失效）+ [BUG-430](BUG-430-session-search-always-times-out-on-real-homes.md)（`session_search` 在真实 home 上 100% 超时：索引追不平，12/12 复现，fresh home 正常）。

**既有活跃 0 张**（`BUG-425/426/427/428/429` 均于 2026-12-01 修毕带证迁入 `fixed_bugs/`）。

**既有活跃 0 张**（`BUG-412..423` 共 12 张已修毕带证迁入 `fixed_bugs/`，去向 = [批次 Note](../../notes/archived/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)；UX/UI 二期批已全清）。

**按根因聚类（供后续授权修复排期）**：
- **组 A · 原语样式与窄屏/主题几何**（`BUG-412` + `BUG-413` + `BUG-414`）：上游 `HoverCard` / `Modal` / `SegmentedControl` / `Tag` 几何与主题契约错配；
- **组 B · 跨会话/归档生命周期与资源协议**（`BUG-415` + `BUG-416`）：归档过滤、受控状态复位、资源 URI 作用域、台账口径与共享 `lib` 双语摘录；
- **组 C · 对话流、右栏与高频表单/双签闭环**（`BUG-417` + `BUG-418` + `BUG-419`）：词法边界与 `surfaceOp`、保活搜索/空态与键盘无障碍、失焦竞态与审批焦点隔离；
- **组 D · 需求规则互通、交付闸门与角色技能口径**（`BUG-420` + `BUG-421`）：`no-go` 互锁/中文分隔符/`defer` 语义漂移、`present` 闸门漏检与角色无检查工具诱导越界；
- **组 E · v3 审计脚本与真实事件诊断**（`BUG-422` + `BUG-423`）：v3 `.dsh-company/` 与自定义 workspace 审计盲区/0 命中假绿、影子事件 `user-questions/request` 与队友/父子会话拓扑缺失。

## 2026-12-01 修复交接（取证通道口径批次：BUG-425 / 427 / 426）

**用户指令（2026-12-01）**：「那现在bug要修啊，按照我们的流程」→「另外两个也按照我们的流程修复」。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 网络通道口径（规则 + 守卫）** | [425](../_archive/fixed_bugs/BUG-425-approval-storm-bash-curl-probe.md)（已修 `5b26cbbc`） | 2026-10-10 一次无沙箱环境的实测被写成产品事实（「shell 出网不受限」/「能力探针 = web_search + bash curl」），`8668655b` 只清了技能面；规则条（`docs/policy.md` P4 第 4 条）与内容面守卫未落 | 零审批纪律入 policy（理由住 Note）；内容面钉一条 keyless 不变量 `tests/presets/network-channel.spec.ts`（不算出网不受限 / 探针不教 bash·curl / 首通道 = 工具通道），还原 `8668655b^` 正文见红 | 1 |
| **2 出厂手册同口径** | [427](../_archive/fixed_bugs/BUG-427-handbook-permits-bash-channel-conflict.md)（已修 `81df7612`） | 同一决定的第三个消费者：`content/AGENTS.md` 仍把「approved `bash`/`browser` channels」列为取证通道，与技能相反；system prompt 比按需 skill 更靠前 ⇒ 老行为复燃 | 手册改成「工具通道 + 需人显式开通道才谈 bash」，与 `fact-finding-playbook` 同口径；守卫扩到 content 面 | 2 |
| **3 录制回放对齐** | [426](../_archive/fixed_bugs/BUG-426-replay-fixture-stale-skill-catalog.md)（已修 `81df7612`） | `8668655b` 改了 skill 描述，但 `snapshots/replay/company-handbook-smoke` 的录制轨迹未刷新（技能目录 + 手册文本都随 system-reminder 回放）⇒ replay 判据对着旧组合报红 | 刷新录制资产（`workspace.expected/` 独立编写不随之改写），跑 replay 判据核红→绿 | 3 |

**顺序依赖**：427 改手册 → 426 的录制必须在其后刷新（否则两次覆盖同一份回放资产）。

**终点**：3 张带实跑红→绿证据迁入 `fixed_bugs/`；1 篇共用 [Note](../../notes/implemented/process/2026-12-01-network-never-via-bash.md)（425/427 = 同一决定的规则面与手册面，426 = 机械刷新走 commit）；`pnpm verify` / `pnpm test` / `pnpm typecheck` / `pnpm lint` 与 `preset.entry.mjs` 全绿。

## 2026-11-28 修复交接（UX/UI 二期 + 多角色运行态收口批次：BUG-412..423）

**用户指令（2026-11-28）**：系统性聚类修复 `_backlog/bugs` 下全部 12 张活跃缺陷（`BUG-412..423`），按根因与依赖序 setup goal 静默自主推进，遇阻自行解决直至全绿收口。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 原语样式与窄屏/主题几何** | [412](../_archive/fixed_bugs/BUG-412-hovercard-light-contrast-unreadable-and-rightbar-clipping.md)（已修 `690360ad`） + [413](../_archive/fixed_bugs/BUG-413-cultivation-revoke-modal-fullwidth-and-masked-error.md)（已修 `690360ad`） + [414](../_archive/fixed_bugs/BUG-414-narrow-en-overflow-tag-wrap-and-hq-cultivation-blank-pane.md)（已修 `690360ad`） | 固定深底 `HoverCard` 混用反转字色、右栏 `compact` 无钳制；撤回 `<Modal>` 沿用 `width: 100%` 且错未进弹窗；四段 `SegmentedControl`/长 `<Tag>`/工坊右侧空态与 `出处：` 窄屏英文溢裁或掉出首屏 | 脉搏卡用静态高对比浅色与折行；成品预览切 `inline`；撤回 `<Modal>` 去 `width: 100%` 并内显 `role="alert"`；四段外框滚动/紧凑、`openSubagentAside` 窄屏禁分屏、`.wk-hq-cultivation-chat` `sticky` 保首屏、长 `<Tag>`/`Journal`/`Feedback`/`出处：` 加换行与列表类 | 1 |
| **2 跨会话/归档生命周期与资源协议** | [415](../_archive/fixed_bugs/BUG-415-archived-session-kickout-workshop-lifecycle-and-en-cjk-excerpt.md)（已修 `1a73a218`） + [416](../_archive/fixed_bugs/BUG-416-resource-tabs-role-ledger-mismatch-and-archived-motion-check.md)（已修 `1a73a218`） | 侧栏与 HQ 未过滤 `archivedSessionIds`、`roleStatusMap` 漏算运行子代理、受控角色/无 `cwd`/`localStorage` 漏护、`pickSessionTurn`/`secretLikeFindings` 缺英文分流；高管档案漏全员动议/倒取最老/缺会话 URI、卷宗对归档与前缀 `dir` 误判 | 全链路排除已归档并计入子代理、`HqCultivationWorkshop` 复位受控角色/保护无 `cwd` 与 `localStorage`、`pickSessionTurn`/`secretLikeFindings` 按语言切换；高管档案认全员动议/倒取最近 8 条/带会话 URI、卷宗归一单段 `dir` 并禁归档检核 | 2 |
| **3 对话流边界、档案搜索与 DAG 无障碍** | [417](../_archive/fixed_bugs/BUG-417-user-text-sentence-period-hijack-and-turn-tail-accounting.md)（已修 `40bf09cd`） + [418](../_archive/fixed_bugs/BUG-418-archive-search-empty-focus-and-dag-a11y-overflow.md)（已修 `40bf09cd`） | `@role.`/`REQ-001.md` 与 `fileReferenceRule` 边界错配、`TurnTail` 误读 `event.surface`/计入报错/按名压缩/非公司误弹；`LedgerTab`/`DeliverablesTab` 缺空态与搜索复位、`DagPanel`/`DelegationFlowPanel` 缺键盘/session 隔离与 SVG 右溢 | 收紧 `companyRoleUserTextRule`/`companyReqUserTextRule` 左右边界、`TurnTail` 对齐 `surfaceOp`/跳过 `isError`/按 `callId` 计数且限公司会话；两档案页签补齐空态、切会话与聚焦清搜、滚动高亮；DAG 与委派补键盘可达、切会话复位与 `<clipPath>` 防溢 | 3 |
| **4 高频表单竞态与双签焦点隔离** | [419](../_archive/fixed_bugs/BUG-419-strategy-panel-wiki-race-and-signoff-composer-key-focus.md)（已修 `14a34e75`） | `StrategyPanel` Wiki 状态芯片挤垮输入框、`onBlur` 先禁掉「自动」按钮、`reload` 缺并发/切会话中止锁、缺 `<label>`；`SignoffComposerCard` 缺 `matched.key` 隔离与焦点接管 | `StrategyPanel` 芯片拆行、`onBlur` 避让重置、加 `inFlightRef`+受控 `AbortController`、报错代码化+IME/`Escape`/`label`；`SignoffComposerCard` 按 `matched.key` 隔离实例/请求代次并保障 `(Enter)`/`(Esc)` 可达及只读提示 | 4 |
| **5 需求规则互通、交付闸门与角色技能** | [420](../_archive/fixed_bugs/BUG-420-req-prd-nogo-deadlock-chinese-separator-and-defer-rule.md)（已修 `96ff6f45`） + [421](../_archive/fixed_bugs/BUG-421-prd-gate-omits-req-delivery-checks-silent-skip-and-agent-check-gap.md)（已修 `96ff6f45`） | `requirements-check` 无视 MRD `no-go` 豁免导致与 `prd-check` 互锁、`.split(',')` 不认中文 `、` / `，`、`defer` 未对齐 `status`/`P1`；`present` 闸门漏检 `/req check` 与 `/delivery check` 且吞错、4 份 skill 要角色跑操作员命令诱导越界 | `no-go` 豁免下游必覆盖并记报告、`prd-check` 统一兼容 `,`/`，`/`、`、`defer` 统一为 `P2 \| status=deferred`；抽共享 `delivery-check` 接入 `prd-gate` 并同检 `req`/`delivery`/错位或缺失 `meta.md`+打日志，4 份 skill 与 `delivery-rules.json` 对齐单一事实 | 5 |
| **6 v3 审计脚本与真实事件诊断** | [422](../_archive/fixed_bugs/BUG-422-audit-scripts-v3-blind-unbounded-scan-and-silent-false-green.md)（已修 `5ba430dd`） + [423](../_archive/fixed_bugs/BUG-423-session-diagnose-shadow-question-event-and-teammate-identity-blind.md)（已修 `5ba430dd`） | `authorship-audit` 写死平铺路径/全盘解压/漏 `bash` 写盘、`deliverables-check --only` 0 命中 exit 0、`journal-audit` 写死 `company-workspace`；`session-diagnose` 听影子事件 `user-questions/request` 且丢 `parentSession`/`children` | 三支审计脚本接 v3 双根 + 目标 workspace bucket + 日期前缀 `--only` + 0 命中/未知参数 fail-loud + `bash` 写盘告警；`session-diagnose` 改按 `tool/call(ask_user_question)` ↔ `tool/result`/`user-question-reply` 配对并透出 `parentSession`/`delegationDepth`/`children` | 6 |

**终点**：12 张卡全部带实跑红→真绿证据迁入 `fixed_bugs/` + 1 篇[批次伞形 Note](../../notes/archived/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md) + 全套门禁/`coverage-ratchet`/5 条 keyless 浏览器车道 + `preset.entry.mjs` 全绿 + 独立只读 `research` 子代理盲审 0 阻断并 `push`。

## 2026-11-28 修复交接（UX 实图复核深扫批次：BUG-408..411）

**用户指令（2026-11-28）**：「好的，全部直接修掉吧。我觉得还是显性化，留个痕吧」。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 培养跨角色只读真相** | [408](../_archive/fixed_bugs/BUG-408-hq-cultivation-readonly-false-count-dangling-pointer-and-pronoun-mismatch.md)（已修 `acbeb827` / `a586b619`） | `CultivationInbox` 以全盘 `records.length` 充当单角色已处理数并写死「在下面」，`readOnlyRole` 复用第一人称标题/空态/人类自纠正行文案 | 按角色下方真实可见集合去重计数区分「本角色已处理 N 条见下方」与「他角色共有 N 条」，`readOnlyRole` 全块及人类自纠正行切第三人称只读双语词表 | 1 |
| **2 总部投影与冷态会话契约** | [409](../_archive/fixed_bugs/BUG-409-hq-ledger-and-deliverables-missing-use-projection-pulse.md)（已修 `acbeb827` / `a586b619`） + [410](../_archive/fixed_bugs/BUG-410-hq-cold-start-history-session-shows-workspace-basename.md)（已修 `acbeb827` / `a586b619`） | `CompanyHqPage` 强转漏传 `useProjection` 致 `companySessionPulse` 失效；会话标题优先消费 `displayTitle` 目录名兜底且漏覆盖 `blank=false` | 从 `projectionsBySession[primaryId]`（按 key 回退 `projectionValues` 并支持二参 `selector`）透传 `useProjection` 至 `DeliverablesTab`/`LedgerTab`；严格对齐上游 `SessionSummary.title` 与 `tree.ts` 契约 | 2 |
| **3 资源页签交互视觉与满数据实拍** | [411](../_archive/fixed_bugs/BUG-411-resource-tabs-draft-affordance-and-recent-motions-layout.md)（已修 `acbeb827` / `a586b619`） | 草稿按钮用无框 `ghost`、高管档案近期动议复用定宽 flex `.wk-row-name(11rem)`、`.wk-hq-row` 长文案把「进入会话」压折两行，此前实拍未覆盖满数据作战室与运行态双签 | 草稿切 `outline` + 文档图标；近期动议改 `.wk-role-motions` 两行堆叠并锁日期不换行；`.wk-hq-row > :not(.wk-hq-row-label)` 锁 `flex: none; white-space: nowrap`；升级隔离 Chromium 实拍覆盖无遮挡 Hero 与满数据多成员/待办/看板/DAG/待拍板双签/委派轨迹 | 3 |

**终点**：4 张全部带真红→真绿证据与独立只读盲审迁入 `fixed_bugs/`，回链 [旗舰 UX/UI Note](../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)，全套门禁 + 双语多视口 + 满数据 Chromium 实拍全绿，并重启干净可写的 Web 观察窗实例。

**按根因聚类摘要（供下轮修复排期）**：
- **组 1 · 交互安全与宿主生命周期**（[392](../_archive/fixed_bugs/BUG-392-signoff-composer-enter-focus-trap-and-answerable-guard-gaps.md)、[393](../_archive/fixed_bugs/BUG-393-hq-rightbar-no-surface-crash-and-embedded-workshop-lifecycle.md)、[396](../_archive/fixed_bugs/BUG-396-context-picker-arrow-trap-modal-shortcuts-and-stacked-drag.md) 快捷键部分）：容器级键盘未豁免可聚焦控件/`modal`/`terminal`，HQ 全局面板呼唤右栏漏切回会话，内嵌工坊未清理会话 Hero/Chrome；
- **组 2 · 跨会话/跨盘状态重置与异步竞态**（[394](../_archive/fixed_bugs/BUG-394-cross-session-brand-text-and-startup-abort-state-leaks.md)、[395](../_archive/fixed_bugs/BUG-395-dag-empty-mount-never-scales-and-deliverables-hidden-filter-trap.md)）：`sessionId`/`cwd` 切换缺状态清理、`AbortError` 误折失败、`DagPanel` 早退跳过 observer、`DeliverablesView` 隐藏激活态；
- **组 3 · 文案热切换、契约承诺与无障碍打磨**（[396](../_archive/fixed_bugs/BUG-396-context-picker-arrow-trap-modal-shortcuts-and-stacked-drag.md) Picker/拖拽部分、[397](../_archive/fixed_bugs/BUG-397-live-locale-lag-in-cultivation-errors-and-remaining-raw-labels.md)、[398](../_archive/fixed_bugs/BUG-398-contextual-actions-drop-ref-dead-float-save-and-hero-draft-overwrite.md)）：`CULTIVATION_COPY` 单例与残留英文标签、上下文动作/浮窗存储只写半截。

**Round 2 实证排查但不立 BUG 卡项（防误判/不重复）**：
- `390px` 窄屏非 Hub 右栏页签（如 `final.md`）未挂 `[data-company-narrow-close]`：实测上游右栏顶条原生提供 `退出全屏` 与 `收起右侧边栏` 按钮，无困死（`R3_390_non_hub_final_md_close`）；
- `960px` Dark Mode HQ 双栏与 `.wk-hq-card` 长路径：`overflowX=false`，`boardW=489` / `chatW=361` 正常换行无撑爆（`r2p2-05` / `r2p2-06`）；
- 普通非公司会话 `AssistantCultivateAction`（`count=0`）、已停止子代理 `openMemberAside` 打开（正常打开且有历史损坏提示）、`LedgerTab` 转义竖线 `\|`（正确解析展示）、以及真模型 `request_signoff` **拒绝**回执（`outcome=rejected`，工具卡转「已拒绝」）。

**历史排除（Round 1 已登记，探针自身过时 / 测试脚本环境问题，不立产品 Bug 卡）**：`probes/browser-visual/` 中 6 支过时探针（`sidebar-role-mark`、`cultivation-ux-walkthrough`、`cultivation-ux-scenarios`、`presence-panel`、`deliverables-catalog`、`dag-midflight`）以及 `checks/lanes/attention-e2e.entry.mjs`（找旧 `待办` 与 `Allow once`）/`human-loop-e2e.entry.mjs`（缺冷 profile 两段跳转与中文公告关闭）均属 S1–S4 改版或启动序列变化导致的测试脚本陈旧，已记录于本次走查问题卡；另 `attention-panel-probe.mjs` 触发的 `BUG-328` 边界留白问题已并入 [BUG-388](../_archive/fixed_bugs/BUG-388-attention-live-approval-duplicate-and-boundary-blank-void.md)。

**本轮查过但不入卡**：第七轮 7 张修复已逐条复核（`numbering` 引号/注释/占位符/空格变体、`layers` 方括号、围栏内 `productType`、meta 三分家、CEO 身份与回放、`/delivery` 结构行判据）**全部绿**；`delivery-rules` 的模板路径按模式目录解析且 `content-contract` 已校验存在（初查误报，已核）；`/company-settings` 的并发读改写实测无丢失（Node 单线程 + 同步读写，已核）；`requiredFields` 仍属「未声明要校验」不入卡。

**本轮查过但不入卡**（避免下轮重复排查）：`delivery-rules` 的 `requiredFields` 没有任何检查器消费，但 `content/delivery-modes/*/document-map.md` 只声明 `documents.file` 与 `requiredSections` 会被 `/delivery check` 校验——属「未声明要校验」，不是缺陷；`catalog` 的 2000 行读上限在 ~153 条成品处触发但已有专档文案（第六轮已记）；`TEAM_TOOL_KEYS`（9 个）与 vendor `tool-agent-team` 的工具名逐字一致（已核）；`DELEGATION_TOOL_KEYS` 与 preset `toolName:` 声明一致（已核）；`formatTokens`/`firstText`/`yamlScalar`/`instance-guard` 四处上一轮修复经本轮复核未见回归。

## 2026-11-27 修复交接（Round 3 UX/UI 盲区与回归深扫批次：BUG-399..405）

**用户指令（2026-11-27）**：系统性看 `_backlog/bugs` 最近发现的缺陷，按根因聚类与修复次序使用 goal 静默自主全部修复并归档收口。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 跨表面守卫与意图/路径闭环** | [399](../_archive/fixed_bugs/BUG-399-final-md-cultivate-absolute-ref-rejected-and-open-surface-bypasses.md)（已修 `dd20d299`） | 存档路径 `.dsh-company/deliverables-archive/` 未纳入终稿归一；6 处 `openTab`/快捷键绕过 `openOnSessionSurface`；`openDeliverables` 异步前预判 Toast；双挂载 `CultivationCompose` 抢消费 | `deliverables-focus-store.ts` 与 `contextual-actions.tsx` 扩 `deliverables-archive`；`openOnSessionSurface` 增 `onSuccess` 回调，全部 6 处入口改走 `openOnSessionSurface`；`composeIntentStore` 增 `target: 'hq' \| 'sidebar'` 作用域隔离 | 1 |
| **2 环境状态同源与培养异步竞态** | [400](../_archive/fixed_bugs/BUG-400-embedded-workshop-status-pill-leak-and-cultivation-race-gaps.md)（已修 `cc9da514`） + [404](../_archive/fixed_bugs/BUG-404-stale-zero-badges-after-reload-and-mine-revoked-tag.md)（已修 `cc9da514`） | `ComposerStatusPill` 漏内嵌工坊守卫、`HeroMotionOptions` 无公司角色守卫、`workshop-sessions` 无订阅；环境角标未合流 `pageHistory` 历史审批；`CultivationMine` 漏判 `revokedAt`、看板 `records===null` 空白、撤回取消未禁用、Picker 缺 `.catch()`、`visibilitychange` 后台乱读 | 抽共享 `createMergedAttentionObservable`（live+history 去重）接回环境角标；工坊/角色守卫收全并可订阅；`CultivationAdopted`/`Feedback`/`Mine`/`Picker`/`cultivation-data` 补齐加载态、互斥锁定、`.catch()` 与 `visible` 过滤 | 2 |
| **3 运行期边界防崩、终态标签与错误环** | [401](../_archive/fixed_bugs/BUG-401-panel-nan-null-crashes-signoff-error-tag-and-question-id-mismatch.md)（已修 `dfbaed24`） | `TasksTableView` 与 `BudgetPanel` 假设投影字段完备有限；`SignoffToolView` 忽略非决策 `error`/`stopped` 终态；`pendingQuestions` 错失 `data.id !== callId` 问询已答事件；`error-ring` 乱序卸破坏全局句柄、`relay` 抛错前 `shift` 丢队列 | 展示层加 `Array.isArray`/`Number.isFinite` 及动画插值连续 ref；`SignoffToolView` 区分失败/中断终态徽标；`pendingQuestions` 兼容跨键已答清理；`installErrorCapture` 按栈恢复、`createErrorRelay` 先发送再出队（单次重试保队列） | 3 |
| **4 视觉对比度、窄屏溢框、浮窗与 ARIA** | [402](../_archive/fixed_bugs/BUG-402-light-mode-layer2-invisible-highlight-and-390-textarea-overflow.md)（已修 `aa8d8cc3`） + [403](../_archive/fixed_bugs/BUG-403-floating-pane-dead-close-draft-loss-dangling-aria-and-zindex.md)（已修 `aa8d8cc3`） | Light 模式 `--dsw-alias-bg-layer-2` 同 `#fff` 致高亮/轨道隐身；`.wk-cultivation-body-input` 缺 `border-box`；浮窗未认 `panel.id` 留死按钮；Hub 子页卸载丢草稿；`SegmentedControl` 悬空 `aria-controls`；横幅/顶带 `z-index` 压 `Modal`；`GuideHub` 缺 `replaceTab` | 替换为 Light 可区分设计系统令牌并补 `border-box`；对齐 `z-index: 900 < Modal(1000)`；按 `panel.id.startsWith('float')` 隐藏浮窗冗余按钮；`ArchiveHubTab` 首次访问后保活隐藏；补全全部 `tabpanel` `id`；`GuideHub` 加 `{ replaceTab: true }` | 4 |
| **5 Host 命令与底层错误双语闭环** | [405](../_archive/fixed_bugs/BUG-405-host-cultivation-command-and-errors-unlocalized-and-live-en-lag.md)（已修 `1db6d6e7`） | `/cultivation` 漏用 `registerLocalizedCommand` 导致 `en` 命令栏仍显中文；`readContext`/`cultivation-context`/`company-root`/`write-gate`/`runtime-guard` 硬编码中文报错 | `/cultivation` 接入 `registerLocalizedCommand`；按 `language` / `lang` 参数实现 `readContext`、`cultivation-context`、路径与写闸双语错误分流（默认保持 `zh` 向后兼容，`en` 零中文泄漏） | 5 |

**终点**：7 张全部带实跑红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note（收口时同 diff 落盘）；全套门禁（`verify`/`typecheck`/`lint`/`dup`/`test`/`coverage:ratchet`）+ 5 条 keyless 浏览器车道 + Round 3 实证复验全绿 + 独立只读 `research` 子代理盲审 0 阻断并 `push`。

## 2026-11-27 修复交接（Round 2 UX/UI 盲区深扫批次：BUG-392..398）

**用户指令（2026-11-27）**：系统性看 `_backlog/bugs` 最近发现的缺陷，按根因聚类与修复次序使用 goal 静默自主全部修复并归档收口。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 P0 交互安全与 HQ/右栏生命周期** | [392](../_archive/fixed_bugs/BUG-392-signoff-composer-enter-focus-trap-and-answerable-guard-gaps.md)（已修 `1d9368a1`） + [393](../_archive/fixed_bugs/BUG-393-hq-rightbar-no-surface-crash-and-embedded-workshop-lifecycle.md)（已修 `1d9368a1`） | 签字确认卡键盘处理器未对齐上游 5 道护栏（`summary`/拒绝按钮 Enter 劫持、IME/`repeat`/修饰键/同步防重入/`answerable`）；HQ 全局面板与会话右栏切换未过 `selectPanel(null)` + `mounted` 守卫，内嵌培养工坊挂 Hero Chrome 且 `started`/重试失效 | 392：`SignoffComposerCard` 补 `waitingRef`/`activeRef`/IME/修饰键/子控件豁免/`answerable` 禁用；393：抽出 `openOnSessionSurface` 统一收口 4 处右栏入口，`HqCultivationWorkshop` 解耦 `retryNonce`、按 `mainSessionId` 复位、内嵌槽改 `phase:'active', hero:false` 并隐藏顶层动议带，HQ 总览接入 `pageHistory` | 1 |
| **2 P1 跨盘/切会话状态复位与面板寿命** | [394](../_archive/fixed_bugs/BUG-394-cross-session-brand-text-and-startup-abort-state-leaks.md)（已修 `e2337ab8`） + [395](../_archive/fixed_bugs/BUG-395-dag-empty-mount-never-scales-and-deliverables-hidden-filter-trap.md)（已修 `e2337ab8`） | 失败/取消/切换窗口未清旧态（品牌读取失败保留旧部署名、`useWorkspaceText` 切会话滞留旧盘、`loadStartup` 吞并 abort 写坏全局仓、`StrategyPanel` 留错）；空图/空筛退化未绑定重挂载与隐藏激活态回正 | 394：身份读取失败或缺失回落 `FALLBACK_IDENTITY`、`useWorkspaceText` 切 `sessionId` 即刻归 `loading`、`loadStartup` 双检 `signal.aborted`、`StrategyPanel` 随 `sessionId` 清错与重建行；395：`DagPanel` `ResizeObserver` 依 `hasNodes` 重挂并 `useId()` 隔离 marker，`DeliverablesView` 归零筛选回正 `'all'` | 2 |
| **3 P1 键盘与无障碍交互** | [396](../_archive/fixed_bugs/BUG-396-context-picker-arrow-trap-modal-shortcuts-and-stacked-drag.md)（已修 `28e0398d`） | 快捷键与弹窗/输入控件抢键：全局快捷键未挡 `modal`/`terminal`；背景选择器输入区拦截上下键且关闭丢焦点；培养主视图堆叠模式缺垂直拖拽与指针异常清理 | `registerCompanyShortcuts` 增加 `modal`/`terminal` 守卫；`CultivationContextPicker` 区分输入框与选项列表方向键、关闭还焦点给触发按钮；`CultivationView` 堆叠模式支持 `ArrowUp`/`ArrowDown` + `clientY` 拖拽并挂 `pointercancel`/`blur` 清理 | 3 |
| **4 P2 热切语、残留标识、动作贯通与样式** | [397](../_archive/fixed_bugs/BUG-397-live-locale-lag-in-cultivation-errors-and-remaining-raw-labels.md)（已修 `bec52daf`） + [398](../_archive/fixed_bugs/BUG-398-contextual-actions-drop-ref-dead-float-save-and-hero-draft-overwrite.md)（已修 `bec52daf`） | 翻译冻结在组件 state + 二级展示面漏翻；上下文快捷动作仅 toast 未入表单、浮窗悬停与 `saveFloatRect` 脱节、模板覆盖草稿、CSS 缺项/重定义 | 397：培养错误改存结构化码渲染期解析、`DelegationFlowPanel` 翻 role/mode、`CultivationInbox` 翻 `roleLabel`、`tasks.col.owner` 中译、`DeliverablesTab` 世界时与金样对齐、`shortSessionId` 去 `session-`、`instance-guard` 监听切语；398：`composeIntentStore` 与 `deliverablesFocusStore` 贯通、移除 `panel.floatTitle` 虚假位置记忆承诺、Hero/Dock 保留非空草稿、补 `.wk-command-scope-hint` 并去重 `.wk-guide-entry` | 4 |

**终点**：7 张全部带实跑红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note（收口时同 diff 落盘）；全套门禁（`verify`/`typecheck`/`lint`/`dup`/`test`/`coverage:ratchet`）+ 5 条 keyless 浏览器车道 + Round 2 深扫脚本复验全绿 + 独立只读 `research` 子代理盲审 0 阻断并 `push`。

## 2026-11-27 修复交接（UX/UI 深度走查批次：BUG-384..391）

**用户指令（2026-11-27）**：系统性聚类修复 `_backlog/bugs` 下全部 8 张 UX/UI 走查缺陷（`BUG-384..391`），按根因与依赖序静默自主推进至全绿收口。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 HQ 工坊状态与语言接线** | [384](../_archive/fixed_bugs/BUG-384-hq-cultivation-workshop-infinite-session-create-loop.md)（已修 `4711f9d3`） + [385](../_archive/fixed_bugs/BUG-385-hq-cultivation-board-ignores-locale-stays-chinese-in-en.md)（已修 `4711f9d3`） | `CompanyHqPage` 把按 `updatedAt` 倒序的 `sessionList[0]` 当 `mainSessionId` 喂给工坊，新建培养会话反推改写主会话触发死循环；`HqCultivationWorkshop` 漏接培养板语言同步 | 384：排除已知培养会话并锚定 `pinnedSessionId`，新建培养会话先登记再打开；385：`<CultivationBoard>` 增加 `language` prop 并在 HQ/Tab/View 统一透传同步 | 1 |
| **2 窄屏响应式与不换行护栏** | [386](../_archive/fixed_bugs/BUG-386-inline-controls-and-presence-aside-wrap-vertical-crushed.md)（已修 `abec0ad5`） + [387](../_archive/fixed_bugs/BUG-387-mobile-390-hq-cultivation-overflow-and-rightbar-occlusion.md)（已修 `abec0ad5`） | 内嵌 slot 包装类与旁路按钮缺 `white-space: nowrap; flex-shrink: 0`，在场列头与行尾不对齐；HQ 培养双栏网格缺 `@media (max-width: 820px)` 折叠，`<768px` 右栏全屏缺显式收起入口 | 386：CSS 护栏固定不换行与 `min-width: 0`，`PresenceTab` 补齐 `.wk-row-aside-cell`；387：HQ 加窄屏单列断点与 `min(100%, 300px)`，Hub 在 `fullscreen` 下提供「收起侧栏」并禁用窄屏双分屏 | 2 |
| **3 跨源审批去重与边界空态** | [388](../_archive/fixed_bugs/BUG-388-attention-live-approval-duplicate-and-boundary-blank-void.md)（已修 `0a04d1e2`） | 上游 `approval/request` 只带 `callId` 无 `id`，丢弃 `callId` 导致 live↔history 无法消重；零待办且有边界时小节标题下返回 `null` 留白 | 透传 `callId` 并在 `mergeAttention` 按 `callId` / 内容配额 1:1 消重；`AttentionTab` 在 `hasBoundary` 时渲染带边界限定的诚实空态 | 3 |
| **4 契约与表达层收口** | [389](../_archive/fixed_bugs/BUG-389-signoff-composer-card-ignores-display-reason-and-duplicates-toolview.md)（已修 `fd4efc02`） / [390](../_archive/fixed_bugs/BUG-390-unlocalized-raw-identifiers-and-clock-locale-leaks.md)（已修 `11764dd1`） / [391](../_archive/fixed_bugs/BUG-391-literal-markdown-asterisks-and-dead-hq-float-button.md)（已修 `cc3878ed`） | 决策卡漏接 `displayReason` 且全展开重复；4 处暴露内部标识与宿主时钟 locale；3 处字典字面量含 `**`；HQ 传 `noopFloat` 留死浮出按钮 | 389：注入 `resolveReason` 并默认折叠补充上下文；390：补 `section`、映射 `lead`/工具名/HQ 类型标签、剥离 `session-`、统一 24h/locale 时钟；391：去 `**`、隐藏无 `floatTab` 时的浮出按钮并刷 UI 金样 | 4 |

**终点**：8 张全部带红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note；全套门禁 + 真浏览器 `client-load`/`ui-scene`/`phase2-audit` 复验全绿 + 独立只读 `research` 子代理盲审 0 阻断并 `push`。

## 2026-11-24 修复交接（第八轮构造场景批次：BUG-377..383）

**用户指令（2026-11-24）**：修最新一批缺陷；先按根因聚类立批次计划，再建 goal 按 REPO 流程推进。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 降级而非毁掉/崩溃** | [377](../_archive/fixed_bugs/BUG-377-gov-export-drops-ledger-snapshot-on-missing.md)（已修 `db1fbb11`） + [378](../_archive/fixed_bugs/BUG-378-record-stamp-rollover-deletes-corrupt-archive.md)（已修 `db1fbb11`） + [379](../_archive/fixed_bugs/BUG-379-load-records-throws-on-unreadable-file.md)（已修 `db1fbb11`） | 整目录替换把「源缺失」当「目标应为空」；坏日期被 Date 进位成合法时间；单文件读失败穿透整盘 | 377：`missing` 与 `corrupt` 同处理（沿用旧快照 + warning，无旧快照才静默）；378：`recordStampOf` 加日期往返校验，坏 timestamp 返回 null（purge/archive 跳过）；379：`loadRecords` 包 try、读失败计 `broken`（或 `unreadable`）不抛；三卡各自红→绿 + 真入口用例 | 1 |
| **2 结构敏感一致** | [380](../_archive/fixed_bugs/BUG-380-required-sections-heading-level-mismatch.md)（已修 `6dd7676c`） + [381](../_archive/fixed_bugs/BUG-381-tools-meta-parsers-fence-blind.md)（已修 `6dd7676c`） + [382](../_archive/fixed_bugs/BUG-382-retired-word-scan-fence-blind.md)（已修 `6dd7676c`） | 声明支持 1–6 级标题但 `sectionRange` 只认 `##`；tools 两份 meta 解析不看围栏；退役词/区间扫描是裸全文 | 380：`sectionRange` 加 level 参数（`#{1,6}`），`sectionStructuralText` 透传，`hasStructuralSection` 用层级；381：tools 的 `converge.metaField`/`deliverables.parseMeta` 用 `scanDocumentDetailed` 结构行（复用 `markdown-shape-core.js`）；382：退役词/区间改用结构行（围栏+行内代码豁免，正文仍禁）；三卡表驱动用例 | 2 |
| **3 账本结论反转** | [383](../_archive/fixed_bugs/BUG-383-presented-false-overridden-by-slug-after-archive.md)（已修 `b5a3ea4b`） | `setPresentedAudit(false)` 只写 path，不撤 `slugs[slug]`；归档后 slug 旧 true 胜出 | false 时写 `slugs[slug]=false`（显式否决），`presentedOf` 的 slug 分支返回 false；`presentedFromLegacyCatalog` 同步；补「true → false → 归档」序列用例 + 既有 true 延续回归 | 3 |

**横向原则**：单源缺失/单文件失败只能降级为「保留旧值 + 可读信号」，不许静默毁数据或整盘抛；结构判据（标题层级/围栏/行内代码）只有一套；账本 false 是一等结论，必须能随路径迁移延续。
**终点**：7 张全部带红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note；378/381/383 的删除/解析/账本判据过独立只读盲审；`verify`/`test`/`typecheck`/`lint`/`dup`/`coverage-ratchet` 与 client 真加载冒烟全绿并 `push`。批次外新卡不动。

## 2026-11-24 修复交接（第七轮构造场景批次：BUG-370..376）

**用户指令（2026-11-24）**：修最新一批缺陷；先按根因聚类立批次计划，再建 goal 按 REPO 流程推进。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 元数据字段解析单一来源** | [370](../_archive/fixed_bugs/BUG-370-numbering-parser-differs-from-yaml-scalar.md)（已修 `d700c76a`） + [374](../_archive/fixed_bugs/BUG-374-req-declared-layers-splitter-diverges.md)（已修 `d700c76a`） + [375](../_archive/fixed_bugs/BUG-375-meta-field-parsers-fence-blind.md)（已修 `d700c76a`） | `meta.md` 同一族字段各写一套解析：numbering 裸正则、layers 裸拆分、productType/deliveryMode 围栏不感知；标量口径与结构口径都分叉 | 抽 `metaField(text, name)`（`metaFieldLines` 结构行 + `yamlScalarOrProblem` + 占位符）与 `metaListField`（复用 `parseList`），`numberingMarker`/`parseProductType`/`parseDeliveryMode`/`hasDeclaredDeliveryMode`/`parseDeclaredLayers` 全部改用它；表驱动用例覆盖引号/注释/冒号前空格/围栏/`[…]` | 1 |
| **2 元数据形状校验单一判据** | [371](../_archive/fixed_bugs/BUG-371-meta-shape-validators-three-way-split.md)（已修 `7d81872c`） | 面板 `metaProblemsOf` 与仓库审计 `validateMeta` 各自演化，缺 slug/日期前缀/空 result 三处裁决相反 | 以 `metaProblemsOf` 为唯一判据（tools 侧 parity 引用），统一「空值与缺行」语义：`result` 空=合法、`kickoff`/`type` 空=缺行、`slug` 允许回退但日期前缀判红；三输入 parity 用例 | 2 |
| **3 在场身份 live/replay 一致** | [372](../_archive/fixed_bugs/BUG-372-diff-activity-shows-raw-lead-owner.md)（已修 `7e35a053`） + [376](../_archive/fixed_bugs/BUG-376-replay-lead-row-loses-current-tasks.md)（已修 `7e35a053`） | 同一 `lead` 特殊值两条消费路径：`diffActivity` 硬编码 `teammate`；回放 lead 行手拼 `inactive/currentTasks:null`，与 live 投影不一致 | 抽共享 `ownerDisplayName` 与「任务 → owner 的 currentTasks」helper；`diffActivity`/`tasksFromTeamView`/`presenceFromEvents` 同用；lead 行状态与 live 同口径并补 live↔replay 对比用例 | 3 |
| **4 交付小节结构敏感** | [373](../_archive/fixed_bugs/BUG-373-delivery-check-required-sections-substring-only.md)（已修 `df7bfda8`） | `/delivery check` 用裸 `includes` 判必填小节，围栏/注释里的样例也算 | `requiredSections` 改为结构行匹配（标题用 `scanDocument`/`sectionStructuralText`，表格行用 `splitTableRow` + 结构扫描）；围栏/注释两份绕过文档用例 + 正常文档回归 | 4 |

**横向原则**：同一份文件/字段的解析、形状、结构判定各只有一份实现；提醒/闸门等消费面只选「怎么显示」，不另写判据；未知/坏形状保持 fail-closed 且有信号。
**终点**：7 张全部带红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note；370/371/376 的跨模块解析/校验/回放判据过独立只读盲审；`verify`/`test`/`typecheck`/`lint`/`dup`/`coverage-ratchet` 与 client 真加载冒烟全绿并 `push`。批次外新卡不动。

**2026-11-24 第六轮探查的排除项**（看过但不入卡，避免下一轮重复排查）：`BoardPanel`/`DagPanel` 的 `未分配` 已在 `BUG-358` 修复（本轮复核为绿）；成品目录 `CATALOG_READ_LIMIT` 与生成器行数的关系在 ~153 条处触发，但已有「超出读取上限」专档文案，属设计边界；`enumerateStartupOptions` 跳过 symlink 内容目录（包内内容，非模型可写）；`rotating-log` 轮转按「写入前」判大小，最多超一行。

**2026-11-23 E2E 第六轮（目标 8–10，只立卡不修）**：316–324 由并行修复进程收掉后，本轮从「319 的问询历史身份」「320 的当前/历史 cap 分流」「316 的注册元数据」「en 列表分隔符」四个接缝切，立 325–332 八张，均 `status: 调查中`。根因：同一实体两套身份（325）、边界状态只接一条消费路径（327/328）、数据类别扩了文案/字段没跟（330/331）、保守窗口覆盖明确完整信号（332）。不碰修复进程代码，也不在同一 diff 修产品。

**2026-11-22 E2E 第五轮（目标 8–10，只立卡不修）**：307–315 由并行修复进程收掉后，本轮转攻「host 文案」「注意力读取上限」「预览窗口」三组，立 316–324 九张，均 `status: 调查中`。根因：host 命令面无 locale（316）、注意力读取上限/候选集无边界状态（317–320、323）、预览窗口被当格式判据（321/322）、宽松字段归一化（324）。不碰修复进程代码，也不在同一 diff 修产品。

**2026-11-22 E2E 第四轮（目标 8–10，只立卡不修）**：并行进程收掉 301–306 后，本轮补主视图/对话面板/表单形状/解析边界/折叠计数五组，立 307–315 九张，均 `status: 调查中`。三组根因：声明约束没有唯一消费点（307/315）、表达层/投影箱重复（308/309/312）、宽松解析吞坏形状（310/311/313/314）。不碰修复进程代码，也不在同一 diff 修产品。

**2026-11-22 E2E 第三轮（只立卡不修）**：293–300 已由并行修复进程处理；本轮继续在隔离实例上找 6 个，立 301–306（301–305 为缺口，306 为死上限），均 `status: 调查中`。四组根因：策略输入重置语义（301）、表达层 helper 未本地化（302）、读/解析/分页的静默缺口（303/304/305）、声明上限未接（306）。不碰修复进程的代码，也不在同一 diff 修产品。

**2026-11-22 E2E 第二轮（只立卡不修）**：用户在 293–296 修复流水线之外要求「继续找 3–5 个」；本轮在隔离实例上补了策略读坏、读上限、长台账/长记录/大索引、同摘要双审批、时间口径五组场景，立 297–300 四张，均 `status: 调查中`。293–296 已由并行修复进程处理并归档；本批不碰那四张，也不在同一 diff 修产品代码。

**本轮已修并迁出**：BUG-294（培养页四态矩阵第四格：有记录但零待办说「没有需要你处理的记录」；真页面复核）、BUG-295（`attentionSummary` 把外部长文本折叠到 160 字，活体与历史同源、去重键一致；全文降为 `detail`）。

**更早本轮已修**：BUG-296（真页面车道先过构建指纹，stale → EXIT=2；`node checks/lanes/ui-scene.entry.mjs --isolated` 重建后 ALL PASS）、BUG-293（命令作用域提示接回真实 `sessions.list`；spec 4/4 + 真页面两态 + `consoleProblems` 空）。

**本轮批次（2026-11-21 E2E 设计轮，只立卡不修）**：组 A「真页面判据的字节新鲜度」= 293 + 296（共同根因：源码改了、产物没重建，真页面判据对着旧 `lib/client.js` 报绿；293 是 296 藏住的那个回归）；组 B「摘要/空态把人话与内部字段混同」= 294 + 295（共同根因：读模型把「全量/详情」字段直接当「待办/摘要」渲染，空态与摘要各自说了假话）。用户的指令 = 「发现问题直接报 bug，别急着修」——四张 `status: 调查中`，本轮不改产品代码；E2E 设计/证据见 [E2E 设计卡](../_archive/settled_issues/2026-11-21-company-e2e-test-design.md)。

**已结**：BUG-288（原主张被反证——`ask` 策略下的真实挂起审批，后开的页面**能看到**，历史重建本来就生效；lane 长期红是环境 `never`。残留的跨会话缺口已另立 BUG-292）。

**本轮批次**：下方「## 2026-11-24 修复交接（第六轮构造场景批次：BUG-360..369）

**用户指令（2026-11-24）**：修 `_backlog/bugs` 最新发现的问题；先按根因聚类立批次计划，再建 goal 按 REPO 流程推进。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 全局安装幂等** | [363](../_archive/fixed_bugs/BUG-363-error-capture-install-not-idempotent.md)（已修 `105010d2`） | 全局 monkey-patch 每次安装都叠加包装、卸载不收敛 | 在 target 上记原始 `console.error` + 安装计数；重复安装只换环引用，计数归零才恢复原始函数；happy-dom 复现用例红→绿 | 1 |
| **2 有界流与作用域** | [365](../_archive/fixed_bugs/BUG-365-company-data-unbounded-event-accumulation.md)（已修 `64fc1a5f`） + [366](../_archive/fixed_bugs/BUG-366-context-candidates-fail-open-on-unknown-cwd.md)（已修 `19b95966`） | 无限流原样累积进 state；作用域过滤把「未知」当「匹配」（fail-open） | `useCompanyData` 在写入点按窗口裁剪并保留 `capped/total`；`projectContextSessions` 与 `historyCandidates` 同口径 fail-closed（cwd 未知不产候选、行 cwd 缺失排除、canonical 比较）；两侧各补窗口/未知 cwd 用例 | 2 |
| **3 工具/命令语言面** | [367](../_archive/fixed_bugs/BUG-367-signoff-tool-result-and-reason-always-chinese.md)（已修 `fe4ffe2e`） | 工具面与 `/company-diagnostics` 没有语言注入面（BUG-338 只收了五个斜杠命令） | `signoffDecisionNote`/`signoffReason` 出 `{zh,en}` 或 `text(zh,en)`；`registerSignoffTool` 按公司语言取值并订阅切换；诊断命令改走 `registerLocalizedCommand`；en 用例断言零中文 | 3 |
| **4 坏形状/缺失值单一判据** | [362](../_archive/fixed_bugs/BUG-362-ledger-slugs-accept-malformed-rows.md)（已修 `c62865ac`） + [368](../_archive/fixed_bugs/BUG-368-yaml-scalar-unbalanced-quote-kept-and-trailing-dropped.md)（已修 `5d877e75`） + [369](../_archive/fixed_bugs/BUG-369-workspace-doors-unset-preset-chinese-placeholder.md)（已修 `bbf4dc79`） | 同一数据两种解析器；宽容解析把语法错误折成好值；缺失值编码成展示串 | slug 集合复用 `parseMotionLedger` 的行有效性（列数/空行）；`yamlScalar` 增结构化 `problem` 版本、未闭合/带尾巴按坏形状处理，`parseCompanyIdentity` 拒绝坏标量；`DoorRow.preset` 改 `string | null`、工具 schema 允许 null；TS/JS 双份同步 | 4 |
| **5 时间双边窗口** | [364](../_archive/fixed_bugs/BUG-364-instance-guard-future-heartbeat-never-expires.md)（已修 `1d7e92e0`） | 新鲜度只防旧不防未来（负年龄恒新鲜） | `shouldWarn` 加下界（`ts <= now + SKEW`），`writeBeat` 顺手裁掉过期/超前邻居；未来心跳/真新鲜/过期三态用例 | 5 |
| **6 文本与格式归一** | [361](../_archive/fixed_bugs/BUG-361-first-text-keeps-crlf-carriage-return.md)（已修 `c585eb9a`） + [360](../_archive/fixed_bugs/BUG-360-format-tokens-1000k-instead-of-1m.md)（已修 `c585eb9a`） | 取首行未做换行归一；格式化档位用原始值判、输出用舍入值 | `firstText` 先归一 `
?`→`
` 再切行并 trim；`formatTokens` 对舍入结果再判档（999 950+ 进 M）；共享 helper 用例覆盖边界 | 6 |

**横向原则**：① 未知 / 坏形状不折成「匹配」或「好值」（fail-closed + 结构化 problem）；② 缺失值用 `null`，不拿展示串当数据；③ 全局安装必须可逆、幂等；④ 可见/模型可见文案一律经语言注入面。
**终点**：10 张全部带红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note（362/366/368/369 的跨模块判据过独立只读盲审）；`verify`/`test`/`typecheck`/`lint`/`dup`/`coverage-ratchet` 与 client 真加载冒烟全绿并 `push`。批次外新卡不动。

## 2026-11-24 修复交接（新发现批次：BUG-351..359）

**用户指令（2026-11-24）**：修 `_backlog/bugs` 最新发现的问题；先按根因聚类立批次计划，再建 goal 按 REPO 流程推进。

| 顺位 | 组 / 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 P1 v3 双根** | [353](../_archive/fixed_bugs/BUG-353-converge-and-journal-audit-broken-on-v3-dot-dsh-company.md)（已修 `7010fa85`） | `converge.mjs` / `journal-audit.mjs` 绕过 `resolveRunRoots` 仍拼扁平根 | 复用 `workspaceRoot`/`companyRoot` 双根；`DELIVERABLES_WS_REL` 传外层根、文件操作走 companyRoot；临时 v3 盘 e2e（计划/索引/审计） | 1 |
| **2 P1 采用回路** | [351](../_archive/fixed_bugs/BUG-351-method-skill-text-unescaped-yaml-description.md)（已修 `b781937f`） | 自拼 YAML frontmatter 未编码任意用户输入；adopt 不校验产物 | `methodSkillText` 用 JSON/YAML 双引号标量编码 `description`；写入前用共享 frontmatter 解析器自检，失败则拒绝 adopted；host spec 红→绿 | 2 |
| **3 表达层** | [354](../_archive/fixed_bugs/BUG-354-presence-activity-unassigned-owner-leaks-chinese-in-en.md)（已修 `39e5acab`） + [358](../_archive/fixed_bugs/BUG-358-board-unassigned-label-chinese-in-en-and-missing-role-label.md)（已修 `9c27cb8c`） | `lib` 把「未分配」折进 token/label；`BoardTab` 漏接 `roleLabel` | token 改无 owner 专用键 / `ownerLabel: null` 由 client 渲染；`BoardTab` 补 `roleLabel`；`UNASSIGNED_LABEL` 退役；en 满态零 CJK | 3 |
| **4 台账/成品身份** | [356](../_archive/fixed_bugs/BUG-356-motion-ledger-escaped-pipe-row-dropped.md)（已修 `ed54ef17`） + [357](../_archive/fixed_bugs/BUG-357-presented-slug-carryover-broken-by-custom-meta-slug.md)（已修 `07f90eb3`） | 表格方言两套解析；成品身份写入用目录名 slug、读取用 `deliverableSlug` | 4 处裸 `split('|')` 统一到 `splitTableRow`；presented 写入读 `meta.md` 取 `deliverableSlug` + 旧账本回退；归档后仍 `presented: true` | 4 |
| **5 注意力身份** | [359](../_archive/fixed_bugs/BUG-359-attention-same-millisecond-stream-items-collapse.md)（已修 `0ab2f43d`） | 无 id 条目用毫秒时间当身份；`mergeAttention` 流内误去重 | `AttentionEventLike.seq` → `eventKey`；`attentionItemKey` 优先 eventKey；merge 只跨源去重；AttentionTab key 同步 | 5 |
| **6 客户端异步** | [355](../_archive/fixed_bugs/BUG-355-cultivation-data-stale-feedback-abort-problem-and-load-race.md)（已修 `ebe92e7c`） | 切换会话缺态复位；中止后写 problem；并发 `load()` 无代次 | `setFeedback(null)`；中止判定先于 state 写入；单调 `loadSeq` 丢弃过期结果；happy-dom 三场景 | 6 |
| **7 诊断 schema** | [352](../_archive/fixed_bugs/BUG-352-session-diagnose-reads-flat-team-member-shape.md)（已修 `8b5a92c8`） | 诊断器读想象扁平形状，夹具同款（BUG-030 同族） | 解包 `data.member.{phase,name,id,error}`，扁平仅退化兼容；夹具换真实 v2；`tests/session` 红→绿 | 7 |

**终点**：9 张全部带红/绿证据迁入 `fixed_bugs/`；1 篇批次伞形 Note（含 356/357/359 独立只读盲审）；`verify` / `test` / `typecheck` / `lint` / `dup` / `coverage-ratchet` 与 client 真加载冒烟全绿并 `push`。批次外新卡（若并发出现）不动。

## 2026-11-23 修复交接（质量防线与探查批次：BUG-333..350）」

## 2026-11-23 修复交接（质量防线与探查批次：BUG-333..350）

**用户指令（2026-11-23）**：批准批次计划并启动 `/goal` 推进（「按已批准的 BUG-333..350 批次计划（顺位 1→6：342 → 341 → 345/346/344/343/349 → 348/350/335 → 333+334+336+337/338 → 347/339 → 340）逐单元执行……并落 1 篇批次伞形 Note」）。

| 组 / 顺位 | 卡 | 共同根因 / 依赖 | 修法与留痕 | 序 |
|---|---|---|---|---|
| **1 P1 安全与冷启动** | [342](../_archive/fixed_bugs/BUG-342-handbook-override-follows-symlinks-and-crashes-on-dir.md)（已修 `4ee3c49c`），[341](../_archive/fixed_bugs/BUG-341-cold-boot-company-identity-skipped-and-quoted-empty-product-name.md)（已修 `1b48e829`） | `342` 读可写 override 绕过 `readCompanyFile`；`341` 冷启动漏订 `sessions.list` 且未复用 `yamlScalar` | `342` 改走 `readCompanyFile` + warn 降级；`341` 订阅 `sessions.list` + `yamlScalar` 解引号（记入批次伞形 Note） | 1 |
| **2 Host 独立修复** | [345](../_archive/fixed_bugs/BUG-345-lease-reentrant-release-leaks-heartbeat-interval.md)（已修 `40a751cc`），[346](../_archive/fixed_bugs/BUG-346-presented-ledger-concurrent-write-lost-update.md)（已修 `bbb13b8d`），[344](../_archive/fixed_bugs/BUG-344-subagent-retry-reports-zero-attempts-when-second-start-aborts.md)（已修 `4a6f464e`），[343](../_archive/fixed_bugs/BUG-343-req-command-delivery-mode-bypasses-safe-content-id.md)（已修 `2c760f7a`），[349](../_archive/fixed_bugs/BUG-349-cultivation-revoke-overwrites-already-revoked-records.md)（已修 `011e15bf`） | 各自独立；`343`/`349` 先于 `338` 收口同文件校验/过滤口径 | 抽共享 `releaseLease` / 串行写队列+UUID tmp / `childIds.length` / `isSafeContentId` / `isActiveAdoptedRecord`（各自 `commit <sha>`） | 2 |
| **3 Client 生命周期与边界** | [348](../_archive/fixed_bugs/BUG-348-cultivation-chat-panel-creates-orphan-session-after-unmount.md)（已修 `b28716fc`），[350](../_archive/fixed_bugs/BUG-350-cultivation-compose-stale-target-role-across-session-switch.md)（已修 `b46caa24`），[335](../_archive/fixed_bugs/BUG-335-cultivation-invalid-decided-at-nan.md)（已修 `51e38f8b`） | 各自独立；`335` 紧邻 `334` 同改培养看板与 `timeParts` | 异步恢复 `cancelled` 守卫 / 会话+视角 `key` / `Number.isFinite` 回退（各自 `commit <sha>`） | 3 |
| **4 表达层双语闭环** | [333](../_archive/fixed_bugs/BUG-333-team-tool-card-deps-chinese-in-en.md)（已修 `a02b996a`） + [334](../_archive/fixed_bugs/BUG-334-cultivation-record-problems-i18n-and-unrendered-context.md)（已修 `dd019422`） + [336](../_archive/fixed_bugs/BUG-336-presence-message-activity-chinese-in-en.md)（已修 `d3386c23`） + [337](../_archive/fixed_bugs/BUG-337-delegation-flow-missing-tag-not-localized.md)（已修 `e88459fa`），[338](../_archive/fixed_bugs/BUG-338-host-commands-and-cultivation-source-bilingual-gaps.md)（已修 `fc963758`） | `client`/`lib`/`host` 字典与结构化 token 缺口（须先清存量再收紧顺位 6 R2） | 补齐 token/字典与 `contextProblem` 渲染；其余 host 命令接 `CompanyLanguageState` + `blockedCompanyTextPair`（记入批次伞形 Note） | 4 |
| **5 读模型契约与 TS/JS 单源** | [347](../_archive/fixed_bugs/BUG-347-tools-deliverables-catalog-empty-slug-dropped-by-client.md)（已修 `2eeee377`），[339](../_archive/fixed_bugs/BUG-339-parsers-edge-malformed-inputs-silent-fold.md)（已修 `f3c4f821`） | `tools` 未对齐 `BUG-232` 空 `slug:` 判据；四大解析器边缘坏形状静默吞错 | 对齐 `deliverableSlug` + 收紧 4 处边界校验并扩入 `parsers-fuzz`（记入批次伞形 Note） | 5 |
| **6 静态防线加固** | [340](../_archive/fixed_bugs/BUG-340-static-audit-r1-r2-bypass-gaps.md)（已修 `7c795245`） | `company-static-audit` R1/R2 6 条可绕过缝隙 | 修左枝/解构/全字段/新边界类型 + 收窄 `cultivation-actions.ts` + 纳管 `src/host/**`（记入批次伞形 Note + 独立只读盲审） | 6 |

**终点**：18 张卡全部带红/绿真证据迁入 `fixed_bugs/`，1 篇批次伞形 Note（含 P5 盲审），`verify` / `test` / `typecheck` / `lint` / `dup` / `coverage:ratchet` 与 client 双语/挂载冒烟全绿并 `push`。

## 2026-11-23 修复交接（E2E 第六轮：BUG-325..332）

**用户指令（2026-11-23）**：「我们有新发现的bug……第一是修的次序。二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看……先出一个计划 回头要靠 setup goal 来修。」——本句即本轮授权（材料性：八张都改 client 读面/呈现面/公开文案，326 触及 host 元数据；留痕 = 批次 Note [2026-11-23-e2e-round6-one-boundary-object](../../notes/implemented/bug-fix/2026-11-23-e2e-round6-one-boundary-object.md)）。

**起点事实（已核）**：327 = 面板只读 `history.approvalsCapped`，当前会话 `pendingAsks(...).capped` 被丢；328 = 空态压制只认三个边界，漏 `candidates.capped`/`window`/`workspaceUnknown`；330 = question 已并入 waiting，字段仍叫 `approvalsCapped`、四条文案仍只写「审批」；325 = 问询活体 id 是 `question:<ms>:<seq>`（312）、历史是 `callId`（319），`mergeAttention` 按 id 去重 → 同一条两行；332 = `records.length >= 800` 当截断，恰好一页误报；331 = 多问题只读 `questions[0]`；326 = 命令 description/hint、`writeBlocked` 文案、`UnsafeCultivationPathError`/`CompanyWriteBlockedError` 的 message 仍中文；329 = en 面板四处列表用中文顿号「、」。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 序 |
|---|---|---|---|---|
| **S 一条管线一个边界对象** | [327](../_archive/fixed_bugs/BUG-327-attention-current-approval-cap-still-silent.md) + [328](../_archive/fixed_bugs/BUG-328-attention-empty-state-ignores-boundaries.md) + [330](../_archive/fixed_bugs/BUG-330-attention-question-copy-and-cap-still-approval-only.md) | 边界值分成三个变量、各自被部分消费 | `AttentionBoundaries` 单一对象（events/candidates/asksCapped/window/failed/workspace），一处算、一处渲染、一处决定空态；字段与文案统一到「等你处理/asks」 | 1 |
| **I 身份跨源一致** | [325](../_archive/fixed_bugs/BUG-325-attention-question-live-history-id-mismatch.md) | 两套 id 各自正确、拼起来错 | `mergeAttention` 增**跨源**去重（live↔history 问询按内容），源内仍按 id（保 312） | 2 |
| **B 启发式可证伪** | [332](../_archive/fixed_bugs/BUG-332-attention-exact-800-window-false-positive.md) | 用「拿满一页」猜「还有更早」 | `hasMore` 优先；退化时多取一条（limit+1），绝不用 `>= limit` | 3 |
| **功能缺口** | [331](../_archive/fixed_bugs/BUG-331-attention-multi-question-request-only-first.md) | 多问题请求只取第一个 | 一条条目 + 「共 N 个问题」，`detail` 放全部问题；活体与历史同源 | 4 |
| **E 表达层（元数据/标点）** | [326](../_archive/fixed_bugs/BUG-326-cultivation-command-description-inner-errors-chinese.md)，[329](../_archive/fixed_bugs/BUG-329-cultivation-en-list-delimiters-chinese.md) | i18n 只做了句子，没做元数据与分隔符 | 命令 description/hint、两类错误 message 走 `t`；四处列表分隔符按 locale | 5 → 6 |

**次序 = 327+328+330 → 325 → 332 → 331 → 326 → 329**：前四张同文件同状态，一次收；326/329 是独立的表达层收口。

**证据口径**：每卡红→绿同一条可执行命令；先落代码提交拿 sha → 翻 `修复已落地` / 写 `## 修复证据` / 归档。**验收标准升级**：注意力卡必须跑**边界组合矩阵**（6 个边界 × 空/有项），断言提示行出现且空态被压住；字段名必须与内容一致（并入 question 后不许再叫 `approvals*`）；启发式不许猜「还有更多」。真页面证据过构建指纹；`coverage:ratchet` 只升不降（双语别复制分支）；**只 `git add <paths>`**；`push` 前先 `source tools/dev/env.sh`。

**终点** = 8 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡四行证据与 `审查：` 齐；五连 + `coverage:ratchet` 绿；`client-load`/`ui-scene --isolated` 真绿（带指纹）；一篇批次 Note 记 S/I/B/E 与元层（上轮把「报出边界」当目标，真正目标是「所有边界进同一个状态、名字与内容一致」）。

**收口（2026-11-23）**：8 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，每卡 `审查：` + 四行证据齐。
证据提交 = `fa7a7a8c`（327+328+330）/ `0b3b6428`（325+331+332）/ `6964b619`（326）/ `2e65049c`（329）。
判据落地：**边界组合矩阵**（六档 × 空/有项）、**跨源身份去重**（live↔history 内容、源内 id）、
**窗口只看 `hasMore`**、**分隔符与命令元数据 i18n**。
收尾：`test` 2604 · `verify` ALL PASS · `coverage-ratchet` PASS（211 文件）。

## 2026-11-22 修复交接（E2E 第五轮：BUG-316..324）

**用户指令（2026-11-22）**：「我们有新发现的bug……第一是修的次序。二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看……先出一个计划 回头要靠 setup goal 来修。」——本句即本轮授权（材料性：九张都改 client 读面/呈现面/公开文案，316 触及 host 结果面；留痕 = 批次 Note [2026-11-23-e2e-round5-boundary-pipeline-asks](../../notes/archived/bug-fix/2026-11-23-e2e-round5-boundary-pipeline-asks.md)）。

**起点事实（已核）**：317 = `AttentionTab` 只留最近 `MAX_EVENTS=1000` 条当前会话事件，旧 `approval/asked` 被截、空态仍说「没有等你的事」；318 = 候选 `slice(0, HISTORY_SCAN_CAP=20)` 无边界提示；320 = `STREAM_ITEM_CAP=5` 把第 6 条挂起审批静默截掉；319 = `pendingApprovals` 只重建审批，question 只靠活体登记，刷新即丢；323 = `currentCwd === undefined` 时 filter 把「未知」当匹配，跨工作区会话全部被扫；321 = `readRecordHead` 只读 60 行，合法长 frontmatter 记录被判坏；322 = journal `readHead` 240 字窗口吞掉标题；324 = catalog 的 `root`/`ledgered`/`presented` 形状坏被静默归一；316 = `/cultivation` 回执/错误串全中文。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 序 |
|---|---|---|---|---|
| **O 过滤器 fail-closed** | [323](../_archive/fixed_bugs/BUG-323-attention-history-cross-workspace-leak.md) | 未知输入被当成「都匹配」（唯一「多」方向） | cwd 未解析 ⇒ **不扫**（候选 0）+ 面板「工作区未就绪，暂不跨会话」 | 1 |
| **D‴ 边界沿管线传递** | [317](../_archive/fixed_bugs/BUG-317-attention-current-session-1000-cap-silent.md) + [318](../_archive/fixed_bugs/BUG-318-attention-history-candidate-cap-silent.md) + [320](../_archive/fixed_bugs/BUG-320-attention-approval-cap-five-silent.md)，[321](../_archive/fixed_bugs/BUG-321-cultivation-record-head-60-lines-false-broken.md) + [322](../_archive/fixed_bugs/BUG-322-cultivation-journal-head-240-title-fallback.md)，[324](../_archive/fixed_bugs/BUG-324-deliverables-catalog-field-shape-silent.md) | 边界在每一层被重新丢掉 | 注意力管线带 `{ eventsTruncated, candidates, approvalsCapped }` 一路到面板；读面窗口不得当格式判据；catalog 字段形状进 `skipped`/`fieldProblems` | 2 → 5 |
| **F‴ 重建面覆盖全部类型** | [319](../_archive/fixed_bugs/BUG-319-attention-questions-not-rebuilt-after-reload.md) | 只重建审批，问询只靠活体 | `pendingApprovals` → `pendingAsks`（asked/answered 配对，两种类型共用） | 3 |
| **H″ 宿主文案可翻译** | [316](../_archive/fixed_bugs/BUG-316-cultivation-host-command-texts-not-localized.md) | host 回执是中文串 | host 返回结构化结果或 client 对已知 kind 做 typed 映射 + 原文兜底（不伪造翻译） | 6 |

**次序 = 323 → 317+318+320 → 319 → 321+322 → 324 → 316**：323 是唯一越界方向先止血；三个注意力上限同管线一次改完；319 紧接同文件；321/322 同文件；324 单文件；316 跨面最贵。

**证据口径**：每卡红→绿同一条可执行命令；先落代码提交拿 sha → 翻 `修复已落地` / 写 `## 修复证据` / 归档。**修类不修卡**：每卡多跑同类组合（317/318/320 的边界 / 边界+1；321 的 59/60/61 行；322 的 239/240/241 字）。真页面证据过构建指纹。`coverage:ratchet` 只升不降。**只 `git add <paths>`**。`push` 前先 `source tools/dev/env.sh`。

**终点** = 9 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡四行证据与 `审查：` 齐；五连 + `coverage:ratchet` 绿；`client-load`/`ui-scene --isolated` 真绿（带指纹）；一篇批次 Note 记 D‴/F‴/O/H″ 与元层（边界一旦在某一层被丢掉，下游就只能靠猜），并落地三条判据：边界汇总类型、fail-closed 过滤器、问询重建。

**收口（2026-11-23）**：9 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，每卡 `审查：` + 四行证据齐。
证据提交 = `1d563e89`（323）/ `ceb575dd`（317+318+320）/ `86408cc2`（319）/ `bdda0759`（321+322）/ `0802185b`（324）/ `4f1ad457`（316）。
判据落地：**边界汇总**（事件窗 / 候选 capped / 审批流 capped 一路到面板 + 压住空态）、
**fail-closed 过滤器**（cwd 未知 ⇒ 候选 0）、**问询重建**（tool/call ↔ tool/result 配对）。
收尾：`test` 2574 · `verify` ALL PASS · `coverage-ratchet` PASS（210 文件）。

## 2026-11-22 修复交接（E2E 第四轮：BUG-307..315）

**用户指令（2026-11-22）**：「我们有新发现的bug……第一是修的次序。二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看……先出一个计划 回头要靠 setup goal 来修。」——本句即本轮授权（材料性：九张都改 client 读面/呈现面/公开文案/布局；留痕 = 批次 Note [2026-11-22-e2e-round4-parse-boundary-declaration-identity](../../notes/archived/bug-fix/2026-11-22-e2e-round4-parse-boundary-declaration-identity.md)）。

**起点事实（已核）**：307 = 我 306 的回归（两个子列表各折 5 条、`capControl` 的 total 用两者之和：4+4 全显示还挂「显示全部（共 8 条）」）；309 = self-rejected 记录同时进 `processedForViewer` 与 `mine`；310 = 成品索引坏 entry 静默丢；311 = 台账表头 typo 走「零行」不报错；312 = question 活体无 id、`attentionItemKey` 回落摘要（299 的兜底缺陷）；313 = options 字段类型坏被说成「没有可选项」；314 = startup.json 字段类型坏折成「全自动」（诊断器只查 `v`）；315 = 768px 下 board 210.16 < `BOARD_MIN` 380、chat 176.84 < `CHAT_MIN` 280；308 = 对话面板 en 出整段中文、zh 出裸 `session:`。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 序 |
|---|---|---|---|---|
| **I′ 声明约束必须强制执行** | [307](../_archive/fixed_bugs/BUG-307-cultivation-mine-cap-control-combined.md) + [309](../_archive/fixed_bugs/BUG-309-cultivation-self-record-listed-twice.md)，[315](../_archive/fixed_bugs/BUG-315-cultivation-full-view-min-widths-ignored.md) | 声明了常量/上限，消费点按另一种算法（或根本不消费） | 307：控件 total 改成「两个子列表实际隐藏数」；309：按身份去重只留一行；315：`BOARD_MIN`/`CHAT_MIN` 成为 CSS 与测量的唯一来源 | 1 → 6 |
| **D″ 解析层必须报 skipped** | [310](../_archive/fixed_bugs/BUG-310-deliverables-index-silent-entry-drop.md) + [311](../_archive/fixed_bugs/BUG-311-ledger-header-mismatch-silent-empty.md) | 解析只返回成功项，失败形态换了就不说话 | 共用 `{ parsed, skipped }`；成品坏 entry、台账坏表头各出「跳过了 N 条（原因）」 | 2 |
| **E′ 配置诊断到字段级** | [313](../_archive/fixed_bugs/BUG-313-startup-options-bad-shape-silent-empty.md) + [314](../_archive/fixed_bugs/BUG-314-startup-settings-bad-shape-silent-auto.md) | 诊断器只查 `v`，字段类型坏折成空/auto | `parseStartup*State` 报 field-problem（字段名 + 期望类型），面板说「字段 X 类型不对」 | 3 |
| **H′ i18n 判据扩面** | [308](../_archive/fixed_bugs/BUG-308-cultivation-chat-panel-i18n-leaks.md) | 对话面板文案没进 typed 字典（双向漏） | en 无 CJK、zh 无裸 `session:`；判据从培养面板扩到该面板 | 4 |
| **F″ 身份不许回落内容** | [312](../_archive/fixed_bugs/BUG-312-attention-question-duplicate-key.md) | 问询活体无 id，key 回落摘要 | 登记时合成 id（session + 时间戳 + 序号）；`attentionItemKey` 不再用摘要兜底 | 5 |

**次序 = 307+309 → 310+311 → 313+314 → 308 → 312 → 315**：同一块的先一起改（307+309 同组件）；解析层与配置层各是同族两卡；i18n 必须在 301/306 那类文案改动之后；312 是 299 的 refinement；315 要真浏览器测量，独立收尾。

**证据口径**：每卡红→绿同一条可执行命令；先落代码提交拿 sha → 翻 `修复已落地` / 写 `## 修复证据` / 归档。**修类不修卡**：每卡验收必须多跑同类组合（307 的 4+4 / 5+0 / 6+1；312 的同文两条 / 不同文两条；313/314 的数组/对象/数字）。真页面证据必须过构建指纹（`node tools/dev/build-client.mjs`）。`coverage:ratchet` 只升不降。**只 `git add <paths>`**。`push` 前先 `source tools/dev/env.sh`。

**终点** = 9 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡四行证据与 `审查：` 齐；五连 + `coverage:ratchet` 绿；`client-load`/`ui-scene --isolated` 真绿（带指纹）；一篇批次 Note 记 D″/I′/F″/H′/E′ 与元层（七张是「取了子集/声明了东西/兜了个底但没人说出来或执行」），并落地三条判据：解析器必须报 `skipped`、布局下限三档测量、en 渲染无 CJK 扩到对话面板。

**收口（2026-11-22）**：9 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，每卡 `审查：` + 四行证据齐。
证据提交 = `1fcd9497`（307+309）/ `272fd450`（310+311）/ `c94655f1`（313+314）/ `4fce3944`（308）/ `0025679b`（312）/ `170be97a`（315）。
判据落地：解析层必须报 `skipped`（310/311）、`LIST_CAPS` 每键必须有消费点、en 渲染无 CJK 扩到对话面板（308）、
布局下限三档（`splitLayout` 单测 + 真 Chromium 量真规则；整页测量列未覆盖轴）。
收尾：`test` 2548 · `verify` ALL PASS · `coverage-ratchet` PASS（210 文件）。

## 2026-11-22 修复交接（E2E 第三轮：BUG-301..306）

**用户指令（2026-11-22）**：「我们有新发现的bug……第一是修的次序。二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看……先出一个计划 回头要靠 setup goal 来修。」——本句即本轮授权（材料性：六张都改 client 读面/呈现面/公开文案；留痕 = 批次 Note [2026-11-22-e2e-round3-boundary-language-declaration](../../notes/archived/bug-fix/2026-11-22-e2e-round3-boundary-language-declaration.md)）。

**起点事实（已核）**：303 = `parseMotionLedger` 在 `cells.length !== HEADER.length` 时静默 `continue`（`lib/accounting/ledger.ts:46`）；304 = `readSessionEvents` 只取游标处一页 `maxMessages=800`，更早的挂起审批看不见；305 = `readPendingAcrossSessions` 把每个会话失败 `catch` 成 `[]`，全部失败仍返回空数组；306 = `LIST_CAPS.mine=5` 声明了、`capList`/`capControl` 支持，但 `CultivationMine` 从不调用；301 = 策略 wiki 输入非受控，重置后仍显示旧值、blur 会把旧值写回；302 = `timeLabel` 与 `listDir` 只写中文，en 界面出现「刚刚 / 7 小时前 / 列目录被拒（…）」。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 序 |
|---|---|---|---|---|
| **D′ 取子集必须报边界** | [304](../_archive/fixed_bugs/BUG-304-attention-history-window-misses-old-approvals.md) + [305](../_archive/fixed_bugs/BUG-305-attention-history-all-read-fail-silent-empty.md)，[303](../_archive/fixed_bugs/BUG-303-ledger-malformed-rows-silent-drop.md) | 读/解析只返回子集，不返回「这是子集」 | `readPendingAcrossSessions` → `{ items, scanned, failed, windowTruncated }`（窗口保留 800，面板说「只扫了最近 800 条」；单会话失败降级、全失败报错行）；`parseMotionLedger` → `{ rows, badRows }`（坏行带行号），面板说「跳过 N 行」 | 1 → 2 |
| **H 表达层 helper 结构化** | [302](../_archive/fixed_bugs/BUG-302-english-ui-chinese-time-and-reason.md) | 共享 helper 只写中文，被所有语言共用 | `timeLabel`/`decidedAtLabel` 产出结构化值、`listDir` 失败原因给结构化 kind，翻译在调用方 typed 字典做（lib 不反向依赖 client 字典）；判据 = en 渲染无 CJK | 3 |
| **I 声明必须有唯一消费点** | [306](../_archive/fixed_bugs/BUG-306-cultivation-mine-list-cap-dead.md) | 配置声明了但渲染面从不调用 | `CultivationMine` 接 `capList('mine')` + `capControl`；判据 = 6 条时出现展开控件 | 5 |
| **J 受控输入** | [301](../_archive/fixed_bugs/BUG-301-strategy-wiki-input-stale-after-reset.md) | 值来自 store 却用非受控输入：重置不刷新、blur 回写 | wiki 输入改受控（store 是唯一真相），spec 覆盖「reset 后 blur 不写回」 | 4 |

**次序 = 304+305 → 303 → 302 → 301 → 306**：304/305 同文件同契约一次改完（危害最高：审批被藏）；303 同族解析层紧随；302 宽而浅且必须在 301/306 之前（否则 en 真页面要重复核对）；301 会写回错误数据（高于 306 的排版）；306 纯渲染接线最后收。

**证据口径**：每卡红→绿同一条可执行命令；先落代码提交拿 sha → 翻 `修复已落地` / 写 `## 修复证据` / 归档。真页面证据必须过构建指纹（`node tools/dev/build-client.mjs`）。`coverage:ratchet` 只升不降（新分支同 diff 带断言，别用 `??` 造死分支）。**只 `git add <paths>`，永不 `git add -A`**。`push` 前先 `source tools/dev/env.sh`。

**终点** = 6 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡四行证据与 `审查：` 齐；五连 + `coverage:ratchet` 绿；`client-load`/`ui-scene --isolated` 真绿（带指纹）；一篇批次 Note 记 D′/H/I/J 与元层（4/6 是「取子集或声明了东西但没人把它说出来」），并落地两条判据：en 渲染无 CJK、`LIST_CAPS` 每个键必须被渲染路径引用。

**收口（2026-11-22）**：6 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，每卡 `审查：` + 四行证据齐。
证据提交 = `51747ad0`（304+305）/ `1a2a0eb7`（303）/ `2899fd4`… → `c2899fd4`（302）/ `40be5b63`（301）/ `dff4e34b`（306）。
两条新判据落地：**en 渲染无 CJK**（`cultivation-board.spec.ts` 两条）、**`LIST_CAPS` 每个键必须有消费点**
（`tests/client/cultivation/cultivation-data.spec.ts`，红证 = 删 `capControl('mine'` 那行）。
收尾：`test` 2520 · `verify` ALL PASS · `coverage-ratchet` PASS（210 文件）· `client-load` / `ui-scene --isolated --expected` 真绿（指纹 3c38f472）。

## 2026-11-22 修复交接（E2E 第二轮：BUG-297/298/299/300）

**用户指令（2026-11-22）**：「我们有新发现的bug……第一是修的次序。二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看……先出一个计划 回头要靠 setup goal 来修。」——本句即本轮授权（材料性：四张都改 client 读面/呈现面与公开文案；留痕 = 批次 Note [2026-11-22-e2e-round2-read-state-identity](../../notes/archived/bug-fix/2026-11-22-e2e-round2-read-state-identity.md)）。

**起点事实（已核）**：298 = `readWorkspaceText` 丢弃 vendor 的 `eof`、返回裸 string/null，三处消费方各自猜「读完没」→ 300 行台账显示 236 场、2050 行记录显示 1989 行且 `bodyTruncated` 被写 false、2087 行合法索引报「形状不符」；297 = `loadStartup` 用宽松解析丢弃诊断（`parseStartupSettingsState` 带 `problem` 却全仓 client 未调用），坏 JSON/目录都静默回显 auto；299 = `AttentionItem` 无 id、`mergeAttention` 按 `kind+jumpTo+what`（160 字摘要）去重会吞掉同摘要的不同审批，且 `live.map` 丢了 `detail`（**上一轮 295 引入/放大的回归**）；300 = 培养采纳/拒绝时间直出 ISO。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 序 |
|---|---|---|---|---|
| **D 读面契约** | [298](../_archive/fixed_bugs/BUG-298-fixed-read-limits-silent-truncation.md) → [297](../_archive/fixed_bugs/BUG-297-strategy-read-failure-silently-auto.md) | 读取只带回内容、不带状态（`eof`/失败原因），每个消费方自己猜 | `readWorkspaceText` 返回结果态 `{ text, eof, problem }`；消费方显式声明策略：台账「只读了前 N 行」、记录 `bodyTruncated = !eof`、索引「超出上限 ≠ 形状不符」；297 用同一契约区分「缺失 = 合法 auto / 损坏 / 不可读」 | 1 → 2 |
| **E 静默回退** | （297 见上） | 坏配置折成合法 auto | 接上已有的 `parseStartupSettingsState` + `StartupFace.settingsProblem` + 面板错误行 zh/en | 2 |
| **F 身份键** | [299](../_archive/fixed_bugs/BUG-299-attention-dedupe-by-summary-drops-distinct-approvals.md) | 去重键选了摘要而非稳定身份 | `AttentionItem.id` + 按 `id+kind+jumpTo` 去重 + 列表 key 用 id + `detail` 透传；无 id 回落 `kind+jumpTo+time+seq`，**绝不回落摘要** | 3 |
| **G 人话面** | [300](../_archive/fixed_bugs/BUG-300-cultivation-decided-at-raw-iso.md) | 机器时间直出人话面 | `decidedAt` 走 `timeLabel`，ISO 放 `title`，解析失败回落原值 | 4 |

**次序 = 298 → 297 → 299 → 300**：298 定义读面契约，297 直接吃它（否则读失败判定要写两遍）；299 独立但属「静默丢事实」，且是上轮回归，单独一提交补身份键；300 纯文案收尾。

**证据口径**：每卡红→绿同一条可执行命令；先落代码提交拿 sha → 翻 `修复已落地` / 写 `## 修复证据` / 归档。真页面证据必须过构建指纹（`node tools/dev/build-client.mjs`，车道会自拦 stale）。`coverage:ratchet` 只升不降（新分支同 diff 带断言，别用 `??` 造死分支）。**只 `git add <paths>`，永不 `git add -A`**（共享工作区有并行 agent）。`push` 前先 `source tools/dev/env.sh`。

**终点** = 4 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡四行证据与 `审查：` 齐；五连 + `coverage:ratchet` 绿；`client-load`/`ui-scene --isolated` 真绿（带指纹）；一篇批次 Note 记 D/E/F/G 与元层教训（读面必须自带状态：291 空≠不可达 → 294 四态 → 298 截断≠完整）。

**收口（2026-11-22）**：4 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，每卡 `审查：` + 四行证据齐。
证据提交 = `cb15f92c`（298）/ `b144371c`（297）/ `f996ac03`（299）/ `d27c508a`（300），
另 `b9bc8792` 把 297 的「缺失 vs 不可读」收窄成存在性探针（金样复核发现的第一版假错误行）。
三族机制与输掉的方案 = 上面的批次 Note。收尾：`test` 2504 · `verify` ALL PASS ·
`coverage-ratchet` PASS（210 文件）· `client-load` / `ui-scene --isolated --expected` 真绿（指纹 abe19fce）。

## 2026-11-22 修复交接（E2E 设计轮遗留：BUG-293/294/295/296）

**用户指令（2026-11-21/22）**：「我们有新发现的bug……第一是修的次序。二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看……是个漫长的计划，所以先出一个计划 回头要靠 setup goal 来修。」——本句即本轮授权（材料性：293/294/295 改 client 公开行为与文案、296 改真页面车道判据；留痕 = 批次 Note [2026-11-22-e2e-round-byte-freshness-state-matrix-summary](../../notes/archived/bug-fix/2026-11-22-e2e-round-byte-freshness-state-matrix-summary.md)）。

**起点事实（已核，勿再猜）**：293 = `28b19a52` 把 `CommandScopeHint` 注册体的 `list` 写成 `undefined as never`（`CommandScopeHint.tsx:72`）——单测 4/4 绿、真页面每次加载 `slot entry crashed`；296 = 真页面车道只查 `lib/client.js` 存在、不查新鲜，昨日那两条「真绿」跑在 22:05 的旧产物上（重建后 `ui-scene --isolated` EXIT=1）；294 = BUG-291 的三态漏了「有记录但无待办」；295 = 待办把整段 `reason` 当摘要（既有面，被跨会话聚合放大）。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 序 |
|---|---|---|---|---|
| **A 字节新鲜度** | [296](../_archive/fixed_bugs/BUG-296-real-page-lanes-stale-client-bundle.md) → [293](../_archive/fixed_bugs/BUG-293-command-scope-hint-slot-crash.md) | 判据跑在旧字节上 ⇒ 假绿；293 正是被它藏住的那个回归 | 296：构建指纹（复用 `devBuildFingerprint` 口径）写 `lib/.build-fingerprint`，三条真页面入口启动前比对、不一致 fail-loud；293：把 `scoped.sessions.list` 真实传入注册体，判据改为「渲染真实 inject 产物」 | 1 → 2 |
| **B 状态空间没穷举** | [294](../_archive/fixed_bugs/BUG-294-cultivation-no-pending-lies-about-empty-workspace.md) | 空态三元链只覆盖两态 | 四态矩阵：`records === null` 加载 ／ `recordsProblem` 不可达 ／ `records.length === 0` 目录空 ／ 有记录但 `needsDecision` 空；新文案 zh+en | 3 |
| **C 摘要边界** | [295](../_archive/fixed_bugs/BUG-295-attention-item-unbounded-approval-reason.md) | 外部长文本（模型写的 `reason`）直接进摘要字段 | `summary`（限长）+ `detail`（全文）分家；活体与历史**同源截断**；去重键用截断值；列表钳制 + 全文可读（照 `LedgerSummary`） | 4 |

**次序 = 296 → 293 → 294 → 295**：296 是「判据的判据」，不先修它，其余三张的「已修」都可能再跑在旧字节上；293 是用户可见崩溃、也是 BUG-290 那半条交付的前提；294 是「说假话」（重于 295 的可读性）；295 要动去重键，单独收。

**证据口径**：每卡红→绿同一条可执行命令；先落代码提交拿 sha → 翻 `修复已落地` / 写 `## 修复证据` / 归档。**真页面证据必须带产物新鲜度**：296 落地前贴 `stat packages/company-pack/lib/client.js` 与 `git log -1 -- packages/company-pack/src/client`，落地后由指纹自动拦。`coverage:ratchet` 只升不降（新增面必须带判据）；`push` 前先 `source tools/dev/env.sh`（pre-push 的 client-load 依赖 `DSH_HOME`）。

**终点** = 4 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：` 与四行证据齐；`typecheck`/`test`/`verify`/`lint`/`dup` + `coverage:ratchet` 绿；`client-load` 与 `ui-scene --isolated` 真绿且产物新鲜；一篇批次 Note 记 A/B/C 三族与元层教训（「绿的证据形状」）。

**收口（2026-11-22）**：4 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，每卡 `审查：` + 四行证据齐。
证据提交 = `4308138d`（296）/ `e3588ecc`（293）/ `81b7f82a`（294+295）。三族机制与输掉的方案 = 上面的批次 Note。
`test` 2456 · `verify` ALL PASS · `coverage-ratchet` PASS（208 文件）· `ui-scene --isolated --expected` 金样一致。

## 2026-11-21 修复交接（e2e 验收遗留：BUG-286/288/290/291）」= 组 A–D、顺序 286 → 一次实起三诊断 → 291 → 290 → 288。

**本轮已修并迁出**：BUG-292（待办空态声明作用域：本会话的挂起项都在这里；跨会话聚合需宿主查询面，记在卡与 Note 里）、BUG-288 → 已结（反证，见上）、BUG-290（会话未开始时 composer 旁给「命令要等会话开始」提示 + tooltip，会话开始即消失；vendor 的静默丢弃记上游提案）、BUG-291（培养页点名 workspace + 空/不可达/读取中三态；两盘对照 + `vitest run tests/client/cultivation/cultivation-board.spec.ts` 4/24 红 → 24/24 绿）、BUG-286（`deliverables-check` 认两个根 + present 前缀归一 → 真盘 assessed:true；`vitest run tests/tools/deliverables-audit.spec.ts` 4/45 红 → 45/45 绿）、BUG-289（human-loop 判据停留在 v3 前的 journal 路径 → 改用 `.dsh-company/kb/<role>/journal`；同命令 12/12 绿）、BUG-287（探针/车道写死英文可访问名 → 14 文件双语正则；attention-e2e 由卡搜索框推进到门A PASS）、BUG-283（dev wrapper `--home` 缺失目录无诊断）、BUG-284（wrapper 不转发信号 ⇒ 孤儿持 writer lease）、BUG-285（upgrade 守卫冻结已废止身份语义）——见 [fixed_bugs](../_archive/fixed_bugs/README.md)。

**上一轮收口**：C17 20 张（BUG-263..282）已于 2026-11-19 修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)，见下方「## 2026-11-19 修复交接（根因组 A–G：BUG-263..282）」的收口行。C16 20 张（BUG-243..262）已于 2026-11-18 修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；BUG-212 挂起在 [suspended_bugs](../_archive/suspended_bugs/BUG-212-pre-push-and-release-tail-budget-overrun.md)。

**已挂起**：BUG-212（收尾验证链偏长）——docs-only 快速路径已修；pre-push 46s 是成本-only，迁 [suspended_bugs](../_archive/suspended_bugs/BUG-212-pre-push-and-release-tail-budget-overrun.md)，触发器见卡尾。

**上一轮收口**：2026-11-17 C12 归属波次探索（focus v7）的 10 张（BUG-202..211）已由 2026-11-17 用户指令授权本轮修复并全部迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；批次计划与根因组见下方「## 2026-11-17 修复交接（根因组 A–C：BUG-202..211）」。

**上一轮收口**：2026-11-16 C11 二轮（修复后的守卫面）的 10 张（BUG-192..201）已于 2026-11-16 全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；见下方「## 2026-11-16 修复交接（根因组 A–E：BUG-192..201）」。

**上一轮收口**：2026-11-15 C11 搬移副作用探索（focus v6）的 8 张（BUG-184..191）已于 2026-11-16 全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；见下方「## 2026-11-16 修复交接（根因组 A–D：BUG-184..191）」。上一轮 focus v5 的 8 张已全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)（见下方「## 2026-11-14 修复交接（根因组 A–D：BUG-176..183）」）。

**上一轮收口**（2026-11-14 focus v4）：8 张已全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)（见下方「## 2026-11-14 修复交接（根因组 A–C：BUG-168..175）」）。

**更早收口**（2026-11-14 focus v3）：8 张已全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)（见下方「## 2026-11-14 修复交接（根因组 A–D：BUG-160..167）」）。

**最早收口**（2026-11-13 focus v2）：8 张已于 2026-11-14 全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)（见下方「## 2026-11-14 修复交接」）。

## 2026-11-21 修复交接（e2e 验收遗留：BUG-286/288/290/291）

**用户指令（2026-11-21）**：「好好盘算盘算 `_backlog/bugs`，第一是修的次序，二是保障我们沿着我们自己定义的流程能修复，第三是不是可以系统视角看，如何修复……是个漫长的计划，所以先出一个计划，回头要靠 setup goal 来修。」三个选择已定：BUG-288 = A（补历史重建）、BUG-290 = B（无会话时明确提示 + 可操作新建入口）、范围 = 4 张 + 两族合同。本句即本轮授权（材料性：288/290/291 会改 client 公开文案与空态语义；留痕 = 批次 Note（落 `notes/implemented/`，2026-11-21））。

四张不是四个补丁，是**三族的见证**：F2 静默失败（290/291）、F3 根/路径各自派生（286）、F4 只覆盖在线期的活体状态（288）。判据面近 70 张（C13–C17）未改一行产品代码，而 9 轮真产品验收立刻出 9 个缺陷——本批是产能转回产品面的第一单：先修族、再修卡。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 |
|---|---|---|---|---|
| **A 判据输入根** | [286](../_archive/fixed_bugs/BUG-286-deliverables-check-v3-layout-unusable.md) | v3 布局后「文件根」与「会话根」不再重合，脚本仍当同一个：judge 以 `deliverables/` 前缀过滤，入口又按外层 workspace 派生 `sessions/` 目录名 | 文件根自动识别 `<ws>/.dsh-company`（存在 deliverables 时），会话根仍用外层 `<ws>`；比对前归一 `.dsh-company/` 前缀；空盘/错根仍 fail-loud（exit 2） | 1 |
| **B 读面静默** | [291](../_archive/fixed_bugs/BUG-291-cultivation-records-unreadable-in-panel.md) | `list` 成功但返回空——既可能是真空目录，也可能是读到了**另一个 workspace**（`runtime/rehearsal-workspace/.dsh-company/cultivation/records` 存在但 0 文件、同盘 31 篇 journal；`company-workspace` 2 条）。**后者待一次实起取证，未证不写成事实** | 打印原始 `entries` + `result.value.path` + 实际 scope 定性；修法 = 空/不可达必须点名「哪个 workspace + 什么原因」 | 3 |
| **C 命令无反馈** | [290](../_archive/fixed_bugs/BUG-290-text-command-silent-no-op-without-session.md) | 无会话时命令结果无处可落；「client 丢结果」与「host 未挂会话」两假设未分 | B 政策：client 在无会话时给「命令需要会话」提示 + 新建入口，保留「命令是会话级」不变量 | 4 |
| **D 投影不完整** | [288](../_archive/fixed_bugs/BUG-288-attention-panel-list-missing.md) | 待办只来自本页在线期的活体 waterfall 拦截 + 内存登记处；`streamAttention` 只重放升级/present，不重建 `approval/asked`。半修后 lane 仍红 ⇒ 根因还差一层（帧内容 vs 页签 sessionId 绑定） | A 政策：补 pending 重建器并入 `mergeAttention`；空态文案保持「没有等你的事」为真 | 5 |

**次序 = A(286) → 一次实起三诊断(B/C/D) → B(291) → C(290) → D(288)**：
286 先修——它不需要实例，且是 `demo-scenes` 收场验收第 8 步（现 exit 2），不修它后面任何真验收都收不了场；顺带产出「临时 workspace + `.dsh-company/deliverables`」夹具供 291 复用。291/288/290 都要真实例 + CDP + **同一次** client bundle 重建，诊断合并到一次 bring-up，三份证据互为对照实验。修的顺序 = 291（先落「可诊断失败」约定）→ 290（复用同一约定）→ 288（唯一要真模型 + 真浏览器验收，放最后但必须真绿）。

**证据口径**：先落代码提交拿 sha → 再翻 `修复已落地` / 写 `## 修复证据` / `git mv` 归档；每卡红/绿写同一条可执行命令（286 = `vitest run tests/tools/deliverables-audit.spec.ts`；291 = `tests/client/cultivation/` 下的读面 spec；290 = 客户端无会话提交的 spec；288 另以 `node checks/lanes/attention-e2e.entry.mjs` 真绿为准，**不放宽断言**）。守卫标题带 `BUG-nnn` 须等卡已归档再补 `// 负例留证` 行。日志落 `runtime/tmp/bug-286-291/`（gitignored，不入库）。

**终点** = 4 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：` + 四行证据齐；`pnpm verify`/`test`/`typecheck`/`lint`/`dup` 绿；`deliverables-check` 真盘 assessed；一条隔离实例上「培养页说得清 records 归属 / 空白页命令有明确反馈 / 待办页刷新后仍显示已挂起审批」。两族合同（F2 可诊断失败、F4 投影完整）各落 spec + 批次 Note。

**2026-11-21 中途修订（D 组）**：BUG-288 的 lane 红已定性为**环境缺口**——本机 `sandbox-exec` 被禁，
`tools/dev/env.sh` 因此导出 `danger-full-access`，而该模式把审批策略推成 `never`，于是 `request_signoff` 的
`approval/asked` 与 `approval/decided(rejected)` 落在**同一毫秒**（会话日志原话见卡），**不存在「等人批」的挂起项**。
lane 的「批准之前断言待批」在本机不可满足；卡的处置 = 留 `调查中` + 触发句（换有围栏的机器或显式 `ask`）。
另：跨会话历史重建**不能**走 `session/follow`（未打开的会话零 history 帧，两轮实跑取证），要换 `session/page` 或宿主查询——需立项。

**2026-11-21 补（跨会话聚合落地）**：BUG-292 的 A 路线当晚落地——用 `remote.session.page`（网关按
`gateway` source 读未打开会话）重建同工作区 root 会话的挂起项，cap 20、15s 慢周期；真页面证据 =
在会话「连通性检查问候」的待办里看到另一条会话的待批项。留痕 = `notes/implemented/feature/2026-11-21-cross-session-pending-approvals.md`。

**本节是立项与交接，不是落地**：只记批次计划，未改任何系统面。

## 2026-11-17 修复交接（根因组 A–C：BUG-202..211）

**用户指令（2026-11-17）**：「_backlog/bugs 里面有最近 exploratory test 发现的 bugs，你琢磨一下，看看是否能系统性修起来。计划有了后 setup goal 逐步按 REPO 的流程来推进。」——本句即本轮授权（材料性：新增/改判据门禁、覆盖率棘轮语义、pre-push 面规则、docs 合同与 shipped 字节；留痕 = 批次 Note `notes/archived/bug-fix/2026-11-17-c12-ownership-wave-repairs.md`）。
终点 = 活跃清单清零、10 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent（独立盲审）` 与 `## 修复证据`（改动面/红/绿/提交）齐。

十张不是十个补丁，是 **三个「绿」的制造者没随搬移一起改**：oracle 的判别面、守卫的扫描面、live/shipped 声明。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A oracle / 棘轮判别面** | [202](../_archive/fixed_bugs/BUG-202-refactor-drift-title-hash-and-duplicate-mask.md) / [203](../_archive/fixed_bugs/BUG-203-coverage-ratchet-rename-resets-floor.md) / [204](../_archive/fixed_bugs/BUG-204-ledger-branches-floor-cold-only.md) | oracle 名字声称的面大于实现；改名/冷环境被当成「变好」或「无变化」 | 202：测试体 AST 指纹 + **多重集**比较（纯逻辑进 `checks/lib/refactor-drift.mjs`）；203：基线键消失 = 红，`--rename`/`--drop` 显式迁移地板；204：补无尾竖线纯测试，冷/暖同形、地板回 100 |
| **B 守卫扫描面** | [205](../_archive/fixed_bugs/BUG-205-live-pointer-faces-miss-moved-libs.md) / [206](../_archive/fixed_bugs/BUG-206-coveredby-evidence-does-not-execute.md) / [207](../_archive/fixed_bugs/BUG-207-retired-path-misses-wave-renames.md) / [208](../_archive/fixed_bugs/BUG-208-face-boundaries-computed-imports.md) | `FACES` / `RETIRED_PATH_PREFIXES` / `coveredBy` 是手写清单，未随 63 lib + 77 renames 扩面；计算型 import 不可见 | 205：FACES 纳入 `tools/lib`、`checks/lib`、`probes/lib`、`tests/support` + 每面非空；206：新增入口 import 图 spec（本地 import 目标必须存在），`probes/**` 的 coveredBy 改「真执行该 spec」的 `coverage:ratchet`；207：退役面从 git 历史自动推导近期 rename/delete（脚本注释面）+ 手工表自检；208：`face-boundaries` 读 `unresolvedImports`，五个面空集断言 |
| **C live / shipped 声明** | [209](../_archive/fixed_bugs/BUG-209-live-declarations-stale-after-split.md) / [210](../_archive/fixed_bugs/BUG-210-shipped-comments-dev-only-paths.md) / [211](../_archive/fixed_bugs/BUG-211-tools-readme-lib-purity-contradiction.md) | 手抄面表/件数随树漂；shipped 注释指不随包路径；归属纯度句与实盘矛盾 | 209：删 `tests/README.md` 手抄面表（只留唯一源链接）+ Note 去件数；210：shipped 注释加「不随包分发」限定 + shipped-comments spec + 重建 `_dist`；211：纯度句改「不直接 import/调用；进程由调用方注入，靠评审」 |

**次序 = A1(204) → A2(203) → A3(202) → B1(208) → B2(205) → B3(206) → B4(207) → C1(209/211) → C2(210)**：
A 先修「判绿的人」（覆盖率地板 → oracle）；B 先补无判据的语法形式（208），再扩清单面（205），再让 coveredBy 有执行证据（206），最后改退役登记（207，会扫全树注释）；
C 文档/发布面最后落，`_dist` 同批重建。证据口径 = 先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；每卡红/绿写同一条可执行命令；日志落 `runtime/tmp/c12-fix/`。

**收口（2026-11-17）**：10 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `eccd5f16`。
`pnpm test` 260 files / 2200 tests、`verify` ALL PASS（retired-path 自动面 ×259 文件 + 558 脚本注释）、`typecheck`/`lint`/`dup`/`smoke:fast`/`test:checks` 全绿、`coverage:ratchet` PASS（198 文件）、`release --prepare` 重打 0.11.9。
共享机制决定与输掉的方案 = [批次 Note](../../notes/archived/bug-fix/2026-11-17-c12-ownership-wave-repairs.md)。

## 2026-11-17 收尾验证链成本（BUG-212，调查中）

**用户指令（2026-11-17）**：「感觉上我们东西都修完了，准备提交, 但是在尾巴上验证的 CI 啊，过程是不是比较长啊？如果过长, 你还是需要提交一个 BUG，这里不能过长呢, 毕竟经常用啊。」——本轮只立卡不修；实测与修法建议 = [BUG-212](../_archive/suspended_bugs/BUG-212-pre-push-and-release-tail-budget-overrun.md)。

| 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|
| [212](../_archive/suspended_bugs/BUG-212-pre-push-and-release-tail-budget-overrun.md) | pre-push 六段无机械预算；release stamp 把 docs-only 的 gitSha 过期与全量 verify 绑死 | 暖树全链 ~46s（覆盖率 21.8s / verify 11.1s）；docs-only 收尾要分钟级 `--verify` | P2 |

## 2026-11-17 修复交接（C13 运行时/发布面：BUG-213..222）

**用户指令（2026-11-17）**：「_backlog/bugs 里面有最近 exploratory test 发现的 bugs，你琢磨一下，看看是否能系统性修起来。计划有了后 setup goal 逐步按 REPO 的流程来推进。」——本句即本轮授权（材料性：发布形状/manifest、shipped 文本、client 注入声明、release 管线与 docs 合同；留痕 = 批次 Note `notes/implemented/process/2026-11-17-shipped-package-boundary.md`）。BUG-212 已挂起（见 suspended_bugs）。

这十张不是十个补丁，是**发布面没有自己的构建产物**：tarball 是仓库树的子集，`files`/manifest/README/注释/client 声明各自手写，于是同一道边界在五个载体上漏水。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 发布字节** | [213](../_archive/fixed_bugs/BUG-213-tarball-ships-type-dts-majority.md) / [220](../_archive/fixed_bugs/BUG-220-sourcemap-url-missing-maps.md) | `files`/构建产物清单把 dev 字节当运行时 | 类型只 ship `exports` 可达闭包（实测 3 个 `.d.ts`，import 改 `.js`）；tsdown `sourcemap: false`，bundle 无 `sourceMappingURL` |
| **B manifest** | [214](../_archive/fixed_bugs/BUG-214-shipped-prepack-missing-scripts.md) / [219](../_archive/fixed_bugs/BUG-219-shipped-devdeps-workspace-protocol.md) | dev lifecycle/元数据原样进 tarball | tarball manifest 去 `scripts` 与 `devDependencies`（source 保留）；`prepack` 仍由仓库打包前跑 |
| **C client 声明** | [217](../_archive/fixed_bugs/BUG-217-client-inject-missing-primitives.md) / [221](../_archive/fixed_bugs/BUG-221-client-inject-over-declared.md) / [222](../_archive/fixed_bugs/BUG-222-client-react-not-declared.md) | inject/peer 手写，不是从 bundle require 派生 | `dsh.client.inject` = 实际 package row（primitives）+ 8 条有 peer 背书的组合/排序边（删除会让 company-client-composition 红）；primitives 进 peer；react/react-jsx-runtime 由 vendor `PLATFORM_MODULES` 基线提供并在 README/checker 可追溯 |
| **D shipped 文本** | [215](../_archive/fixed_bugs/BUG-215-shipped-readme-dev-links.md) / [216](../_archive/fixed_bugs/BUG-216-shipped-comments-dev-paths.md) / [218](../_archive/fixed_bugs/BUG-218-readme-pnpm-runtime-prereq.md) | README/注释按仓库树写；pnpm 被写成包运行时前置 | shipped 专用 `README.shipped.md`（包内链接/外链，不含 dev 路径）；bundle/声明注释剥离；`cordis.patch.yml`/presets 注释加「不随包」；pnpm 改成「DSH 插件安装器使用 pnpm；缺失时 DSH 打印 `dsh: pnpm was not found…`」 |
| **E 门禁** | 全组 | 发布面没有机械判据，`release --check` 只看源码指纹 | 新 `tools/release/shipped-shape.mjs`（sanitizer + checker）+ `pnpm release:shape`；`export-dist` 在替换 `_dist` 前先 sanitize 再 check；spec 用合成 fixture 锁每条判据 |

**次序 = E(先红) → A/B/C/D 实现 → 重建 `_dist` → E(绿) → 真入口**：
先让 checker 对当前旧 tarball 列出全部 10 类违规（红），再在 `export-dist` 里加 sanitize（manifest/类型/注释/README），并改 source `package.json`/tsdown/cordis/presets；重建后同一命令绿。证据口径 = 先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；每卡红/绿写同一条命令 `pnpm release:shape`（旧 tarball 红 / 新 tarball 绿），另附解包/假 module table/真入口补充。

**终点** = C13 10 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent（独立盲审）` + `## 修复证据`；`pnpm verify`/`test`/`typecheck`/`coverage:ratchet` 绿；`_dist` 重打且 `release:shape` 绿。BUG-212 已挂起（见 suspended_bugs）。

**收口（2026-11-17）**：10 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `f1629047`。
`pnpm release --prepare` ALL PASS（shipped-shape 137 entries）；`release:shape` PASS；`company-entry`/`client-load` ALL PASS；`pnpm test` 262 files / 2218 tests；`verify`/`typecheck`/`lint`/`coverage:ratchet`（200 文件）绿。
共享机制决定 = [shipped package boundary Note](../../notes/implemented/process/2026-11-17-shipped-package-boundary.md)。

## 2026-11-18 修复交接（C16 管线指纹 + 关键件闭包 + 低置信运行态：BUG-243..262）

**用户指令（2026-11-18）**：「继续新的bug……看看是否能系统性修起来。计划有了后 setup goal 逐步按REPO的流程来推进。」——本句即本轮授权（材料性：发布管线指纹、shipped 关键件/schema/YAML、dev 命令、lease/bundle/catalog/presence、content manifest；留痕 = 批次 Note `notes/archived/process/2026-11-18-pipeline-fingerprint-and-runtime-closure.md`）。BUG-212 已挂起（见 suspended_bugs）。

20 张分八组：
A 管线指纹（243）；B 关键件/JSON/YAML（244-250）；C dev 命令（251/252）；D allow-stale 结构化（253）；E lease/bundle（254-256）；F presence 未知/删除（257/258）；G catalog 空 final/symlink（259/260）；H content manifest 对账/引用（261/262）。

| 组 | 卡 | 修法（唯一事实源） |
|---|---|---|
| A 管线指纹 | 243 | release manifest 增 `pipelineFingerprint`（sanitizer/export-dist/pack-source），`release:shape` 与 sourceFingerprint 一起比 |
| B 关键件/schema | 244-250 | 从 `content/manifest.json` 新增 `inventory` 派生全部 content 件；JSON 按 delivery-rules/seed/check-rules 最小 schema；preset YAML 用 js-yaml parse |
| C dev 命令 | 251/252 | vp-eng persona 改成运行时「安装方法包」；`checkSourceShape` 扫非注释行的 `pnpm <script>`/`node tools|checks|tests`/`tools/dev/env.sh`（安装器/`pnpm plugin` 白名单） |
| D 降级 | 253 | `--allow-stale=<sha>:<reason>` 结构化，裸/任意词红，CI 禁 |
| E lease/bundle | 254-256 | lease 读失败 fail-closed；bundle createdAt ISO 往返；pack name/version 与当前 pack 对账 |
| F presence | 257/258 | 未知 status 不静默丢（保留/标 unknown）；deleted 只在无更高证据时终态，允许显式 recreate |
| G catalog | 259/260 | final 零字节 → warning/无 final；catalog.json symlink → warning + 拒绝覆盖 |
| H content manifest | 261/262 | inventory 与盘面双向对账；tiers 引用安全/存在/在 inventory 内 |

**次序 = A/B → C/D → E → F/G/H → 重打 `_dist` → 真入口**。证据 = 先代码提交 sha → 每卡 `## 修复证据`（改动面/红/绿/提交）→ 归档；A/B = `pnpm test tests/repo/release/shipped-shape.spec.ts` + `release:shape`；C/D = `pnpm verify` / CLI；E = 临时 home；F = 纯函数；G = 临时 home；H = `pnpm verify` + spec。

**终点** = 20 张全部迁 fixed_bugs、每卡盲审 + 证据；`verify`/`test`/`typecheck`/`coverage` 绿；`_dist` 重打且 `release:shape` 绿。BUG-212 已挂起（见 suspended_bugs）。

**收口（2026-11-18）**：20 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `21ff3ee7`。
`pnpm release --prepare` ALL PASS（137 entries）；`release:shape` PASS（source+pipeline）；`company-entry`/`client-load` ALL PASS；`pnpm test` 262 files / 2277 tests；`verify`/`typecheck`/`lint`/`coverage:ratchet`（200 文件）绿。
盲审 blocker（v3 pack version 变化被误判 corrupt）已修：同 name 版本变化走 upgrade 保留 id/createdAt；S1–S5 记录/处置。
共享机制决定 = [pipeline fingerprint + runtime closure Note](../../notes/archived/process/2026-11-18-pipeline-fingerprint-and-runtime-closure.md)。


## 2026-11-19 C17 门禁残余面 + 运行态边界

**用户指令（2026-11-19）**：「至少抓到 20 个再停，尤其找发虚领域」——本组 20 张已于 2026-11-19 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；证据 = [C17 卡](../_archive/settled_issues/2026-11-19-guard-residuals-and-runtime-edges.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A pipeline 文件集 | [263](../_archive/fixed_bugs/BUG-263-pipeline-install-manual.md) / [264](../_archive/fixed_bugs/BUG-264-pipeline-market-index.md) | pipeline 指纹是手写 5 条 | install-manual/market-index 变化不改指纹 | P2 ×2 |
| B inventory/清单 | [265](../_archive/fixed_bugs/BUG-265-inventory-backslash-path.md) / [266](../_archive/fixed_bugs/BUG-266-inventory-symlink-file.md) / [267](../_archive/fixed_bugs/BUG-267-manifest-version-unvalidated.md) / [273](../_archive/fixed_bugs/BUG-273-content-required-dirs.md) / [274](../_archive/fixed_bugs/BUG-274-inventory-duplicate-gate.md) | inventory 安全/完整性仍是手写 | 反斜杠/ symlink/version/目录/重复 | P2 ×5 |
| C schema/dev 命令 | [268](../_archive/fixed_bugs/BUG-268-seed-target-unsafe.md) / [269](../_archive/fixed_bugs/BUG-269-delivery-documents-refs.md) / [270](../_archive/fixed_bugs/BUG-270-check-rules-values.md) / [271](../_archive/fixed_bugs/BUG-271-dev-command-pnpm-forms.md) / [272](../_archive/fixed_bugs/BUG-272-dev-command-probes.md) | 最小 schema/命令正则只挡上一轮形状 | seed target/交付引用/规则值/pnpm 形式/probes | P2 ×5 |
| D catalog/presence/bundle | [275](../_archive/fixed_bugs/BUG-275-catalog-whitespace-final.md) / [276](../_archive/fixed_bugs/BUG-276-catalog-json-unreadable-silent.md) / [277](../_archive/fixed_bugs/BUG-277-presence-revision-gap-not-consumed.md) / [278](../_archive/fixed_bugs/BUG-278-presence-unknown-status-label.md) / [279](../_archive/fixed_bugs/BUG-279-bundle-upgrade-no-backup.md) | 修复字段/降级未到消费面 | 空白 final/索引静默/gap 未消费/升级无备份 | P2 ×5 |
| E release docs-only | [280](../_archive/fixed_bugs/BUG-280-release-docs-only-manual.md) / [281](../_archive/fixed_bugs/BUG-281-release-docs-only-rename.md) / [282](../_archive/fixed_bugs/BUG-282-release-stamp-check-asymmetry.md) | docs-only 快速路径边界 | 生成手册/rename/stamp-check 不对称 | P2 ×3 |

本组是 Round 108–109 的产出；真实 tarball/合成包/纯函数/临时 home/静态对账均已实跑或对读，未修任何产品代码。

## 2026-11-18 C16 门禁管线指纹 + 运行时发虚面

**用户指令（2026-11-18）**：「至少抓到 20 个再停，尤其找心里发虚的领域」——本组 20 张已于 2026-11-18 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；证据 = [C16 卡](../_archive/settled_issues/2026-11-18-pipeline-fingerprint-and-runtime-exploratory.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A 管线/关键件 | [243](../_archive/fixed_bugs/BUG-243-pipeline-fingerprint-sanitizer.md) / [244](../_archive/fixed_bugs/BUG-244-required-shipped-misses-generic-content.md) / [245](../_archive/fixed_bugs/BUG-245-required-shipped-misses-product-docs.md) / [246](../_archive/fixed_bugs/BUG-246-required-shipped-misses-delivery-templates.md) / [247](../_archive/fixed_bugs/BUG-247-required-shipped-misses-content-templates.md) / [248](../_archive/fixed_bugs/BUG-248-required-json-schema-only-parse.md) / [249](../_archive/fixed_bugs/BUG-249-seed-json-empty-object-passes.md) / [250](../_archive/fixed_bugs/BUG-250-preset-yaml-not-parsed.md) | 发布指纹/关键件只覆盖上一轮想到的形状 | sanitizer 不在指纹；4 类内容族漏关键件；JSON/YAML 只 parse | P2 ×8 |
| B 运行时指令/降级 | [251](../_archive/fixed_bugs/BUG-251-persona-pnpm-methods-init.md) / [252](../_archive/fixed_bugs/BUG-252-source-shape-no-dev-command-scan.md) / [253](../_archive/fixed_bugs/BUG-253-allow-stale-arbitrary-reason.md) | 文本门禁不判 dev 命令；降级理由无约束 | persona 让 operator 跑 pnpm methods:init；--allow-stale=x 可过 | P2 ×3 |
| C lease/bundle | [254](../_archive/fixed_bugs/BUG-254-lease-unreadable-lock-takeover.md) / [255](../_archive/fixed_bugs/BUG-255-bundle-created-at-invalid.md) / [256](../_archive/fixed_bugs/BUG-256-bundle-pack-mismatch.md) | fail-open / 只判存在 | 不可读 live lease 被抢占；bad createdAt/pack 仍 ok | P2 ×3 |
| D presence/catalog | [257](../_archive/fixed_bugs/BUG-257-presence-unknown-status-ignored.md) / [258](../_archive/fixed_bugs/BUG-258-presence-deleted-no-reopen.md) / [259](../_archive/fixed_bugs/BUG-259-catalog-empty-final.md) / [260](../_archive/fixed_bugs/BUG-260-catalog-json-symlink.md) | 未知/终态/空文件被折成正常 | 未知 status 丢弃；deleted 不可重开；空 final；symlink 替换 | P2 ×4 |
| E content manifest | [261](../_archive/fixed_bugs/BUG-261-content-manifest-extra-drift.md) / [262](../_archive/fixed_bugs/BUG-262-content-manifest-refs-not-checked.md) | 清单与盘面/引用无对账 | 50 vs 84；tiers 缺文件/`..` 不判 | P2 ×2 |

本组是 Round 105–107 的产出；真实 tarball/纯函数/临时 home/CLI 均已实跑，未修任何产品代码。

## 2026-11-18 修复交接（C15 门禁闭环 + 不可读/部分输入：BUG-233..242）

**用户指令（2026-11-18）**：「下一波bug来了，你也一块儿去改吧 继续下一波……看看是否能系统性修起来。计划有了后 setup goal 逐步按REPO的流程来推进。」——本句即本轮授权（材料性：shipped 关键件/组合集合、源码指纹、降级门禁、catalog 坏形状、presence 部分 wire；留痕 = 批次 Note `notes/archived/process/2026-11-18-shipped-key-closure-and-unreadable-inputs.md`）。BUG-212 已挂起（见 suspended_bugs）。

C15 十张是 C14 新判据的「再闭包」+ 三类坏输入：
A 组是 checker 只到「关键件在不在/glob 非空」；B 组是源码指纹与降级理由；C/D 是 catalog 不可读、presence 部分 wire。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A shipped 关键件/集合** | [233](../_archive/fixed_bugs/BUG-233-required-shipped-misses-runtime-content.md) / [234](../_archive/fixed_bugs/BUG-234-preset-set-completeness-unchecked.md) / [237](../_archive/fixed_bugs/BUG-237-required-shipped-empty-file.md) | REQUIRED 只列 12 条、patch 只逐个校验、存在 ≠ 非空 | `REQUIRED_SHIPPED` 扩到 templates/contracts/delivery-modes/product-types/methods/kb/state/wiki；`EXPECTED_PATCH` 12 个组合目标；关键件 trim 非空 + JSON 可解析 |
| **B 指纹/降级** | [235](../_archive/fixed_bugs/BUG-235-source-fingerprint-includes-dev-readme.md) / [236](../_archive/fixed_bugs/BUG-236-allow-stale-no-reason.md) | dev README 误入指纹；`--allow-stale` 无理由仍绿 | 从 `PACKAGE_SOURCE_FILES` 移除 dev `README.md`（保留 `README.shipped.md`）；`--allow-stale=理由` 必填，CI 禁止 |
| **C catalog 不可读** | [238](../_archive/fixed_bugs/BUG-238-catalog-unreadable-throws.md) / [239](../_archive/fixed_bugs/BUG-239-catalog-unreadable-final-silent.md) | plainFileProblem 不查可读；读点无 catch | meta/ledger 读取 try/catch → warning + 无 meta/空账本；final `accessSync(R_OK)` 失败 → warning + 无 final |
| **D presence 部分 wire** | [240](../_archive/fixed_bugs/BUG-240-team-event-reopens-in-progress.md) / [241](../_archive/fixed_bugs/BUG-241-presence-unknown-phase-diverges.md) / [242](../_archive/fixed_bugs/BUG-242-presence-message-content-missing.md) | 状态序只保护 completed；两读模型各写映射；content 假设数组 | 缺 revision 按 pending→in_progress→completed→deleted 状态序只进不退；事件板与 live 共用 `presenceStatusFromPhase`（active 显式 durable inactive）；`firstText` 接受 undefined/非数组 → `''` |

**次序 = A/B(检查器) → C/D(运行态) → 重打 `_dist` → 真入口**：
先补 checker 的声明面并让合成/真实包红→绿；再修指纹/降级；C/D 用临时 companyHome + 纯函数最小输入。证据口径 = 先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；A/B = `pnpm test tests/repo/release/shipped-shape.spec.ts` + `pnpm release:shape`；C = `pnpm test tests/host/ledger/catalog.spec.ts`；D = `pnpm test tests/lib/presence/presence-board.spec.ts`。

**终点** = C15 10 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent（独立盲审）` + `## 修复证据`；`pnpm verify`/`test`/`typecheck`/`coverage:ratchet` 绿；`_dist` 重打且 `release:shape` 绿。BUG-212 已挂起（见 suspended_bugs）。

**收口（2026-11-18）**：10 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `56e4f986`。
`pnpm release --prepare` ALL PASS（shipped-shape 137 entries）；`release:shape` PASS；`company-entry`/`client-load` ALL PASS；`pnpm test` 262 files / 2252 tests；`verify`/`typecheck`/`lint`/`coverage:ratchet`（200 文件）绿。
盲审 B1（seed 源漏收）/B2（组合目标空文件）已修；S1–S5 已记录/处置。
共享机制决定 = [shipped key closure Note](../../notes/archived/process/2026-11-18-shipped-key-closure-and-unreadable-inputs.md)。

## 2026-11-18 C15 修复后门禁的新面 + 不可读/部分输入

**用户指令（2026-11-18）**：「bug 都修好了只剩一个，再来一轮，至少 10 个，尤其找发虚领域」——本组 10 张已于 2026-11-18 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；证据 = [C15 卡](../_archive/settled_issues/2026-11-18-guard-closure-and-unreadable-inputs.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A 关键件/集合完整性 | [233](../_archive/fixed_bugs/BUG-233-required-shipped-misses-runtime-content.md) / [234](../_archive/fixed_bugs/BUG-234-preset-set-completeness-unchecked.md) / [237](../_archive/fixed_bugs/BUG-237-required-shipped-empty-file.md) | REQUIRED 列表与集合断言只覆盖上一轮想到的形状 | 缺 template 仍绿；patch 裁到 6 条仍绿；空 charter 仍绿 | P2 ×3 |
| B 指纹/降级 | [235](../_archive/fixed_bugs/BUG-235-source-fingerprint-includes-dev-readme.md) / [236](../_archive/fixed_bugs/BUG-236-allow-stale-no-reason.md) | 指纹边界与降级理由无判据 | dev README 假过期；--allow-stale 无理由仍 PASS | P2 ×2 |
| C catalog 不可读 | [238](../_archive/fixed_bugs/BUG-238-catalog-unreadable-throws.md) / [239](../_archive/fixed_bugs/BUG-239-catalog-unreadable-final-silent.md) | 可读性不在坏形状判据 | meta/ledger 抛 EACCES；final 静默 present | P2 ×2 |
| D presence 部分 wire | [240](../_archive/fixed_bugs/BUG-240-team-event-reopens-in-progress.md) / [241](../_archive/fixed_bugs/BUG-241-presence-unknown-phase-diverges.md) / [242](../_archive/fixed_bugs/BUG-242-presence-message-content-missing.md) | 类型必填当运行必填；两读模型不同映射 | in_progress 被打回；未知 phase 分叉；缺 content 抛 | P2 ×3 |

本组是 Round 103–104 的产出；真实 tarball/纯函数/临时 home 均已实跑，未修任何产品代码。

## 2026-11-18 修复交接（C14 守卫面 + 低置信运行态：BUG-223..232）

**用户指令（2026-11-18）**：「再来一波 _backlog/bugs 里面有最近 exploratory test 发现的 bugs，你琢磨一下，看看是否能系统性修起来。计划有了后 setup goal 逐步按 REPO 的流程来推进。」——本句即本轮授权（材料性：发布门禁/source shape、presence/catalog 运行态、docs 合同；留痕 = 批次 Note `notes/archived/process/2026-11-18-shipped-shape-closure-and-low-confidence-runtime.md`）。BUG-212 已挂起（见 suspended_bugs）。

十张不是十个症状，是**上一轮修复造出的新判据面** + **四个低置信运行态**：
A 组是 `shipped-shape` 只拒 C13 见过的形状（glob/content/无扩展名目录/patch 目标）；B 组是真实 tarball 检查只在 release 且不比对源码；C/D 是 presence/catalog 对「缺字段、缺 revision、坏形状」的静默。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A checker 闭包** | [223](../_archive/fixed_bugs/BUG-223-shipped-shape-globs-unchecked.md) / [224](../_archive/fixed_bugs/BUG-224-shipped-shape-text-face-misses-content.md) / [225](../_archive/fixed_bugs/BUG-225-shipped-shape-extensionless-dev-paths.md) / [226](../_archive/fixed_bugs/BUG-226-shipped-shape-bundle-patch-unchecked.md) | `files` glob/TEXT_FACE/DEV_PATH/patch 目标只覆盖上次样本 | checker 对每个 glob 求至少 1 命中；content/presets 关键件在；`dsh.bundle.patch` 目标逐个在 entries；TEXT_FACE 加 content；无扩展名目录 dev 路径按「仓库根前缀 + 路径形状」判，tools/pre-execute/tools/skills/tests/simulation 白名单 |
| **B 新鲜度/接线** | [227](../_archive/fixed_bugs/BUG-227-release-shape-stale-dist.md) / [228](../_archive/fixed_bugs/BUG-228-shipped-shape-not-in-verify.md) | `release:shape` 不读源码指纹；真实 tarball 检查只在 release | `release:shape` 比对 `sourceFingerprint`（不等即红，`--allow-stale` 显式降级）；新增 `checkSourceShape` spec，进 `pnpm test`/coverage:ratchet，覆盖 README.shipped/presets/cordis/content/patch 目标；`README.shipped` 的 coveredBy 指向真执行它的步骤 |
| **C presence 读模型** | [229](../_archive/fixed_bugs/BUG-229-diff-activity-partial-view.md) / [230](../_archive/fixed_bugs/BUG-230-team-event-overrides-missing-revision.md) | 类型必填当运行必填；缺 revision 无判据 | `diffActivity` 对 members/tasks `?? []`；`teamWithEventTasks` 在投影 revision 缺失时保留投影（不让旧事件覆盖 completed）；补最小输入负例 |
| **D catalog 派生** | [231](../_archive/fixed_bugs/BUG-231-catalog-silent-symlink-dir.md) / [232](../_archive/fixed_bugs/BUG-232-catalog-empty-slug.md) | 坏形状静默 | 子目录 symlink → warning + 不纳入；`slug` 空/空白 → 回退目录名 + warning；补临时 home 负例 |

**次序 = A(红) → A 实现 → B → C/D → 重建 `_dist` → 真入口**：
先让 checker 对 C14 的合成包/旧 tarball 红，再补闭包；B 用同一 checker 的 source 面 + fingerprint；C/D 是独立纯函数/盘面修复。证据口径 = 先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；每卡红/绿写同一条可执行命令（A/B = `pnpm test tests/repo/release/shipped-shape.spec.ts` 与 `pnpm release:shape`；C = `pnpm test tests/lib/presence/presence-board.spec.ts`；D = `pnpm test tests/host/ledger/catalog.spec.ts`）。

**终点** = C14 10 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent（独立盲审）` + `## 修复证据`；`pnpm verify`/`test`/`typecheck`/`coverage:ratchet` 绿；`_dist` 重打且 `release:shape` 绿。BUG-212 已挂起（见 suspended_bugs）。

**收口（2026-11-18）**：10 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `87d8b15d`。
`pnpm release --prepare` ALL PASS（shipped-shape 137 entries）；`release:shape` PASS；`company-entry`/`client-load` ALL PASS；`pnpm test` 262 files / 2236 tests；`verify`/`typecheck`/`lint`/`coverage:ratchet`（200 文件）绿。
盲审 B1（README.shipped 不在 sourceFingerprint）已修：`PACKAGE_SOURCE_FILES` 纳入它，重打后 fingerprint 变化；S1–S5 已处置。
共享机制决定 = [shipped shape closure Note](../../notes/archived/process/2026-11-18-shipped-shape-closure-and-low-confidence-runtime.md)。

## 2026-11-18 C14 修复后的守卫面 + 低置信运行态

**用户指令（2026-11-18）**：「你找那 bug 都修好了，咱们再来一轮，至少抓到 10 个再停下来，尤其找那些你心里比较发虚的领域」——本组 10 张已于 2026-11-18 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；证据 = [C14 低置信卡](../_archive/settled_issues/2026-11-18-low-confidence-runtime-exploratory.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A 新 checker 面 | [223](../_archive/fixed_bugs/BUG-223-shipped-shape-globs-unchecked.md) / [224](../_archive/fixed_bugs/BUG-224-shipped-shape-text-face-misses-content.md) / [225](../_archive/fixed_bugs/BUG-225-shipped-shape-extensionless-dev-paths.md) / [226](../_archive/fixed_bugs/BUG-226-shipped-shape-bundle-patch-unchecked.md) | checker 只拒 C13 当时见过的形状 | files glob / content 文本面 / 目录级 dev 路径 / bundle.patch 四类空绿 | P2 ×4 |
| B 发布新鲜度/接线 | [227](../_archive/fixed_bugs/BUG-227-release-shape-stale-dist.md) / [228](../_archive/fixed_bugs/BUG-228-shipped-shape-not-in-verify.md) | 真实 tarball 检查只在 release，且不比对源码 | 旧 `_dist` PASS；source 泄漏过 verify/pre-push | P2 ×2 |
| C 读模型 | [229](../_archive/fixed_bugs/BUG-229-diff-activity-partial-view.md) / [230](../_archive/fixed_bugs/BUG-230-team-event-overrides-missing-revision.md) | 类型必填当运行必填；缺 revision 无判据 | 部分视图抛错；旧事件覆盖 completed | P2 ×2 |
| D catalog 派生 | [231](../_archive/fixed_bugs/BUG-231-catalog-silent-symlink-dir.md) / [232](../_archive/fixed_bugs/BUG-232-catalog-empty-slug.md) | 坏形状静默 | symlink 子目录消失；空 slug 当已声明 | P2 ×2 |

本组是 Round 100–101 的产出；10 张已于 2026-11-18 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)。

## 2026-11-17 C13 运行时/发布面分离（focus v8）

**用户指令（2026-11-17）**：「我们不少脚本/代码，其实发布到运行时的不应该那么多，运行时的代码/脚本不应该依赖开发时刻的脚本，比如测试、设置环境等未来测试/验证什么的……沿着这个方向探索探索挖掘挖掘，再来一轮，至少 10 个」——本组 10 张已于 2026-11-17 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；证据 = [C13 探索卡](../_archive/settled_issues/2026-11-17-runtime-shipped-boundary-exploratory.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A tarball 内容 | [213](../_archive/fixed_bugs/BUG-213-tarball-ships-type-dts-majority.md) | `files` 把类型面当运行时面 | 135 个 `.d.ts` vs 2 个运行时 JS | P2 |
| B package metadata | [214](../_archive/fixed_bugs/BUG-214-shipped-prepack-missing-scripts.md) / [219](../_archive/fixed_bugs/BUG-219-shipped-devdeps-workspace-protocol.md) | dev lifecycle/元数据泄漏进发布 manifest | `prepack` 指不存在的 scripts；`workspace:*` 让解包 npm 安装失败 | P2 ×2 |
| C 运行时 import | [217](../_archive/fixed_bugs/BUG-217-client-inject-missing-primitives.md) / [221](../_archive/fixed_bugs/BUG-221-client-inject-over-declared.md) / [222](../_archive/fixed_bugs/BUG-222-client-react-not-declared.md) | client 声明不是从 bundle require 派生 | 缺 primitives/react，过报 8 条 inject | P2 ×3 |
| D shipped 文本 | [215](../_archive/fixed_bugs/BUG-215-shipped-readme-dev-links.md) / [216](../_archive/fixed_bugs/BUG-216-shipped-comments-dev-paths.md) | README/注释按仓库树写 | README 5/5 链接断；76 处 dev 路径 | P2 ×2 |
| E 安装形状 | [218](../_archive/fixed_bugs/BUG-218-readme-pnpm-runtime-prereq.md) / [220](../_archive/fixed_bugs/BUG-220-sourcemap-url-missing-maps.md) | 安装前置/产物清单与运行时面不一致 | pnpm 成运行时前置；sourceMappingURL 无 map | P2 ×2 |

本组是 Round 97–99 的产出；tarball/解包/假 module table 均已实跑，未修任何产品代码。

## 2026-11-17 C12 归属波次探索（focus v7）

**用户指令（2026-11-17）**：「利用这个思路做 exploratory test……找到差不多10来个的时候收手，bug直接报，别试图去修整这些bug」——本组 10 张已于 2026-11-17 全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；证据 = [探索卡](../_archive/settled_issues/2026-11-17-ownership-wave-exploratory.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A oracle 判别力 | [202](../_archive/fixed_bugs/BUG-202-refactor-drift-title-hash-and-duplicate-mask.md) | `--hashes` 只取 `titlePath`；`--compare` 用集合差 | 改断言仍报零测试体改动；重复测试删一条仍报零删除 | P2 |
| B 覆盖率地板 | [203](../_archive/fixed_bugs/BUG-203-coverage-ratchet-rename-resets-floor.md) / [204](../_archive/fixed_bugs/BUG-204-ledger-branches-floor-cold-only.md) | 单一基线同时服务暖/冷形状；改名只发 note | 改名重置高地板；ledger 暖树留 6 点盲区 | P2 ×2 |
| C 守卫扫描面 | [205](../_archive/fixed_bugs/BUG-205-live-pointer-faces-miss-moved-libs.md) | `FACES` 手写清单未随 63 个 lib 搬家扩面 | 新家注释里的死 spec 不扫 | P2 |
| D 证据执行 | [206](../_archive/fixed_bugs/BUG-206-coveredby-evidence-does-not-execute.md) | `coveredBy` 是声明，不是执行证据 | 探针/工具入口坏了 pre-push 仍绿 | P2 |
| E 退役登记 | [207](../_archive/fixed_bugs/BUG-207-retired-path-misses-wave-renames.md) | 退役前缀表是手写数组，未随 77 renames 更新 | 脚本注释里的旧家仍称「零残留」 | P2 |
| F 依赖图 | [208](../_archive/fixed_bugs/BUG-208-face-boundaries-computed-imports.md) | 只消费字面量 import；checks/probes lib 无图守卫 | 计算型反向 import 可绕过归属方向 | P2 |
| G live 声明 | [209](../_archive/fixed_bugs/BUG-209-live-declarations-stale-after-split.md) | 手写面表/件数无生成器 | tests/README 的 lib→replay 与 Note 件数仍按旧树 | P2 |
| H shipped 面 | [210](../_archive/fixed_bugs/BUG-210-shipped-comments-dev-only-paths.md) | 只清旧家，未区分 dev-only 同源说明 | 安装包里注释指向不存在的 tools/lib | P2 |
| I 归属规则 | [211](../_archive/fixed_bugs/BUG-211-tools-readme-lib-purity-contradiction.md) | 纯度句未随 probe/ 纳入 lib 更新 | 「lib 不启动进程」与 probe-web 矛盾 | P2 |

本组是 Round 94–96 的产出；9 条安装形状 lane、7 件 analyze 探针与 `smoke:all` 已实跑 PASS；10 张已于 2026-11-17 修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；clean worktree 未跑，见探索卡。

## 2026-11-16 修复交接（根因组 A–E：BUG-192..201）

**用户指令（2026-11-16）**：「_backlog/bugs 这里头又有不少当借助 exploratory test 发现的 bug，你系统性地看一看，考虑考虑怎么修复，他们给你 setup goal 目标是修复所有的 bug，你有足够的预算」——本句即本轮授权（材料性：新增结构门禁 `surface-coverage`、pre-push fail-closed 行为、各守卫 spec 的判据面；留痕 = 一篇批次 Note）。
终点 = 活跃清单清零、10 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent（独立盲审）` 与 `## 修复证据`（改动面/红/绿/提交）齐。

这十张是 Round 93 的产出，**共同根因**：上一轮守卫把「判据面」写成**上次出事的样本 / 后缀 / 文件清单**，不是载体的全集；选择器边界又让缺口不可见（unseen 不阻断、`--paths` 不归一、证据标签不可执行）。判据名 > 判据面 = 与 BUG-186 同族的假绿。

| 组 | 卡 | 同一根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 面规则/选择器** | [192](../_archive/fixed_bugs/BUG-192-surface-rules-tracked-path-completeness.md) / [199](../_archive/fixed_bugs/BUG-199-pre-push-unseen-exits-zero.md) / [201](../_archive/fixed_bugs/BUG-201-pre-push-paths-dot-prefix-unseen.md) | 完备性只抽样；未分类不阻断；入口不归一 | 新门禁 `checks/gates/surface-coverage.mjs`（`git ls-files` 全集）+ 19 条路径登记；pre-push 对 `unseen` 退出非零；`--paths` 归一 `./`/反斜杠/`a//b` |
| **B 阈值键** | [193](../_archive/fixed_bugs/BUG-193-vitest-threshold-guard-accepts-directory.md) | 「命中真实文件」只查 `existsSync` | 三个守卫统一 `statSync().isFile()`（阈值 / 活指针 / 构建字面量）；负例 = 目录键红 |
| **C 活指针守卫** | [194](../_archive/fixed_bugs/BUG-194-live-pointer-guard-misses-js-source.md) / [195](../_archive/fixed_bugs/BUG-195-live-pointer-guard-misses-presets-skills.md) | 载体后缀/集合是白名单 | 源码面补 `.js/.mjs`；新增 `presets/**` 与 `.agents/skills/**` 两面；`FACES` 单一表 |
| **D 文档/构建字面量守卫** | [196](../_archive/fixed_bugs/BUG-196-typecheck-claim-guard-misses-checks-readme.md) / [197](../_archive/fixed_bugs/BUG-197-built-path-guard-misses-docs-ts.md) / [198](../_archive/fixed_bugs/BUG-198-built-path-guard-false-red-js-source.md) | 扫描面按上次事故文件；源码候选只认 `.ts/.tsx` | 计数面补 checks / run / runtime 的 README + `.agents/skills`；构建字面量面扩到 live 文本（md/ts/tsx/mjs/js/sh/yml）；源码候选补 `.js/.mjs` |
| **E 证据标签** | [200](../_archive/fixed_bugs/BUG-200-coveredby-coverage-ratchet-not-executable.md) | 人读标签 ≠ 可执行命令 | 词表标签改 `coverage:ratchet` + spec 断言每条标签都是 `package.json` 脚本 |

**次序 = B → E → C → D → A**：B/E 是单点（文件类型、标签可执行）；C/D 扩载体面互相独立；A 最后落——它把 pre-push 改成 fail-closed 并新增全 tracked 门禁，blast radius 最大，必须在其余判据先绿时才收紧。
**证据口径**：先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；每卡红/绿写同一条可执行命令。

**收口（2026-11-16）**：10 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `34f84fd2`。
`pnpm test` 253 files / 2153 tests、`verify` ALL PASS（新门禁 surface-coverage ×1900+、gate 总数 75）、`typecheck`/`lint`/`dup`/`smoke:fast`/`test:checks` 全绿、`coverage:ratchet` PASS（asset-lanes 98.33 / backlog-liveness 93.89 分支覆盖，均高于基线）。
共享机制决定与输掉的方案 = [守卫判据面 Note](../../notes/implemented/process/2026-11-16-guard-surfaces-not-samples.md)。

## 2026-11-16 C11 二轮探索（修复后的守卫面）

**用户指令（2026-11-16）**：「你发现的 bug 全全修好了……我需要你继续这样一口气能继续 exploratory test 找到 10 个 bug」——本组 10 张全部 `调查中`，只开卡不修；证据 = [探索卡 Round 93](../_archive/settled_issues/2026-11-12-deep-surface-continuous-bug-hunt.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A 面规则/选择器 | [192](../_archive/fixed_bugs/BUG-192-surface-rules-tracked-path-completeness.md) / [199](../_archive/fixed_bugs/BUG-199-pre-push-unseen-exits-zero.md) / [201](../_archive/fixed_bugs/BUG-201-pre-push-paths-dot-prefix-unseen.md) | 完备性 spec 只抽样；unseen 不阻断；入口不归一 | 19 条 tracked 路径 unseen；未分类可 push；`./` 前缀假阴性 | P2 ×3 |
| B 阈值键 | [193](../_archive/fixed_bugs/BUG-193-vitest-threshold-guard-accepts-directory.md) | 「命中真实文件」只查 existsSync | 目录键仍绿，阈值失效 | P2 |
| C 活指针守卫 | [194](../_archive/fixed_bugs/BUG-194-live-pointer-guard-misses-js-source.md) / [195](../_archive/fixed_bugs/BUG-195-live-pointer-guard-misses-presets-skills.md) | 守卫的载体后缀/集合不完备 | `.js` 源码与 presets/skills 里的旧 spec 路径仍绿 | P2 ×2 |
| D 文档/构建字面量守卫 | [196](../_archive/fixed_bugs/BUG-196-typecheck-claim-guard-misses-checks-readme.md) / [197](../_archive/fixed_bugs/BUG-197-built-path-guard-misses-docs-ts.md) / [198](../_archive/fixed_bugs/BUG-198-built-path-guard-false-red-js-source.md) | 扫描面按白名单；sourceCandidates 只认 .ts/.tsx | 导航文档/文档字面量漏扫；合法 `.js` 产物假红 | P2 ×3 |
| E 证据标签 | [200](../_archive/fixed_bugs/BUG-200-coveredby-coverage-ratchet-not-executable.md) | 人读标签 ≠ 可执行命令 | `coverage-ratchet` 照跑即失败 | P2 |

## 2026-11-16 修复交接（根因组 A–D：BUG-184..191）

**用户指令（2026-11-16）**：「_backlog/bugs 这里头有不少当借助 exploratory test 发现的 bug，你系统性地看一看，考虑考虑怎么修复，他们给你 setup goal 目标是修复所有的 bug，你有足够的预算」——本句即本轮授权（材料性：docs 合同 `docs/testing.md` + `notes/implemented` 活文档 + pre-push 面规则；留痕 = 一篇批次 Note）。
终点 = 活跃清单清零、8 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent（独立盲审）` 与 `## 修复证据`（改动面/红/绿/提交）齐。

这八张是 C11 首轮的产出，**共同根因**：三批纯搬移（`29ae8c94` tests 分轴 → `1eb14f46` src↔tests 对齐 → `57d34a34` tools 四组）之后，静态 import 之外的四类消费者——配置键（阈值 / 面规则）、动态 import 字面量、注释与 Note 里的路径、文档里的手写计数——没有随迁，而门禁的扫描面不覆盖它们；消费者对未命中一律静默。

| 组 | 卡 | 同一根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 验证面静默失效** | [184](../_archive/fixed_bugs/BUG-184-vitest-coverage-thresholds-stale-host-paths.md) / [186](../_archive/fixed_bugs/BUG-186-pre-push-surface-rules-miss-src-lib-tools.md) | 配置注册表随文件搬移漂移，消费者对缺失键/未命中静默 | 阈值键改现行路径 + `tests/repo/budget/vitest-coverage-thresholds.spec.ts`；`SURFACE_RULES` 补 `src/lib → replay`、其余面用 `coveredBy` 申报无条件证据 + `selectSurfaces` 返回 `covered/unseen` + `asset-lanes.spec.ts` 覆盖面判据 |
| **B 真入口** | [185](../_archive/fixed_bugs/BUG-185-replay-lane-stale-built-presence-import.md) | 构建产物路径字面量未随 src/lib 分组更新 | replay 动态 import 指到 `lib/types/lib/presence/presence.js` + `tests/repo/structure/built-path-literals.spec.ts` |
| **C 活指针** | [187](../_archive/fixed_bugs/BUG-187-module-comments-stale-spec-paths.md) / [188](../_archive/fixed_bugs/BUG-188-implemented-note-ui-surface-stale-command.md) / [189](../_archive/fixed_bugs/BUG-189-implemented-note-generic-english-stale-path.md) / [190](../_archive/fixed_bugs/BUG-190-candidate-scan-comment-stale-spec.md) | spec 搬移/退役后，注释与决策记忆里的路径未更新；门禁不扫这些载体 | 5 条源码注释 + 2 条 Note + 1 条 audit 注释改现行家 + `tests/repo/docs/live-pointer-paths.spec.ts`（src / notes/implemented / checks/audit 三面） |
| **D 文档计数** | [191](../_archive/fixed_bugs/BUG-191-typecheck-coverage-counts-stale-docs.md) | 会漂的分数字面量无单一来源 | 两处 `x/y spec` 改成 include 减 exclude 公式 + `tests/repo/docs/typecheck-coverage-claim.spec.ts` |

**次序 = B → A1 → A2 → C → D**：B 是 P1 真入口（确定性红）；A1 是 A2 的同类存量（配置键）；A2 用 A1 的「登记表必须命中消费者」语义扩到面规则；C、D 独立但共用同一「活载体不在扫描面」诊断。共享机制决定一篇 Note，独立机械修复用 commit——本批只剩一篇批次 Note。
噪声/陷阱：**不**把 weekly 慢档（company-entry / release）塞进 pre-push——`company-entry` 要 `_dist` tarball（缺则 exit 2）且 ~1–2 min，成本边界与开发树可用性都否掉它；无额外 lane 的面写 `coveredBy`（词表 + hook 原文核对），不写空规则。
**证据口径**：先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；每卡红/绿写同一条可执行命令。

**收口（2026-11-16）**：8 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `713acc60`。
`pnpm test` 253 files / 2145 tests、`verify` ALL PASS、`typecheck`/`lint`/`dup`/`smoke:fast`/`test:checks` 全绿、`coverage:ratchet` PASS（asset-lanes 98.33 / backlog-liveness 93.89 分支覆盖，均高于基线）、`node checks/lanes/replay.e2e.mjs` ALL PASS。
共享机制决定与输掉的方案 = [搬移副作用 Note](../../notes/implemented/process/2026-11-16-move-side-effects-and-live-pointers.md)。

## 2026-11-15 C11 搬移副作用探索（focus v6）

**用户指令（2026-11-15）**：「用这个新的 exploratory test 来做寻找 bug……找到 bug 就直接报，希望你能找到七八个吧」——本组 8 张全部 `调查中`，只开卡不修；证据 = [探索卡 Round 92](../_archive/settled_issues/2026-11-12-deep-surface-continuous-bug-hunt.md)。

| 组 | 卡 | 共同根因 | 一句话 | 级别 |
|---|---|---|---|---|
| A 验证面静默失效 | [184](../_archive/fixed_bugs/BUG-184-vitest-coverage-thresholds-stale-host-paths.md) / [186](../_archive/fixed_bugs/BUG-186-pre-push-surface-rules-miss-src-lib-tools.md) | 配置注册表（阈值键 / 面规则）未随搬移扩面，消费者对未命中静默 | 5 个覆盖率阈值死键；pre-push 对 src/lib / tools 零真入口 | P2 ×2 |
| B 真入口 | [185](../_archive/fixed_bugs/BUG-185-replay-lane-stale-built-presence-import.md) | 构建产物路径字面量未随 src/lib 分组更新 | replay 车道确定性 MODULE_NOT_FOUND | P1 |
| C 搬移后活指针 | [187](../_archive/fixed_bugs/BUG-187-module-comments-stale-spec-paths.md) / [188](../_archive/fixed_bugs/BUG-188-implemented-note-ui-surface-stale-command.md) / [189](../_archive/fixed_bugs/BUG-189-implemented-note-generic-english-stale-path.md) / [190](../_archive/fixed_bugs/BUG-190-candidate-scan-comment-stale-spec.md) | spec 搬移/退役后，注释/Note/审计脚本里的路径未更新；门禁不扫这些载体 | 3 条模块头注 + 2 条 Note + 1 条 audit 注释 | P2 ×4 |
| D 文档计数 | [191](../_archive/fixed_bugs/BUG-191-typecheck-coverage-counts-stale-docs.md) | 会漂的分数字面量无单一来源 | 两份 live 文档停在 227/245、226/244（实测 231/249） | P2 |

## 2026-11-14 focus v5 探索（post-fix 3）

**用户指令（2026-11-14）**：「你发现的问题全修好了，继续往前，Exploratory test去寻找更多的bug」——本组 8 张全部 `调查中`，只开卡不修；证据 = [探索卡 Round 91](../_archive/settled_issues/2026-11-12-deep-surface-continuous-bug-hunt.md)。

| 组 | 卡 | 一句话 | 级别 |
|---|---|---|---|
| A 共享形状层 | [176](../_archive/fixed_bugs/BUG-176-json-fence-example-extracted.md) / [181](../_archive/fixed_bugs/BUG-181-multiline-code-span.md) | 围栏示例 JSON 盖过真账本；跨行 code span 里的标题被当定义 | P2 ×2 |
| B 三态/平台路径 | [179](../_archive/fixed_bugs/BUG-179-internal-dotdot-over-rejected.md) / [180](../_archive/fixed_bugs/BUG-180-walk-company-dirs-windows-dotdot.md) | 内部 `..` 误杀；Windows `..\` 绕过 `..` 闸 | P2 / P1 |
| C fix-evidence 边界 | [177](../_archive/fixed_bugs/BUG-177-fix-evidence-valid-command-forms.md) / [178](../_archive/fixed_bugs/BUG-178-fix-evidence-section-in-code-block.md) / [182](../_archive/fixed_bugs/BUG-182-fix-evidence-noop-commands.md) | 合法命令被拒；代码块里的节标题截错；空操作命令也过 | P2 ×3 |
| D notes-tree 根 | [183](../_archive/fixed_bugs/BUG-183-notes-root-symlink-followed.md) | `notes/` 根本身是 symlink 仍被跟随 | P2 |

## 2026-11-14 修复交接（根因组 A–D：BUG-176..183）

**用户指令（2026-11-14）**：「你看，又发现了一些bug，你系统性地思考完了之后，看看怎么处理吧」。
本句即本轮授权（材料性：company-pack 公开行为 + 门禁判据 + docs），留痕 = Note。
终点 = 活跃清单清零、8 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent` 与 `## 修复证据` 齐。

这八张是**同一批层被推到边界后再推一层**：形状层的「容器/跨行」、路径层的「分隔符/规范化」、门禁读卡与命令解析。

| 组 | 卡 | 同一根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 形状层容器与跨行** | [176](../_archive/fixed_bugs/BUG-176-json-fence-example-extracted.md) / [181](../_archive/fixed_bugs/BUG-181-multiline-code-span.md) | `extractJsonBlock` 仍整篇找第一个 json 块（围栏示例先命中）；code span 只在单行找闭合 | `scanDocumentDetailed` 产出**顶层围栏块**（info + content + 行号），`extractJsonBlock` 只取顶层 json 块；行内代码状态跨行维护（EOF 无闭合按字面） |
| **B 路径段语义** | [179](../_archive/fixed_bugs/BUG-179-internal-dotdot-over-rejected.md) / [180](../_archive/fixed_bugs/BUG-180-walk-company-dirs-windows-dotdot.md) | `..` 判定从「全拒绝」到「只按 `/` 切」：内部 `..` 被误杀、Windows `..\` 又漏判 | 平台无关分隔符切段 + 栈式消解：栈空再遇 `..` 才 unsafe，内部 `..` 规范化后照常走 |
| **C fix-evidence 读卡与命令** | [177](../_archive/fixed_bugs/BUG-177-fix-evidence-valid-command-forms.md) / [178](../_archive/fixed_bugs/BUG-178-fix-evidence-section-in-code-block.md) / [182](../_archive/fixed_bugs/BUG-182-fix-evidence-noop-commands.md) | 命令解析不认 `run`/`--filter`/`--import` 的值；节标题不区分围栏；空操作命令（`sh -c`/`git`/任意 `node` 文件）也能过 | 按命令语法解析「选项+值 / script / path」；节标题只在非围栏行匹配；拒绝 `sh -c`/`git`，`node`/`sh` 目标限定在测试/工具面 |
| **D notes 根** | [183](../_archive/fixed_bugs/BUG-183-notes-root-symlink-followed.md) | 子条目 symlink 拦了，根没拦；`statSync` 跟随链接 | 两处入口先 `lstat` 判 `notes` 根：symlink → 红；status 不跟随 |

**次序 = A → B → C → D**：A 先把形状层的「容器/跨行」收成闭集；B 独立；C 用 A 的围栏语义做门禁读卡；
D 独立。**证据口径**：先落代码提交拿 sha → 再归档补 `## 修复证据`；红/绿同一条可解析命令。

**收口（2026-11-14）**：8 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent` + `## 修复证据`（改动面/红/绿/提交）齐，
证据提交 = `8a95fc51`。`pnpm test` 247 files / 2074 tests、`test:checks` 5 PASS、`typecheck`/`lint`/`dup`/`verify` 全绿。
证据与未覆盖轴 = [Note](../../notes/archived/process/2026-11-14-shape-fences-and-gate-parsing.md)。

## 2026-11-14 focus v4 探索（post-fix 2）

**用户指令（2026-11-14）**：「继续再来……探索抓更多的bug」——本组 8 张全部 `调查中`，只开卡不修；证据 = [探索卡 Round 90](../_archive/settled_issues/2026-11-12-deep-surface-continuous-bug-hunt.md)。

| 组 | 卡 | 一句话 | 级别 |
|---|---|---|---|
| A 共享形状层边界 | [168](../_archive/fixed_bugs/BUG-168-markdown-inline-code-comment.md) / [169](../_archive/fixed_bugs/BUG-169-markdown-unclosed-comment.md) / [172](../_archive/fixed_bugs/BUG-172-split-table-row-double-backslash.md) / [173](../_archive/fixed_bugs/BUG-173-legacy-json-in-comment.md) | 行内代码 `<!--` 起注释；未闭合注释吞后文；`\\|` 不切列；注释里的 legacy JSON 仍解析 | P2 ×4 |
| B 三态读契约 | [170](../_archive/fixed_bugs/BUG-170-read-company-file-dotdot-subclass.md) | `../` 越界路径 missing 与 unsafe 子类不稳定 | P2 |
| C 新门禁覆盖 | [171](../_archive/fixed_bugs/BUG-171-fix-evidence-deletion-surface.md) / [174](../_archive/fixed_bugs/BUG-174-notes-tree-symlink-invisible.md) / [175](../_archive/fixed_bugs/BUG-175-fix-evidence-fake-command.md) | fix-evidence 拒删除型修复；notes-tree 忽略 symlink；假命令也能过 fix-evidence | P2 ×3 |

## 2026-11-14 修复交接（根因组 A–C：BUG-168..175）

**用户指令（2026-11-14）**：「_backlog/bugs 现有大量刚才经过exploratory test发现的bug，你全部扫描完之后，系统地思考思考如何修复它们，按照我们的研发流程」。
本句即本轮授权（材料性：company-pack 公开行为 + 门禁判据 + docs），留痕 = Note。
终点 = 活跃清单清零、8 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent` 与 `## 修复证据`（改动面/红/绿/提交）齐。

这八张全在**上一轮自己新建的层**上找边界：共享形状状态机、三态读契约、两道新门禁。

| 组 | 卡 | 同一根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 形状状态机** | [168](../_archive/fixed_bugs/BUG-168-markdown-inline-code-comment.md) / [169](../_archive/fixed_bugs/BUG-169-markdown-unclosed-comment.md) / [172](../_archive/fixed_bugs/BUG-172-split-table-row-double-backslash.md) / [173](../_archive/fixed_bugs/BUG-173-legacy-json-in-comment.md) | 共享层只处理了「块级容器」，没处理行内代码/未闭合/双转义；JSON 提取器另走原始文本 | `scanDocument` 增行内代码 span 与未闭合检测（`scanDocumentDetailed`）；`splitTableRow` 先 `\\` 后 `\|`；`extractJsonBlock` 吃注释掩码 |
| **B 三态子类** | [170](../_archive/fixed_bugs/BUG-170-read-company-file-dotdot-subclass.md) | `walkCompanyDirs` 对不存在的中间段早退，`..` 段没被判定，越界折成 missing | 逐段拒绝 `..`（越界一律 unsafe，missing 只表示「根内真没有」） |
| **C 新门禁** | [171](../_archive/fixed_bugs/BUG-171-fix-evidence-deletion-surface.md) / [174](../_archive/fixed_bugs/BUG-174-notes-tree-symlink-invisible.md) / [175](../_archive/fixed_bugs/BUG-175-fix-evidence-fake-command.md) | 门禁只按「文件存在/命令前缀」判，没覆盖删除、symlink、假命令 | 删除改由「提交 changed 列表」对账；notes-tree 遇 symlink 直接红；命令按 `package.json` scripts / 本地 bin / 路径真实性解析 |

**次序 = A → B → C**：A 先把共享层边界补齐（c 依赖同一形状语义）；B 独立；C 收尾门禁自身。
**证据口径**：按新流程「先落代码提交拿 sha → 再归档补 `## 修复证据`」；每卡红/绿写同一条可执行命令。

**收口（2026-11-14）**：8 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent` + `## 修复证据`（改动面/红/绿/提交）齐，
证据提交 = `d6aa860d`。`pnpm test` 247 files / 2072 tests、`test:checks` 5 PASS、`typecheck`/`lint`/`dup`/`verify` 全绿。
证据与未覆盖轴 = [Note](../../notes/implemented/bug-fix/2026-11-14-shape-state-machine-and-gate-edges.md)。

## 2026-11-14 focus v3 探索（post-fix 回归）

**用户指令（2026-11-14）**：「继续再来……探索抓更多的bug」——本组 8 张全部 `调查中`，只开卡不修；证据 = [探索卡 Round 89](../_archive/settled_issues/2026-11-12-deep-surface-continuous-bug-hunt.md)。

| 组 | 卡 | 一句话 | 级别 |
|---|---|---|---|
| A 文本形状层未共享 | [160](../_archive/fixed_bugs/BUG-160-req-check-raw-text-bom-fence.md) | `/req check` 仍读原始文本：BOM 缺头、围栏示例成幽灵需求 | P2 |
| B pre-push merge | [161](../_archive/fixed_bugs/BUG-161-pre-push-merge-commit-surface-skip.md) | 逐提交 `diff-tree` 漏 merge 提交的合并结果 | P1 |
| C PRD 结构容器/身份/格式 | [162](../_archive/fixed_bugs/BUG-162-prd-html-comments-parsed-as-definitions.md) / [164](../_archive/fixed_bugs/BUG-164-req-in-multiple-slices.md) / [165](../_archive/fixed_bugs/BUG-165-slices-escaped-pipe.md) / [166](../_archive/fixed_bugs/BUG-166-prd-changelog-format.md) | HTML 注释当定义；REQ 跨 slice 重复；转义竖线拆列；changeLog 日期/作者不校验 | P2 ×4 |
| D notes-tree lifecycle/日期 | [163](../_archive/fixed_bugs/BUG-163-notes-tree-rejected-status-unguarded.md) / [167](../_archive/fixed_bugs/BUG-167-notes-tree-invalid-calendar-date.md) | `rejected/` 状态行被跳过；日期只验形状不验日历 | P2 ×2 |

## 2026-11-14 修复交接（根因组 A–D：BUG-160..167）

**用户指令（2026-11-14）**：「能提交的先提交掉，然后你继续做。现在有新的一轮，又有新的bug上来了，准备修复新的bug吧」。
本句即本轮授权（材料性：company-pack 公开行为 + 门禁判据），留痕 = Note。
终点 = 活跃清单清零、8 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent` 与红→绿证据齐。

这八张是上一轮修复后的**回归扫**：四处仍是「同一事实有两个解释」，各收成一个来源：

| 组 | 卡 | 同一根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 文档文本形状层** | [160](../_archive/fixed_bugs/BUG-160-req-check-raw-text-bom-fence.md) / [162](../_archive/fixed_bugs/BUG-162-prd-html-comments-parsed-as-definitions.md) | `/prd check` 与 `/req check` 各有一套行假设；`prd-check` 的围栏状态没覆盖 HTML 注释 | 新 `lib/markdown-shape.ts`（归一化 + 围栏 + HTML 注释），两个命令同读；注释片段从行文本移除而不是只加一个 bool |
| **B push 范围** | [161](../_archive/fixed_bugs/BUG-161-pre-push-merge-commit-surface-skip.md) | merge 提交在 `diff-tree` 下没有输出，逐提交取变更漏掉合并结果 | `commitPaths()` 对 merge 用 `git diff <first-parent> <sha>`；非 merge 不变 |
| **C PRD 结构与字段** | [164](../_archive/fixed_bugs/BUG-164-req-in-multiple-slices.md) / [165](../_archive/fixed_bugs/BUG-165-slices-escaped-pipe.md) / [166](../_archive/fixed_bugs/BUG-166-prd-changelog-format.md) | 归属/表格/字段解析只验形状不验语义：REQ 可跨 slice、`\|` 不识别、changeLog 只看分三段 | slice 解析维护 `reqOwner`；`splitRow` 扫描转义；changeLog 校验真实日历 + 非空作者/变更 |
| **D notes-tree** | [163](../_archive/fixed_bugs/BUG-163-notes-tree-rejected-status-unguarded.md) / [167](../_archive/fixed_bugs/BUG-167-notes-tree-invalid-calendar-date.md) | 门禁声称覆盖全 lifecycle/全日期，实际漏 rejected 与日历语义 | lifecycle 循环含 `rejected` 并校验 `rejected` 状态词；日期做真实日历往返，生效比较用解析值 |

**次序 = B → A → C → D**：B 独立且 P1；A 先立共享扫描层（C 的三个解析器都改在同一文件，依赖它）；C 随后；
D 是独立门禁面。

**收口（2026-11-14）**：8 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent` + 红→绿证据齐、
`## 已修判定` 落卡。`pnpm test` 247 files / 2057 tests、`pnpm test:checks` 4 PASS、
`typecheck`/`lint`/`dup`/`verify` 全绿。证据与未覆盖轴 = [Note](../../notes/implemented/architecture/2026-11-14-shape-layer-and-structure-semantics.md)。


**上一轮收口**（2026-11-13 第四轮）：BUG-147..149 已迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；
BUG-150 复核不成立，迁 [settled_issues](../_archive/fixed_bugs/BUG-150-company-root-safety-spec-wrong-api-root.md)；
BUG-151 由 Safety 矩阵首跑发现，同轮修并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)。

## 2026-11-13 focus v2 探索（C8/C9/C10）

**用户指令（2026-11-13）**：「对，抓到bug之后不要改，直接报就行了」——本组 8 张全部 `调查中`，只开卡不修；证据 = [探索卡 Round 86](../_archive/settled_issues/2026-11-12-deep-surface-continuous-bug-hunt.md)。

| 组 | 卡 | 一句话 | 级别 |
|---|---|---|---|
| A PRD parser 形状 | [152](../_archive/fixed_bugs/BUG-152-prd-headings-crlf-bom.md) / [153](../_archive/fixed_bugs/BUG-153-prd-headings-fenced-code-blocks.md) | CRLF/BOM 假红；围栏示例被当定义 | P2 / P2 |
| B PRD gate 边界 | [154](../_archive/fixed_bugs/BUG-154-prd-gate-numbering-empty-value.md) / [155](../_archive/fixed_bugs/BUG-155-prd-gate-stale-session-cwd.md) / [156](../_archive/fixed_bugs/BUG-156-prd-gate-symlink-unreadable-fail-open.md) | numbering 空值放行；header cwd 与 present 分叉；symlink 不可读当旧动议 | P1 ×3 |
| C PRD 身份 | [157](../_archive/fixed_bugs/BUG-157-prd-duplicate-ac-slice-ids.md) | AC/slice 重号不判红 | P2 |
| D pre-push 范围 | [158](../_archive/fixed_bugs/BUG-158-pre-push-zero-sha-range.md) | 新分支只看 tip；删分支崩 | P1 |
| E client 错误环 | [159](../_archive/fixed_bugs/BUG-159-client-error-ring-empty-object-message.md) | `{}` 吞掉 event.message | P2 |



## 2026-11-14 修复交接（根因组 A–D：BUG-152..159）

**用户指令（2026-11-14）**：「_backlog/bugs 现有大量刚才经过exploratory test发现的bug，你全部扫描完之后，系统地思考思考如何修复它们，按照我们的研发流程」。
本句即本轮授权（材料性：company-pack 公开行为 + 命令面 + client UI），留痕 = Note。
终点 = 活跃清单清零、8 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡 `审查：agent` 与红→绿证据齐。

八张卡不是八个补丁，是**四个「两套事实」根因**——每处都是同一个功能的两个载体各有一套解释：

| 组 | 卡 | 同一根因 | 修法（唯一事实源） |
|---|---|---|---|
| **A 文档文本形状层** | [152](../_archive/fixed_bugs/BUG-152-prd-headings-crlf-bom.md) / [153](../_archive/fixed_bugs/BUG-153-prd-headings-fenced-code-blocks.md) / [157](../_archive/fixed_bugs/BUG-157-prd-duplicate-ac-slice-ids.md) | headings 解析器把「原始字节」当「文档结构」：行尾 CR/BOM 改文本、围栏示例改结构、重复 id 改身份 | 入口归一化（去 BOM / CRLF→LF）+ 围栏感知扫描（三反引号 / 三波浪号）+ AC/slice `seen` 集合；`prd-check.ts` 一套扫描层，三个消费者都读它 |
| **B 交付闸门的事实源** | [154](../_archive/fixed_bugs/BUG-154-prd-gate-numbering-empty-value.md) / [155](../_archive/fixed_bugs/BUG-155-prd-gate-stale-session-cwd.md) / [156](../_archive/fixed_bugs/BUG-156-prd-gate-symlink-unreadable-fail-open.md) | 闸门自带第二套判据：自己的 numbering 正则、自己的 cwd（header 而非 projection）、自己的「读不到就放行」 | numbering 复用 `numberingMarker()`（/req check 同源）；cwd 复用 `ctx.workingDirectory.ensure`（present 同源）；读取用 `readCompanyFileAt()` 三态（missing 才豁免，unsafe 一律 deny）并登记载体 |
| **C push 范围** | [158](../_archive/fixed_bugs/BUG-158-pre-push-zero-sha-range.md) | zero-SHA 被当成「没有范围」而不是「范围未知」：新分支只看 tip，删 ref 仍去 diff | remote 全零 = `rev-list <local> --not --remotes` 覆盖整个出站提交集；local 全零 = 跳过该 ref |
| **D client 错误文本** | [159](../_archive/fixed_bugs/BUG-159-client-error-ring-empty-object-message.md) | `JSON.stringify` 的 `{}` 真值短路了 `event.message`；跨 realm Error 也只被当普通对象 | `textOf` 先从对象取 `message`/`reason`/`name`，取不到才回退 JSON/未知 |

**次序 = B → C → A → D**：B 是 P1×3 且同一函数，先立「闸门与命令同源」的骨架；C 独立收口另一条 P1；
A 是同一解析层三张 P2，一次改完；D 独立。

**收口（2026-11-14）**：8 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent` + 红→绿证据齐，
`## 已修判定` 落卡。`pnpm test` 247 files / 2046 tests、`pnpm test:checks` 4 PASS、
`typecheck`/`lint`/`dup`/`verify` 全绿。证据与未覆盖轴 = [Note](../../notes/implemented/bug-fix/2026-11-14-eight-bug-second-sources.md)。

**2026-11-13 第三轮收口**：BUG-114..139、141..145 已迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；BUG-140 撤回 settled。

**2026-11-12 收口**：BUG-080..089 已迁 [fixed_bugs](../_archive/fixed_bugs/README.md)。

## 2026-11-13 修复交接（第四轮，根因组 G：BUG-147..149）

**用户指令（2026-11-13）**：「_backlog/bugs 这里又找到一堆bug……直到所有bug解决了」。三张 P1 同根：
**写 gate 与 residency 分离**——`exportGovernance` / bundle-manifest / cultivation-storage / revoke-journal /
upgrade log 仍直接拼 `.dsh-company`，根 symlink 时写到 workspace 外。本轮把它们全部迁到 `company-root`
（`ensureCompanyRoot/ensureCompanyDir/writeCompanyAtomic/readCompanyText`）并保留 write-gate；读面（bundle/
`readLedgerExport`）同步安全读。留痕 = Note。

**收口**：3 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；BUG-150 复核不成立（spec 已传 workspace，55 passed）迁 settled。`pnpm test` 240 files / 1896 tests、
`typecheck`/`lint`/`dup`/`verify` 全绿。证据 = [Note](../../notes/archived/bug-fix/2026-11-13-last-direct-writers.md)。

## 2026-11-13 修复交接（第三轮，根因组 A–F：BUG-114..145）

**用户指令（2026-11-13）**：「_backlog/bugs 这里又找到一堆bug……setup goal 静默，自主执行……直到所有bug解决了」；
本轮 30 张卡 + 期间新增 144/145，BUG-140 由探索复核撤回（测试选址，非产品缺陷）。本句即授权，留痕 = Note。
终点 = 活跃清单清零、卡全部迁 [fixed_bugs](../_archive/fixed_bugs/) 且 `审查：`/证据齐。

| 组 | 卡 | 同一根因 | 修法 |
|---|---|---|---|
| **A 状态根/形状** | 122/128/129/131/132/134/135/136/137/142/143/133/138/125 | `.dsh-company` 根/中间目录/叶子被 symlink 或文件替换，各自 join 后直读直写 | 共享 `company-root`（逐级 lstat + realpath + 原子写）；catalog/ledger/startup/bootstrap/命令统一 |
| **B 写 gate/lease** | 115/119/121/124/144 | lease 只在 boot 取一次；gate 靠调用点记得调 | `write-gate` + heartbeat token 校验 + 锁路径 lstat；旧写入口全接 gate |
| **C startup** | 120/123 | 坏 JSON 当 auto；危险 cwd 写盘 | `parseStartupSettingsState` + `resolveStartupWorkspace` + writable |
| **D 培养边界** | 117/127/130/139/141 | typed error 只在部分命令收口；adopt 可选短语缺参静默；verify 不看 revoked | 命令边界统一 catch；严格 adopt 形状；revoke 后拒 verify |
| **E 客户端/workflow** | 118/126/140/145 | 投影缺席/partial 崩；同名并发配对互换；任务板只信 store | null/partial 基座补 member；FIFO 配对；槽 projection 兜底 |
| **F 发布/导出** | 114/116 | 整目录替换删旧件；发布清单漏模板/共享 skill | staging 带旧件；must + release-smoke 断言 |

**收口**：`pnpm test` 238 files / 1827 tests、`typecheck`/`lint`/`dup`/`verify` 全绿。
证据与未验面 = [Note](../../notes/archived/bug-fix/2026-11-13-state-root-write-gate-sweep.md)。

## 2026-11-13 修复交接（第二轮，根因组 S1–S6：BUG-104..113）

**用户指令（2026-11-13）**：「_backlog/bugs 这里又找到一堆bug，系统性地思考好怎么把这些bug能修好吧 setup goal 静默，自主执行……直到所有bug解决了……我给你最多的轮次」。
本句即本轮授权（材料性：host/client 行为 + docs 合同 + 命令面），留痕 = Note。
终点 = 活跃清单清零、10 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/) 且 `审查：`/证据齐。

| 组 | 卡 | 同一根因 | 修法 |
|---|---|---|---|
| **S1 任务板 merge/流错误** | [104](../_archive/fixed_bugs/BUG-104-team-task-merge-no-revision-null-view.md) / [112](../_archive/fixed_bugs/BUG-112-team-task-unassign-keeps-old-owner.md) / [105](../_archive/fixed_bugs/BUG-105-stream-error-not-rendered-in-board-dag-tasks.md) | merge 无 revision/基座、owner 缺席语义错；流错误只有 Presence 渲染 | revision + null 基座 + 缺席清 owner；三页签统一 StreamErrorNotice |
| **S2 symlink 穿透** | [108](../_archive/fixed_bugs/BUG-108-catalog-symlink-final-outside.md) / [113](../_archive/fixed_bugs/BUG-113-command-doc-symlink-outside-workspace.md) | workspace 可写目录的 symlink 被跟随读 | `safe-file`：lstat 非 symlink + realpath 在 root；catalog + 三条命令统一 |
| **S3 持久化/导出原子性** | [110](../_archive/fixed_bugs/BUG-110-governance-export-rm-before-rename.md) / [111](../_archive/fixed_bugs/BUG-111-saved-workspace-non-atomic-write.md) | 先删再 rename；settings 直接写 | 整 exports staging + backup 回滚；saved temp+rename + corrupt 可诊断 |
| **S4 warnings 传播** | [109](../_archive/fixed_bugs/BUG-109-catalog-warnings-dropped-in-audit-present.md) | 新增 warnings 只有 boot 消费 | audit 回执计数 + present/回扫逐条 warn |
| **S5 路径空白** | [107](../_archive/fixed_bugs/BUG-107-deliverables-audit-multi-space-path.md) | split+join 折叠连续空格 | 取原始剩余串 |
| **S6 lease PID 复用** | [106](../_archive/fixed_bugs/BUG-106-lease-pid-reuse-blocks-writer.md) | 只用 PID 存活判 stale | heartbeat mtime + 过期接管 + warning |

**收口**：10 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；`pnpm test` 238 files / 1827 tests、
`typecheck`/`lint`/`dup`/`verify` 全绿。证据与未验面 = [Note](../../notes/implemented/bug-fix/2026-11-13-followup-bug-sweep.md)。

## 2026-11-13 修复交接（根因组 G1–G7：BUG-090..103）

**用户指令（2026-11-13）**：「_backlog/bugs 这里又找到一堆bug，系统性地思考好怎么把这些bug能修好吧」+
「setup goal 静默，自主执行……直到所有bug解决了」「bug数量众多，所以我给你最多的轮次……直到那个所有的bug解决了」。
本句即本轮授权（材料性：host 行为 + 随包内容 + docs 合同 + 命令面），留痕 = Note。
终点 = 活跃清单清零、14 张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/) 且 `审查：`/证据齐。

| 组 | 卡 | 同一根因 | 修法 |
|---|---|---|---|
| **G1 不可信 id 进路径** | [094](../_archive/fixed_bugs/BUG-094-bundle-manifest-id-path-traversal.md) / [102](../_archive/fixed_bugs/BUG-102-req-delivery-rule-path-traversal.md) | 模型可写 id 直接 `join` 进 home/pack 路径 | 单段 slug + residency 前缀 + 成员校验 |
| **G3 培养作用域/对账** | [090](../_archive/fixed_bugs/BUG-090-cultivation-revoke-unreachable-records-deletes-method.md) / [091](../_archive/fixed_bugs/BUG-091-cultivation-check-revoked-broken-unsafe.md) | home 方法层 vs workspace records；破坏性命令把空视图当全局空 | reachable 前置 + `--orphan` 显式确认；check 显式分 revoked/broken/invalid |
| **G2 存在≠可读** | [096](../_archive/fixed_bugs/BUG-096-deliverables-catalog-directory-eisdir.md) / [099](../_archive/fixed_bugs/BUG-099-deliverables-audit-nonexistent-final.md) | `existsSync` 当可读文件；审计不验当前对象 | `isFile()` + warnings + boot catch；audit 目标必须存在且是普通文件 |
| **G4 写入/迁移目标域** | [092](../_archive/fixed_bugs/BUG-092-cultivation-propose-empty-fields.md) / [093](../_archive/fixed_bugs/BUG-093-cultivation-legacy-migration-invalid-slug.md) | 工具入口只靠 schema required；迁移搬旧非法键 | trim 非空 + 往返校验；非法 slug 隔离 `.legacy-invalid/` |
| **G5 状态/事件配对** | [097](../_archive/fixed_bugs/BUG-097-workflow-runs-mispair-failed-call.md) / [098](../_archive/fixed_bugs/BUG-098-presence-pending-transition-shows-deleted.md) / [103](../_archive/fixed_bugs/BUG-103-tasks-tab-empty-despite-team-task-events.md) | 配对只看名字+顺序；状态迁移 else 兜底；任务板只信投影快照 | 用「产生 run 的证据」配对；状态显式分派；事件流补任务板 |
| **G6 发布失败路径/smoke** | [100](../_archive/fixed_bugs/BUG-100-export-dist-deletes-old-before-pack.md) / [101](../_archive/fixed_bugs/BUG-101-concurrent-home-smoke-stale-v2-and-lease-timing.md) | 先删后建；smoke 旧 schema + 单次快照 | staging→全成功再替换；smoke v3 + 轮询 lease |
| **G7 危险落点** | [095](../_archive/fixed_bugs/BUG-095-workspace-resolution-accepts-tmp-root.md) | 手写枚举漏 tmpdir | `dangerousRoots()` 从平台事实派生 |

**次序 = G1 → G3 → G2 → G4 → G5 → G6 → G7**（P1 先收口；同组先扫同类载体）。
**收口（2026-11-13）**：14 张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；`pnpm test` 236 files / 1788 tests、
`typecheck`/`lint`/`dup`/`verify` 全绿；`concurrent-home-smoke` 与 `release-smoke` ALL PASS。
证据与未验面 = [Note](../../notes/archived/bug-fix/2026-11-13-deep-surface-bug-sweep.md)。

## 2026-11-12 修复交接（根因组 W/L/F/V：BUG-080..089）

**用户指令（2026-11-12）**：「_backlog/bugs 都有不少bug，你好好看一看，我们怎么系统性地把这些bug给解决了，它终点是所有bug都得解决，想清楚了之后就set up一个goal」
本句即本轮授权（材料性：host 模型可见文案/行为 + client UI + 随包内容 + docs 合同 + `notes/implemented` 决定），留痕 = Note。
终点 = 本文件活跃清单清零、十张卡全部迁 [fixed_bugs](../_archive/fixed_bugs/) 且`审查：`与证据齐；`pnpm verify` / `pnpm test` / `pnpm typecheck` / `pnpm lint` 全绿。

十张卡同出 [启动策略 + wiki 回归/探索卡](../_archive/settled_issues/2026-11-12-startup-strategy-wiki-regression-exploration.md)（A1–A5 / H1–H13）。
按**根因**分四组，不逐症状打补丁：每组先定唯一事实源，再让所有载体消费它；每卡仍按「已修判定」留真红→绿证据。
逐卡修之前先做一次**同类载体扫描**（同组其它手写清单 / 词法路径 / 固定上限 / 整块排除面），把类修掉而不是只修点。

| 组 | 卡 | 同一根因 | 唯一事实源 / 修法 |
|---|---|---|---|
| **W workspace 权威与新鲜度** | [081](../_archive/fixed_bugs/BUG-081-strategy-panel-reads-session-workspace-command-writes-host.md) / [089](../_archive/fixed_bugs/BUG-089-boot-without-workspace-settings-not-injected.md) / [082](../_archive/fixed_bugs/BUG-082-strategy-panel-stale-wiki-check.md) | 同一份 `.dsh-company/startup.json` 有四处解释：面板按 Lead 会话盘读、命令/注入按 boot workspace、boot 无 workspace 时 section 根本不注册、派生 `wikiCheck` 无新鲜度契约 | 新增 `startupWorkspace(boot, agent)`：**会话 cwd 优先、boot 回退**，命令与 section 共用；section 无条件按 agent 注册并在 `agent/created` 补派生；派生检查带 `checkedAt`，过期只在「未刷新」态出现、绝不冒充当前可写/只读 |
| **F 盘上事实** | [084](../_archive/fixed_bugs/BUG-084-wiki-pointer-lexical-path-permission.md) / [085](../_archive/fixed_bugs/BUG-085-startup-options-read-limit-fixed-fixture.md) / [087](../_archive/fixed_bugs/BUG-087-wiki-template-copy-path-repo-only.md) | 用字符串/固定常量冒充盘上事实：词法路径判权限、64 行读上限对照内容增长、仓库相对路径给安装用户 | 权限判据 = 真实路径（`realpath`）+ `statSync().isFile()`；读上限从写方形状派生、截断 fail-loud + 内容预算门禁；模板按安装根给可执行路径，面板给当前部署的绝对路径 |
| **L 表达层单一源** | [080](../_archive/fixed_bugs/BUG-080-en-tab-title-map-missing-strategy.md) / [083](../_archive/fixed_bugs/BUG-083-company-settings-host-command-strings-mixed-language.md) | 页签/命令文案有第二份手写或单语载体：探针 `EN_TAB_TITLES`、host 命令 `description` / `SETTINGS_USAGE` / 未知字段错误 | 探针 en 标题从 `locales.ts` 同一份字典派生（不再手维护）；host 命令文案进同一字典、按语言注册/重注册；en 无 CJK 的 keyless 断言 |
| **V 验证面** | [088](../_archive/fixed_bugs/BUG-088-shipped-links-excludes-wiki-template.md) / [086](../_archive/fixed_bugs/BUG-086-strategy-button-tooltip-no-values.md)（+ 各组守卫） | 门禁为消假红整块排除，测试只证「在场」不证承诺行为 | 模板按模板自身根验链（不再整目录排除）；tooltip 值进 spec + 真页面断言；每组新 spec/门禁都留红证 |

**次序 = W → F → L → V**：W 先定 workspace/新鲜度契约（后面几组的读路径依赖它）；F 在同一 startup 模块收口盘上事实；
L 依赖 `settings-command` 的 W 重构后再动命令文案；V 独立收口并在每组补守卫。

**已定产品口径（BUG-081）**：启动策略跟随**会话所在项目**（Lead 会话 cwd；子会话继承 parent cwd，见 vendor
`packages/subagent/subagent/src/child-agent.ts`），boot workspace 只在会话无 cwd 时回退。面板本来就按 Lead 读；
命令与注入改齐即可，不为同一事实再造第二套解析。输掉的方案 = 「面板改读 host workspace」——需要新的
host→client 读面，且会话在别的项目时会显示另一个项目的策略；`/req` / `/prd` 的 `commandWorkspace` 不动
（公司数据根 ≠ 项目策略根）。本决定落 Note。

**逐卡收口**：先写 `## 已修判定`（可点名验证搭载的工作）再翻 `修复就绪`；落树翻 `修复已落地` 并记 `审查：agent` +
红→绿证据；最后 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/) 并同步两张索引。真页面/安装面按卡点名：
`ui-scene-smoke --isolated --lang en`（080/086）、`release-smoke`（087）、模板内坏链接红证（088）。

**收口（2026-11-12）**：十张卡全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)，两张索引同步；
`pnpm test` 236 files / 1761 tests、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm verify` 全绿；
`ui-scene-smoke --isolated --lang en` 10/10 无中文、`release-smoke` ALL PASS。
决定、红→绿证据与未验面 = [Note](../../notes/archived/bug-fix/2026-11-12-startup-strategy-wiki-bug-sweep.md)。

**2026-11-11 根因组 A（产品类型轴三处各自为政）——已收口**：允许值、默认值、播种各有一份事实。
三张卡已修并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；次序 = 先定单一来源 → 再校准默认 →
再让播种消费；证据 = [Note](../../notes/implemented/architecture/2026-11-11-product-type-single-source.md)。

| 卡 | 一句话 | 严重级 |
|---|---|---|
| —（本轮） | BUG-079 已修并迁 [fixed_bugs](../_archive/fixed_bugs/BUG-079-ceo-teammate-spawn-header-no-child-channel.md)：spawn/fork/retry 按 `childDepth > depth` 门控，control 消费同一座位；见 [Note](../../notes/implemented/architecture/2026-11-11-seat-spawn-depth.md) | — |
| —（本轮） | BUG-076 / 077 / 078 已修并迁 [fixed_bugs](../_archive/fixed_bugs/)：座位矩阵第二层（team 拆协作/spawn、九件套 guard + seat note、control 按 child 能力）；见 [Note](../../notes/implemented/architecture/2026-11-11-seat-matrix-team-collaboration.md) | — |
| —（本轮） | BUG-071 / 072 / 073 / 075 已修并迁 [fixed_bugs](../_archive/fixed_bugs/)：能力事实四载体（安装 / 座位 / header / 文档+内容）对齐；见 [Note](../../notes/implemented/architecture/2026-11-11-capability-seat-single-source.md) | — |
| —（本轮） | BUG-074 复核为**误报**（WeakSet 不挡 re-provide；`ctx.set` 不是 re-provide），已迁 [fixed_bugs](../_archive/fixed_bugs/BUG-074-per-agent-inject-not-reinstalled-on-service-change.md)：保留 guard + 注释 + 真 Cordis spec；见 [Note](../../notes/implemented/bug-fix/2026-11-11-inject-reentrancy-false-positive.md) | — |
| —（历史） | BUG-067 / BUG-068 / BUG-069 / BUG-070 已修并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)：pack 路径 / tier / 政策数字 / 委派真值四类声明↔载体对账；见 [Note](../../notes/archived/process/2026-11-11-declaration-carrier-gates.md) | — |
| —（历史） | BUG-064 / BUG-065 / BUG-066 已修并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)：方法契约（类型适用性 + 事实载体 + fail-closed）+ `method-contract` 门禁；见 [Note](../../notes/implemented/feature/2026-11-11-method-contract-type-facts.md) | — |
| —（历史） | BUG-056 已修并迁 [fixed_bugs](../_archive/fixed_bugs/BUG-056-quality-loop-verdict-hash-trailing-newline.md)：质量环裁决头哈希改由 pack 内 `verdict-hash.mjs` 回填；`未复验` 成为 audit warning | — |
| —（历史） | BUG-054 / BUG-055 已修并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)：dev/rehearsal kb 改由 seed.json 派生；team 角色包补任务书路径 + 署名行只抄真实文件 | — |
| —（历史） | BUG-051 / BUG-052 / BUG-053 已修并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)：worker family 的 control 过滤 + fan-out 诚实声明；`subagent_retry` 取消收敛 | — |
| —（历史） | BUG-050 复核为**环境陈旧误报**（dev profile 安装副本未更新），已迁 [fixed_bugs](../_archive/fixed_bugs/BUG-050-retry-depth-fix-fails-in-real-assembly.md)；BUG-045 / 046 / 047 / 048 / 049 已修 | — |
| —（历史） | BUG-045 / BUG-046 / BUG-047 / BUG-048 / BUG-049 全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)：retry 注册面/深度单源 + 越界可见拒绝；`list_subagents` 暴露引擎身份；handbook 按 worker family 派生；UI 金样随显示名收窄刷新 | — |
| —（历史） | BUG-034 / BUG-035 已修并迁 [fixed_bugs](../_archive/fixed_bugs/)：SA/SQA 证据链必查（时间源 + 故障路径耐受）+ 审计 Q8–Q11；2026-11-07 E2E v8 验收 | — |

## 2026-11-11 修复交接（根因组 S：BUG-076 / 077 / 078）

**用户指令（2026-11-11）**：「现在你再看看bug里头有3个新的bug……把这3个bug都修了，系统性的先看看明白。」
本句即本轮授权（材料性：host 模型可见文案/行为 + content + docs），留痕 = Note。

三张卡同一根因 = **座位矩阵只建了一半**：BUG-072 只建模了“能不能 spawn”一个布尔，其余座位面仍按
preset 或单一 Lead 布尔推导：
- **076** = support root 只撤了 spawn 守卫；vendor `team:policy`/`team:identity` 与任务/消息面仍在（ghost task）；
- **077** = 一个 `team` 通道同时表示“Lead 的 spawn 权”与“成员的协作面”，teammate 被误伤；
- **078** = 控制工具按 preset 装，不看这个座位有没有 child（CEO teammate 拿到死工具）。

修法不逐卡打补丁：先建一个 `DelegationSeat`（lead/teammate/support + teamLead/teamCollaborate/controlsChildren），
header/section、guard、control 三处都读它；team 在 header 拆成 `team collaboration` 与 `team spawn (Lead only)`；
guard 从 spawn 扩到九件套；control 按“这个座位能不能拥有 child”装（不按 preset/角色一刀切）。
次序 = seat 判据 + spec → header/section/guard → control → 文档与 Note。

**收口（2026-11-11）**：三张卡已修并迁 [fixed_bugs](../_archive/fixed_bugs/)，两张索引同步；
`pnpm test` 199 files / 1594 tests、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm verify`、`preset-smoke` 全绿。
证据 = [座位矩阵 Note](../../notes/implemented/architecture/2026-11-11-seat-matrix-team-collaboration.md)。

## 2026-11-11 修复交接（根因组 F/G/H：BUG-071..075）

**用户指令（2026-11-11）**：「_backlog/bugs 有不少bug你要看看……最后把所有的bug都修了吧，你先盘算盘算。」
本句即本轮授权（材料性：host 模型可见文案 + company-pack 公开行为 + preset skill + 文档），留痕 = Note。

五张卡按**根因**分三组，不逐症状打补丁：

| 组 | 卡 | 同一根因 | 修法 |
|---|---|---|---|
| **G 注入生命周期** | [074](../_archive/fixed_bugs/BUG-074-per-agent-inject-not-reinstalled-on-service-change.md) | 原假设 = 把可重入的 `ctx.inject` 当成“每 Agent 跑一次”的 setup；**实测证伪** = WeakSet 只挡重复 `agent/created`，re-provide 仍重跑；卡里的 `ctx.set` 复现不是 re-provide | 保留三个 WeakSet 在正确位置 + 注释；真 Cordis spec 钉「re-provide 重装 / `ctx.set` 不通知 / 重复 created 不重复装」；红证 = 把 WeakSet 挪进 callback 即红 |
| **F 座位能力面** | [071](../_archive/fixed_bugs/BUG-071-capability-header-not-installed-wording.md) / [072](../_archive/fixed_bugs/BUG-072-support-root-can-spawn-team.md) / [073](../_archive/fixed_bugs/BUG-073-readme-one-shot-child-team-tools-stale.md) | 同一个能力事实有四个载体（工具安装 / 座位权限 / header 文案 / README+合同），各说各话 | 071 = 文案改“本座位不可用”（安装 ≠ 可用）；072 = support preset 不作 team 座位（header/section 不列）+ per-agent `spawn_teammate` guard；073 = README 已知限制改现行事实并回链守卫 |
| **H 内容单源** | [075](../_archive/fixed_bugs/BUG-075-eng-teaming-schema-rule-duplicated.md) | 合同缩编只搬长段、没扫表格短句，形成“声明不复述 + 实际复述” | 五档表删 schema 引擎句，只留用法判据；全 preset 扫描同型残留 |

**次序 = G → F → H**：G 先做（独立；结论 = 误报，保留 guard + 补真 Cordis spec）；F 再动 header/guard/文档；H 最后收内容。
**收口（2026-11-11）**：五张卡已修/已证伪并迁 [fixed_bugs](../_archive/fixed_bugs/)，两张索引同步；
`pnpm test` 198 files / 1581 tests、`pnpm typecheck`、`pnpm lint`、`pnpm verify`、`preset-smoke` 全绿。
证据 = [座位 Note](../../notes/implemented/architecture/2026-11-11-capability-seat-single-source.md) ·
[注入生命周期 Note](../../notes/implemented/bug-fix/2026-11-11-inject-reentrancy-false-positive.md)。

**2026-11-11 后续（E5–E11，根因组 B/C/D/E）——已全部收口**：经营组 B/E（064–066）与
内容/门禁组 C（067–069）+ 委派语义（070）均已修复并迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；
证据 = [经营组 Note](../../notes/implemented/feature/2026-11-11-method-contract-type-facts.md) ·
[声明↔载体 Note](../../notes/archived/process/2026-11-11-declaration-carrier-gates.md)。

## 2026-11-11 修复交接（内容/门禁组 C + D：BUG-067 / 068 / 069 / 070）

**用户指令（2026-11-11）**：按审计建议 064 → 065/066 → 067–069 → 070 排期继续收口。
四张卡同型 = 声明↔载体漂移（pack 路径 / tier 标签 / 政策数字 / `maxDepth` 例子）；
修法 = 新 `pack-content-paths` + `content-manifest` tier 对账 + `content-single-home` 派生词表 +
`base-clean` 个案语言 denylist + 委派真值表 spec；留痕 = Note。

| 卡 | 根因 | 修法 | 留痕 |
|---|---|---|---|
| [BUG-067](../_archive/fixed_bugs/BUG-067-process-docs-dead-pointers.md) | pack-relative 死指针 | 新门禁 `pack-content-paths`；4 处 process-docs 指针改类型包 | Note |
| [BUG-068](../_archive/fixed_bugs/BUG-068-base-clean-deployment-case-language.md) | 门禁判据窄于教义 | 服务类附赠整块搬 policy-lines；`base-clean` 加 charter 个案语言 denylist | Note |
| [BUG-069](../_archive/fixed_bugs/BUG-069-tier-policy-gate-coverage.md) | tier / 政策数字自由文本 | `content-manifest` 解析 `加载：` 对账；`content-single-home` 从 policy-lines 派生词表 | Note |
| [BUG-070](../_archive/fixed_bugs/BUG-070-delegation-maxdepth-example-wrong.md) | 文档例子违背绝对语义 | `delegation.md` 真值；vendor `resolveChildDepth` keyless spec | Note |

**收口（2026-11-11）**：四张卡已修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；`pnpm verify` / `pnpm test` /
`pnpm typecheck` / `pnpm lint` 绿；决定与红→绿证据 = [Note](../../notes/archived/process/2026-11-11-declaration-carrier-gates.md)。

## 2026-11-11 修复交接（经营组 B/E：BUG-064 / 065 / 066）

**用户指令（2026-11-11）**：「没事，出来的继续做……都修好」「按审计建议 064 → 065/066 → 067–069 → 070 排期」——
本句即本轮授权（材料性：presets / content / docs）。三张卡同型 = 方法没有声明类型 / 事实、缺了不 fail-closed；
修法 = 方法契约 + 事实载体（`kb/rates.md` / `kb/roster.md`）+ `method-contract` 门禁；留痕 = Note。

| 卡 | 根因 | 修法 | 留痕 |
|---|---|---|---|
| [BUG-064](../_archive/fixed_bugs/BUG-064-methods-not-product-type-aware.md) | 方法不随类型 | 10 个经营侧 skill 加方法契约；项目制方法只适用 hardware-software，business-software fail-closed；三个 workflow 加类型分派 | Note |
| [BUG-065](../_archive/fixed_bugs/BUG-065-cfo-rate-card-missing.md) | 费率无出处 | 新增 `content/company/rates.md` → seed `kb/rates.md`；CFO 方法改读；`<待填>` = 配置缺口 | Note |
| [BUG-066](../_archive/fixed_bugs/BUG-066-coo-person-level-staffing-without-roster.md) | 证据粒度错位 | 新增 `content/state/roster.md` → seed `kb/roster.md`；COO 三态区分配置缺口 / 真没人 | Note |

**收口（2026-11-11）**：三张卡已修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；`pnpm verify` / `pnpm test` /
`pnpm typecheck` 绿、`preset-smoke` ALL PASS；决定与红→绿证据 = [Note](../../notes/implemented/feature/2026-11-11-method-contract-type-facts.md)。

## 2026-11-11 修复交接（根因组 A：BUG-061 / 062 / 063）

**用户指令（2026-11-11）**：「_backlog/bugs 也发现了几个bug，你看一看，判断一下修的次序，我们把它都修好吧」——本句即本轮授权。
三张卡同根因（产品类型轴三处各自为政：允许值 / 默认值 / 播种），按「先定单一来源 → 再校准默认 → 再让播种消费」
次序修复；修复触碰 `presets/_shared/skills/product-definition/`、`content/{charters,templates,state,kb-setup,product-types}/`、
`docs/guides/` 与 host 代码（company-pack 公开行为 + docs 合同 = 材料性），按章程「材料性修复不自授权」本应请示；
用户本轮明确点名修复，按「已由用户授权的工作按原授权继续」执行；留痕 = Note。

| 次序 | 卡 | 根因 | 修法 | 留痕 |
|---|---|---|---|---|
| 1 | [BUG-061](../_archive/fixed_bugs/BUG-061-product-type-allowed-values-drift.md) | 允许值多源 + 幽灵第三类 | 类型目录 = 唯一枚举；agent 面改指针；新门禁 `product-type-sources`；`project-services` 标未来类型（沿用 2026-11-10 决定） | Note |
| 2 | [BUG-062](../_archive/fixed_bugs/BUG-062-default-product-type-contradicts-business.md) | 默认值不随业务 | 默认改 `business-software`；`/req check` 回执点名 company 回落来源 | Note |
| 3 | [BUG-063](../_archive/fixed_bugs/BUG-063-bootstrap-process-docs-always-hardware.md) | 播种不看类型 | seed 用 `{productType}` 占位；bootstrap/tools 解析 + 缺/未知 fail-closed | Note |

**收口（2026-11-11）**：三张卡已按上述次序修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；
`pnpm verify` / `pnpm test` / `pnpm typecheck` 绿、`preset-smoke` ALL PASS；决定与红→绿证据 =
[Note](../../notes/implemented/architecture/2026-11-11-product-type-single-source.md)。

**收口要求**：每卡按「已修判定」留真红→绿证据与 `审查：` 记录，再 `git mv` 到
[fixed_bugs](../_archive/fixed_bugs/) 并同步两张索引；`pnpm verify` + `pnpm test` 全绿
（TS 面加 `pnpm typecheck`）；改 preset skill 后跑 `preset-smoke`。

## 2026-11-10 修复交接（BUG-057）

**用户指令（2026-11-10）**：「先修 BUG-057；058 留决策」——本句即授权。BUG-057 触碰 pack 公开命令面
（`/req check` / `/prd check`），属材料性；留痕 = Note。

| 根因 | 卡 | 留痕 | 收口方式 |
|---|---|---|---|
| 操作员 slug 直接 `join` 进 deliverables 路径 | [BUG-057](../_archive/fixed_bugs/BUG-057-command-slug-path-traversal.md) | [Note](../../notes/implemented/architecture/2026-11-10-command-slug-boundary.md) | 共享 host-only `resolveDeliverablePath`（单段正则 + `relative` 纵深）；两条命令 spec 红→绿 + 真入口复跑 |
| dataBlocked 压成布尔、回执说「无 … 问题」 | [BUG-058](../_archive/fixed_bugs/BUG-058-command-datablocked-reason.md) | [Note](../../notes/implemented/bug-fix/2026-11-10-command-blocked-reason.md) | `CompanyRuntime.blockedReason` + `blockedCompanyText` 四处共用；guard/命令 spec 红→绿 + 无 workspace 真入口复跑 |
| 质量环 audit 的原文索引跨轮全局 | [BUG-059](../_archive/fixed_bugs/BUG-059-quality-loop-audit-r2-session-index.md) | commit 86410729 | `Map<sessionId,index>`；R2 新 verifier session 合成红→绿 + 真盘 R2 audit ALL PASS |
| 只读命令被启动态 dataBlocked 挡住 | [BUG-060](../_archive/fixed_bugs/BUG-060-readonly-command-session-workspace.md) | [Note](../../notes/implemented/bug-fix/2026-11-10-readonly-command-session-workspace.md) | `commandWorkspace` 用会话 cwd；`/req`/`/prd` 红→绿 + 无 workspace 启动真入口 success；写命令不改 |

## 2026-11-10 修复交接（第二轮：BUG-054 / BUG-055）

**用户指令（2026-11-10）**：「我有两个bug，你看一看，按照我们的流程把它修了吧」——本句即本轮授权。
BUG-055 触碰 `presets/` + `content/generic/`（company-pack 公开行为 = 材料性），按章程「材料性修复
不自授权」本应请示，但用户已在本轮明确点名修复，按「已由用户授权的工作按原授权继续，不重复请求批准」
执行；留痕按材料性规则给 Note。BUG-054 只动 `tools/` + tests + 指南事实句，非材料性，留痕记
`commit 684d09db`（工作树另有并发会话的 BUG-056 卡与 issue 卡改动，未纳入该提交）。

| 根因 | 卡 | 留痕 | 收口方式 |
|---|---|---|---|
| 旁路 fixture 与生产 seed 三份清单漂移（mirror 10 件 vs seed 14 件） | [BUG-054](../_archive/fixed_bugs/BUG-054-dev-rehearsal-kb-policy-lines-missing.md) | commit 684d09db | 新增 `tools/lib/core/kb-seeds.mjs`；mirror / `bundle-init` 只从 seed.json 派生；parity spec 钉同清单/同字节/only-fill |
| 角色包缺任务书字段、署名行写死默认路径 | [BUG-055](../_archive/fixed_bugs/BUG-055-team-role-packet-missing-taskbook.md) | [Note](../../notes/implemented/feature/2026-11-10-team-role-packet-taskbook.md) | 角色包加 `任务书` + `署名行`；spawn 前先落 `drafts/ceo.md`；署名行只抄真实路径；presets spec + 真模型探针 |

## 2026-11-10 修复交接（第三轮：BUG-056）

**用户指令（2026-11-10）**：「你这两个半修好了之后，现在又有多余的一个新的bug了，你就继续修」——
BUG-056 是第八轮 exploratory 中发现的 P2；本轮修复触碰 `presets/_shared/skills/quality-loop` 与
pack 内新脚本（company-pack 公开行为 = 材料性），用户点名即授权。留痕 = Note。

| 根因 | 卡 | 留痕 | 收口方式 |
|---|---|---|---|
| 裁决头 hash 靠手算（`tail \| shasum` 含尾随换行）；裁决后改产物无可见标记 | [BUG-056](../_archive/fixed_bugs/BUG-056-quality-loop-verdict-hash-trailing-newline.md) | [Note](../../notes/archived/feature/2026-11-10-quality-loop-verdict-hash.md) | pack 内 `verdict-hash.mjs`（`--fix`/`--check`/`--body`）+ skill/guide 只教工具 + audit `post-verdict-unverified` warning；keyless + self-test + 真盘 evidence |

**2026-11-10 修复交接（第一轮：BUG-051/052/053，已收口）**：

**用户指令（2026-11-10）**：「_backlog/bugs 里面还有3个bug，如法炮制，先琢磨清楚之后按照我们这个repo的来修复吧，你来看看系统性的是不是有些规律，而不是一个一个修」。
三张卡按根因分两组修复并归档；本轮真装配探针另确认：只跑 `tsc -b` 不会更新 `lib/index.js`，
必须先 `tsdown` 重建 bundle（BUG-050 同型教训）。

| 根因 | 卡 | 收口方式 |
|---|---|---|
| E 声明面 / 执行面分裂（capability surface 两份事实） | [BUG-051](../_archive/fixed_bugs/BUG-051-worker-orchestrator-leaf-cap-contract.md) ✅ + [BUG-052](../_archive/fixed_bugs/BUG-052-worker-leaf-control-surface.md) ✅ | 051 = 诚实声明（模型 `fanOut: parent-brief`，preset 不再承诺 1–2 硬数字，spec 钉文案）；052 = 硬过滤（control 工具 per-agent 安装，跳过 `WORKER_FAMILY_PRESETS`） |
| F 阻塞原语没有取消语义 | [BUG-053](../_archive/fixed_bugs/BUG-053-cancel-does-not-abort-subagent-retry.md) ✅ | `abortable` race + `ctx.subagents.interrupt(child)`，返回 `aborted`；keyless + 真装配 cancel 探针（35ms 收敛、无残留） |

**2026-11-09 修复后回归**：BUG-050 初报“retry 深度修复在真实装配失效”经复核为**环境陈旧误报**——
dev profile 的 `node_modules/dsh-company-pack` 是旧安装副本，`plugin add link:` 到当前源码后
CMO depth 2 正常返回 `depth-exceeded`。教训：真模型/真入口探针前先确认 profile 安装是当前源码/构建；
`pnpm test` + 重建 `lib` 都不能替代那一步。

**2026-11-08 六张卡同轮来源**：workflow + subagent 探索性测试（问题卡
[exploratory bug hunt](../_archive/settled_issues/2026-11-08-workflow-subagent-exploratory-bug-hunt.md)）。发现方向 =
R2 强制 workflow + 缺失/坏源（036）、R3 委派深度链（037）、R5 W 分支内再委派（038）、
R7 原样返回全量 rows 的溢出压力（039）、R10 后台 W 中模型自选文本回答（040）、RS1 宿主重启（041）；同轮当场修掉的两条（命名 child 双重回执、CEO sleep 轮询）
记在 [探索 Note](../../notes/archived/testing/2026-11-08-workflow-subagent-exploration-fixes.md) 与
[研究材料结果节](../_archive/research/workflow-subagent-exploration/2026-11-08-exploration-plan.md)。

**2026-11-07 BUG-034/035 收口**：两张 P1 同源——「属性没人测 = 属性不存在」。修法 = 两侧 skill 各加两条条件必查
（记录与时间可信、故障路径的耐受）+ `sa-sqa-quality-audit` 新增 Q8–Q11（SA 侧 + SQA 侧）+ 两条 keyless 用例；
E2E `2026-11-07-portable-overload-detection-v8` 的 SA/SQA 产物 Q1–Q11 全 PASS、收口审计 10/10。
顺带修掉一个让所有 skill 改动都失效的前置缺陷：两个子人格 preset 缺 `tool-skill`、persona 未点名先加载，
技能正文从没被模型读到（run#3/run#4 日志 0 次 skill 名）。教训同 2026-10-19 三张卡：
**量得再准，量的也可能是别的东西**——这次是「技能装上了 ≠ 模型读到了」。

**2026-10-19 BUG-028 收口**：闸门④认总锚（title 或 prompt 点名即算，依赖链一并传递），lingang-recon 由 3 条误报 → 0 条违规；
守卫 = `tests/tools/deliverables-audit.spec.ts` 两条 keyless 断言（锚粒度 + 依赖链）。教训同 BUG-014：
**锚的粒度选错**——判据把纪律的意图（有真跟进为证）翻译成了一种形状（每个 T 号各一条锚），
于是纪律自己鼓励的"一条复查盯全部缺料"反倒撞红。

**2026-10-19 三张卡收口**：BUG-025 四条判定逐条成立，已修迁 [fixed_bugs](../_archive/fixed_bugs/README.md)；
BUG-026 经实证为**误报**（wire 视图 ownerName 273/273 齐全，卡读的是 projcache 的 **state** 行）
已修迁 [fixed_bugs](../_archive/fixed_bugs/BUG-026-owner-missing-from-team-projection.md)（2026-11-09 由 `settled_issues` 改归：误报卡仍进已修缺陷表）；
BUG-027 症状真实但**根因不成立**（`ready ?? readyOf()` 在真 wire 上不可达），按真根因（徽章渲染门槛不看
status）修复后迁 [fixed_bugs](../_archive/fixed_bugs/BUG-027-false-dependency-ready-badge.md)。

⚠ **三张卡共用的教训**：复现脚本必须指到**消费者真正读的那一层**。025 量的是盘上的 deliverables
（面板读的是动议表）、026/027 量的是 projcache 的 state（浏览器收的是 wire 视图）——
量得再准，量的也是别的东西。

BUG-001..022 已修迁、BUG-023 误报 [fixed_bugs](../_archive/fixed_bugs/BUG-023-cultivation-float-actions-dead.md)（2026-11-09 由 `settled_issues` 改归）、BUG-024 已修 [fixed_bugs](../_archive/fixed_bugs/README.md)。

## 2026-11-09 修复交接（本轮）

**用户指令（2026-11-09）**：「按照我们的流程排一个计划，之后逐一修复吧」「最好是系统性地看明白了，
从根上去解决……放在一块儿看看根上可能有问题，导致了两个现象或者三个现象」。五张卡（BUG-045..049）
已翻 `修复就绪`；本次修复触碰 company-pack 公开行为 / docs 合同，正常自授权不覆盖——本节用户明确指示
即授权（截至 2026-11-09 的授权记录）。修复按根因分组，不逐症状打补丁：

| 根因 | 卡 | 收口方式 |
|---|---|---|
| A 唯一期望源不覆盖后加能力面（声明↔运行时双源） | [BUG-049](../_archive/fixed_bugs/BUG-049-model-contract-retry-drift.md) ✅ + [BUG-045](../_archive/fixed_bugs/BUG-045-subagent-retry-depth-budget-bypass.md) ✅ | 模型声明合同载体与 retry 注册面/深度（从 `depthRows.subagent` 派生）；pack `SUBAGENT_RETRY_SURFACE` 成唯一运行时表；`subagent_retry` 按调用者 preset 预算放行/可见拒绝 |
| B worker family 边界按 ID 白名单 | [BUG-047](../_archive/fixed_bugs/BUG-047-worker-family-handbook-scope.md) ✅ | 模型声明 handbook 归属（archetype 派生）；pack 默认按 worker family 派生 skip 集合 |
| C 模型可见面窄于引擎 durable 语义 | [BUG-046](../_archive/fixed_bugs/BUG-046-parent-cannot-verify-child-preset-depth.md) ✅ | `list_subagents` 读 child header 暴露 `agentPreset`/`delegationDepth`，缺失显式 `unavailable` |
| D 显示名变化未触发 UI 金样刷新 | [BUG-048](../_archive/fixed_bugs/BUG-048-ui-golden-brand-name-drift.md) ✅ | 确认意图后刷新金样；补 content→金样同 diff 映射 |

**收口要求**：每卡按「已修判定」留真红→绿证据与 `审查：` 记录，再 `git mv` 到
[fixed_bugs](../_archive/fixed_bugs/) 并同步两张索引；`pnpm verify` + `pnpm test` 全绿（TS 面加
`pnpm typecheck`）；不修改 `vendor/dsh/`。

## 2026-11-08 修复交接（另一 Agent）

**用户指令（2026-11-08）**：“那这样我们可以先停一下，让另外一个Agent去修复发现的所有的bug。”
本区 6 张卡已翻 `修复就绪`：该翻转即门票；**因为修复会触碰 company-pack 公开行为 / docs 合同 /
常设指令，正常自授权不覆盖——本节的用户明确指示才是授权**。修卡不重新推敲范围，按各卡「已修判定」收口。

| 卡 | 级别 | in-repo 修复面（可改） | vendor 侧（只提上游，不改 `vendor/dsh`） |
|---|---|---|---|
| [BUG-036](../_archive/fixed_bugs/BUG-036-workflow-schema-enum-type.md) ✅ | P2 | 已修（2026-11-08）：`eng-teaming` 四条子集约束 + 合同钉子 `tests/contract/json-schema-subset.spec.ts` | `tool-workflow` 的 model-facing description / 子集校验提示（提案待上游） |
| [BUG-037](../_archive/fixed_bugs/BUG-037-root-team-tool-shadowing.md) ✅ | P2 | 已修（2026-11-08）：新增 `list_subagents` / `send_to_subagent`（官方 `ctx.subagents`，名字不被团队版 shadow）+ docs/§4 + `eng-teaming` | agent-team 的 `tryMembership` shadow（提案待上游；修好后退役两工具） |
| [BUG-038](../_archive/fixed_bugs/BUG-038-workflow-branch-nested-delegation-result.md) ✅ | P2 | 已修（2026-11-08）：`eng-teaming` 分支叶子规则 + 真跑观察（模型首轮自纠）+ 钉子 `workflow-contract-smoke` 第 6 条 | `workflow-ptc` 分支结果只取最后一轮结论（提案待上游） |
| [BUG-039](../_archive/fixed_bugs/BUG-039-workflow-result-truncation-lossy-spill.md) ✅ | P1 | 已修（2026-11-08）：vp-eng preset 抬 `maxResultChars` 到 200k；探针证 spill 全文 71,677 字符可读；钉子 `tests/contract/workflow-result-budget.spec.ts` | `tool-workflow` 默认值下先截断再落盘的语义（提案待上游） |
| [BUG-040](../_archive/fixed_bugs/BUG-040-workflow-schema-text-answer-discarded.md) ✅ | P2 | 已修（2026-11-08，产品规避）：`eng-teaming` 分支禁传 schema、改单行 JSON + 父 parse；smoke 第 7 条 | `runtime.ts` 缺形状不匹配诊断（上游提案保留，恢复 schema 前必须有） |
| [BUG-041](../_archive/fixed_bugs/BUG-041-host-restart-orphans-inflight-child.md) ✅ | P1 | 已修（2026-11-08）：`list_subagents` 带 `lastTurnEnd`（durable 日志读，RS1 实测 interrupted）；ops 部署前置一行 | resume 时补 `subagent/end` 通知（体验增强，不再阻塞） |

**收口要求**：每卡修完翻 `修复已落地`，写 `## 已修判定` 对应的真红→绿证据与 `审查：` 记录，再 `git mv`
到 [fixed_bugs](../_archive/fixed_bugs/) 并同步两张索引；`pnpm verify` + `pnpm test` 全绿；
不修改 `vendor/dsh/`（vendor 侧写清上游提案即可）。探索轮已落地的缓解（skill/docs/注释）不重复做，
先核对再补缺口；证据落 `runtime/tmp/explore/`（gitignored）或新 keyless spec。

## 2026-11-19 修复交接（根因组 A–G：BUG-263..282）

**用户指令（2026-11-19）**：「继续新的bug, _backlog/bugs 里面有最近exploratory test 发现的bugs, 你琢磨一下, 看看是否能系统性修起来. 计划有了后 setup goal 逐步按REPO的流程来推进。」——本句即本轮授权（材料性：门禁判据、发布管线与 docs-only 边界、content 合同、client 用户可见面；留痕 = 批次 Note `notes/archived/process/2026-11-19-guard-residuals-closure.md`）。BUG-212 仍挂起（见 suspended_bugs）。

20 张不是 20 个补丁。C17 的七条轴收成 **七个「判据的输入集靠人写」的根因**：每个守卫/降级面都只闭了上一轮被想到的形状，没闭「谁来决定输入集」。修法一律是**把输入集变成派生量或单一纯函数**，不是再补两条路径/两个 if。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 |
|---|---|---|---|---|
| **A 发布输入集** | [263](../_archive/fixed_bugs/BUG-263-pipeline-install-manual.md) / [264](../_archive/fixed_bugs/BUG-264-pipeline-market-index.md) | `RELEASE_PIPELINE_FILES` 是手写 5 条；改 install-manual/market-index 指纹不变（`107c586152b7` 前后同一值） | `releasePipelineFiles(root)` = `tools/release/*.mjs` + `tools/lib/release/*.mjs` 目录派生 ∪ 显式跨目录字节决定者（`pack-source` / `pin`）；spec 断言「目录里每个 .mjs 都在集内」+ 逐文件改字节指纹必变 | 1 |
| **B content 合同单一实现** | [265](../_archive/fixed_bugs/BUG-265-inventory-backslash-path.md) / [266](../_archive/fixed_bugs/BUG-266-inventory-symlink-file.md) / [267](../_archive/fixed_bugs/BUG-267-manifest-version-unvalidated.md) / [268](../_archive/fixed_bugs/BUG-268-seed-target-unsafe.md) / [269](../_archive/fixed_bugs/BUG-269-delivery-documents-refs.md) / [270](../_archive/fixed_bugs/BUG-270-check-rules-values.md) / [273](../_archive/fixed_bugs/BUG-273-content-required-dirs.md) / [274](../_archive/fixed_bugs/BUG-274-inventory-duplicate-gate.md) | 同一份 content 合同有**两份实现**（`checks/gates/content-manifest.mjs` vs `tools/lib/release/shipped-shape.mjs` 的 `contentManifestProblems`/`jsonSchemaProblem`），且跨引用判据只活在源树门禁（`seed-integrity`/`delivery-mode-sources`）里；重复项两门结论相反 | 新纯模块 `tools/lib/company/content-contract.mjs`：`contentRelProblem`（POSIX+反斜杠+盘符+NUL）、`contentManifestProblems({manifest,files,symlinks,read,requiredFiles,requiredDirs})`（version=1 / inventory 双向对账 / tiers / 必需目录由关键件派生 / JSON 跨引用）、`contentJsonProblems({rel,value,files})`（seed target 在 `.dsh-company/` 内且 source 在 inventory、delivery documents 的 `template` 与 `entry` 在场、check-rules `files` 形状与 `layers` 覆盖）；gate、`delivery-mode-sources` 与 shipped checker 同调一份，`files/symlinks` 由 `listContentFiles` 适配（symlink 显式拒绝） | 2 |
| **C dev 命令解析** | [271](../_archive/fixed_bugs/BUG-271-dev-command-pnpm-forms.md) / [272](../_archive/fixed_bugs/BUG-272-dev-command-probes.md) | `DEV_COMMAND` 是手写正则白名单；`pnpm -s test` / `pnpm exec` / `npm run` / `node probes/` 不在判据 | 新纯模块 `tools/lib/core/dev-command.mjs`：按**首词 + 包管理器子命令**解析（`pnpm\|npm\|yarn\|npx` × 旗标 × `run\|exec\|dlx\|<package.json scripts 名>`），`node\|tsx` 认 `tools\|checks\|tests\|probes/`，脚本名从 root `package.json` 派生；`checkSourceShape` 改为调用它 | 3 |
| **G release docs-only 边界** | [280](../_archive/fixed_bugs/BUG-280-release-docs-only-manual.md) / [281](../_archive/fixed_bugs/BUG-281-release-docs-only-rename.md) / [282](../_archive/fixed_bugs/BUG-282-release-stamp-check-asymmetry.md) | docs-only 判据 = `git diff --name-only` + 手写路径正则，**只看新路径**、把生成手册当 docs；`stamp`/`check` 两入口各写一份判据 | 新纯模块 `tools/lib/release/docs-only.mjs`（`--name-status -z` 解析、rename 的**旧路径也算**、生成物不在集合内）+ `tools/lib/release/readiness.mjs`（stamp/check 共用的就绪判据，含「手册 = 当前模板产物」同源校验，`dist-manual` 同调一份） | 4 |
| **D catalog 降级** | [275](../_archive/fixed_bugs/BUG-275-catalog-whitespace-final.md) / [276](../_archive/fixed_bugs/BUG-276-catalog-json-unreadable-silent.md) | 「可展示」被折成非空字节；读索引失败被当成空索引静默覆盖 | `final` 判据到 `trim()`；`readCatalogState` 为 corrupt/unsupported 时 warning + 旧索引备份后再写 | 5 |
| **F bundle 升级留痕** | [279](../_archive/fixed_bugs/BUG-279-bundle-upgrade-no-backup.md) | 升级路径只备份 v2（`legacyPath` 只在 legacy 分支），v3 版本升级直接覆盖 | v3 版本升级也返回版本化备份路径（`bundle.json.v3-<oldVersion>.bak`），写前 rename（writer 已有该分支） | 6 |
| **E gap 到 UI** | [277](../_archive/fixed_bugs/BUG-277-presence-revision-gap-not-consumed.md) / [278](../_archive/fixed_bugs/BUG-278-presence-unknown-status-label.md) | C16 修了读模型（`revisionGap`），**消费面没接**：`tasksFromTeamView` 丢掉 gap、未知 status 静默折成「待办」 | `TaskRow`/`BoardCard` 带 `revisionGap`/`statusGap`；任务板 + 看板各出一条 zh/en 成对文案（`company-ui-change-definition`）；读模型纯函数可测 | 7 |

**次序 = A → B → C → G → D/F → E → 重打 `_dist` → 证据/归档**：A 先立「发布字节由谁决定」的地基；B/C 同改 `tools/lib/release/shipped-shape.mjs`，背靠背做；G 收发布入口；D/F 是 host 运行时（与发布面正交，可并行）；E 动 client + 需要重建 `lib/client.js` 与刷新金样，放在重打前最后一步。一次重打覆盖 A/B/C/G 的 pipeline 指纹变化（同版用 `--prepare --force`）。

**证据口径**：先落代码提交拿 sha → 再翻 `修复已落地` / 归档补 `## 修复证据`；每卡红/绿写**同一条**可执行命令（B/C/A/G = 对应面的 keyless spec；D/F = 对应 host spec；E = `pnpm test tests/lib/presence tests/client`）；日志落 `runtime/tmp/c17-fix/`。批次 Note = 共享机制决定（七组七节：输入集派生 vs 逐条补路径、单一纯函数 vs 两处判据、UI 消费 vs 只修读模型）。

**终点** = 20 张全部迁 [fixed_bugs](../_archive/fixed_bugs/)、每卡盲审 + `## 修复证据`；`pnpm verify` / `test` / `typecheck` / `coverage:ratchet` 绿；`_dist` 重打且 `release:shape` / `release --check` 绿。


**收口（2026-11-19）**：20 张全部修复并迁 [fixed_bugs](../_archive/fixed_bugs/)；每卡 `审查：agent（独立盲审）` + `## 修复证据`（改动面/红/绿/提交）齐，证据提交 = `d13a0eb0`（主体）或 `4bc09e0c`（盲审收口时落地的 268/269/274/276/282）。
`pnpm release --prepare --force` 重打 0.11.9（137 entries，shipped-shape PASS）；`pnpm release --verify` 7 项真入口全绿（verify/test/release-smoke/company-entry/client-load/preset/present-catalog）；`pnpm release --check --allow-pre-publish-index` READY（`market-index.staged.json` 是仓库既有发布态，门禁默认要求显式确认）。
`pnpm test` 265 files / 2324 tests；`pnpm verify` ALL PASS；`typecheck`/`lint`/`dup`/`coverage:ratchet`（204 文件）绿；`ui-scene-smoke --isolated --expected` 金样一致（10 页签）。
独立盲审 = 两份互不知情的只读子代理，结论均 approve-with-notes（无产品 blocker；notes 已在 `4bc09e0c` 收口：seed 等价矩阵、delivery 单一判据、verify 前置、不可读索引 rename 兜底）。
共享机制决定、输掉的方案与未覆盖轴 = [批次 Note](../../notes/archived/process/2026-11-19-guard-residuals-closure.md)。

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序。活跃状态 = `调查中`（原 `活跃`，2026-10-12 改名——与「活跃清单」撞词）/ `修复就绪` / `修复已落地` / `等人拍板`，出口值 `已修`/`待修`；翻转法与修复授权边界唯一家 = 章程「双轨状态生命周期」「缺陷的通道」。严重级为 `P0` 阻断 / `P1` 重要 / `P2` 次要——哪个级别走哪条通道见章程（severity 的消费者）。迁档时仅改 `status`，其余字段保留，状态行补 `审查：agent｜用户｜跳过 — 理由`。

```markdown
---
status: 调查中
severity: P1
opened: YYYY-MM-DD
---

# BUG-<NNN>：<一句话标题>

> 严重级别：P1（重要）｜发现：YYYY-MM-DD｜状态：调查中
>
> **留痕**：（归档时写三选一：`Note <notes/ 下真实路径>` ｜ `commit <sha>` ｜ `none — 理由`；判据 = 章程「缺陷的通道」的材料性）

## 症状
可观察的偏差、触发条件与影响面（host / client / preset / content / composition / tooling / release / vendor / environment）。

## 运行面
本缺陷落在哪个 DSH 面；这决定复现命令与证据档。面不明 = 还没到 `修复就绪`。

## 复现
最小、确定、可复跑的一条命令（**放进围栏或行内 code**；裸行不算）；修复前必须真红。贴命令与关键输出（脱敏）。

## 根因与证据
假设（可多条）→ 确认证据（会话日志 / `--dump-config` / bundle / git 历史 / 对照实验 / 真挂载）。未确认的假设留在卡上，不写成事实；翻 `修复就绪` 前必须已确认。

## 失败类与同类排查
本缺陷代表哪类失败（见 [failure classes](../../tests/failure-classes.md)）；同类调用点/载体扫了什么、结论是什么；不扫写理由。

## 修复方案与范围
根因修法（不是症状补丁）、改动面、明确不改的面、vendor 边界、材料性判断与留痕建议。

## 已修判定
修成什么算修好；可点名验证搭载的工作（其验证随那次运行给出真实答案才动）。翻转到 `修复就绪` 前必须写好——该翻转即门票且授权（限 P1/P2 修复型；排除项见[章程](../README.md)「缺陷的通道」，此处不列）。`修复就绪`/`修复已落地` 缺这一节 = `pnpm verify` 红（门禁查形状，不查判据写得对不对）。

## 修复证据
（`status: 已修` 且 `opened` ≥ 2026-11-14 必填；缺一即 `pnpm verify` 红——判据唯一家 = [章程](../README.md)「缺陷的通道」）

- 改动面：`path/to/changed`（存在，或在证据提交里被删除/重命名；不落在 `_backlog/`、`notes/`、`vendor/`）
- 红：还原什么 → 哪条断言红（实跑过的命令与结果；命令须可解析且非空操作：pnpm 脚本在 package.json、npx bin 在本地、路径存在；`sh -c`/`git` 不算）
- 绿：接回什么 → 哪条断言绿（同一命令）
- 提交：commit <sha>（红→绿所在提交；门禁对账：该提交必须真改到改动面）
```

`2026-11-15` 前的卡沿用旧节名（`根因（假设）` / `暴露的失败类` / `修复关联`），不追改；新卡按本模板。旧卡若要从 `调查中` 翻 `修复就绪`，先按新节名补齐——旧节名只在归档历史里保留。

## 修复批次模板（多卡同轮）

批次 = 本轮选择一起修的子集，不是所有活跃卡。先写这张表，再逐卡修；批次记录写进上方「修复交接」节（按日期加节），本表只是模板，卡仍是每 bug 的合同。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… / BUG-… | … | … | 1 | 同一命令 / commit … |

一个组一个根因；一张卡只进一个组；组内一提交可服务多卡，但每卡的 `## 已修判定` 与 `## 修复证据` 必须各自成立。**一个共享机制决定一篇批次 Note（多机制可伞 Note 分节）；独立机械修复用 commit。**
