# Agent Note: DSH 插件五台阶内化与 gap 收口

Status: implemented

> Owns: `tests/failure-classes.md`
> Pin: 无 — 存量未钉住
> Supersedes: 无

> （2026-11-30）
> 决策号：D78（[decisions.md](../../../docs/decisions.md#d78)）

> 关联：承接 [2026-11-13 测试资产自校正系统](2026-11-13-test-asset-loop.md)（lane 回路 / 覆盖率棘轮 / 资产盘子）与 [测试资产整备 Wave 4](2026-11-29-test-assets-wave4-dsh-replay-snapshot.md)（台阶五回放矩阵）；上游对账 = [_backlog/_archive/research/dsh-test-strategy/](../../../_backlog/_archive/research/dsh-test-strategy/README.md)（D1–D7）与 2026-11-30 五台阶复测（卡 = [_backlog/_archive/settled_issues/2026-11-30-dsh-five-step-ladder-gap-closure.md](../../../_backlog/_archive/settled_issues/2026-11-30-dsh-five-step-ladder-gap-closure.md)）。材料源 = `_digested/test-strategy/`（登记 = [external.md](../../../docs/reference/external.md)）。

## 决定

**把 DSH 给插件作者的「五台阶」做成一份常驻对表，并把它的执行次序挂进「新增/改测试资产」时必然加载的那张执行单**——而不是再写一段宪法。今天生效的载体只有三处，其余全是链接：

1. **对表 = 唯一家**：[tests/failure-classes.md](../../../tests/failure-classes.md) `## 插件五台阶对表`——五阶 ×（抓什么 / DSH 原样最小形态 / 本仓载体 / 实测状态）。与既有「失败类 → 层」表分工：失败类表答「这类失败哪层看得见」，五台阶表答「这个插件面的五阶齐了吗」。同文新增 `## 可靠性与性能`（归因阶梯 + 性能显式未覆盖与触发条件），关闭 11-13 roadmap B7。
2. **执行单 = 触发点**：[.agents/skills/test-asset-definition/SKILL.md](../../../.agents/skills/test-asset-definition/SKILL.md) 新增步骤 2「插件面改动：逐阶过五台阶对表」，并把两脸 / 两半写进完成判据；description 增补插件面触发分支（host/client `apply`、`inject`、host config 键、`cordis.patch.yml` / preset 组合行、任何 registry 贡献）。
3. **包层 always-loaded 指针**：[packages/company-pack/AGENTS.md §4](../../../packages/company-pack/AGENTS.md) 一行，指到对表与执行单（DSH 自己把导出守卫固化在 `packages/AGENTS.md`，同款位置）。

**逐项 gap 处置**（对表状态据此翻「有」）：

- **G1 台阶四 level 1（真 Loader boot）**：新建 [tests/host/index/host-loader-composition.spec.ts](../../../tests/host/index/host-loader-composition.spec.ts)（5 用例）。`ctx.plugin(Loader)` → `loader.internal.import` 白名单（11 个真依赖）→ `loader.create({name:'cordis:include'})` → `await`，并对**每个 entry** 断言 `fiber.state === ACTIVE`；另有一例读**真实 shipped** `cordis.patch.yml` 的入口行（id=`company-client` / name / config 键）并以该键值经真 Loader boot 接受。原 `host-loader-and-testkit.spec.ts` 中自称「真引擎组合」的用例改名「patch 代数」并回指新 spec——它只做 `applyEntryPatches` + `unwrapExports`，不证明组合能启动。**边界**：patch 的 `insert` / id 覆盖 / `!!js` 求值 / `disabled` 属完整 bundle 组合，归 level 2（见未覆盖轴）。
- **G2 Config 两脸**：同一骨架 boot 两次（`handbookSkipPresets: ['ceo']` vs 不设），断言 agent scope 的 `company:handbook` section **注册面**与真 `SystemPrompt.assemble` 的**渲染面**同随，并用第三个 agent（`vp-eng`）证明 override 不误伤未列出的角色。
- **G3 台阶三两半**：三类 host 注册面各补「邻居 built-in 仍在」`(HMR safety)` 用例——`systemPrompt.section`（[for-each-agent.spec.ts](../../../tests/host/run-bundle/for-each-agent.spec.ts)）、`tools.restrict` 与 `tools.guard`（[compliance-guards.spec.ts](../../../tests/host/delegation/compliance-guards.spec.ts)）。
- **G4**：见决定 1（`## 可靠性与性能`）。
- **G5 coverage 进 per-push CI**：[.github/workflows/ci.yml](../../../.github/workflows/ci.yml) macOS job 由裸 `pnpm test` 换成 `pnpm coverage:ratchet`——该脚本自己以 `--coverage.reporter=json-summary --coverage.reportsDirectory=runtime/coverage-ratchet` 跑一遍 vitest 再判棘轮（一次运行、两个产出；`test:coverage --from-existing` 会依赖没人产出的 json-summary，属二轮盲审抓到的 Blocker，已弃）。pre-push 不动（BUG-406 本机 CPU 顾虑仍成立）。
- **G6 非写入场景断言「未变化」**：`diffWorkspaceSnapshots` 纯判据进 [checks/lib/replay-logic.mjs](../../../checks/lib/replay-logic.mjs)（带 [spec](../../../tests/session/replay-logic.spec.ts)），[replay.e2e.mjs](../../../checks/lanes/replay.e2e.mjs) 在无 oracle 时捕获回放前 workspace 快照并断言零 diff，取代原 `SKIP workspace`；`workspaceTree` 增 `ignore` 前缀以便遍历时剪枝——**只剪宿主基础设施**（`.dsh/` DSH home、`.agents/` agents home、`.snapshot-patches/` harness 自落副本），`.dsh-company/` 仍参与比较（它由播种产生 `kb/`，场景若写 deliverables / journal 必须被抓到；整树豁免会让两侧同时为空、判据恒绿——首轮盲审 B1 即此），仅与 oracle 分支同口径排除 host 派生的 `startup-options.json`（含本机绝对路径）。
- **G7 7 preset 转录 pin**：对表 policy 行保留张力说明（4 原型覆盖代码分支 ≠ 覆盖模型可见面；一旦出现该类回归即扩场景），不事前建。

## 备选方案

- **把五台阶写进 `docs/testing.md`**：宪法已 10499/11136B，扣 5% headroom 仅剩约 80B——11-13 审计 §2.5 的教训正是「政策家容量把机制逼回散文」。改落 `tests/failure-classes.md`（不在预算表、且已是决策表的家）+ skill + 包层指针。
- **为 preset 组合新建进程内 boot**：`presets/<role>/agent.cordis.yml` 依赖 persona / skills / 工具行的完整 agent 组合；DSH 自己的 preset 验收（`apps/cli/tests/web-agent-presets.e2e.ts`）也是经 `dsh-app-boot` 起整个 bundle。进程内只做到 pack host 入口 + 真依赖，preset 级留给 level 2 `preset.entry.mjs`。
- **在 boot 里用真 `agentPresets.composedPreset`**：它读 preset 挂载世代（`generationFor(ctx)?.mount.presetId`），进程内没有挂载就没有 id。按 DSH tool-todo 样板边界，在真 `Context` 上 `provide('agentPresets', …)` 只做 preset id 来源（其余 Loader / SystemPrompt / Tools / 本包 apply 全是发布代码），并在头注写明「不证明什么」。
- **靠 `await loader.await()` 判定 boot 成功**：实测 vendor 对 import 被拒的 entry **静默留空且无 fiber**，根部 await 照常 resolve。改为逐 entry 断言 ACTIVE——否则「patch 合并成功」会冒充「组合激活」，这正是本 Note 要堵的那类假绿。
- **非 oracle 场景沿用 `compareWorkspace`（对两棵树）**：它按目录比，而同一目录的前后快照需要 Map 对 Map；且 `workspaceTree` 遇软链即拒绝，必须先剪枝再走。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| 五台阶对表与状态 | [tests/failure-classes.md](../../../tests/failure-classes.md) `## 插件五台阶对表` | 状态列只写 有/部分/缺；补齐时同 diff 翻 |
| 执行次序与完成判据 | [test-asset-definition](../../../.agents/skills/test-asset-definition/SKILL.md) | 只管次序，不复述对表与红线 |
| 台阶四 level 1 证据 | [host-loader-composition.spec.ts](../../../tests/host/index/host-loader-composition.spec.ts) | 不证明 preset 级组合（level 2）、真模型、浏览器 |
| Config 两脸判据 | 同上 | 两脸 = 注册面 + 渲染面；`DEFAULT_*` 常量或直调 `apply` 不算可配置性证据 |
| 非写入场景「未变化」判据 | [replay-logic.mjs](../../../checks/lib/replay-logic.mjs) + [replay.e2e.mjs](../../../checks/lanes/replay.e2e.mjs) | 宿主态按前缀豁免；oracle 场景仍走完整树比较 |
| coverage 双产出 | [.github/workflows/ci.yml](../../../.github/workflows/ci.yml) | 不进 pre-push（BUG-406） |

## 验证

| 层 | 失败类 | 命令与负控（见过红） |
|---|---|---|
| 台阶四 level 1 + Config 两脸 | 组合装配 / 可配置性 | `pnpm vitest run tests/host/index/host-loader-composition.spec.ts` → **5/5 绿**（~1.0–2.0s）。shipped patch 键负控：把 `cordis.patch.yml` 的 `cultivationRoot` 改成 `cultivationRoots` → 实红 `expected ['cultivationRoots'] to deeply equal ['cultivationRoot']`；还原绿。负控 A：白名单删 `@deepseek-ai/dsh-commands` → 实红 `Loader 组合未完全激活：@deepseek-ai/dsh-commands: import 未产生 fiber（被白名单拒绝或模块缺失）；dsh-company-pack: state=0`；还原绿。负控 B：`registerHandbook` 的 skip 改成常量 → 实红 `expect(b.names).not.toContain(HANDBOOK_SECTION)`；还原绿 |
| 台阶三两半 | 贡献生命周期 | 五处 `(HMR safety)` / 两半用例绿（for-each-agent 1 + compliance-guards 2 + apply-lifecycle 2）。负控 A：`for-each-agent` 的 detach 追加 `agent.ctx.fiber.dispose()`（过度清理）→ 实红 `expect(a1.sections.has('builtin:a1')).toBe(true)`；还原绿。负控 B：把 apply-lifecycle 的邻居插件注册到会被卸载的 `scoped` → 实红 `expect(vpEng.sections.has('neighbor:keep')).toBe(true)`；还原绿 |
| 非写入场景未变化 | workspace 落盘漂移 | 全量 5 场景 `node --import tsx/esm checks/lanes/replay.e2e.mjs` → ALL PASS（1–5s/场景）。负控：非 oracle 分支写一个 `unexpected-user-file.txt` → 实红 `extra: unexpected-user-file.txt`；还原绿。另：本次改 `SKILL.md` description 使 `foundation-workspace` 会话行漂移，按「注入内容变化 ⇒ 同 diff 刷新」对该 authored 场景 `--refresh`（`workspace.expected/` 未改写）后绿；刷新同时收进了更早一次已提交的 `web-window-ops` description 漂移（该 fixture 在本次之前已过期，非本轮引入） |
| 纯判据 | 编解码/数据变换 | `pnpm vitest run tests/session/replay-logic.spec.ts` → 11/11 绿（新增 3 组断言：未变化为空 / 三类差异 / 前缀豁免） |
| 全量门禁 | 全部 | `rm -rf runtime/coverage-ratchet && pnpm coverage:ratchet` → **从零生成** `coverage-summary.json` 后 PASS（254 文件；基线 2026-11-29；豁免 4 条），排除陈旧缓存假绿；`set -o pipefail && pnpm verify（ALL PASS）&& pnpm typecheck（0）&& pnpm lint（0 error，`company-static-audit: violations=0`）&& pnpm dup（0）&& pnpm test:checks（0）&& pnpm notes:audit（0）&& pnpm test（298 文件 / 2978 用例全绿）`；`pnpm test:coverage` + `coverage:ratchet --from-existing` 本地实跑：`coverage-ratchet: PASS（253 文件；基线 2026-11-29；豁免 4 条）`；`vendor/dsh/` 0 字节改动 |

## 语义审（独立只读盲审，P5）

- **首轮**（`0580c9a2-3712-4876-b630-cdbcd14cf974`，2026-11-30 04:53 快照）：**FAIL — 4 Blocker**。
  ① G6 非写入判据把 `.dsh-company/` 整树豁免 → 基线与比较双侧同时为空、恒绿（假绿）；② 台阶三两半未按卡「逐个补」，且对表数据自相矛盾（45/5 应为 host 12）；③ 台阶四只 boot 自造 `cordis.yml`，未碰真实 `cordis.patch.yml`，与卡验收原文有偏差；④ 卡先归档、Note 无盲审结论。
  已核实无问题：真 Loader 成立、逐 entry ACTIVE 非假绿、两脸断言逻辑上会红、CI YAML/tsconfig 交接/生成物/`vendor/dsh` 零改动。
- **修复**：B1 去掉 `.dsh-company/` 豁免（只剪 `.dsh/`、`.agents/`、`.snapshot-patches/`），并新增两向负控（写 workspace 根、写 `.dsh-company/deliverables/` 均红）；B2 补 `apply-lifecycle` 两例两半并改准 host 计数；B3 增「真实 shipped patch 入口键经真 Loader boot 接受」用例，`insert`/`!!js`/`disabled` 显式登记为 level 2 未覆盖轴；B4 本节即结论，卡头同步。
- **建议项**：S1–S11 全部处置（数字改准、状态列单一取值、SKILL 的 preset 组合行改指 level 2、`§3.10` 指针改为 §3 第 10 条 + 对表第 3 行、Note 矛盾对齐、alias 计数、多次 boot 的清理泄漏、`cultivationRoot` 单面豁免写进规则、fixture 既有漂移补记、索引空行、横幅措辞）。
- **二轮**（`d329e7ca-bf6e-4d57-af0a-b9b8c1f90ead`）：**FAIL — 1 Blocker**——`ci.yml` 的 `pnpm test:coverage` + `coverage:ratchet --from-existing` 依赖 `runtime/coverage-ratchet/coverage-summary.json`，而 `test:coverage` 只配 text reporter、该文件又被 gitignore（本地命中陈旧文件 = 假绿）→ fresh clone/CI 必红。修复：CI 改为单命令 `pnpm coverage:ratchet`（脚本自带 `--coverage.reporter=json-summary --coverage.reportsDirectory=runtime/coverage-ratchet`），并 `rm -rf runtime/coverage-ratchet` 后从零实跑 PASS；同时补 [workspace-oracle.spec](../../../tests/tools/workspace-oracle.spec.ts) 覆盖 `workspaceTree` 新增 `ignore` 分支（否则棘轮报该文件覆盖回退）。
- **三轮**（`07afb27c-ff74-443e-a88c-d7c16365bed1`，限额只读复核）：**PASS — 0 Blocker**。逐点核过：非 oracle 判据无整树豁免且只滤 `startup-options.json`、CI 单命令与脚本自带 json-summary、两个 `(HMR safety)` 两半用例的注册早于 dispose 且断言在 dispose 之后、真实 shipped patch 用例与 level 2 边界登记、状态列裸 有/部分/缺、`vendor/dsh` 零改动。

## 未覆盖轴

- [policy] preset 级进程内 boot（level 1 只到 pack host 入口 + 真依赖；preset 组合行仍由 level 2 `preset.entry.mjs` 子进程证明）→ [tests/failure-classes.md](../../../tests/failure-classes.md)
- [policy] 其余 7 个 preset 不建独立转录 pin（4 原型覆盖全部注入/门禁/隔离代码分支；出现该类回归再扩）→ [tests/failure-classes.md](../../../tests/failure-classes.md)
- [policy] 性能层仍无（显式未覆盖，触发条件 = 用户可感慢或升 pin 改渲染路径时先立 benchmark + 预算常量自测）→ [tests/failure-classes.md](../../../tests/failure-classes.md)
- [environment-gap] host 面 12 个 dispose 用例中 2 例只断根 ctx（[apply-lifecycle「事件监听已摘」](../../../tests/host/index/apply-lifecycle.spec.ts) 与 [host-composition「不留幽灵工具」](../../../tests/host/index/host-composition.spec.ts)）：它们 dispose 的是根 ctx，邻居同归零属预期，补「邻居仍在」会假绿；其余 10 例两半已证 → [tests/failure-classes.md](../../../tests/failure-classes.md)
- [policy] shipped `cordis.patch.yml` 的 `insert` / `!!js` 求值 / `disabled` / id 覆盖语义不在 level 1（进程内只按入口 id/name/config 键 boot）；该面由 level 2 真 profile 子进程承担 → [checks/lanes/preset.entry.mjs](../../../checks/lanes/preset.entry.mjs)
- [policy] `.dsh/` / `.agents/` / `.snapshot-patches/` 为宿主基础设施，遍历时剪枝（含软链，无法入树）；`.dsh-company/` **不剪** → [checks/lanes/replay.e2e.mjs](../../../checks/lanes/replay.e2e.mjs)
- [covered] 非写入回放场景的「未变化」判据取代 SKIP；负控实测两向：写 workspace 根 `unexpected-user-file.txt` → 红 `extra: …`；写 `.dsh-company/deliverables/m9/drafts/prd.md` → 红 `extra: .dsh-company/deliverables/m9/drafts/prd.md` → [checks/lib/replay-logic.mjs](../../../checks/lib/replay-logic.mjs)
