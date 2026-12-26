# Agent Note: 维护面确定性杠杆脚本、开发 Skill 去官僚瘦身与自治前置规则

Status: implemented

> Owns: `tools/lib/repo/backlog-close.ts#planBacklogClose`
> Pin: `tests/tools/backlog-close-and-notes-archive.spec.ts`
> Supersedes: 无

## 问题

编码 Agent 在维护本仓时长期承受两类结构性摩擦：

1. **确定性维护动作靠 LLM 手工拼装**：结案归档一张 backlog 卡需手工改头、翻状态、`git mv`、重写相对链、更新双边索引并检查关联 research 是否失活；归档一篇 Note 需手工在第 4 行插 `Archived:`、全仓重写活入链与 `> Supersedes:` 并封存；`pnpm notes:for` 只查单路径，缺少按 `git diff` 批量扫活跃 Note 与 `rejected/` 护栏的入口；既有 `tools/dev/build-client.ts` 未挂进 `package.json`，导致 `_backlog/methods/bug-fix.md` 仍教手工拼漏指纹构建命令。
2. **开发侧流程膨胀与派活/自治边界缺口**：`.agents/skills/close-out-definition/SKILL.md` 膨胀至逼近 8KB 硬帽且与 `docs/guides/dev-loop.md`、`docs/policy.md` 重复多处 P0 样板；缺少统一的精简子代理 kickoff 契约（可逆自决 vs 4 类不可逆暂停、写码前主控拍两套互斥 `named data shape`）、反口号审计条款、陌生域 `runtime/tmp/` 一次性原型与 Plan Mode 的衔接，以及 `docs/policy.md` 中新自治循环人工陪跑（Earn Trust）、阶段拉停回退权与 §P3 三上限的无强制器登记。

## 决定

不新增第 59 道门禁也不新增第 7 个探针（严守 `policy.md` §P2 封顶），用确定性小脚本替代重复手工步骤，并同步压薄开发 Skill 与补齐自治前置规则：

1. **三加一确定性维护杠杆**：
   - `tools/lib/repo/backlog-close.ts` + `tools/repo/backlog-close.ts`（`pnpm backlog:close`）：纯逻辑与薄 CLI 分离，支持 `--dry-run`、pnpm `--` 分隔符与公历日期校验；用 `repo-markdown.ts` 的 `mdast` 原语将状态/审查/去向改写严格限定在卡头引用块内（不污染正文），同时覆盖 issue/bug 结案、非 Markdown 研究资产目录前缀重映射、跨 `sourceMarkdownFiles` / `tests/` / `_backlog/_archive/` 的活入链重写，以及失活 research 检测与 `--archive-research` 同迁（绝不触碰封存的 `notes/archived/`）。
   - `tools/lib/repo/notes-archive.ts` + `tools/repo/notes-archive.ts`（`pnpm notes:archive`）：在第 4 行精确插入 `Archived: YYYY-MM-DD`，保留归档件自身出链，同步重写 `sourceMarkdownFiles` / `tests/` / `_backlog/_archive/settled_issues/` 的 Markdown 链接与 `> Supersedes:` / 反引号仓根路径，并经 `tools/drivers/note-archive-git.ts`（绝对路径 `git mv`）与 `notes-seal.ts --write` 完成封存。
   - 扩展既有 `probes/analyze/notes-audit-probe.ts` 支持 `--for-diff`（`pnpm notes:for-diff`）与 `--base=<ref>`，采用 `git -c core.quotepath=false diff --name-only -z` 防止非 ASCII 路径漏检，并对无效 ref 或非 git 仓库 fail-closed 退出码 2。
   - 在 `package.json` 暴露 `build:client`、`backlog:close`、`notes:archive`、`notes:for-diff`，更新 `_backlog/methods/bug-fix.md`，同步压薄并双向对齐 `docs/reference/commands.md` 与 `checks/INDEX.generated.md`。
2. **开发 Skill 去官僚瘦身与精简派活/反口号条款**：
   - 压薄 `.agents/skills/close-out-definition/SKILL.md`（保留 `vendor/dsh` 与 `policy.md#p0-` 链接防触发 `vendor-pin`）、`test-asset-definition/SKILL.md` 与 `company-ui-change-definition/SKILL.md`；不动 `capability-addition-definition` 与 `web-window-ops`。
   - 在 `close-out-definition/SKILL.md` 与 `docs/guides/dev-loop.md` 落地精简 Kickoff Bar（可逆自决 vs 4 类不可逆暂停）、写码前两套互斥 `named data shape`、陌生域 `runtime/tmp/` ≤10min 一次性原型接 Plan Mode；在 `agent-note-definition/SKILL.md` 与 `close-out-definition/SKILL.md` 补反口号审计条款。
3. **自治前置与既有槽位下的临时战役落点**：
   - 在 `docs/policy.md` §P1/§P3 补齐 Earn Trust 人工陪跑与每阶段拉停产线回退权，并在 §P7 台账登记 §P3 三上限的复审日。
   - 在 `docs/contracts/runtime.md` 既有 `reports/` 槽与 C 档清扫下登记可选的临时战役 TSV 子目录 `reports/goals/`（并在 `tools/repo/prune-runtime.ts` 同步纳入 C 档清扫），不新增顶层槽、不改 `RUNTIME_SLOTS`、永不入 git。

## 备选方案

- **继续靠提示词与人工记忆完成 6 步归档与 diff 查 ADR**：实践证明手工归档频繁漏改相对链、计数或失活 research，且单路径 `notes:for` 在跨模块提交前成本过高；依据「把确定性重复动作沉淀为薄脚本（build-the-lever）」原则，改为无状态纯规划器 + 带 `--dry-run` 的薄 CLI，具体改变了归档由人手搬运转为沙盒可测的代码路径。
- **直接调高 `doc-budget` 上限来容纳新增命令与政策条款**：调高上限会纵容文档与 Skill 无限膨胀；具体改为先删重复 P0 样板与组件细则、压薄旧表说明，在原预算内留足 ≥5% headroom 写入高信息密度条款。
- **在 `runtime/` 顶层新建独立 `goals/` 槽或把长程决策 TSV 入库 git**：前者打破 `RUNTIME_SLOTS` 封闭九槽契约并触发 `runtime-layout.spec.ts`，后者违背已退役集中决策台账的单源决议（[2026-12-04 退役决策台账 Note](../simplification/2026-12-04-retire-decision-ledger-one-home.md)），故改挂在既有 `reports/` 槽下的 gitignored `reports/goals/` 并由 `prune-runtime.ts` C 档兜底。
- **为新维护杠杆单独新增结构门禁或独立探针文件**：会突破 `policy.md` §P2 门禁/探针封顶，且既有 `notes-audit-probe.ts`、`script-triggers`/`script-index`/`command-refs`/`face-boundaries` 已完全覆盖该面，故扩展既有探针与单测而非加门。

## 后果

- **买到**：归档卡、归档 Note、按 diff 查 ADR 与构建客户端均收敛到可 `--dry-run`、未知旗标 fail-closed 且可被真实 `backlogLivenessProblems` / `validateMarkdownLinks` / `noteEdgeProblems` 沙盒验证的单一命令；开发 Skill 与文档在原预算内更薄且补齐派活、反口号与自治前置红线。
- **付出**：维护面新增两个纯逻辑模块（`tools/lib/repo/backlog-close.ts`、`tools/lib/repo/notes-archive.ts`）与两个薄 CLI，后续若调整 `_backlog/` 索引表头或 `notes/` 头部格式须同步维护规划器及沙盒单测。
- **未覆盖边界**：`policy.md` §P3 三上限与「写码前先拍两套互斥 `named data shape`」仍属无全局机械拦截的流程纪律（§P3 已入 §P7 台账定期复审）；长程战役 TSV 驱动脚本按需在实际战役发生时再写，不在本决定中提前框架化。

## 验证

- `backlog-close` 与 `notes-archive` 纯逻辑沙盒闭环（含真实 `backlogLivenessProblems`、`validateMarkdownLinks`、`noteEdgeProblems`、非 Markdown 研究资产、bug 独占研究、多行消费者与冻结层零改动）：[backlog-close-and-notes-archive.spec.ts](../../../tests/tools/backlog-close-and-notes-archive.spec.ts)（归档后门禁报红、误改 `notes/archived/`、污染正文 `审查：`、破坏非 Markdown 资产链或 `--dry-run` 写盘即红）。
- `notes-audit-probe --for-diff`（含非 ASCII 路径、`--base=`、无效 ref/非 git 目录 fail-closed）与新 CLI `--help`/未知旗标/相对 `--root` `git mv`：[notes-audit-cli.test.ts](../../../tests/checks/notes-audit-cli.test.ts)。
- 维护面边界、运行时封闭九槽、文档预算、命令双向对齐与门禁/探针封顶：[face-boundaries.spec.ts](../../../tests/repo/structure/face-boundaries.spec.ts)、[runtime-layout.spec.ts](../../../tests/repo/structure/runtime-layout.spec.ts)、[window-contract.spec.ts](../../../tests/tools/window-contract.spec.ts) 与 `pnpm verify`（`doc-budget` / `command-refs` / `script-triggers` / `script-index` / `vendor-pin` / `gate-wiring` / `company-root-carriers` / `md-links` / `notes-format` / `backlog-liveness`）。
