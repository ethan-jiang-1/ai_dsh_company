---
topic: single-agent-harness-borrowing
intent: "正式实施计划（Execution Plan）：经基础设施三路对抗复核与 EXP-1–7 实跑校准后的生产态 × 运行态 Harness 升级方案（18 项深坑前置拆弹、4 波 7 切片施工规格、机械联动清单与先红后绿验收）。"
---

# 实施计划（Execution Plan）：生产态 × 运行态 Harness 基建升级（对抗复核定稿）

- **核心目标**：系统封堵「测试与 72 道门禁全绿但 BUG 仍反复漏出」的五条结构性黑洞——（1）单测局部绿与 `779` 处 Mock 强转遮蔽真入口失配；（2）跨文件缺单源规范/脱敏导致的修一漏三；（3）自写吞异常 `catch` 造成的 fail-open 静默放行；（4）运行态 Cordis 平面碰撞、配置漏装与缺无进展断路；（5）72 门禁槽位被零碎元检查占满、且逃逸看板全文正则虚高掩盖真实热点。
- **适用范围**：
  - **运行态**：`packages/company-pack/`（`presets/`、`cordis.patch.yml`、`src/host/`、`src/lib/`、`src/client/`）；
  - **生产态**：`checks/`（`gates/`、`audit/`、`run-gates.ts`、`pre-push-surfaces.ts`）、`tests/`、`tools/lib/`、`probes/`、`vitest.config.ts`、`vitest.checks.config.ts`。
- **绝对红线与明确不做（D 档边界）**：
  1. **`vendor/dsh/`（`dsh-v0.2.2-rc.5` @ `9c2670d3bc`）绝对零字节改动**；
  2. 严守 `notes/rejected/` 五条红线（不建账号/RBAC 层、不用 Redis 锁、不让 Agent 自改 `SKILL.md`、不出 `worker-workflow`、不建手写集中式 `notes` 索引表）；
  3. **不重复建设已有双层棘轮**：`tests.asNever` (`593`) 与 `tests.asUnknownAs` (`186`) 已在 `checks/lib/company-static-audit.ts` + `checks/lib/static-audit-baselines.json` + `checks/lib/no-unknown-casts-baseline.json` + `tests/repo/budget/debt-ceiling.spec.ts` 完成逐文件与全局双锁，绝不再造同名门禁；
  4. 遵守三项硬天花板：`MAX_GATES = 72`、`MAX_SMOKES = 20`、`MAX_PROBES = 6`（新增规则只从合并腾出的槽位入闸，重型脚本挂入既有 `checks/lanes/generative.e2e.ts`）。
- **审批与写边界现状**：本计划与 `experiments/` 全部复现产物仍**严格停留在 `_backlog/research/single-agent-harness-borrowing/`**，零修改核心源码与门禁；待人类审阅本 Plan 并拍板后，再按 Wave 序在 `_backlog/issues/` 拆建 issue 卡逐批推进。

---

## §1 基础设施对抗复核记录（18 项深坑前置拆弹总表）

在正式落地前，已完成覆盖「运行态 × DSH 原生接缝」「客户端 / 评测 / 快照」「72 门禁基建耦合 / 逃逸口径」的三路零妥协审查，拆除了直接按初稿施工会引发编译崩溃、测试大面积打爆或提交后被门禁拦死的 **18 个真实深坑**：

### A. 运行态与 `vendor/dsh` 接缝（#1–#9）

| # | 审查发现的真实陷阱（附源码依据） | Plan 锁定修法 |
|---|---|---|
| **1** | **`ctx.tools.guard()` 为严格同步契约**（`vendor/dsh/packages/core/tools/src/contracts.ts:410`、`index.ts:393-401`）：`checkGuards` 不 `await`，把异步回调返回的 `Promise` 当 truthy `ToolGuardDenial`，解构 `denialReason` 为 `undefined`，会把**全仓所有工具调用瞬间打废**。 | `workspace-fence.ts` 与 `prd-gate.ts` 将 `await workingDirectory.ensure(...)` 替换为**零 I/O 同步 `workingDirectory.get(session)`**（`vendor/dsh/packages/session/working-directory/src/index.ts:116-143` 已在每步 `system-prompt/assemble` 前完成异步 `ensure` 预水合）。 |
| **2** | **`ctx.tools.guard()` 未捕获异常会绕过 `'tools/post-execute'`**（`pipeline.ts:231-233,345-346`）：简单删掉 `catch` 会触发 `final-result`，把原始 `error.message`（可能含宿主机路径）直接塞进模型可见输出，且跳过 `prd-gate` 的 `recordCompanySessionTrace`；此外 `tests/support/cordis-agent-harness.ts:183-188` 未 mock `tools.guard`。 | 在同步 `guard()` 回调内保留局部 `try/catch`：先用 `companyLogger` 记日志并补记 trace，再返回**脱敏本地化的 fail-closed 拒绝字符串**；同步为 `cordis-agent-harness.ts` 补 `guard()`，并将 `workspace-fence.spec.ts`、`prd-gate.spec.ts`、`host-observability.spec.ts` 迁到真实 `ToolRuntime` / `tool-testkit`。 |
| **3** | **`tool-diet.ts` 不可用 `definitions(agentScope)` 或 `toolSet.view()`**（`vendor/dsh/packages/core/tools/src/index.ts:162-227`）：`view()` 为 `private`；`definitions()` 纯只读；`definitions(agentScope)` 含 `own.tools`，传给 `restrict()` 必报错；`toolSet.view()` 在 `agent/created` 时点尚不存在；`read` 在 preset 作用域挂载，`restrict({ allow: ['read', ...] })` 必崩溃。 | 使用 `@deepseek-ai/dsh-scope` 公开的 `scopeParentOf(scopeOf(scope))` 调用 `tools.definitions(parentKey)` 获取精确可限制集合，传给 `tools.restrict({ deny })`；同时叠加单调 `scope.tools.guard()` 作 fail-closed 兜底（防止私有依赖异常或后挂载工具逃逸）。 |
| **4** | **`src-layering` 禁止 `src/lib/` 出现 `node:*` 与 `verdict-hash` 三解析器锁定**：`checks/lib/src-layering.ts:53-56` 硬禁 `src/lib/` 导入任何 `node:*`；`verdict-hash.ts`、`tools/lib/company/quality-loop.ts` 与 `packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs` 被一致性测试强锁定；`compliance-guards.ts:299,443-453` 下 `ORG_BARE_ROLE_RE` 漏全称导致 `orgVacancyFullTitleLeakCfo` 逃逸。 | `sanitizeHostPath` 与词法版 `normalizeCandidatePath`（零 `node:*`）落入 `packages/company-pack/src/lib/`，物理/符号链接解析留 `src/host/`；`verdict-hash` 三份解析器同步收紧内嵌 `-->` 注入（保留 `BUG-682/705` 文档化的首胜语义）；`compliance-guards.ts` 对非激活席位补用 `ORG_LEAD_ROLE_RE`。 |
| **5** | **`request_signoff` 属真人审批等待工具，加短超时即误杀**：`signoff-tool.ts:25,81-91` 阻塞等待用户在 UI 点击审批（无 `continued` 状态）；同时 `workspace_doors.ts:97-155,190` `hydrateColdSessions()` 完全忽略 `exec.signal`（违背 `contracts.ts:67-68` 协作取消契约）。 | **显式豁免 `request_signoff` 短 `timeoutMs`**（对齐原生 `tool-ask-user`）；先将 `exec.signal` 接入 `workspace_doors.hydrateColdSessions()`，再为 4 个非人工工具补 `timeoutMs`（`quality_loop_verdict_hash` / `workflow_runs` `15_000`，`cultivation_propose` / `workspace_doors` `30_000`）；同步修 `cultivation.ts:1405,1452,1457` 硬编码中文与 `fs` 原始异常透出。 |
| **6** | **`'tools/post-execute'` 返回 `{ kind: 'block', feedback }` 会擦除三大字段**（`pipeline.ts:489-508`、`batch.ts:252-269`）：无保护直接 `block` 会清空 `result.error.info`（丢失 `TOOL_TIMEOUT`/`FS_SANDBOX_DENIED` 错误码）、清空 `additionalContexts`（**吞掉原生 `repeat-tool-reminder`！**）与 `meta`；而 `finalizeContent` 可覆盖 `post-result` 与 `final-result` 且零字段破坏。 | ① 6 个公司自建工具全部实现 `ToolDefinition.finalizeContent`（调用 `sanitizeHostPath`）；② 全局宿主 `'tools/post-execute'` 脱敏器先 `const downstream = await next()`，**零命中直接零改写透传**；仅在响应/报错命中宿主机路径时于 `isError: true` 下返回 `{ kind: 'block', feedback, info: sanitizedInfo, additionalContexts: mergedContexts }` 完整保留错误码与上游上下文。 |
| **7** | **`handbook.ts`（`company:handbook`）绝不能搬出 `section()`**：`systemPrompt.section` 位于表面 node 0（系统消息），本就**免疫压缩且维持 KV 前缀缓存**；若硬改成 `context({ required: true })`，会拆碎前缀缓存并当场打爆 5 个既有测试集与 `cordis-agent-harness.ts:87-100`。 | 保留 `company:handbook` 为 `systemPrompt.section({ order: 500 })`；新增约 200–400B 的 `scope.systemPrompt.context({ name: 'company:governance-invariants', order: 900, required: true, interpolate: false })` 专责承载**压缩敏感的动态不变量**（当前语言、startup 绑定、席位写界与签核红线），并为 `TestSystemPromptService` 补 `.context()`。 |
| **8** | **`noProgressGate` 防并发串扰与防误杀**：EXP-2a 的全局数组会污染多代理并行会话，`source: { kind: 'user' }` 会误重置 `repeat-tool-reminder`；且 CEO 动议正常可达 95+ 次调用，不可设死低 `MAX_STEPS`。 | 通过 `injectEachAgent`（限定 `isCompanyPreset`）按 agent 隔离状态；**仅针对连续失败/被拒工具调用或同目标零变化空转变更**（3 次注提醒、5 次停步），放行所有成功的只读/搜索/轮询/状态类工具（`read`/`glob`/`grep`/`workflow_runs`/`wait_agent`/`workspace_doors` 等）；声明独立 `MessageSourceMap` `'company-no-progress'`。 |
| **9** | **7 处 Cordis 平面碰撞与 4 个 `playwright-mcp` Schema 精准口径**：DSH 官方把 `tool-present` 仅挂在 preset 平面，公司包误将其同挂在宿主 `cordis.patch.yml:164` 泄漏进 5 个辅助预设；`worker-researcher:31` 的 `id: tools` 与 `vendor/dsh` `base/cordis.patch.yml:516` 冲突；`BrowserMcpConfig` 精确键名为 `toolCallTimeoutMs: Schema.number().min(1)`。 | 从宿主 `packages/company-pack/cordis.patch.yml:164` 与 `tools/dev/overlays/company.overlay.yml:11` **删除** `tool-present`（保留 6 高管 preset，同步更新 `tests/presets/presets.spec.ts:231-234`）；`worker-researcher/agent.cordis.yml` 扁平化/重命名 `tools` 组并补全 `compaction` 组；4 个 `playwright-mcp` 补 `toolCallTimeoutMs: 60000`。 |

### B. 测试、评测与快照防假绿（#10–#14）

| # | 审查发现的真实陷阱（附源码依据） | Plan 锁定修法 |
|---|---|---|
| **10** | `vitest.checks.config.ts:11-20` 同样缺失 `allowOnly: false`（Vitest 默认本地 `allowOnly: !isCI`）。 | `vitest.config.ts:75` 与 `vitest.checks.config.ts:12` **双配置同启 `allowOnly: false`**。 |
| **11** | `tests/session/probe-kit.spec.ts:36` 使用 `check.skip('V3 跳过', ...)`，若正则直接匹配 `\.\bskip\(` 会当场误杀；另客户端多用 `clientTest` 等自定义 fixture。 | `skip-budget.spec.ts` 扩展文件遍历为 `/\.(?:spec\.tsx?\|test\.ts)$/`，正则收口为 `(?:describe\|it\|test\|[A-Za-z0-9_]*[Tt]est)\.(?:skipIf\|runIf\|skip\|todo\|only)\(`。 |
| **12** | `behavior-eval.ts` 的 `retryMasked` 在「预期被守卫拒绝后自纠」与「线上 429/502 网络重试」时均为合法 `true`，全局无条件阻断会在活跑大面积误红。 | 在 `SuiteTrialsSummary` 与 CLI 全量呈现 `retryMasked` / `firstAttemptRate`；**仅在 `--mock` 确定性金样模式强制断言 `totalRetryMasked === 0`**，真实模型档采用显式 opt-in 参数或 case 级 `requireFirstAttempt`。 |
| **13** | `fullCompanyClientTest`（`company-client-lifecycle-and-surface.spec.ts:282-299`）已有 `withOpenInAppFetchStub` 防 `ui-open-in-app` fetch 异常；`company-panel-contract-generator.spec.ts:1482-1539` 已有 `streams.fail` 骨架但未挂载真面板，且客户端错误后需切 session/重挂而非静默重连。 | **直接扩展两份既有测试文件**：① 在 `fullCompanyClientTest` 中补齐 30 槽位计数核对、`unload()` 零残留（样式/心跳/槽位）与 `reload()` 对等；② 在 `streams.fail` 用例中挂载真实 `OpsHubTab`/`AttentionTab`，验证 `session/follow`、`workspace/follow`、`session/control` 断流时渲染 `StreamErrorNotice`、投影数据保留及切 session 恢复。 |
| **14** | `snapshots/replay/**/session.v4.jsonl` 经过 `{{cwd}}`/`"tools":"{{tools}}"`/去 `seq` 脱敏且变更不触发 `test:spec`；`tests/checks/src-lib-mutation.test.ts:65-71` 当前每个变异体冷启 `spawnSync(tsx)`；~20s 全量变异不能放进 `pnpm test` 或 Wave 1 `pre-push`。 | 快照切点测试按 runnable 清单动态发现、解标记 `{{cwd}}` 并按事件类型结构化提取切点（不写死行号）；`src-lib-mutation.test.ts` 改用 `gate-mutation.test.ts:57-71` 同款**进程内动态 `import()`** 保持 `<2s` 快道，~20s 全量变异电池受 `MUTATION_FULL=1` 控制并挂载于既有 `checks/lanes/generative.e2e.ts`（零新增 lane，不触碰 `20/20` `MAX_SMOKES` 封顶）。 |

### C. 门禁合并、既有棘轮与逃逸口径（#15–#18）

| # | 审查发现的真实陷阱（附源码依据） | Plan 锁定修法 |
|---|---|---|
| **15** | **`asNever`/`asUnknownAs` (`593 + 186`) 已被双层静态棘轮锁死**（`company-static-audit.ts` + `static-audit-baselines.json` + `no-unknown-casts-baseline.json` + `debt-ceiling.spec.ts`），仅缺两处收口。 | **放弃新建同名 `mock-cast-ratchet` 门禁**；仅补两处缺口：① 为 `static-audit-baselines.json` 增设冗余水位自动提醒/收紧校验；② 在 `tools/lib/core/asset-lanes.ts:632-637` 将变更该两份基线 JSON 路由至 `tests/repo/budget/debt-ceiling.spec.ts`。 |
| **16** | 原 10 簇门禁合并存在 **4 处会破坏既有测试/边界的拆法**：① `nav-doc-claims-quartet (4→0)` 并入 `md-links` 会打爆 `md-links-v3.test.ts` 与域边界；② 不存在独立 `vendor-charter` 门禁文件（已在 `vendor-pin.ts` 内），且 `pin-currency` 加载期 `NOW_FILES` 会把缺失可选文件打爆 `gates-negative.test.ts`；③ `notes-archive-seal` 依赖 git `HEAD` 不能并入非 git 的 `notes-format`；④ `company-skeleton` 被 `roster-consistency` 与 `tests/content/` 硬引用且强读 `package.json`。此外删改门禁必须同步更新 **12 篇活跃 Note、`retired-path` 注释清洗、3 处 `MAX_GATES` 封顶**。 | **拆为安全的分期合并（真实安全净腾槽 `-15` 或 `-21`，非 `-24`）**：<br>• **Phase 6A（低扰动 7 簇，`-15` 槽：`72 → 57`）**：① `script-triggers` (`3→1, -2`)；② `gitignore-shape` (`4→1, -3`)；③ `tracked-secrets` (`2→1, -1`)；④ `nav-count-claims` (`4→1, -3`，导出 `runNavCountClaims` 并更新 `retired-path.ts:49`)；⑤ `vendor-pin` (`3→1, -2`，把 `NOW_FILES` 改为 `collectNowFiles(root)` + `existsSync` 守卫)；⑥ `replay-scene-liveness` (`4→1, -3`)；⑦ `dist-manual` (`2→1, -1`)。新增 1 项 Cordis 健检后净占用 **`58/72`**（亦可再加 Phase 6B：`base-clean` `4→2` 保留 `company-skeleton`、`notes-format` `4→1` 保留 `notes-archive-seal`、`ledger-participation` 迁出并更新 `EXPECTED_SKIPS`/`debt-ceiling`，可进一步降至 `52/72`）。<br>• **强制同步 7 件套**：`run-gates.ts`、`verify-cli.test.ts`、3 处 `MAX_GATES`、12 篇活跃 Note 指针、全仓注释中已删路径引用（防 `retired-path` 提交后红）、文档死链、`checks-index.ts --write` + `test-census.ts --write`。 |
| **17** | `escape-ledger.ts` 的 `extractBugModules` 切换 `- 改动面：` 有 **7 项边界**：① 单测、open 卡、pre-`2026-11-14` 卡无 `## 修复证据`；② `## 修复方案与范围` 也有 `- **改动面**` 文本；③ `company-root-carriers.ts:39` **禁在 `tools/lib/` 写裸 Markdown 标题正则**；④ 2/107 热卡仅改 `.css`/`.yml`；⑤ `sinceDate` 缺 `- 1` 天导致 7d 跨 8 天；⑥ 批提交扇出；⑦ `escape-stats.json` 冷账已冻结旧数据。 | 使用 `tools/lib/core/repo-markdown.ts` 的 **`sectionBody(text, '修复证据')`** + `- 改动面：` 提取；无该节/无有效路径时安全回退全文；路径正则扩支持 `.css`/`.yml`/`.yaml`/`.json`（覆盖 `BUG-632`/`BUG-646`）；`sinceDate` 改为 `(windowDays - 1) * 86_400_000` 并加 `--no-merges`；保留批提交 `commit sha` 去重观测口径说明。 |
| **18** | 仓内硬性流程约束（`docs/policy.md §P5`、`close-out-definition`、`agent-note-definition`）：涉及门禁、共享原语或跨面变更必须经独立只读 `research` 零上下文盲审（`blocker = 0`），Note 的 `## 验证` 仅可写检查指针，禁写 commit SHA、`N passed`、`×N`、`ALL PASS`。 | 每波切片均在规划规格中内嵌对应 Skill 门、只读盲审闸与六行收尾回执。 |

---

## §2 分波排期与依赖拓扑（Wave 1 → Wave 4）

```mermaid
flowchart LR
  W1["Wave 1: P0 运行态安全与脱敏 (Slice 1 -> Slice 2)"] --> W2["Wave 2: P1 抗压缩/断路/平面清洁 (Slice 3)"]
  W3["Wave 3: P0/P1 生产态防假绿与回放 (Slice 4 -> Slice 5)"] --> W4["Wave 4: P1/P2 门禁瘦身与逃逸口径 (Slice 6 -> Slice 7)"]
  W2 -. "先消除 7 处冲突再上架新门禁" .-> W4
```

| 波次 | 包含切片 | 预期节奏 | 核心并行 / 隔离策略 |
|---|---|---|---|
| **Wave 1** | **Slice 1**（P0 守卫单调化与单源规范） → **Slice 2**（P0 脱敏、语言隔离、超时与剪枝） | 1–2 回合/切片 | 优先止血最致命的 `fail-open`、路径绕过、宿主机路径/中文泄漏与 `worker-researcher` 无剪枝风险。**Wave 3 可与 Wave 1/2 并行。** |
| **Wave 2** | **Slice 3**（P1 动态不变量抗压缩、`noProgressGate`、Cordis 7 处平面去重） | 1–2 回合 | **必须在 Wave 4 的 Cordis 健检门禁亮红前完成清理**，否则新门禁上架即把既有 7 处冲突拦红。 |
| **Wave 3** | **Slice 4**（P0 热区真入口 + Client HMR/断流 + `allowOnly`/探针/Eval 补洞） → **Slice 5**（P1 14ms 快照切点 + 进程内变异双层架构） | 1–2 回合/切片 | 专注填平测试假绿、不新增 lane（复用 `generative.e2e.ts`），快速固化可复现回归保护网。 |
| **Wave 4** | **Slice 6**（P1 门禁 Phase 6A 收敛 `72→57` + Cordis 健检 `57→58` + 静态基线路由补洞） → **Slice 7**（P2 逃逸率口径与 `extractBugModules` 修复） | 2 回合 | **Slice 6 必须独占 PR / 独立提交窗口**，一次性做完 7 项机械联动清单与 `retired-path` 注释清洗，防提交后自杀。 |

---

## §3 七张切片施工规格书（Slice 1 – Slice 7）

### Slice 1：P0 运行态安全守卫单调化与路径/裁决单源规范化

- **目标与范围**：堵住 `workspace-fence` / `prd-gate` 异常 fail-open、`tool-diet` 私调降级放行，以及 `redact`/`normalize`/`verdict`/`org-vacancy` 分散手写导致的旁路与修一漏三。
- **精确改动文件**：
  - `packages/company-pack/src/lib/`（在 `docs/` / `text` 等纯前端安全区新增或扩展单源模块：词法 `normalizeCandidatePath`、`sanitizeHostPath`，**零 `node:*` 导入**）；
  - `packages/company-pack/src/lib/docs/verdict-hash.ts` + `tools/lib/company/quality-loop.ts` + `packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs`（三解析器同步）；
  - `packages/company-pack/src/host/fs/workspace-fence.ts`、`workspace-fence-rules.ts`；
  - `packages/company-pack/src/host/commands/prd-gate.ts`；
  - `packages/company-pack/src/host/delegation/compliance-guards.ts`、`tool-diet.ts`。
- **关键实现契约**：
  1. `workspace-fence.ts` 与 `prd-gate.ts` 改为调用**同步** `workingDirectory.get(session)`，注册到 `ctx.tools.guard()`（先校验非公司 preset/非目标工具快速 `return undefined`；内部 `try/catch` 记录日志/trace 并返回**脱敏本地化拒斥字符串**，禁止未捕获异常流向 `pipeline.ts:231-233`）。
  2. `tool-diet.ts` 改用 `scopeParentOf(scopeOf(scope))` + `tools.definitions(parentKey)` 计算可限制集，传给 `tools.restrict({ deny })`，并**始终叠加 `scope.tools.guard()`** 拦截未在 `restrictableNames` 内但属禁止表的工具名。
  3. 词法路径规范器统一清除 RTL/Bidi（U+202A–U+202E、U+2066–U+2069）、零宽字符与可疑组合标，统一大小写与多斜杠归一化覆盖 `final`/`owned`/`startup`/`drafts` 全分支，拒绝无 `cwd` + `..` 与多键写参（`path`/`file_path`/`filePath` 全扫描）；`compliance-guards.ts` 在未激活席位判定复用 `ORG_LEAD_ROLE_RE` 识别全称角色；三处 `verdict-hash` 同步拦内嵌 `-->` 注入（保留首胜约束）。
- **连带测试/Note 联动**：
  - 扩充 `tests/support/cordis-agent-harness.ts` 补充 `tools.guard` mock；
  - 迁移 `tests/host/fs/workspace-fence.spec.ts`、`tests/host/commands/prd-gate.spec.ts`、`tests/host/logging/host-observability.spec.ts`（从合成 `'tools/pre-execute'` + `ensure` 迁为真实 `ToolRuntime`/`tool-testkit` + 同步 `.get` + fail-closed 断言）；更新 `tests/host/delegation/compliance-guards.spec.ts` 中 `tool-diet` 用例；验证三解析器对齐测试。
  - 更新或新立对应 `notes/implemented/`（如若调整 `prd-gate`/`workspace-fence`/`tool-diet` Owns 边界）。
- **Red → Green 验证**：将 `EXP-3c/3d` 异常/RTL/组合字符/大小写/`orgVacancy`/多键/`-->` 负例写入上述 `.spec.ts` 驱动全红 → 实施后跑通 `pnpm test tests/host/ tests/tools/` + `pnpm typecheck` + `pnpm lint` + `pnpm verify`。
- **回滚与 Skill**：纯包内收敛，可单 Slice 回滚；适用 `close-out-definition` + 独立只读盲审 + `agent-note-definition`。

---

### Slice 2：P0 宿主机隐私脱敏、EN 语言隔离与工具超时/剪枝补全

- **目标与范围**：补齐 `worker-researcher` 长期缺装的压缩/剪枝插件与 MCP/工具超时，堵住 `'tools/post-execute'` / 管线错误路径泄漏宿主机路径，修复 EN 档混吐中文。
- **精确改动文件**：
  - `packages/company-pack/presets/worker-researcher/agent.cordis.yml`（补标准隔离 `compaction` `cordis:group`，含 `@deepseek-ai/dsh-compaction-basic` 与 `@deepseek-ai/dsh-compaction-tool-result-pruner`）；
  - `packages/company-pack/presets/` 下 `ceo`、`vp-eng`、`vp-sales`、`cmo` 的 `agent.cordis.yml`（为 `playwright-mcp` 补 `toolCallTimeoutMs: 60000`）；
  - `packages/company-pack/src/host/commands/verdict-hash-tool.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/host/delegation/workflow-runs.ts`、`packages/company-pack/src/host/workspace/workspace-doors.ts`、`packages/company-pack/src/host/commands/signoff-tool.ts`、`packages/company-pack/src/host/delegation/subagent-retry.ts`；
  - `packages/company-pack/src/host/logging/host-observability.ts`（或宿主 `'tools/post-execute'` 注册处）。
- **关键实现契约**：
  1. **严禁**给 `request_signoff`（`signoff-tool.ts`）加短超时（属真人点击审批等待，保留豁免与注释说明）；先为 `workspace-doors.ts` `hydrateColdSessions()` 透传 `exec.signal` 实现协作取消，再为 `verdict-hash-tool` (`15_000`)、`workflow_runs` (`15_000`)、`cultivation_propose` (`30_000`)、`workspace_doors` (`30_000`) 补 `timeoutMs`。
  2. 为 6 个自建工具全部实现 `finalizeContent`（调用 Slice 1 下沉的 `sanitizeHostPath`，覆盖 `post-result` 与 `final-result` 且保留全部错误元数据）；宿主 `'tools/post-execute'` 脱敏器走零改动快路径，仅命中宿主机路径时在 `isError: true` 下返回 `{ kind: 'block', feedback, info: sanitizedInfo, additionalContexts: mergedContexts }`（保住 `TOOL_TIMEOUT`/`FS_SANDBOX_DENIED` 错误码与 `repeat-tool-reminder` 上下文）。
  3. 修复 `subagent-retry.ts:288-290,329,346,360,377` EN 混中文与原始 socket `EACCES` 路径泄漏（保持 `'spawn unavailable'` 等既有合法提示），顺手修复 `cultivation.ts:1405,1452,1457` 硬编码中文与 `fs` 原错透出。
- **连带测试/配置联动**：`tests/presets/` + `checks/lanes/preset.entry.ts` 真挂载验证（`preset-change-definition`）+ `tests/host/delegation/subagent-retry.spec.ts` / `signoff-tool` / `cultivation` / `workspace-doors` 单测补负例。
- **Red → Green 验证**：引入 `EXP-1` 超时/剪枝检查与 `EXP-3a/3b` 4 类宿主机路径 + EN 混中文 + 取消信号测试用例驱红 → 实施后跑通 `pnpm test tests/host/ tests/presets/`、`source tools/dev/env.sh && pnpm exec tsx checks/lanes/preset.entry.ts` 与 `pnpm verify`。
- **回滚与 Skill**：支持单独回退超时或 preset 行；适用 `preset-change-definition` + `close-out-definition` + 独立只读盲审。

---

### Slice 3：P1 动态不变量抗压缩重注、`noProgressGate` 与 Cordis 7 处平面去重

- **目标与范围**：解决长对话压缩后硬规则失忆、同名/变参持续失败空转烧 token、以及 `cordis.patch.yml` / `worker-researcher` 7 处平面碰撞。
- **精确改动文件**：
  - `packages/company-pack/cordis.patch.yml`（L164 移除宿主平面 `tool-present`）、`tools/dev/overlays/company.overlay.yml`（L11 同步移除）；
  - `packages/company-pack/presets/worker-researcher/agent.cordis.yml`（L31 将 `id: tools` 扁平化或重命名为 `researcher-tools`）；
  - `packages/company-pack/src/host/prompt/handbook.ts`（及相关动态不变量注册模块）、`packages/company-pack/src/host/run-bundle/for-each-agent.ts`；
  - `tests/presets/presets.spec.ts`（L231-234）、`tests/support/cordis-agent-harness.ts`（为 `TestSystemPromptService` 补 `.context()`）、`checks/gates/handbook-budget.ts`（若需把 ~200–400B 不变量计入预算基线）。
- **关键实现契约**：
  1. 清理 7 处平面碰撞：`tool-present` 严格仅在 6 高管 preset 生效（不移出 preset）；更新 `presets.spec.ts` 断言宿主不再含 `tool-present`。
  2. **保留 `company:handbook` 为 `systemPrompt.section({ order: 500 })`**（保 KV 前缀缓存与 5 套测试不破）；新增 ~200–400B 的 `scope.systemPrompt.context({ name: 'company:governance-invariants', order: 900, required: true, interpolate: false })` 承载动态语言/启动绑定/席位核心禁令，并做好 `typeof scope.systemPrompt.context === 'function'` 守卫。
  3. 通过 `injectEachAgent`（限定 `isCompanyPreset`）接入每代理独立的 `noProgressGate`：仅追踪连续失败/被拒工具调用或同路径无变化变更空转（3 次通过独立 `MessageSourceMap` `'company-no-progress'` 注提示，5 次通过 `agent/pre-step` `{ kind: 'reject' }` 礼貌停步）；**不拦截**任何成功的读/搜索/轮询工具，**不设**低固定总步数上限。
- **Red → Green 验证**：跑 `EXP-1` 平面检查（7→0）、`EXP-2a/2b` 无进展阻断与压缩重注回归、`pnpm test tests/host/prompt/ tests/presets/`、`preset.entry.ts`、`pnpm verify`。
- **回滚与 Skill**：独立模块可拆分回滚；适用 `preset-change-definition` + `agent-note-definition` + `close-out-definition`。

---

### Slice 4：P0 高逃逸热区真入口防漏网与 Eval / Probe / Config 补洞

- **目标与范围**：用既有客户端与评测底座堵死「单测全绿 ≠ 入口防漏」与 4 处已知监控/配置半成品缺口。
- **精确改动文件**：
  - `vitest.config.ts`（L75）与 `vitest.checks.config.ts`（L12）；
  - `tests/repo/budget/skip-budget.spec.ts`（L20, L33）；
  - `probes/browser-visual/cdp-probe.ts`（L1562-1575）；
  - `tools/lib/eval/behavior-eval.ts`（L472-554）、`checks/lanes/behavior-eval.entry.ts`（L178-254）；
  - `tests/client/company-client-lifecycle-and-surface.spec.ts`（L144-207, L282-299）、`tests/client/company-panel-contract-generator.spec.ts`（L1482-1539）。
- **关键实现契约**：
  1. 双配置开启 `allowOnly: false`；`skip-budget.spec.ts` 扩展遍历 `.spec.tsx` 与 `tests/checks/*.test.ts`，正则覆盖自定义 `*Test.`/`*test.` fixture 及 `.only(`/`.runIf(`，同时精确放行 `tests/session/probe-kit.spec.ts:36` `check.skip(...)`。
  2. `cdp-probe.ts:1569` 为 `hq-wcag-contrast-tab0/tab2` 补 `(tabContrast?.checkedCount ?? 0) < 6` 断言（与 L1632 对齐）。
  3. `behavior-eval.ts` 与 `behavior-eval.entry.ts` 在汇总报告与终端输出中公开 `totalRetryMasked`、`retryMaskedRate` 与 `meanFirstAttemptRate`；在 `--mock` 金样模式强制断言 `totalRetryMasked === 0`，真实模型档支持 opt-in 参数与 case 级 `requireFirstAttempt`（避免活跑误杀 `llm/retry` 与预期拒绝自纠案例）。
  4. 直接扩展 `fullCompanyClientTest`（保留 `withOpenInAppFetchStub`）补齐全 30 槽位对账、`unload()` 零样式/零心跳残留、`reload()` 全还原；直接扩展 `company-panel-contract-generator.spec.ts` 真实挂载 `OpsHubTab`/`AttentionTab` 测试 `session/follow`、`workspace/follow`、`session/control` `streams.fail`（断言不崩溃、`StreamErrorNotice` 渲染、投影数据保留、切换 `sessionId` 恢复）。
- **Red → Green 验证**：验证上述测试扩展、`pnpm test tests/client/ tests/repo/budget/skip-budget.spec.ts`、`pnpm test:checks`、`pnpm exec tsx checks/lanes/behavior-eval.entry.ts --mock`、`ui-scene.entry.ts --isolated --audit-layout` 与 `pnpm verify`。
- **回滚与 Skill**：全部为测试/评测边界加严，可按文件独立提交或回滚；适用 `test-asset-definition` + `agent-eval-definition` + `close-out-definition`。

---

### Slice 5：P1 14ms 快照历史切点回放套组与热区进程内变异基准

- **目标与范围**：零成本固化历史逃逸切点防线，把 ~20s 变异探测改造为不影响快道提交的双层资产。
- **精确改动文件**：
  - `tests/host/contract/`（新增切片回归 `.spec.ts`，遵循 `tool-pipeline-testkit.spec.ts` 与 `authority-write-pipeline.spec.ts` 零 `as never` 风格，使用 `file:` / 无硬编码用户路径）；
  - `tests/checks/src-lib-mutation.test.ts`（L65-71 改为进程内动态 `import()`）；
  - `checks/lanes/generative.e2e.ts`（以 `MUTATION_FULL=1` 接管重型热区变异全集）。
- **关键实现契约**：
  1. 快照切点测试从 runnable replay 清单动态发现场景、解标记 `{{cwd}}` 并按事件类型结构化提取切点（绝不写死 `session.v4.jsonl` 行号，也不受 `"tools":"{{tools}}"` / 缺 `seq` 干扰），回放 `EXP-6` 的历史越权/多键/RTL/空草案切点，耗时控制在 `<50ms`。
  2. `src-lib-mutation.test.ts` 消除 8 次子进程 `tsx` 冷启，改用 `gate-mutation.test.ts:57-71` 同款进程内动态 `import(?v=)`，把日常 `pnpm test:checks` 变异开销压至 `<2s`；将 `EXP-4` 式跨热区模块（`cultivation.ts`、`register-s1-ux.ts`、`compliance-guards.ts`、`prd-gate.ts`）的 ~20s 深度变异全集收于 `MUTATION_FULL=1`，由既有的 `checks/lanes/generative.e2e.ts` 周期车道触发（不占 `20/20` `MAX_SMOKES`，不拖慢日常 `pre-push`）。
- **Red → Green 验证**：对快照切点注入反例断言报错 → 跑通 `pnpm test tests/host/contract/`、`pnpm test:checks`、`MUTATION_FULL=1 pnpm exec tsx checks/lanes/generative.e2e.ts` 与 `pnpm verify`（`0 asNever`/`0 asUnknownAs`）。
- **回滚与 Skill**：新资产可单独删减；适用 `test-asset-definition` + `agent-note-definition` + `close-out-definition`。

---

### Slice 6：P1 门禁安全瘦身（`72 → 57 → 58`）+ Cordis 健检新门 + 静态基线补洞

> **实施纪律**：本 Slice **必须独占独立 PR / 单提交窗口**，且必须在 Slice 3 清完 7 处 Cordis 冲突后执行。

- **目标与范围**：用低扰动同源合并释放 15 个门禁槽位，上架高价值 `cordis-health` 门禁并补齐已有静态基线的 `pre-push` 漏触发路由，净占槽 `58/72`（仍余 14 个安全槽位，亦可按需追加 Phase 6B 再收 6 槽）。
- **精确改动文件**：
  - Phase 6A 收敛的 7 组 `checks/gates/*.ts`（保留：`script-triggers.ts`、`gitignore-shape.ts`、`tracked-secrets.ts`、`nav-count-claims.ts`、`vendor-pin.ts`、`replay-scene-liveness.ts`、`dist-manual.ts`；退场合并：其余 15 个同簇文件）；
  - 在 `checks/gates/` 下新建 “cordis-health.ts”（搬运 `vendor/dsh/scripts/verify-cordis-config.ts` 平面碰撞算法、`slot-walk.ts` 宣言校验、全 preset `compaction-basic` + `tool-result-pruner` 与 `playwright-mcp`/`timeoutMs` 校验）；
  - `checks/run-gates.ts`、`checks/gates/gate-wiring.ts`、`tests/repo/budget/test-census.spec.ts`、`docs/policy.md`（同步收紧三处 `MAX_GATES`）；
  - `checks/lib/company-static-audit.ts`（为 `static-audit-baselines.json` 冗余水位加自动提示/收紧校验）与 `tools/lib/core/asset-lanes.ts`（L632-637 增加对 `static-audit-baselines.json` 与 `no-unknown-casts-baseline.json` 指向 `tests/repo/budget/debt-ceiling.spec.ts` 的路由）；
  - `checks/gates/retired-path.ts`（L49 `AUTO_ALLOW` 更新）、`checks/INDEX.generated.md`、`tests/CENSUS.generated.md`。
- **关键实现契约（16 号拆弹全执行）**：
  1. `nav-count-claims.ts` 合并 `nav-enumeration`/`charter-entry`/`retired-claims`（不碰 `md-links.ts`），导出 `runNavCountClaims` 保全 `gates-negative.test.ts:252-273` 绿灯。
  2. `vendor-pin.ts` 吸收 `pin-currency` 与 `package-manager-parity`，**必须用 `collectNowFiles(root)` + `existsSync` 守卫**替换加载期常量 `NOW_FILES`，保 `gates-negative.test.ts` 与 `gate-mutation.test.ts` 最小目录夹具不抛 `ENOENT`。
  3. **同提交完成 7 项机械联动**：更新 `checks/run-gates.ts` 与 `tests/checks/verify-cli.test.ts`、收紧 3 处 `MAX_GATES`、更新被并入路径所对应的活跃 `notes/implemented/` `> Owns:`/`> Pin:`、清扫全仓 `.ts`/`.yml`/`.md` 注释里残余的被删门禁旧名（防 `retired-path` 在提交后通过 `git log -n 300 --diff-filter=RD -M` 报错）、刷新 `checks-index.ts --write` 与 `test-census.ts --write`。
  4. 为新建的 “cordis-health.ts” 附标准头注、`负例留证` 与 `tests/checks/` 负例/变异测试。
- **Red → Green 验证**：对新 Cordis 门禁注入 1 处 preset 平面冲突/缺剪枝配置验证真实标红 → 全量跑通 `pnpm verify`（`<= 58/72`）、`pnpm test:checks`、`pnpm test tests/repo/`、`pnpm lint` 与独立只读盲审。
- **回滚与 Skill**：如需极小改动可仅落地 Phase 6A 合并与 `asset-lanes.ts` 补洞；适用 `gate-change-definition` + `agent-note-definition` + `close-out-definition` + 独立只读盲审。

---

### Slice 7：P2 修复逃逸率看板模块提取失真与窗口口径

- **目标与范围**：修正 `escape-rate-audit.ts` 把检测脚本误报为高缺陷热点及 7d 实际跨越 8 天的失真。
- **精确改动文件**：
  - `tools/lib/repo/escape-ledger.ts`（L74-89 `extractBugModules` 与 L314 附近窗口判定）；
  - `checks/audit/escape-rate-audit.ts`（L99 `sinceDate` 与 `git log` 参数）；
  - `tests/tools/escape-ledger.spec.ts`（及对应审计单测）。
- **关键实现契约**：
  1. `extractBugModules` 严禁手写 `/^##\s+修复证据/` 裸正则（防触犯 `checks/gates/company-root-carriers.ts:39`），必须调用 `tools/lib/core/repo-markdown.ts` 的 `sectionBody(text, '修复证据')` 提取 `- 改动面：` 行；扩展路径匹配支持 `.css`/`.yml`/`.yaml`/`.json`（覆盖 `BUG-632`/`BUG-646`）；当无 `## 修复证据`（open 卡、pre-`2026-11-14` 历史卡、测试夹具 `BUG-523`）或该字段未命中具体路径时，**安全回退全文扫描**。
  2. `escape-rate-audit.ts` 使用 `(windowDays - 1) * 86_400_000` 计算精确 `windowDays` 闭区间起点，并在 `git log` 增加 `--no-merges`；保留/显式注明「批提交多卡扇出」与「冷账 `escape-stats.json` 冻结历史」口径提示（或附 `commit sha` 去重辅助指标）。
- **Red → Green 验证**：在 `escape-ledger.spec.ts` 新增 `BUG-630`/`BUG-632`/`BUG-646` 与严格 7d/无证据回退测试用例驱动红灯 → 实施后跑通 `pnpm test tests/tools/escape-ledger.spec.ts`、`pnpm exec tsx checks/audit/escape-rate-audit.ts`（核实 `ui-scene.entry.ts` 不再虚高）与 `pnpm verify`。
- **回滚与 Skill**：独立统计面，零生产风险；适用 `test-asset-definition` + `close-out-definition`。

---

## §4 跨切片收尾纪律与全局验收总门

每个切片完成时均须执行以下无跳过清单：
1. **全局基础门**：`set -o pipefail && pnpm verify && pnpm test && pnpm typecheck && pnpm lint && pnpm dup` 全绿（**0 skip**、**新测试 0 `as never` / `as unknown as`**）。
2. **面分级加跑**：改动 `checks/`/`tools/`/`vitest.checks.config.ts` 时必跑 `pnpm test:checks`；改动 `presets/`/`cordis.patch.yml` 时必跑 `preset.entry.ts`；改动 `cdp-probe.ts` 时必跑 `ui-scene.entry.ts --isolated --audit-layout`；改动 `behavior-eval` 时必跑 `behavior-eval.entry.ts --mock`；改动活跃 Note 时必跑 `pnpm notes:audit --strict`（`## 验证` 禁写 SHA / 数字结果 / `ALL PASS`）。
3. **独立盲审与回执**（`docs/policy.md §P5`）：凡动门禁、共享原语或 preset，归档前派发零上下文只读 `research` 子代理对抗盲审直至 `blocker = 0`，并按 `close-out-definition` 交付六行收尾回执。

---

## §5 实证附录：一轮 8 项纠偏与 `EXP-1..7` 实测锚点

- **8 项源码纠偏摘要**：① 72 门禁真实 A+B = `25/72 (34.7%)`；② `'tools/pre-execute'` 原生 fail-closed，问题在自写 `catch -> next()`；③ `ToolsService.view()` 属 `private`；④ `BasicCompactionEngine` 不导出且改用 `ctx.systemPrompt.context({ required: true })`；⑤ `'session-telemetry/record'` 仅响应 `feedback/*`；⑥ `mcp-client` 仅降级 `outputSchema`；⑦ `verifier-calibration`/`behavior-eval`/`cdp-probe`/`skip-budget`/`TestClient` 已建成半程须扩展勿重造；⑧ `'tools/post-execute'` 返回 `PostToolDecision` 且 `{ kind: 'accept', content }` 不覆盖 `error.message`。
- **7 组实跑实验脚本均住 `_backlog/research/single-agent-harness-borrowing/experiments/`**：
  - `exp1-vendor-seams-and-config-audit.ts`：检出 7 处平面碰撞、`worker-researcher` 缺剪枝/压缩、`playwright-mcp` 4/4 缺超时、自定义工具 5/6 缺超时、`slot-walk` `117` 声明键全齐；
  - `exp2-dsh-native-runtime-seams.exp.ts`：验证无进展 3 步硬阻断、`required` 压缩重注、`PostToolDecision` 与 `finalizeContent` 元数据保护、公开 `definitions()` 集合；
  - `exp3-live-adversarial-fuzz-probe.exp.ts`：复现 `redactHostPaths` 4/4 宿主机路径漏网、`subagent_retry` EN 混中文与 socket 路径泄漏、`workspace-fence`/`prd-gate` 异常 fail-open、RTL/大小写/多键/`orgVacancy`/`verdict` 绕过；
  - `exp4-inmemory-resrem-mutation.ts`：零落盘注入 10 个历史变异体，`register-s1-ux` `BUG-691` 变异（`M9`）在孤立单测下 `SURVIVED`，接入入口测试 `M9b` 即 `KILLED`；
  - `exp5-client-hmr-reload-and-official-bundles.exp.ts`：`FULL_COMPANY_ROSTER` `reload/unload` 零残留、`streams.fail` 断流与 `PROTECTED_PLUGINS=17` 对账；
  - `exp6-cutpoint-replay-from-snapshots.exp.ts`：`$0 / 14.09ms` 回放 13 个实录与历史切点，实时复现 `probe:rtl-live-gap`；
  - `exp7-gates-timing-and-escape-repair.ts`：72 门禁全量 `5224.6ms`；在 `105/107` 显式 `改动面：` 卡上证明 `extractBugModules` 全文扫描把 `ui-scene.entry.ts` 从 `4` 虚高至 `21`（真实 TOP 热点：`cultivation.ts` 22、`client/index.ts` 17、`inline-coaching-overlay.tsx` 14、`company-hq.tsx` 11、`styles.ts` 10、`locales.ts` 10）。
