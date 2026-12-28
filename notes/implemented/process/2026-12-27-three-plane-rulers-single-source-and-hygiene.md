# Agent Note: 三面治理以原生 SDK 尺子、零 vendor 预算单源与精准静态审计收口

Status: implemented

> Owns: `packages/company-pack/src/lib/prompt/host-prompt-text.ts`
> Pin: `checks/gates/handbook-budget.ts`
> Supersedes: 无

## 问题

仓库同时存在三个相互耦合的“坏尺子与影子事实源”问题，使部分绿色检查不再代表真实约束：

1. **评测与校准失真**：旧桥接插件 `sdk-session-preset-bridge.ts` 在 DSH 0.3.0 下因 `options.setup` 恒非空而失效，非 CEO preset 静默回落 `ceo`；`dsh-sdk-app` 排在公司包之后污染 Host 工具面；`approval: never` 短路 `request_signoff`；未接 `onUserQuestion` 触发 120s 等待；CFO 用例与随包只读 `human-interface.md` 矛盾，部分草稿无法过 `prd-gate`；校准审计缺少 `worker()` 容错、`ignore` 过滤与 wall 归因，并使用零宽 Wald `youdenJCi95`；行为非劣效缺 `N_min` 功效下限与 `k` 对称校验。
2. **预算门禁失真**：`checks/gates/handbook-budget.ts` 持有与运行时脱节的影子常数、死 `retry.md` 条件且漏计 `governanceInvariantsText` 与手册包装头，无法在未构建 `vendor/dsh` 的 `fresh-clone.yml` 里直接导入 `src/host/prompt/`。
3. **静态审计与文档漂移**：`failOpenUndefined` 误报率高而 `formatStaticAuditReport` 漏印 `silentCatchReturn`；`picker-store.ts` 静默丢弃 `composed` 读取失败；6 处 IME `keyCode === 229` 各自携带 `@deprecated` 抑制；多处棘轮与 `entry-probe` 观测器漂移；`security-scan.ts` 热路径重复运行 44 支合成夹具自测；`_backlog/AGENTS.md` 未入字节预算。

## 决定

1. **评测与校准切换至 DSH 0.3.0 原生协议与严谨统计口径**：
   - 删除死桥接插件，将 `company-sdk` bundle 改为 `['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-sdk-app', '@deepseek-ai/dsh-sdk-preset', 'dsh-company-pack']`，通过 `agent-preset-registry` 原地覆盖绑定目标 preset 并在 trial 结束后硬断言 `header.agentPreset === preset`；`approval` 改为 `ask` 并在 `client.start()` 后安装返回 `{ outcome }` 的 `onRequest`；接入快速跳过 `onUserQuestion`；`--mock` 覆盖 CEO 与非 CEO（`worker-researcher`）并拒绝静默跑错题；
   - CFO 用例对齐 `policy-lines.md` / `human-interface.md` 报价毛利与折扣签核线；补齐 `signoffs/` 与角色 `journal/` 写白名单、用例 14 迁至 `kb/company.md` 并补发 `ask-user-question`、用例 15/18 补合法 MRD+StRS+PRD、`named-delegate` 补 `allowedRoster` 校验；
   - 行为非劣效门使用 ITT 口径 Pooled Newcombe-Wilson（Method 10）与 Exact Rule-of-Three $N_{\min}$ 并强校验 `k` 对称（缺 `k` 或非正整数即抛错）、用例键集一致、宏平均 `explain.pp`；live 入口对脏树默认拒跑（`--allow-dirty` 显式放行）并对 `src/` 新于 `lib/{index,client}.js` fail-closed，三元组同步记录 `runtime_content_sha` 与 `pack_dirty`；校准审计补 `worker()` `try/catch`、`ignore` 过滤、wall 归因与 Newcombe Method 10 `youdenJCi95`；`drift-eval.yml` 将校准拆为独立并行 job。
   - 确立四面证明口径：轨 0（同家族模型对抗仅作证伪滤网）→ 轨 1（结构与语义守恒纯减法）→ 轨 2（字节级 replay 不动点）→ 轨 3a/3b（定向多智能体非劣效消融与校准粗筛）。
2. **建立零 vendor 纯文本单源并拆分真实常驻预算**：
   - 将 `CompanyLanguage` 移入既有 `src/lib/shared/role-copy.ts`（`company-language.ts` 重导出），在 `src/lib/prompt/host-prompt-text.ts` 集中放置零 `@deepseek-ai/*`、零 `node:*`、零 `Buffer` 的提示词构建器与常量；
   - `checks/gates/handbook-budget.ts` 改消费该纯模块与 `DELEGATION_CAPABILITIES`，修复死 `retry.md` 判定并固定 64B 规范路径计算；将 `systemPrompt.context`（`GOVERNANCE_INVARIANTS_MAX_BYTES = 1_024`）与 `systemPrompt.section`（`ROLE_RESIDENT_MAX_BYTES = 22_528`）分开结算，避免用假上限掩盖真实体积。
3. **精准收紧静态审计、错误可见性与门禁热路径**：
   - 退役高假阳性 `failOpenUndefined`，在 `formatStaticAuditReport` 补打印 `silentCatchReturn`；`picker-store.ts` 增加向后兼容可选 `onComposedError` 并在 `src/client/index.ts` 接回错误上报（守住 `src-layering`）；`safe-file.ts` 收口具名 `ignoreCleanupSecondaryError`；清除用户可见报错串及 `src/client/index.ts` 4 处 effect 标签中的内部编号，并在 `company-static-audit.ts` 新增零豁免 AST 硬规则 `R4:no-runtime-bug-id-string` 与 `R4:no-meaningless-comment`；将一线规则同步落入 `packages/company-pack/AGENTS.md` 与 `.agents/skills/preset-change-definition/SKILL.md`；新增结构接口 `src/client/contract/ime.ts` 统一 IME 组合判断并压低 `oxlint-disable-next-line` 天花板；
   - 收紧全部存量棘轮盈余，并在 `fullRepoMode` 下启用 `LIB_CJK_RATCHET` / `HOST_CJK_RATCHET` 盈余检查（不干扰合成 program 单测）；删 `company-skeleton.ts` 与 `pack-shape.ts` 重叠的 `files`/`bin` 断言；将 44 支安全夹具自测迁至 `tests/checks/security-scan-fixtures.test.ts`，门禁保留 `MANIFEST.json` 双向指纹与 `content/` 真扫。
4. **恢复观测器并清理活文档硬错**：
   - 恢复 `checks/lib/entry-probe.ts` 基线标题与现行检查名，测试改为读取真实 `AGENTS.md` 与 `content/AGENTS.md` 并释放一条 `testsLiteralsAllow` 豁免；修清已确认的活文档漂移、下调 `demo.md` 上限、消重并将 `_backlog/AGENTS.md` 纳入 `DOC_BYTE_BUDGETS`；精简 6 份开发 skill 的 P0 样板复述为短指针。

## 备选方案

- **在 `handbook-budget.ts` 直接导入 `src/host/prompt/*.ts`**：会被 `delegation-contracts.ts` 的 `@deepseek-ai/dsh-scope` 依赖在未构建 `vendor/dsh` 的 `fresh-clone.yml` 击穿；因此改为零 vendor 的 `src/lib/prompt/host-prompt-text.ts`。
- **新建纯类型文件承载 `CompanyLanguage`**：纯类型文件会导致增量 V8 覆盖率 0% 触红，因此迁入既有 `role-copy.ts`。
- **CFO 3 题强行保留 USD 50k 固定支出并覆盖 `policy-lines.md`**：会与随包只读 `human-interface.md` 产生无法消除的规则矛盾，因此改走方案 A（毛利/折扣报价签核线）。
- **在 `preset-picker` 直接导入 `wiring/error-ring.ts`**：违反 `src-layering` 域隔离，因此由控制器提供可选 `onComposedError` 回调并由入口装配层注入。
- **采用 `NaiveSNW` 或保留 `pass^k === 1` 作为非劣效门**：前者在跨题异质场景错误膨胀方差，后者在常规通过率下对 14 题造成极高假红率，因此采用 Pooled Newcombe-Wilson + Exact Rule-of-Three，并仅在 `strict` 模式保留 `pass^k === 1`。
- **机械剥除源码 `BUG-NNN` / 盲禁 `void` / 用对抗辩论代替消融**：另见 [rejected Note](../../rejected/process/2026-12-27-mechanical-comment-stripping-shadow-budgets-and-debate-proof.md)。

## 后果

- **买到**：评测与校准真正挂载目标 preset 并具备可解释的统计下界；预算门禁在 `fresh-clone.yml` 下与运行时单源同构、无影子常数假绿；静态审计聚焦真实吞错与盈余收紧；`entry-probe` 重新观测真实入口；`_backlog/AGENTS.md` 受字节预算守卫；`verify` 热路径不再重复派生 44 支合成自测进程。
- **付出**：`host-prompt-text.ts` 迁入 `src/lib/` 带来 `LIB_CJK_RATCHET` 新登记项（同步从 `HOST_CJK_RATCHET` 削减）；`drift-eval.yml` 拆出独立并行校准 job 增加并发 runner 占用；`--mock` 仅支持显式脚本化用例，不再对任意 `--case` 伪造通过。
- **未覆盖**：本轮未执行需要真模型密钥的 live `behavior-eval` 与 live `verifier-calibration` 消融实验，因此在完成轨 3a 实证前未删减运行态重复提示词；`notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md` 仍待用户就 S4-cloud 另行裁决。

## 验证

- `checks/gates/handbook-budget.ts` 与 `tests/lib/prompt/host-prompt-text.spec.ts`：单源构建器或分项上限漂移（含负测注入超限字节）即红。
- `tests/tools/behavior-eval-cases.spec.ts`、`tests/tools/behavior-eval-corpus.spec.ts` 与 `checks/lanes/behavior-eval.entry.ts --mock`：preset 回落 `ceo`、非对称 `k`、欠功效小样本、考场元词泄漏或旧构建未重编即红。
- `tests/tools/verifier-calibration.spec.ts` 与 `checks/audit/verifier-calibration-audit.ts --self-test`：退回 Wald 零宽区间、wall 耗尽误计翻转或竞态写盘误报即红。
- `tests/repo/budget/debt-ceiling.spec.ts`、`tests/tools/company-static-audit.spec.ts`、`checks/audit/company-static-audit.ts --strict-surplus` 与 `tests/checks/security-scan-fixtures.test.ts`：任一盈余未收紧、抑制指令反弹、重新引入 `failOpenUndefined`、`src/` 出现运行时 `BUG-NNN` 字符串或无意义注释（`R4:no-runtime-bug-id-string` / `R4:no-meaningless-comment`），或安全夹具失去干净、违规与无输入面三种退出码区分度即红。
- `tests/session/entry-probe.spec.ts` 与 `checks/gates/doc-budget.ts`：入口基线失配或受管文档越出留白区间即红；空置 >20% 自 2026-12-28 起报 WARN（[见](2026-12-28-r2-w1-doc-budget-slack-warn.md)）。
- `checks/lanes/replay.e2e.ts` 与 `checks/lanes/preset.entry.ts`：运行态文案与金样侧车失配或任一 preset 挂载失败即红。
