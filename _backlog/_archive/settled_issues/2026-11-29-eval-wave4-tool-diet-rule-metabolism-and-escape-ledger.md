---
status: 已结
opened: 2026-11-29
---

# 推敲：Agent 评估与演化 Eval Wave 4 — 50+ 工具面保依赖瘦身、规则代谢与逃逸率闭环

> 立卡：2026-11-29 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是
>
> **结论/去向**：note — [Eval Wave 4 实现 Note](../../../notes/implemented/testing/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md)
>
> **审查**：agent（独立只读盲审）— `99fe9436-abdb-4a39-b0a3-459e1811a32b`（首轮 3 Blocker + 2 Nit 全清零；二轮 `VERDICT: PASS (0 Blocker)`）

**问题与期望结果：** 拥有 Eval Wave 1–3 的硬尺子和行为集之后，才能安全推进最容易产生长期复利的三项演化治理：① **50+ 工具面过胖税**：当前 CEO 52 / VP-Eng 54 / CFO 49 工具每轮全量重传，推高多步 Input 二次方成本并稀释工具路由注意力（且 `ComplexMCP` 证实不能用静态 RAG 盲裁互依赖工具池，必须靠真实日志统计 + 显式前置依赖图做静态按角色裁剪）；② **规则只增不删（`Catastrophic Remembering`）**：75 个门禁、`AGENTS.md` 99 行与各角色 persona 里大量旧模型/旧 DSH 微操拐杖缺少 `warrant / refute` 代谢记录与“升 pin / 换模型 `Stress-test & Strip`”流程，也尚未把能代码化的硬红线下沉为 `ctx.tools.guard()`；③ **行覆盖率泡沫与缺后验逃逸率闭环**：`BUG-COVERAGE` 缺同期 commit/PR 分母与“哪层漏放”归因，`packages/company-pack/src/lib/` 核心读模型尚无周期增量变异抽检，也缺少借鉴 DSH `e2e.yml` 的有密钥漂移探测 CI 模板。期望以证据驱动完成工具面保依赖瘦身、规则代谢机制与逃逸率闭环。
**当前情况：** `vendor/dsh/packages/core/tools/` 原生提供 `ctx.tools.guard()` 与 `ctx.tools.restrict()`；`vendor/dsh/packages/guard/` 原生提供 `repeat-tool-reminder` / `timeout-policy`；`vendor/dsh/.agents/notes/implemented/testing/2026-06-19-real-api-e2e-ci.zh.md` 提供了现成的有密钥漂移 CI + preflight 防自跳过范式。建议在 **Eval Wave 3 归档之后**执行本卡（确保瘦身与拆拐杖全程受行为集与 `replay.e2e.mjs` 回归保护）。
**未决问题：** 各角色具体可裁工具列表必须在 Slice 4A 基于真实历史会话日志分布 + 显式工作流前置依赖核对后确定，严禁凭感觉一刀切。
**下一步：** Eval Wave 3 结项且用户以 `/goal` 触发本卡后，按 Slice 4A → 4B → 4C 顺序落地并经独立只读盲审归档。

## 范围与排除项

- **在范围内**：
  1. **Slice 4A（基于会话日志的 50+ 工具面保依赖瘦身 + DSH 循环守卫核校）**：
     - 在 `tools/lib/session/`（复用既有会话遍历）新增只读工具使用频次统计原语，输出 6 角色「声明工具数 vs 实际使用工具 vs 零调用候选工具」审计表；
     - 严守 `ComplexMCP` 依赖完整原则（**严禁引入语义 RAG 盲裁工具池**），通过各 preset `agent.cordis.yml` 裁剪或 Host `ctx.tools.restrict()` 做**保依赖静态瘦身**，显著压降非研发经营角色（如 CFO / CMO / VP-Sales / COO）的僵尸工具 schema 暴露，并同步刷新 `snapshots/replay/*/replay/tool-schemas.expected.json`；
     - 核对 `@deepseek-ai/dsh-guard`（`repeat-tool-reminder` / `timeout-policy`）在公司 preset 的挂载与阈值，防止长动议空转触发步数二次方成本爆炸。
  2. **Slice 4B（`阶 2` 硬守卫下沉 + 规则代谢 `Stress-test & Strip` SOP）**：
     - 从现有 persona 长段微操中挑选至少 **2 条**高频可机检合规红线（如越权写别职能目录、未签核阻断或非法角色越编），通过 DSH 原生 `ctx.tools.guard()` 与工具管道 `pre-execute` 钩子下沉为确定性代码守卫（配红→绿真 Cordis `Context` 单测），并在行为集与 `replay` 零退化前提下真删除对应过时文本拐杖；
     - 在 `docs/guides/` 或 `docs/contracts/release.md` 升 pin 流程中接入极简 **规则代谢与换代 `Stress-test & Strip` 检查单**（要求新加非明显文本拐杖在 Note/卡记明 `warrant` 与 `refute`，升 pin/换模型时逐件压测真删、核心安全红线排除自动剪枝；小仓不引入高维护税的双文件 `AGENTS.src.md` 编译链）。
  3. **Slice 4C（周期逃逸率账本 + `src/lib/` 增量变异抽检 + 漂移探测 CI 模板）**：
     - 基于 `_backlog/_archive/fixed_bugs/`、`git log` 周期 commit 数与 `tests/failure-classes.md`，落地轻量只读脚本输出**合并后逃逸率与漏放归因账本**（带精确分子/分母与 13 失败类分布）；
     - 仿照 `checks/lanes/generative.e2e.mjs` 的 `gate-mutation` 范式，为 `packages/company-pack/src/lib/` 2–3 个最核心纯逻辑模块（如 `deliverables` / `authorship` / `presence`）新增**增量变异抽检**（keyless，纳入 `weekly` 或 `generative.e2e.mjs`），打破纯行覆盖率幻觉；
     - 借鉴 `vendor/dsh/.agents/notes/implemented/testing/2026-06-19-real-api-e2e-ci.zh.md`，沉淀一份独立于无密钥 CI 的有密钥漂移探针 workflow 模板（含 `preflight` 防自跳过假绿、fork/dependabot 隔离、显式固定 API 端点与步级 secret，默认 opt-in 待仓库配置 secret 后开启）。
- **不在范围内**：
  - 严禁修改 `vendor/dsh/` 任何字节；
  - 严禁上静态语义 RAG 动态裁工具池；
  - 严禁把安全红线纳入自动规则剪枝，也严禁无回归的“推土机重写”；
  - 不在未配置 CI secret 时把有密钥漂移 workflow 设为默认必过 PR 阻断门。

## 已知与未决

- **已确认事实（2026-11-29 审计）**：
  - `tests/failure-classes.md` 第 4 行记录当前 CEO 52 / VP-Eng 54 / CFO 49 工具，`worker-researcher` 26 工具；
  - `checks/lanes/generative.e2e.mjs` 已稳定运行 1000-case `mdast` 差分 + `gate-mutation`（4–10s）；
  - `docs/policy.md §P2` 第 3 条已确立规则代谢与拆拐杖原则。

## 方案与取舍

- **静态按角色保依赖裁剪（preset / `ctx.tools.restrict`），不上 RAG 路由**：`RE-04 02`（`ComplexMCP`）实证静态语义 RAG 裁互依赖工具池会让严格成功率从 55.31% 暴跌至 13.47%；按角色静态声明保前置依赖既降 Input Token 又零隐式断链风险。
- **小仓不引入 `AGENTS.src.md` 编译链**：遵循 `RE-02 07` 适用边界（规则在百行内的小/中仓维持单文件 + Note/卡记录 `warrant/refute` + 升 pin 压测清单，避免双文件与构建税反噬）。

## /goal 执行防踩坑手册（流程顺畅保障）

1. **开工必读 Skill**：`.agents/skills/agent-eval-definition/SKILL.md`、`.agents/skills/preset-change-definition/SKILL.md`、`.agents/skills/close-out-definition/SKILL.md`。
2. **裁剪角色工具后的四联回归必跑**：
   - 修改任何 `packages/company-pack/presets/*/agent.cordis.yml` 工具行后，必须同 diff 跑完：① `pnpm test tests/presets`；② `source run/env.sh && node checks/lanes/preset.entry.mjs`；③ 刷新并复跑 `source run/env.sh && node --import tsx/esm checks/lanes/replay.e2e.mjs`（确认 `tool-schemas.expected.json` 与 `replay-fixture-freshness` 全绿）；④ 核对 `tests/failure-classes.md` 第 4 行与 `snapshots/README.md` 中的工具数声明同步更新！
3. **`ctx.tools.guard()` 下沉必须走真 `ToolRegistry` 单测与 HMR 清理验证**：
   - 新增 Host 守卫必须验证 `dispose()` 卸载零残留，并按 `docs/testing.md §3.10` 与 Wave 3 范式走真 Cordis `Context` + `ToolRegistry`。
4. **注意 `doc-budget` 5% headroom**：
   - 更新 `docs/contracts/release.md` 或 `docs/guides/` 加入 `Stress-test & Strip` 检查单时，立刻跑 `pnpm verify` 核对 `doc-budget`，不超 95% 留白上限。
5. **严禁中途自判完成**：独立只读 `research` 子代理盲审（0 Blocker）+ `set -o pipefail` 全量验证链后归档。

## 事实与读者

- 事实（新增/修改）：角色工具使用审计、preset/`ctx.tools.restrict` 静态瘦身与 `tool-schemas.expected.json` 刷新、≥2 条 `ctx.tools.guard()` 硬守卫下沉与旧 persona 拐杖真删除、换代 `Stress-test & Strip` 检查单、逃逸率只读统计与 `src/lib/` 增量变异抽检、有密钥漂移 CI 模板。
- 唯一入口：`packages/company-pack/presets/*/agent.cordis.yml`、`packages/company-pack/src/host/`、`checks/lanes/generative.e2e.mjs`、`docs/contracts/release.md`。
- 读载体 / 写载体：`pnpm test`、`pnpm verify`、`preset.entry.mjs`、`replay.e2e.mjs`、`generative.e2e.mjs`。
- 环境坏法：裁掉某角色隐式依赖工具导致 `preset.entry.mjs` 或行为集失败；改工具行忘刷 `tool-schemas.expected.json` 触发 `replay-fixture-freshness` 红；`release.md` 扩写超 `doc-budget` 95% 留白。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `source run/env.sh && node checks/lanes/preset.entry.mjs && node --import tsx/esm checks/lanes/replay.e2e.mjs` | 工具面静态瘦身后全部角色真挂载零失败，5 场景 keyless 回放全绿；目标经营角色暴露工具数与每轮 tool schema 字节量较基线有明确量化下降且前置依赖完整 | 挂载失败、回放 diff、或误删必要前置工具 |
| `pnpm exec vitest run tests/host/ tests/presets/` | ≥2 条从 persona 下沉的硬合规红线已由真 `ToolRegistry` `ctx.tools.guard()` 拦截（含负例真红→绿与 `dispose()` HMR 零残留验证），对应过时 persona 文本拐杖已真删除 | 守卫只测假壳、卸载残留、或旧文本拐杖仍留存 |
| `node checks/lanes/generative.e2e.mjs` + 运行逃逸率只读统计脚本 | `src/lib/` 核心纯逻辑增量变异抽检（≥2 个核心模块）全绿且真红反证有效；逃逸率脚本输出带精确分子/分母与失败类分布的可读报表 | 变异体逃逸未捕获或逃逸率无分母 |
| `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit && pnpm test && pnpm coverage:ratchet` | 全链 exit 0（含 `doc-budget` 留白全绿），`vendor/dsh/` 0 字节改动 | 任一门禁、预算、覆盖率或单测红 |
| 独立只读 `research` 子代理盲审（Policy §P5） | 0 Blocker（确认未用 RAG 盲裁、安全红线未被自动剪枝、有密钥 CI 模板含 preflight 与 fork 隔离） | 存在未清零 Blocker |

## 落地证据

- **终态改动与验证（2026-11-29 实测全绿；`vendor/dsh/` 0 字节改动）**：
  - Slice 4A：`tools/lib/session/tool-usage-audit.mjs` + `checks/audit/tool-usage-audit.mjs` 遍历 4,209 会话并验证 `@deepseek-ai/dsh-guard`（`repeat-tool-reminder=[3,5,8]`、`timeout-policy=true`）；基于真实零调用统计与 `ComplexMCP` 保依赖边界（零 RAG 盲裁），移除 `{cfo,cmo,coo,vp-sales,vp-eng}` 冗余 `command-goal`/`tool-goal`/`tool-cordis` 与 `{cfo,coo}` `browser-use` 声明，并在 `packages/company-pack/src/host/delegation/tool-diet.ts` 经 `ctx.tools.restrict({ deny })`（`scope.effect()`）精准压降 `vp-eng`（`54→49`）、`cfo`（`49→39`）与 `worker-researcher`（`26→18`），保留 `ceo` 全局 `52` 工具不变防嵌套遮蔽；同步刷新 `snapshots/replay/*/replay/tool-schemas.expected.json` 与 `snapshots/replay/company-support-isolation/snapshot.yml`。
  - Slice 4B：`packages/company-pack/src/host/delegation/compliance-guards.ts` 经 DSH monotonic `ctx.tools.guard()` 下沉「交付物越权写 `final.md`/跨角色代笔/缺 `drafts/mrd.md` 拒写 `drafts/prd.md`（含 `.` / `..` 词法路径归一与缺 `cwd` fail-closed，且经 `agentTeams.tryMembership` 放行合法 CEO 队友）」与「`org.md` 越编拉人/VP-Eng 禁止误拉职能角色」两条硬守卫；在 `tests/host/delegation/compliance-guards.spec.ts` 真 `Cordis Context + ToolRuntime` 实证拦截与 `pluginFiber.dispose()` 零残留，并真删除 `ceo`/`cmo`/`vp-eng` persona 中 4 处冗余文本禁令；在 `docs/contracts/release.md` §`升 pin 程序` 接入第 4 项 `Stress-test & Strip` 检查单（`13764/14848B`，安全红线禁自动剪枝，不建双文件链）。
  - Slice 4C：`tools/lib/repo/escape-ledger.mjs` + `checks/audit/escape-rate-audit.mjs`（`parseFrontmatter` 复用、全 13 类词边界标题优先归因、0 commit 严格 `RangeError`；当前 30 天基线 `390 / 989 commits = 39.43 bugs/100 commits`）+ `tests/checks/src-lib-mutation.test.mjs`（对 `src/lib/` 3 个核心纯模块注入 7 组历史 BUG 变异并接入 `checks/lanes/generative.e2e.mjs`，7/7 杀死）+ `.github/workflows/drift-eval.yml`（`macos-latest`、`pnpm run setup`、opt-in `COMPANY_DRIFT_EVAL_ENABLED == 'true'`、fork/Dependabot 隔离、无 `pull_request_target`、`Preflight`、`DEEPSEEK_API_KEY_EXTERNAL` 步级绑定）。
  - 全链路回归：`tests/presets/` 13/13（138/138）、`preset.entry.mjs` ALL PASS、`replay.e2e.mjs` 5/5 场景 ALL PASS、`behavior-eval.entry.mjs --mock` ALL PASS（`pass@3=1.0000`, `pass^3=1.0000`）、`generative.e2e.mjs` ALL PASS、`verify` 75 门全绿（`replay-ui-freshness` skip）、`typecheck`/`lint`/`dup`/`test:checks`(13/13)/`notes:audit --strict` 全绿、`coverage:ratchet` 296/296 文件（2,961/2,961 用例，`tool-diet.ts 100%/87.5%`、`compliance-guards.ts 85.34%/78.57%`、`tool-usage-audit.mjs 93.64%/81.81%`、`escape-ledger.mjs 100%/94.44%`）、`vendor/dsh/` 0 字节改动；独立只读盲审 Round 2 `VERDICT: PASS (0 Blocker)`。

## 关闭条件

- 完成 Slice 4A–4C 与上述 `## 验收标准` 全绿，独立只读盲审 0 Blocker；
- 在 `notes/implemented/` 产出 `2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md`（记录工具面瘦身前后对比、守卫下沉与拐杖真删除清单、变异与逃逸率基线及盲审结论）；
- 填实卡顶 `结论/去向` 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档（同步更新两端 README）；全部 4 卡归档后，将 `_backlog/research/agent-eval-and-harness-evolution/` 整目录随迁 `_backlog/_archive/research/`。
