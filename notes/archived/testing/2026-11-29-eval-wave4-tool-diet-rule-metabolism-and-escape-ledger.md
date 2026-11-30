# Agent Note: Eval Wave 4 — 保依赖工具瘦身、`ctx.tools.guard()` 规则下沉与逃逸率闭环

Status: implemented
Archived: 2026-11-30

> （2026-11-29）
> 上游卡：[Eval Wave 4 问题卡（已结归档）](../../../_backlog/_archive/settled_issues/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md)

> 关联：延续 [Eval Wave 1 Note](2026-11-29-eval-wave1-diet-and-minefield-oracle.md)、[Eval Wave 2 Note](2026-11-29-eval-wave2-dsh-sdk-eval-harness.md) 与 [Eval Wave 3 Note](2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md)，完成 Eval Wave 4，纳入 [D76](../../../docs/decisions.md#d76)。

## 决定

1. **真实会话日志频次驱动的保依赖静态工具瘦身（Slice 4A）**：
   - 在 [tool-usage-audit.mjs](../../../tools/lib/session/tool-usage-audit.mjs) 与只读入口 [checks/audit/tool-usage-audit.mjs](../../../checks/audit/tool-usage-audit.mjs) 遍历 4,209 份真实与回放会话日志（`runtime/harness-home/sessions/` + `snapshots/replay/`），确认 `cfo`/`cmo`/`coo`/`vp-sales` 共 **1,106 场历史会话**对 `session_event_*`、`session_trace`、`create_goal/get_goal/update_goal`、`cordis_inspect_*`、`workspace_doors` 与（`cfo`/`coo` 场景下）Playwright 浏览器工具调用为 **0 次**，同时验证 DSH 基线防空转守卫 `@deepseek-ai/dsh-guard` 完整就位（`repeat-tool-reminder` 阈值 `[3, 5, 8]` + `timeout-policy` active）。
   - 严格遵循 `ComplexMCP` 原则（**严禁静态语义 RAG 盲裁工具池**），采取「preset `agent.cordis.yml` 显式删行 + Host 原生 `ctx.tools.restrict({ deny })` 过滤全局继承工具」双层保依赖瘦身：
     - Preset YAML：为 `cfo/cmo/coo/vp-sales/vp-eng` 移出未用 `command-goal`/`tool-goal`/`tool-cordis`（保留在 `ceo` 维持包 `peerDependencies` 消费），并为 `cfo`/`coo` 移出 `browser-use`；
     - Host [tool-diet.ts](../../../packages/company-pack/src/host/delegation/tool-diet.ts)：基于 `tools.view(scopeOf(scope)).restrictableNames` 与 `scope.effect()` 卸载守卫，按预设裁剪 `session_event_*` / `session_trace` / `create_goal` / `get_goal` / `update_goal` / `cordis_inspect_*` / `workspace_doors` 及 support 侧角色专有工具（`cultivation_propose` / `request_signoff` / `present`）；保留 `ceo` 全局不裁剪（防 `tools.restrict` 层交集遮蔽团队子代）。
     - 量化结果（Canonical JSON 工具 schema 实测，同步刷新 `snapshots/replay/*/replay/tool-schemas.expected.json`）：
       - `ceo`（`company-handbook-smoke`）：`52 → 52`（`43,061` bytes，未误伤团队作用域）；
       - `vp-eng`（`company-vp-eng-prd-gate`）：`54 → 49`（`-9.3%`，`47,634 → 44,219` bytes）；
       - `cfo`（`company-cfo-signoff-surface`）：`49 → 39`（`-20.4%`，`39,735 → 33,569` bytes；Dev/Web 开浏览器时另减完整 Playwright MCP 组）；
       - `worker-researcher`（`company-support-isolation`）：`26 → 18`（`-30.8%`，`16,190 → 10,554` bytes）。
2. **`ctx.tools.guard()` 硬红线下沉 + `Stress-test & Strip` 规则代谢 SOP（Slice 4B）**：
   - 将原靠 persona 负向文本拐杖约束的两大类高频合规红线正式下沉为 [compliance-guards.ts](../../../packages/company-pack/src/host/delegation/compliance-guards.ts)（经 DSH 原生 monotonic `ctx.tools.guard()` + `scope.effect()` 挂载，卸载零残留，先做 `.` / `..` 词法路径归一防穿刺，缺 `cwd` 时对 `drafts/prd.md` fail-closed）：
     1. **交付物越权代笔、篡写 `final.md` 与缺上游 `mrd.md` 写 `prd.md` 拦截（`write`/`edit`）**：阻断非 CEO 写 `.dsh-company/deliverables/<slug>/final.md`、阻断跨角色代写 `drafts/{mrd,strs,prd,vp-eng,cfo,coo,vp-sales}.md`（并经 `agentTeams.tryMembership(agent)` 正确识别 CEO 队内成员席位，放行合法 `cmo`/`vp-eng` 队友），并在 `drafts/mrd.md` 缺失时拒绝写入 `drafts/prd.md`；
     2. **越编拉人拦截（`spawn_teammate`）**：CEO 生成队友对照 `.dsh-company/kb/org.md` 实盘花名册校验直接汇报席位，拒绝臆造编外席位；VP-Eng 禁止将公司级职能席位当成工程工人拉群。
   - **真删除对应过时文本拐杖**：从 [ceo](../../../packages/company-pack/presets/ceo/agent.cordis.yml)、[cmo](../../../packages/company-pack/presets/cmo/agent.cordis.yml) 与 [vp-eng](../../../packages/company-pack/presets/vp-eng/agent.cordis.yml) persona 中真删除 `; you do not ghost-write`、`Do not call any function not on the roster — over-staffing and under-staffing are both your failure.`、`The PRD belongs to VP-Eng; you do not ghost-write it.` 与 `and do not impersonate CMO` 四处纯冗余负向禁令。
   - 在 [release.md](../../../docs/contracts/release.md) 升 pin 检查单增设第 4 项 **`Stress-test & Strip`**：新文本拐杖需记 `warrant`/`refute`，升 pin/换模型时先跑 `behavior-eval` 与 `replay` 压测，能代码化者下沉 `tools.guard()`、失效拐杖直接真删除；核心安全/合规红线严禁自动剪枝，小仓不建高维护税 `AGENTS.src.md` 编译链。
3. **逃逸率账本、`src/lib/` 增量变异抽检与 opt-in 漂移探测 CI 模板（Slice 4C）**：
   - [escape-ledger.mjs](../../../tools/lib/repo/escape-ledger.mjs) + [escape-rate-audit.mjs](../../../checks/audit/escape-rate-audit.mjs)：统计近 N 日（默认 30 天）`_backlog/_archive/fixed_bugs/` + `_backlog/bugs/` 分子与 `git log` 同周期 commit 分母的逃逸率（当前 30 天基线 `390 / 989 commits = 39.43 bugs/100 commits`，含全 13 失败类词边界/标题优先归因：`#9 Client UI 29.5%` / `#1 纯逻辑 17.9%` / `#13 Agent行为与Judge校准 10.3%` / `#6 会话持久化 9.7%` 等；0 commit 分母严格抛错不暗钳 `1`）；
   - [src-lib-mutation.test.mjs](../../../tests/checks/src-lib-mutation.test.mjs)：对 `packages/company-pack/src/lib/` 三个核心纯逻辑模块（`deliverables-catalog.ts`、`signoff.ts`、`doors.ts`）注入 7 组真实历史 BUG 级定向变异体（BUG-002/232/362/369/371、签核超时 fail-open、英文冒号解析断裂），基线全绿且 `7/7` 变异体全部当场被杀，已纳入 [generative.e2e.mjs](../../../checks/lanes/generative.e2e.mjs)；
   - [.github/workflows/drift-eval.yml](../../../.github/workflows/drift-eval.yml)：借鉴 [vendor e2e.yml](../../../vendor/dsh/.github/workflows/e2e.yml) 与 [fresh-clone.yml](../../../.github/workflows/fresh-clone.yml) `setup-macos`，落成独立于无密钥 CI 的 `macos-latest` opt-in 周度/手动有密钥漂移探测 workflow（`vars.COMPANY_DRIFT_EVAL_ENABLED == 'true'` 开关、fork/Dependabot 隔离、禁用 `pull_request_target`、`permissions: contents: read`、防自跳过 `preflight`、`pnpm run setup` + `--check`、步级 `DEEPSEEK_API_KEY` 与固定 `DEEPSEEK_BASE_URL`）。

## 备选方案

- **基于嵌入向量的语义 RAG 动态裁工具池**：`RE-04 02`（`ComplexMCP`）已实证语义检索会切断多步工具间的隐式前置依赖，令严格成功率骤降（55.31% → 13.47%）；按历史零调用实测 + 显式依赖白名单静态裁剪（YAML 移出 + `ctx.tools.restrict({ deny })`）零隐式断链且可按角色独立演进。
- **直接限制 CEO 根会话的 `ctx.tools.restrict`**：DSH `ToolRuntime.view()` 的作用域层按父→子交集叠加（`scoped.spec.ts`）；限制 CEO 根工具会连带遮蔽其团队/子代视图，因此 `ceo` 保持 `52` 工具全局放行、仅由下层团队成员各自按 `preset` 裁剪。
- **把 `compliance-guards` 写成只报错提示或留在 prompt 后半段**：`ctx.tools.guard()` 在 `@deepseek-ai/dsh-tools` 管线中位于所有工具执行前钩子之后执行且单调不可绕过（返回非空串即拒执行），比继续叠 prompt 负向禁令更省上下文且零逃逸可能；并用 `host.plugin(...)` 真实独立 fiber 验证 `dispose()` 后零残留。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| 4,209 会话工具频次统计与 DSH 循环守卫巡检 | [tool-usage-audit.mjs](../../../tools/lib/session/tool-usage-audit.mjs) · [checks/audit/tool-usage-audit.mjs](../../../checks/audit/tool-usage-audit.mjs) | 只读消费 `runtime/harness-home/sessions/` + `snapshots/replay/`；不改动任何会话或 `vendor/` |
| 按角色保依赖静态瘦身（`tools.restrict` + YAML）与 `ctx.tools.guard()` 红线守卫 | [tool-diet.ts](../../../packages/company-pack/src/host/delegation/tool-diet.ts) · [compliance-guards.ts](../../../packages/company-pack/src/host/delegation/compliance-guards.ts) · [compliance-guards.spec.ts](../../../tests/host/delegation/compliance-guards.spec.ts) | 仅裁剪已审计零调用全局工具及阻断跨角色代笔/缺 MRD 写 PRD/越编拉人；`scope.effect()` 绑定卸载，`dispose()` 零残留 |
| 规则代谢 `Stress-test & Strip` 换代清单 | [release.md](../../../docs/contracts/release.md) | 接入升 pin 4 项人审清单；安全红线禁自动剪枝，不设 `AGENTS.src.md` 编译链 |
| 周期逃逸率账本与 `src/lib/` 增量变异抽检 | [escape-ledger.mjs](../../../tools/lib/repo/escape-ledger.mjs) · [escape-rate-audit.mjs](../../../checks/audit/escape-rate-audit.mjs) · [src-lib-mutation.test.mjs](../../../tests/checks/src-lib-mutation.test.mjs) | 逃逸率显式带分子/分母与 13 类归因；7 组 `src/lib/` 定向 BUG 变异进 `generative.e2e.mjs` |
| 有密钥定时漂移探测工作流模板 | [.github/workflows/drift-eval.yml](../../../.github/workflows/drift-eval.yml) | 默认 dormant（需仓库变量 `COMPANY_DRIFT_EVAL_ENABLED == 'true'` + `DEEPSEEK_API_KEY_EXTERNAL`），独立于无密钥 CI |

## 验证

| 检查 | 失败类 / 层 | 命令与真实观察结果 |
|---|---|---|
| Host `restrict`/`guard` 与审计单测 | 服务生命周期 / 纯逻辑 | `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts tests/session/tool-usage-audit.spec.ts tests/tools/escape-ledger.spec.ts`（**3 文件 8/8 用例全绿**：真实 Cordis `Context` + `@deepseek-ai/dsh-tools` `ToolRuntime` 验证 `cfo`/`vp-eng`/`worker-researcher` `restrict()` 降噪、`ceo` 不受遮蔽、`guard()` 拦截跨角色代笔/缺 MRD 写 PRD/越编拉人与 `pluginFiber.dispose()` 零残留） + `tests/host/index/apply-lifecycle.spec.ts`（**6/6**） |
| 预设矩阵与真实 DSH 挂载 | 组合 / preset | `pnpm exec vitest run tests/presets`（**13 文件 138/138 全绿**）；`source tools/dev/env.sh && node tools/dev/company.mjs --install-only && node checks/lanes/preset.entry.mjs`（**ALL PASS**：6 角色 + 5 非角色真挂载零失败） |
| Keyless 回放与 `--mock` 行为评估 | 模型可见文本 / 工具面 / 行为 | 刷新 sidecar 后复跑 `source tools/dev/env.sh && node --import tsx/esm checks/lanes/replay.e2e.mjs`（**5/5 场景 ALL PASS**，`cfo 49→39`, `vp-eng 54→49`, `worker-researcher 26→18`, `ceo 52`）；`node checks/lanes/behavior-eval.entry.mjs --mock`（**ALL PASS**，`pass@3=1.0000`, `pass^3=1.0000`）；`node checks/audit/tool-usage-audit.mjs --self-test` & `escape-rate-audit.mjs --window-days 30`（`390 / 989 commits = 39.43 bugs/100 commits`） |
| 增量变异与 CLI 审计链 | 生成器 / 门禁面 | `node tests/checks/src-lib-mutation.test.mjs`（**1/1 PASS**，基线绿 + `7/7` `src/lib/` BUG 变异全灭）；`node tests/checks/audit-scripts.test.mjs`（**3/3 PASS**）；`node checks/lanes/generative.e2e.mjs`（**ALL PASS**：mdast 1000-case + 门禁 14/14 变异 + `src/lib/` 7 组变异） |
| 全仓门禁、类型、静态审计与覆盖率棘轮 | 全部 | `pnpm verify`（**ALL PASS**，`replay-ui-freshness` skip，`release.md 13764/14848B`，`ledger-routing D1–D76`）、`pnpm typecheck`（**0 errors**）、`pnpm lint`（`oxlint` 495 文件 0 warnings/errors + `company-static-audit scanned=181 violations=0`）、`pnpm dup`（**0 clones** across 181 files）、`pnpm test:checks`（**13/13 PASS**）、`pnpm notes:audit --strict`（**0 死路径/取代缺回链/状态行不符**）、`pnpm coverage:ratchet --force --maxWorkers 2 --update`（**296/296 文件 2,961/2,961 用例全绿**，253 文件基线 PASS：`tool-diet.ts 100%/87.5%`、`compliance-guards.ts 85.34%/78.57%`、`tool-usage-audit.mjs 93.64%/81.81%`、`escape-ledger.mjs 100%/94.44%`）、`git -C vendor/dsh status --porcelain` 空 |

## 语义审阅

- **Wave 4 独立只读盲审（`99fe9436-abdb-4a39-b0a3-459e1811a32b`）**：
  - 首轮指出 3 项 Blocker + 2 项注释/排序小疵：① `drift-eval.yml` 误传未定义的 `--live`/`--skip-build || true` 且在 `ubuntu-latest` 仅建 types 未构建 vendor JS runtime；② `compliance-guards.ts` `parseDeliverableTarget` 未先做 `.` / `..` 词法路径归一且缺 `cwd` 放行 `drafts/prd.md`；③ `escape-ledger.mjs` 裸子串匹配（`ci` 撞 `raci`、`lease` 撞 `release`、`package`/`bundle` 抢归 Class 3）与 `Math.max(1, commitLines.length)` 吞零分母；另提示 `tool-diet.ts` 注释行号及排序返回值。
  - 已按首轮全部清单逐项修实并刷新 `company-support-isolation/replay/session.v4.jsonl`、`tests/CENSUS.generated.md`、`checks/lib/coverage-baseline.json` 与 `replay.e2e.mjs` / `generative.e2e.mjs` / `behavior-eval.entry.mjs --mock` / `verify` 全绿；二轮独立只读复核正式裁决：**VERDICT: PASS (0 Blocker)**，随即完成 Wave 4 卡与 `agent-eval-and-harness-evolution/` 研究目录归档。

## 未覆盖轴

- [covered] 基于 4,209 会话日志统计与 `tools.restrict()` / YAML 保依赖瘦身（`cfo 49→39`, `vp-eng 54→49`, `worker-researcher 26→18`）、两类确定性合规红线下沉 `tools.guard()` 并真删对应 4 处冗余 persona 拐杖、`Stress-test & Strip` 换代 SOP、30d 逃逸率账本与 `src/lib/` 7 组 BUG 变异抽检已全部实跑通过 → [tool-diet.ts](../../../packages/company-pack/src/host/delegation/tool-diet.ts) / [compliance-guards.ts](../../../packages/company-pack/src/host/delegation/compliance-guards.ts) / [src-lib-mutation.test.mjs](../../../tests/checks/src-lib-mutation.test.mjs)
- [environment-gap] [.github/workflows/drift-eval.yml](../../../.github/workflows/drift-eval.yml) 为 opt-in 有密钥工作流模板，真实远端 GitHub Actions 触发与定时漂移基线留待仓库配置 `DEEPSEEK_API_KEY_EXTERNAL` 与启用 `COMPANY_DRIFT_EVAL_ENABLED=true` 后在 Actions 侧首跑验真 → [drift-eval.yml](../../../.github/workflows/drift-eval.yml)
