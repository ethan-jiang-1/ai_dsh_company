# Agent Note: R4-W1 紧反馈环、门禁减法、遥测纠偏与治理减压

Status: implemented

> Owns: `checks/run-gates.ts#GATE_LOADERS`
> Pin: `tests/checks/verify-cli.test.ts`
> Supersedes: 无

## 问题

R3 之后维护反馈环仍存在结构性拖慢与激励失真：`checks/run-gates.ts` 在 `--only` 过滤前强行 `Promise.all` 预载全部门禁；`probes/analyze/notes-audit-probe.ts --drift` 对每篇 Note 逐文件执行 `git log -1`；`.githooks/pre-push` 对纯文档提交也跑全量门禁；`ledger-participation` 仅检查 gitignored 本地盘而在 CI 永久跳过；`doc-budget` 使半数受管文档余量不足百字节，叠加 `notes-supersession` 强制将实施 Note 塞入活 `docs/` 形成窒息循环；`escape-ledger.ts` 的 Class 12 抢先匹配且含 `readme`/`backlog` 宽词，劫持大量热 UI/产品缺陷并缺失历史冷卡 `priorBugRefsByBug`；`## What 契约` 无机械强制且多处规则文档自相矛盾。

## 决定

1. **惰性门禁加载与单次历史扫描**：`checks/run-gates.ts` 改用 `import type` 与惰性 `GATE_LOADERS`，`--only` 仅动态加载选中门禁；`checks/gates/gate-wiring.ts` 直接校验 `GATE_LOADERS` 与 `checks/gates/` 双向一致、无重复且 `id` 与 import 路径同名。`notes-audit-probe.ts --drift` 改为单次 `git log --format=__COMMIT__%ct --name-only` 建路径与目录前缀最新时间戳索引。`.githooks/pre-push` 对纯文档变更收窄为文档/笔记/backlog/秘密可移植性门禁集（空范围或失败时 fail-closed 回落全量）。
2. **门禁减法与过期声明清理**：退役 `ledger-participation`（口径函数 `canonicalParticipation` 仍住 `tools/lib/company/converge-rules.ts`），移除 `EXPECTED_SKIPS` 对应项并将 `MAX_GATES` 棘轮收紧至 `56`；清理 `checks/gates/nav-count-claims.ts` 中两条已过时的旧版散文断言。
3. **解除 `doc-budget` 与 `notes-supersession` 窒息**：封存零活文档引用的 R2 施工日志并运行 `notes:seal --write`；为余量过紧的核心文档核定合理留白上限；`notes-supersession` 保留 `Supersedes` 双向回链与活跃 `rejected/` 挂活 `docs/` 为硬失败，将 `implemented/` 孤儿降为观察计数。
4. **遥测纠偏与 `What 契约` 门**：`tools/lib/repo/escape-ledger.ts` 分类前剥离元数据与链接噪声、将 Class 12 移至产品类之后并去除 `readme`/`backlog` 宽词、归一 `.mjs` 历史路径；`checks/audit/escape-rate-audit.ts` 额外披露未引用 `BUG-` 的 `fix(...)` 提交数；由 `ledger.json` 各 epoch 的 `parentSha` 回填 `_backlog/_archive/escape-stats.json` 的 `priorBugRefsByBug`。`checks/lib/backlog-liveness.ts` 对 `opened >= 2026-12-29` 的 `待落地` 问题卡强校 `## What 契约` 五字段。
5. **消除规则矛盾与代理 KPI**：统一 `dev-loop.md`、`company-ui-change-definition`、`preset-change-definition`、`_backlog/methods/` 中关于 `CODING_STANDARDS.md` 加载时机、原型留删、门禁天花板、双轴盲审与禁裸行数 KPI 的口径，并删去多份 skill 中重复粘贴的 §P0 样板行。

## 备选方案

- **继续保持 `run-gates.ts` 顶层静态全量 `Promise.all`**：单门重跑每次承担无关模块（含 AST/编译依赖）加载开销，削弱内环响应。
- **保留 `implemented/` 孤儿强制入链并持续上调 `docs/` 上限**：会把核心合同页不断挤成链接墙与缩写暗语，违背人类与 Agent 可读性；真正必须硬挂活 `docs/` 的是负知识防复犯的 `rejected/`。
- **只删 `>` 摘要行 `_backlog/bugs` 不调 Class 12 规则优先级**：实证显示正文引用 `README` 仍会大量误劫持热 UI 缺陷至 Class 12，必须同步收紧词域并下调优先级。

## 后果

- **买到**：单门 `--only` 与 `notes:drift` 反馈环大幅提速；纯文档推送不再触发无关运行态门禁；门禁总数棘轮下移至 `56`；核心文档恢复可读留白同时 `rejected/` 护栏不松；逃逸统计与冷卡 FixBites 恢复真实信号；新建 `待落地` 问题卡缺 `What 契约` 即红。
- **付出**：`implemented/` 零入链不再硬拦，需靠定期 `notes:drift` 与 `notes-consistency-audit` 分诊；`ledger-participation` 的本地台账格式校验退回写入点 `canonicalParticipation` 负责，CI 本就无该私有盘文件。

## 验证

- 门禁接线与 CLI：`tests/checks/verify-cli.test.ts`、`tests/checks/gates-negative.test.ts`（红形态：删除或错绑 `GATE_LOADERS` 行、重复 id、门禁总数超封顶）。
- 取代与否决护栏：`tests/checks/notes-supersession.test.ts`（红形态：取代缺回链、活跃 `rejected/` 缺活 `docs/` 入链；放行：`implemented/` 零入链仅记观察）。
- 遥测与 `What 契约`：`tests/tools/escape-ledger.spec.ts`、`tests/tools/backlog-liveness.spec.ts`、`tests/checks/backlog-gc-prior-refs.test.ts`（红形态：UI 缺陷引用 `README`/`_backlog/bugs` 仍误入 Class 12、`.mjs` 未归一、`待落地` 新卡缺任一 `What 契约` 字段）。
- 实测入口：`pnpm verify`、`pnpm verify --only doc-budget`、`pnpm notes:drift`、`pnpm test:checks`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`。
