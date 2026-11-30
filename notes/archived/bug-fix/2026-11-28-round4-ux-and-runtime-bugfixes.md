# Agent Note: 第四轮 UX/UI 与运行态/门禁/审计缺陷六批收口（BUG-412..BUG-423）

Status: implemented
Archived: 2026-11-30

> （2026-11-28）
> 取代：无（与既定 Note 共存）
> 上游缺陷卡：[BUG-412](../../../_backlog/_archive/fixed_bugs/BUG-412-hovercard-light-contrast-unreadable-and-rightbar-clipping.md) / [BUG-413](../../../_backlog/_archive/fixed_bugs/BUG-413-cultivation-revoke-modal-fullwidth-and-masked-error.md) / [BUG-414](../../../_backlog/_archive/fixed_bugs/BUG-414-narrow-en-overflow-tag-wrap-and-hq-cultivation-blank-pane.md) / [BUG-415](../../../_backlog/_archive/fixed_bugs/BUG-415-archived-session-kickout-workshop-lifecycle-and-en-cjk-excerpt.md) / [BUG-416](../../../_backlog/_archive/fixed_bugs/BUG-416-resource-tabs-role-ledger-mismatch-and-archived-motion-check.md) / [BUG-417](../../../_backlog/_archive/fixed_bugs/BUG-417-user-text-sentence-period-hijack-and-turn-tail-accounting.md) / [BUG-418](../../../_backlog/_archive/fixed_bugs/BUG-418-archive-search-empty-focus-and-dag-a11y-overflow.md) / [BUG-419](../../../_backlog/_archive/fixed_bugs/BUG-419-strategy-panel-wiki-race-and-signoff-composer-key-focus.md) / [BUG-420](../../../_backlog/_archive/fixed_bugs/BUG-420-req-prd-nogo-deadlock-chinese-separator-and-defer-rule.md) / [BUG-421](../../../_backlog/_archive/fixed_bugs/BUG-421-prd-gate-omits-req-delivery-checks-silent-skip-and-agent-check-gap.md) / [BUG-422](../../../_backlog/_archive/fixed_bugs/BUG-422-audit-scripts-v3-blind-unbounded-scan-and-silent-false-green.md) / [BUG-423](../../../_backlog/_archive/fixed_bugs/BUG-423-session-diagnose-shadow-question-event-and-teammate-identity-blind.md)

## 决定

（自 2026-11-28 起生效）第四轮 UX/UI 与真实立项运行态发现的 12 张缺陷卡（`BUG-412..BUG-423`）按根因与依赖分为六批修复并全量验证归档（覆盖率补齐提交 `7aff3476`；盲审阻断与建议清零提交 `477478c6`）：

1. **批 1 · 悬停对比度/钳制、撤回弹窗几何与窄屏/英文布局（代码 `690360ad` / 归档 `054bc61d`；`BUG-412` + `BUG-413` + `BUG-414`）**
   - [styles.ts](../../../packages/company-pack/src/client/ui/styles.ts) 与 [DeliverablesTab.tsx](../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx) 为固定深底 `.wk-session-pulse` 补齐静态高亮前景 `--dsw-static-neutral-00`、CEO/Outline 对比度兜底与 `flex-wrap`，将成品悬停预览收敛至四向视口钳制且去冲突原生 `title` 的 `inline` `<HoverCard>`；
   - [CultivationBoardSections.tsx](../../../packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx)、[cultivation-actions.ts](../../../packages/company-pack/src/client/cultivation/cultivation-actions.ts)、[cultivation-copy.ts](../../../packages/company-pack/src/client/cultivation/cultivation-copy.ts) 与 [locales.ts](../../../packages/company-pack/src/client/locales.ts) 移除覆盖 `<Modal>` 宽度的 `.wk-cultivation-confirm`、补无省略号 `revokeModalTitle`、撤回失败直接在弹窗内渲染 `role="alert"`；
   - 补齐 `.wk-hub-bar` / `.wk-hq-header-actions` 窄屏与英文紧凑尺寸、`<768px` `openSubagentAside` 禁 `preferNewPane`、`.wk-hq-cultivation-chat` sticky 首屏定位及 `.wk-tag-wrap` / `.wk-cultivation-list` / `.wk-cultivation-source`。
2. **批 2 · 归档会话过滤、工坊生命周期与资源协议作用域（代码 `1a73a218` / 归档 `692bc2d1`；盲审追补 `477478c6`；`BUG-415` + `BUG-416`）**
   - [session-chrome.tsx](../../../packages/company-pack/src/client/ux/session-chrome.tsx)、[company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx)（含 `HqCultivationWorkshop`）、[register-s3-ux.ts](../../../packages/company-pack/src/client/ux/register-s3-ux.ts)（`mainViewSessionIdOf` + `sessions.list` 监听跨卸载复位受控角色）、[CultivationCompose.tsx](../../../packages/company-pack/src/client/cultivation/CultivationCompose.tsx) 与 [cultivation-context-data.ts](../../../packages/company-pack/src/client/cultivation/cultivation-context-data.ts) 统一按 `archivedSessionIds` 过滤已归档会话、将运行中子代理纳入角色状态、切会话复位受控角色与缺 `cwd`/无角色只读保护，并由 [cultivation-context-read.ts](../../../packages/company-pack/src/host/cultivation/cultivation-context-read.ts) 按 `'zh' | 'en'` 本地化背景摘录；
   - [company-resources.tsx](../../../packages/company-pack/src/client/ux/company-resources.tsx)（含 `RoleProfileTab` / `MotionDossierTab` / `normalizeMotionDir`）为 `company-role://` 增加 `?session=` 作用域、识别「全员/`all`」参与行并倒序取最新 8 条，剥除根目录前缀并对已归档动议禁用检核。
3. **批 3 · 对话芯片边界、`TurnTail` 实计、档案空态与 DAG 无障碍/防溢（代码 `40bf09cd` / 归档 `ed6f3df9`；补充 `<clipPath>` 对齐 `95b03bfe`；`BUG-417` + `BUG-418`）**
   - [company-user-text.tsx](../../../packages/company-pack/src/client/ux/company-user-text.tsx)（`companyRoleUserTextRule` / `companyReqUserTextRule`）兼容英文句末 `@role.` 且放行 `@role.md`、`URL/@role` 与 `REQ-001.md` / `foo.REQ-001`；[ambient-chrome.tsx](../../../packages/company-pack/src/client/ux/ambient-chrome.tsx) 与 [company-turn-tail.tsx](../../../packages/company-pack/src/client/ux/company-turn-tail.tsx) 对齐 `surfaceOp`、跳过 `isError === true` 工具、按 `callId` 计数并仅在公司角色/动作会话展示；
   - [LedgerTab.tsx](../../../packages/company-pack/src/client/tabs/LedgerTab.tsx)、`DeliverablesTab.tsx`、[company-panels.tsx](../../../packages/company-pack/src/client/tabs/company-panels.tsx)、[DelegationFlowPanel.tsx](../../../packages/company-pack/src/client/tabs/DelegationFlowPanel.tsx) 与 [company-tabs.tsx](../../../packages/company-pack/src/client/tabs/company-tabs.tsx) 补齐跨会话搜索清空、`scrollIntoView` 高亮、DAG/委派 `tabIndex={0}` + `Enter`/`Space` 键盘可达、按 `sessionId` 隔离、`clipPath` 对齐卡片边界与 `truncateToWidth` 截断。
4. **批 4 · 策略面板表单竞态与双签卡片隔离（代码 `14a34e75` / 归档 `f4d8d930`；`BUG-419`）**
   - [StrategyPanel.tsx](../../../packages/company-pack/src/client/startup/StrategyPanel.tsx) 拆 `.wk-strategy-meta-row` 与 `.wk-strategy-input` 保底宽、用 `skipBlurRef` + `relatedTarget` 避免「恢复自动」被 `onBlur` 吞点击、加 `inFlightRef`/Abort/卸载保护并在渲染期重译错误码；
   - [signoff-card.tsx](../../../packages/company-pack/src/client/ux/signoff-card.tsx) 按 `matched.key` 拆分 `SignoffComposerCardBody` 隔离草稿与 `reqGenRef`、在无特定焦点时自动聚焦保 `(Enter)`/`(Esc)` 可达并补 `!answerable` 只读降级。
5. **批 5 · `no-go` 互锁/中文分隔符/`defer` 口径与 `present` 全链闸门+技能对齐（代码 `96ff6f45` / 归档 `45c0940e`；`BUG-420` + `BUG-421`）**
   - [requirements-check.ts](../../../packages/company-pack/src/lib/docs/requirements-check.ts)、[req-command.ts](../../../packages/company-pack/src/host/commands/req-command.ts) 与 [prd-check.ts](../../../packages/company-pack/src/lib/docs/prd-check.ts) 豁免 `recommendation === 'no-go'` 下游覆写并记入 `exemptedNoGo`、共用 `splitListItems` 识别 `/[,，、]/` 保留 R8 区间禁令、统一 `defer` 要求 `priority: P2` 或 `status: deferred` 并更新 [strs.md](../../../packages/company-pack/content/templates/strs.md)；
   - 抽出零 CJK 纯逻辑 [delivery-check.ts](../../../packages/company-pack/src/lib/docs/delivery-check.ts) 由 [delivery-command.ts](../../../packages/company-pack/src/host/commands/delivery-command.ts) 与 [prd-gate.ts](../../../packages/company-pack/src/host/commands/prd-gate.ts) 共用，使 `present` 前串联 `/prd`+`/req`+`/delivery` 校验、拦截错位 `drafts/meta.md` 及缺失 `meta.md`（双草稿齐备时）并以 `ctx.logger.warn` 记录异常；同步清理 4 份 preset skills 与 2 份 `delivery-rules.json` 的矛盾指令。
6. **批 6 · v3 审计脚本防假绿与 `session-diagnose` 真实事件链（代码 `5ba430dd` / 归档 `dc10af10` / 覆盖账 `023fa4e6`；`BUG-422` + `BUG-423`）**
   - [deliverables-audit.mjs](../../../checks/lib/deliverables-audit.mjs)、[authorship.mjs](../../../checks/lib/authorship.mjs)、[deliverables-check.mjs](../../../checks/audit/deliverables-check.mjs)、[authorship-audit.mjs](../../../checks/audit/authorship-audit.mjs) 与 [journal-audit.mjs](../../../checks/audit/journal-audit.mjs) 增加严格 CLI 参数校验（未知参数 exit 2）、`normalizeOnlySlug` 兼容日期目录且 `--only` 0 命中 fail（exit 1）、接通 v3 `.dsh-company/` + `sessionStoreKey` 目标 bucket 并报告 `bash` 写交付路径嫌疑；
   - [session-diagnose.mjs](../../../tools/lib/session/session-diagnose.mjs) 与 [diagnose-probe.mjs](../../../probes/analyze/diagnose-probe.mjs) 清除影子事件 `user-questions/request` 改为配对 `tool/call(ask_user_question)` ↔ `tool/result`/`user/message(user-question-reply)`，暴露 `parentSession`/`delegationDepth`/`children`。

## 备选方案

- **只用外层 CSS 裁切而保留 DAG `node.width: 140` 合成宽度与未截断 SVG 文本**：`<g transform="translate(9 7)">` 下旧 `<clipPath>` 自身坐标系右溢 9px 且未做宽度预算截断；保持 `10px` 字号与卡宽对齐，仅将合成 i18n 单测夹具卡宽从 `140` 校准为真实 `dag.ts` `DEFAULTS.nodeWidth`（`176`），兼顾窄屏不溢叠与 `Waiting on 1 item` 完整渲染。
- **在 `src/lib/` 新增 `delivery-check.ts` 内写中文报错字面量或向 `delivery-command.ts` 引入条件宏**：违反 `company-static-audit` R2 零 CJK 棘轮；因此 `delivery-check.ts` 只返回结构化 `DeliveryProblem` 判别联合，文案格式化统一归 `delivery-command.ts` 复用。
- **把 `bashWriteSuspectsOf` 直接判为署名审计 HARD FAIL**：`bash` 重定向存在合法临时清理或构建场景，一律 fail 会误伤正常会话；先记入嫌疑明细表供审阅，同时对缺失目标与 CLI 误用严格判红。

## 状态事实与载体

| 面 | 载体 | 边界 |
|---|---|---|
| 客户端样式 / 卡片 / 面板 | [styles.ts](../../../packages/company-pack/src/client/ui/styles.ts) / [DeliverablesTab.tsx](../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx) / [company-panels.tsx](../../../packages/company-pack/src/client/tabs/company-panels.tsx) | 全走 `--dsw-*` 静态/动态令牌；无固定字面回落与 `:focus-visible` `outline: none` |
| 会话 Chrome / 资源 / 表单 | [session-chrome.tsx](../../../packages/company-pack/src/client/ux/session-chrome.tsx) / [StrategyPanel.tsx](../../../packages/company-pack/src/client/startup/StrategyPanel.tsx) / [signoff-card.tsx](../../../packages/company-pack/src/client/ux/signoff-card.tsx) | 剔除归档会话；异步竞态以 ref 代次 + `AbortController` 收口 |
| 需求 / 交付 / Present 闸门 | [requirements-check.ts](../../../packages/company-pack/src/lib/docs/requirements-check.ts) / [delivery-check.ts](../../../packages/company-pack/src/lib/docs/delivery-check.ts) / [prd-gate.ts](../../../packages/company-pack/src/host/commands/prd-gate.ts) | `src/lib/` 保持零 `node:fs` 零 CJK；`/delivery check` 与 `prd-gate` 共用单一逻辑源 |
| 事后审计与会话诊断 | [deliverables-audit.mjs](../../../checks/lib/deliverables-audit.mjs) / [authorship.mjs](../../../checks/lib/authorship.mjs) / [session-diagnose.mjs](../../../tools/lib/session/session-diagnose.mjs) | 严格 CLI 解析；目标工作区按 `sessionStoreKey` 精准扫描，禁止影子事件 |

## 验证

以下验证分别在 `7aff3476` 全量基线与 `477478c6` 最终代码提交状态下实跑通过：

- `node tools/dev/build-client.mjs`（`477478c6`）→ 构建 ESM `481.48 kB`、CJS `776.70 kB`（指纹 `22da890b14d2…`）。
- `node tools/repo/bug-coverage.mjs --write && pnpm typecheck && pnpm lint && pnpm dup`（`7aff3476` 全仓无并行未提交改动时）→ `BUG-COVERAGE.generated.md` 写入 436 行；5 套 tsconfig 0 错误；`477478c6` 下 `oxlint` 0 警告 0 错误（506 文件）、[company-static-audit.mjs](../../../checks/audit/company-static-audit.mjs) `--strict` `scanned=178 violations=0`、`jscpd` 0 克隆（169 文件）。
- `pnpm -s exec vitest run --maxWorkers=2 --testTimeout=60000 --coverage --coverage.reporter=json-summary --coverage.reportsDirectory=runtime/coverage-ratchet && node checks/audit/coverage-ratchet.mjs --from-existing`（`7aff3476`）→ **Test Files 311 passed (311)**，**Tests 3001 passed (3001)**；`coverage-ratchet: PASS（248 文件；基线 2026-11-26；豁免 4 条）`；`477478c6` 针对性 6 组回归（`cultivation-context` / `company-hq` / `session-chrome` / `req-command` / `strategy-panel` / `strategy-panel-input`）→ **6 passed (6)**，**79 passed (79)**。
- 6 条无密钥检查链（`source tools/dev/env.sh`，在 `7aff3476` 实跑退出 0）：
  - `node checks/lanes/preset.entry.mjs` → `ALL PASS`（6 个角色 + 5 个非角色 preset 全部可挂载）。
  - `node checks/lanes/client-load.entry.mjs` → `ALL PASS`。
  - `node checks/lanes/ui-scene.entry.mjs --isolated --expected` → `ALL PASS`（金样一致 2 个页签：作战室/档案室）。
  - `node checks/lanes/ui-scene.entry.mjs --isolated --lang en` → `ALL PASS`（en 页面无中文残留：War Room/Archives）。
  - `node checks/lanes/client-error-chain.entry.mjs` → `ALL PASS`。
  - `node checks/lanes/multi-window-banner.entry.mjs` → `ALL PASS`。
- `git diff dcc6a029..477478c6 --name-only -- vendor/dsh` → 输出为空（`vendor/dsh/` 零字节改动）。
- 审查：独立只读 `research` 子代理两轮盲审通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`；首轮审 `dcc6a029..0923e66b` 报 2 阻断 3 建议 → `477478c6` 全清 → 复审 `0923e66b..477478c6` 判定 **PASS，0 阻断**）。

## 未覆盖轴

- [covered] 311 个 spec 文件（3001 用例）、248 文件覆盖率棘轮、`typecheck`/`oxlint`/`company-static-audit`/`jscpd` 与 6 条无密钥检查/真浏览器 E2E 车道均实际通过 → 去向：[BUG-COVERAGE.generated.md](../../../tests/BUG-COVERAGE.generated.md) / [coverage-baseline.mjs](../../../checks/lib/coverage-baseline.mjs) / [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs)
- [environment-gap] 真实 `DEEPSEEK_API_KEY` 多角色立项回放与现场运行时探针观察尚未在本轮修复后重跑 → 去向：[2026-11-28-runtime-logging-and-diagnostic-probes.md](../../../_backlog/_archive/settled_issues/2026-11-28-runtime-logging-and-diagnostic-probes.md) / [2026-11-28-native-runtime-observability-and-diagnostics.md](../process/2026-11-28-native-runtime-observability-and-diagnostics.md)
- [policy] 历史 v3 数据盘残留修补与全仓旧动议回补属既有存量治理范畴，不在本轮 Bugfix 代码 diff 中改写 → 去向：[audit-scripts.test.mjs](../../../tests/checks/audit-scripts.test.mjs)
