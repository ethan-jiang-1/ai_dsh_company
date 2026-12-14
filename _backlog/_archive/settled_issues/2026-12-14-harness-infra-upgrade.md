---
status: 已结
opened: 2026-12-14
---

# 推敲：生产态 × 运行态 Harness 基建升级（对抗复核定稿与七切片落地）

> 立卡：2026-12-14 ｜ 状态：已结（2026-12-14） ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（逐切片零上下文独立盲审 Wave 0–4 共 7 切片全部 `APPROVE (BLOCKERS: 0)`）
>
> **结论/去向**：note — [Harness 基建四波七切片升级 Note](../../../notes/implemented/process/2026-12-14-harness-infra-upgrade.md)

**问题与期望结果：** 基于 `single-agent-harness-borrowing` 课题对本仓 107 张 L0 缺陷卡、10 个盲审追捉提交与 7 组实跑实验的诊断，消除「门禁与单测全绿但 BUG 仍反复漏出」的五条结构性黑洞（局部单测与 `779` 处强转遮蔽真入口、跨文件缺单源规范器、自写 `catch` fail-open、运行态平面碰撞与缺断路器、72 门禁槽位拥挤与逃逸口径失真）。
**当前情况：** 经过运行态 DSH 接缝、客户端/评测/快照、72 门禁与逃逸口径三路对抗审查，已在正式实施计划中拆除 18 个隐藏基建深坑，具备零阻断分波施工条件。
**未决问题：** 各切片具体落盘实施、独立零上下文盲审（`docs/policy.md §P5`）与波次提交后全量自证。
**下一步：** 按 Wave 1（Slice 1 → 2）→ Wave 2（Slice 3）→ Wave 3（Slice 4 → 5）→ Wave 4（Slice 6 → 7）顺序每波原子提交并复验。

## 范围与排除项

- **纳入范围**：`packages/company-pack/`（`presets/`、`cordis.patch.yml`、`src/host/`、`src/lib/`、`src/client/`）、`checks/`（`gates/`、`audit/`、`run-gates.ts`、`pre-push-surfaces.ts`、`lanes/generative.e2e.ts`、`lanes/behavior-eval.entry.ts`）、`tests/`、`tools/lib/`、`tools/dev/overlays/company.overlay.yml`、`probes/browser-visual/cdp-probe.ts`、`vitest.config.ts`、`vitest.checks.config.ts`。
- **绝对排除**：
  1. `vendor/dsh/`（`dsh-v0.2.2-rc.5` @ `9c2670d3bc`）绝对零字节改动（`policy §P0`）；
  2. 严守 `notes/rejected/` 5 条红线（不造账号权限层、Redis 锁、Agent 自改技能、`worker-workflow`、集中手写决策索引表）；
  3. 不重造已有双层 Mock 强转棘轮（`checks/lib/company-static-audit.ts` + `checks/lib/static-audit-baselines.json` + `checks/lib/no-unknown-casts-baseline.json` + `tests/repo/budget/debt-ceiling.spec.ts` 已锁 `593 + 186`），仅补齐冗余条目校验与 `pre-push` 基线路由；
  4. 遵守 `MAX_GATES = 72`、`MAX_SMOKES = 20`、`MAX_PROBES = 6` 硬上限（新增门禁必须先合并旧门腾槽；重型变异电池挂入既有 `checks/lanes/generative.e2e.ts`）。

## 已知与未决

- 完整研究与对抗审查定稿见 [研究计划正本](../research/single-agent-harness-borrowing/2026-12-14-experiments-and-landing-decisions.md)（含 18 项深坑拆弹记录、`EXP-1..7` 实验脚本与实测数值）。
- 历史 ADR 与否决边界核对（所属域合同挂链 + `pnpm notes:for <path>` + `notes/rejected/` 目录树）：
  - 已核 `notes/rejected/` 全部 5 篇，零冲突；
  - 已通过 `pnpm notes:for` 核对 `cordis.patch.yml`、`workspace-fence.ts`、`prd-gate.ts`、`tool-diet.ts`、`handbook.ts`、`checks/run-gates.ts`、`escape-ledger.ts` 及 12 篇受门禁合并影响 `Owns:`/`Pin:` 的活跃 `notes/implemented/`（同步清单见 Plan §1 #16）。

## 方案与取舍

采用 4 波 7 切片分批施工、每波独立原子提交的路线（详细规格见 [Plan §2–§3](../research/single-agent-harness-borrowing/2026-12-14-experiments-and-landing-decisions.md#2-分波排期与依赖拓扑wave-1--wave-4)）：
- **Wave 1A（Slice 1）**：`workspace-fence.ts` 与 `prd-gate.ts` 改为零 I/O 同步 `workingDirectory.get(session)` + 同步 `ctx.tools.guard()`（内部 `try/catch` 记日志并返回脱敏拒斥文案，不让 raw error 走 `pipeline.ts` `final-result`）；`tool-diet.ts` 改 `scopeParentOf` + `tools.definitions(parentKey)` + 单调 `guard()` fail-closed 兜底；在 `packages/company-pack/src/lib/` 建零 `node:*` 单源 `sanitizeHostPath` / Unicode 规范器；同步更新三孪生 `verdict-hash`（含 `tools/lib/company/quality-loop.ts` 与 `packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs`）；迁齐 `cordis-agent-harness.ts` 与 3 套单测。
- **Wave 1B（Slice 2）**：`worker-researcher` 补 `compaction-basic` + `tool-result-pruner`；4×`playwright-mcp` 补 `toolCallTimeoutMs: 60000`；`request_signoff` 显式豁免短超时（真人审批等待）；先将 `exec.signal` 接入 `workspace_doors.hydrateColdSessions()`，再为 4 个非人工工具补 `timeoutMs`；6 自建工具全部补 `ToolDefinition.finalizeContent`，宿主 `'tools/post-execute'` 脱敏器走零改动快路径并在 `isError` 块完整透传 `info` 与合并 `additionalContexts`；修复 `subagent-retry.ts` EN 混中文与原始 socket 泄漏及 `cultivation.ts` 同类硬编码。
- **Wave 2（Slice 3）**：移除宿主面 `cordis.patch.yml`（L164）与 `company.overlay.yml`（L11）的 `tool-present`（保留 6 高管 preset 并更新 `tests/presets/presets.spec.ts`）；扁平化/重命名 `worker-researcher` `id: tools`；保留 `company:handbook` 为 `systemPrompt.section({ order: 500 })`，新增 ~200–400B `scope.systemPrompt.context({ name: 'company:governance-invariants', order: 900, required: true })` 与 `TestSystemPromptService.context()`；通过 `injectEachAgent` 接入每代理隔离 `noProgressGate`（独立 `MessageSourceMap` `'company-no-progress'`，仅拦连续失败或零变化空转变更，豁免读/轮询工具）。
- **Wave 3（Slice 4 + Slice 5）**：`vitest.config.ts` 与 `vitest.checks.config.ts` 双开 `allowOnly: false`；`skip-budget.spec.ts` 安全扩面（放行 `probe-kit` `check.skip`）；`cdp-probe.ts:1569` 补 `checkedCount < 6`；`behavior-eval.ts` 上报 `retryMasked` 并仅在 `--mock` 金样硬阻断；扩展既有 `fullCompanyClientTest`（全员 `unload/reload` + 30 槽位）与真面板 `streams.fail`；新建动态解标记 `14ms` 快照切点回归（`tests/host/contract/`），并将 `src-lib-mutation.test.ts` 改为进程内动态 `import()`（`<2s`）+ `MUTATION_FULL=1` 挂入 `checks/lanes/generative.e2e.ts`。
- **Wave 4（Slice 6 + Slice 7，Slice 6 独占独立提交窗口）**：Phase 6A 低扰动 7 簇门禁收敛（`72 → 57`），同步完成 `run-gates.ts`、`verify-cli.test.ts`、3 处 `MAX_GATES`、活跃 Note 指针、全仓 `retired-path` 注释清洗与双生成索引；新增 “cordis-health.ts” 门禁（`57 → 58`）；补 `asset-lanes.ts` 基线 JSON 路由至 `debt-ceiling.spec.ts`；最后修正 `tools/lib/repo/escape-ledger.ts`（用 `sectionBody(text, '修复证据')` 遵守 `company-root-carriers`、补回退与 `.css`/`.yml`）及 `checks/audit/escape-rate-audit.ts`（`windowDays - 1` 与 `--no-merges`）。

## 目标与正确性自证协议（Goal & Proof-of-Correctness）

为避免假绿，本计划全部切片按五道互锁判据证明正确性：
1. **Proof 1（先红后绿）**：`EXP-1..7` 发现的每个缺陷矢量先写入回归单测/负例证明旧实现必红，实施后全绿，且新增测试文件严格保持 `0 as never` / `0 as unknown as`。
2. **Proof 2（全仓机械闸地板）**：每个 Wave 收口必跑 `pnpm verify && pnpm test && pnpm test:checks && pnpm typecheck && pnpm lint && pnpm dup`，`vendor/dsh/` 零字节变更。
3. **Proof 3（实跑挂载/金样/运行面验证）**：Preset 改动跑 `source tools/dev/env.sh && pnpm exec tsx checks/lanes/preset.entry.ts`；Eval 改动跑 `pnpm exec tsx checks/lanes/behavior-eval.entry.ts --mock`；变异全集跑 `MUTATION_FULL=1 pnpm exec tsx checks/lanes/generative.e2e.ts`；逃逸看板跑 `pnpm exec tsx checks/audit/escape-rate-audit.ts`；视觉探针改动按能力跑 `ui-scene.entry.ts --isolated --audit-layout`。
4. **Proof 4（独立零上下文盲审，`policy §P5`）**：跨模块/共享原语、Preset、门禁改动及最终归档前均拉起零上下文只读 `research` 子代理盲审，直至 `blocker = 0`。
5. **Proof 5（波次原子提交 + 提交后复验）**：每完成 1 个 Wave 立即核对 `git diff --stat` 并执行原子 commit；尤其 Wave 4（Slice 6）提交后须**再跑一次 `pnpm verify`**，验证 `retired-path` 在已提交 `git log` 历史下依然全绿。

## 事实与读者

- 事实（新增/修改）：按 Wave 1–4 分别落盘于 `packages/company-pack/src/lib/`、`src/host/`、`presets/`、`tests/`、`checks/`、`tools/lib/`、`probes/`。
- 唯一入口：`packages/company-pack/src/index.ts`、`checks/run-gates.ts`、`vitest.config.ts` / `vitest.checks.config.ts`、`tools/lib/core/asset-lanes.ts`。
- 读载体 / 写载体：各切片均为仓内源码、配置与测试资产，不新增运行期私有账号库或集中式 Markdown 决策表。
- 环境坏法：严防异步 `tools.guard()` 全拒、`'tools/post-execute'` 吞 `error.info`/`additionalContexts`、`src/lib/` 误引 `node:*`、以及 `checks/gates/` 改名遗留注释触发 `retired-path`。

## 验收标准

| 切片 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| **Slice 1** | `pnpm test tests/host/fs/ tests/host/commands/prd-gate.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/tools/quality-loop.spec.ts && pnpm lint && pnpm typecheck` | `workspace-fence`/`prd-gate` 同步 `guard()` 异常 fail-closed 零泄漏；`tool-diet` 用 `definitions(parent)`+`guard()`；RTL/组合字符/多键/`orgVacancy`/内嵌 `-->` 全拦截；`src-layering` 绿 | 异步 `ensure`、删异常拒斥、回退私调 `view()`、跳过 `ORG_LEAD_ROLE_RE` 或三孪生任一漏改均红 |
| **Slice 2** | `pnpm test tests/host/ tests/presets/ && source tools/dev/env.sh && pnpm exec tsx checks/lanes/preset.entry.ts` | `worker-researcher` 含压缩/剪枝；4 `playwright-mcp` 与 4 非人工工具有超时；`request_signoff` 豁免；`finalizeContent` 与 `post-execute` 保留 `error.info`/`additionalContexts`；`subagent_retry` EN 零中文/零路径泄漏 | 缺 `worker-researcher` 剪枝、`hydrateColdSessions` 忽略取消、`block` 丢 `TOOL_TIMEOUT` 或混中文均红 |
| **Slice 3** | `pnpm test tests/host/prompt/ tests/presets/ && source tools/dev/env.sh && pnpm exec tsx checks/lanes/preset.entry.ts && pnpm verify` | Host 零 `tool-present` 碰撞，`worker-researcher` 零 `id: tools` 冲突；`company:handbook` 仍为 `section()` 且动态 `context({ required: true })` 抗压缩重注；`noProgressGate` 按代理隔离且不误杀读/轮询 | `presets.spec.ts` 查宿主仍含 `tool-present`、动 `section()` 毁 5 套测试或全局数组串扰均红 |
| **Slice 4** | `pnpm test tests/client/ tests/repo/budget/skip-budget.spec.ts && pnpm test:checks && pnpm exec tsx checks/lanes/behavior-eval.entry.ts --mock` | 双 `vitest*.config.ts` `allowOnly: false`；`skip-budget` 覆盖 `.spec.tsx`/`test.ts`/`clientTest` 且放行 `check.skip`；`cdp-probe:1569` `checkedCount >= 6`；`--mock` `retryMasked === 0`；全员 HMR/断流真面板绿 | 插入 `.only(`、`cdp-probe` 空对比度计数、`--mock` `retryMasked > 0` 或 `unload()` 遗留槽位均红 |
| **Slice 5** | `pnpm test tests/host/contract/ && pnpm test:checks && MUTATION_FULL=1 pnpm exec tsx checks/lanes/generative.e2e.ts` | 历史快照切点 `$0 / <50ms` 拦截回放；`src-lib-mutation.test.ts` 进程内动态加载 `<2s`；`MUTATION_FULL=1` 杀死热区 `cultivation`/`register-s1-ux` 变异 | 回放旧绕过切点放行、单测遗漏入口 `BUG-691` 变异幸存或出现 `as never` 超标均红 |
| **Slice 6** | `pnpm verify && pnpm test:checks && pnpm test tests/repo/ && pnpm lint`（**且在 commit 后复跑 `pnpm verify`**） | Phase 6A 收敛 + 新建 “cordis-health.ts” 使总门禁 `<= 58/72`；静态基线路由覆至 `debt-ceiling.spec.ts`；提交后 `retired-path` 零残留；新增门禁自证先红后绿 | 造 1 处 preset 平面碰撞或超 `MAX_GATES`、漏清 1 处旧门禁注释（提交后 `retired-path` 红）或缺 `NOW_FILES` 守卫打爆 `gates-negative` |
| **Slice 7** | `pnpm test tests/tools/escape-ledger.spec.ts && pnpm exec tsx checks/audit/escape-rate-audit.ts && pnpm verify` | `extractBugModules` 通过 `sectionBody(text, '修复证据')` 解析 `- 改动面：`（含 `.css`/`.yml` 且无证据回退），消除 `ui-scene.entry.ts` `21 -> 4` 虚高；7d 严守 `windowDays - 1` 与 `--no-merges` | 回归 `EXP-7B` `ui-scene.entry.ts` 虚高、`tools/lib/` 出现裸 `##` 正则（`company-root-carriers` 红）或 `BUG-523` 无证据夹具失败均红 |

## 关闭条件

- 7 张切片全部完成并按 Wave 原子提交，Goal 五道自证协议（含独立只读盲审 `blocker = 0` 与 Wave 4 提交后 `pnpm verify`）全部达标，且将最终产出与实跑证据回填进 `## 落地证据` 与相关 `notes/implemented/` 后归档本卡并同步关闭 `single-agent-harness-borrowing` 研究题。

## 落地证据

- **改了哪些系统面（路径）**：`packages/company-pack/src/{lib,host,client}/`、`packages/company-pack/presets/`、`packages/company-pack/cordis.patch.yml`、`tools/dev/overlays/company.overlay.yml`、`tools/lib/{core,company,repo}/`、`checks/{gates,lib,audit,lanes,run-gates.ts}`、`probes/browser-visual/cdp-probe.ts`、`tests/`、`vitest*.config.ts`、`docs/policy.md` 与 `notes/implemented/process/2026-12-14-harness-infra-upgrade.md`。
- **各波次原子提交 SHA**：
  - Wave 0（立卡与研究定性）：`9134223c`（外加执行卡前置提交 `3bf65cd9`）
  - Wave 1A Slice 1（同步围栏/PRD/tool-diet/Unicode 与 verdict-hash 三孪生）：`32851546`（盲审 `c944b474` `APPROVE`）
  - Wave 1B Slice 2（超时/取消/压缩/输出脱敏/重试与培养提示）：`fc9c7731`（盲审 `52bdb85e` `APPROVE`）
  - Wave 2 Slice 3（去宿主 `tool-present`/动态治理重注/`noProgressGate`）：`d525f514`（盲审 `797cdc50` `APPROVE`）
  - Wave 3 Slice 4（`allowOnly`/`skip-budget`/对比度/`behavior-eval`/全员 HMR）：`e3861727`（盲审 `555eea49` `APPROVE`）
  - Wave 3 Slice 5（快照切点回放 + 进程内与热区变异）：`05524965`（盲审 `7e2a2149` `APPROVE`）
  - Wave 4 Slice 6（72→57 门禁合并 + `cordis-health` + 基线冗余与 58 棘轮）：`0f810439`（盲审 `545e84ed` `APPROVE`，提交后复跑 `pnpm verify` ALL PASS）
  - Wave 4 Slice 7（`escape-ledger` `sectionBody` 修复 + 审计窗口）：`57fe9473`（盲审 `30227d3a` `APPROVE`）
- **实跑命令与结果**：
  - `pnpm verify --no-cache`：`verify: ALL PASS`（58/58 门禁通过，含 `cordis-health ×16 YAML / 11 preset / 44 slot (117 SlotMap) / 5 tool`、`gate-wiring ×58/58`、`retired-path` 与 `vendor-pin`/`vendor-clean` 零字节改动）；
  - `pnpm test`：372/372 测试文件、3901/3901 用例通过（含 `tests/host/contract/snapshot-cutpoint-replay.spec.ts`、`tests/tools/hotspot-mutants.spec.ts`、`tests/tools/escape-ledger.spec.ts`）；
  - `pnpm test:checks`：24/24 文件、226/226 用例通过（含 `tests/checks/cordis-health.test.ts` 与 `src-lib-mutation.test.ts`）；
  - `pnpm typecheck && pnpm lint && pnpm dup && pnpm notes:audit --strict`：全绿（6 套 tsconfig 0 errors、`company-static-audit` scanned=226 violations=0、`jscpd` 0 clones）；
  - `MUTATION_FULL=1 pnpm exec tsx checks/lanes/generative.e2e.ts`：9/9 热区变异全杀；`pnpm exec tsx checks/lanes/preset.entry.ts`、`behavior-eval.entry.ts --mock`、`escape-rate-audit.ts --self-test` 全通过。
