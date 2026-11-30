---
status: 已结
opened: 2026-11-30
---

# 推敲：DSH 插件五台阶 gap 收口 — 真 Loader boot / Config 两脸 / HMR 两半 / coverage 进 CI / 回放 workspace 未变化

> 立卡：2026-11-30 ｜ 状态：已结（2026-11-30） ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（首轮独立只读盲审 FAIL 4 Blocker → 全修 → 二轮 FAIL 1 Blocker（CI coverage 链）→ 全修 → 三轮限额复核 **PASS 0 Blocker**（`07afb27c-ff74-443e-a88c-d7c16365bed1`），汇总 = [Note §语义审](../../../notes/implemented/testing/2026-11-30-dsh-five-step-ladder-gap-closure.md#语义审独立只读盲审p5)）
>
> **结论/去向**：note — [五台阶内化与 gap 收口 Note](../../../notes/implemented/testing/2026-11-30-dsh-five-step-ladder-gap-closure.md)

**问题与期望结果：** 2026-11-30 按 `_digested/test-strategy/plugin-testing/13–15`（DSH 插件五级台阶）对账本仓，`tests/failure-classes.md` 表面 11/13 行「有」，但按**形态**逐阶实测暴露：① 台阶四 level 1 缺位——`tests/host/index/host-loader-and-testkit.spec.ts` 自称「真引擎组合」的用例只做 `applyEntryPatches` patch 代数 + `Object.create(Loader.prototype).unwrapExports`，**从未 boot**，正是 DSH doc 11 点名的「dump 只核查组合，不证明运行激活和配置有效」；② Config 两脸零测试——`HostConfig.handbookSkipPresets` 同时控制模型可见面与行为面，却只有 `validateHostConfig` fail-loud；③ 台阶三只做一半——host 面 45 个 dispose 用例仅 5 个断言「邻居 built-in 仍在」；④ 11-13 roadmap B7（可靠性词表 + 性能显式未覆盖）从未落地；⑤ `ci.yml` macOS job 跑裸 `pnpm test`，coverage 棘轮只在 weekly；⑥ `replay.e2e.mjs:401` 非写入场景 `SKIP workspace` 而非 DSH 要求的「检查未变化」；⑦ 7/11 preset 无 keyless 转录 pin，以「代码分支覆盖」为由不建，与 15-contract 分布自检 Q3「每个模型可见面都有金样」存在张力。期望：把五台阶内化为本仓自觉遵循的纪律（对表 + 执行单 + 包层指针），并逐项关闭 ①–⑥、登记 ⑦。
**当前情况：** 内化三件已落工作树（[failure-classes.md §插件五台阶对表 + §可靠性与性能](../../../tests/failure-classes.md)、[test-asset-definition 步骤 2](../../../.agents/skills/test-asset-definition/SKILL.md)、[pack AGENTS §4 指针](../../../packages/company-pack/AGENTS.md)），`pnpm verify` 全绿；缺 Note、external.md 登记与真红留证。
**未决问题：** G1 boot 骨架需核对 vendor `packages/todo/tool-todo/tests/loader-composition.spec.ts` 的 `loader.internal.import` 白名单在本仓 `tsconfig.test-vendor-bridge.json` 下可编译；G6 的「未变化」判据须排除 `replay.e2e.mjs` 已有的 `.dsh-company/startup-options.json` 过滤项。
**下一步：** 用户 2026-11-30 以 `/goal` 点名本卡，按 Phase 0 → 1 (G1+G2) → 2 (G3) → 3 (G5) → 4 (G6) → 5 (收口) 顺序静默落地，独立盲审后归档。

## 范围与排除项

- **在范围内**：
  1. **Phase 0 内化收口**：Note（决定 / 输掉的方案 / 验证）；`docs/reference/external.md` 登记 `_digested/test-strategy/`；用 `pnpm verify` 真入口重做一次「锚点打断 → md-links 红 → 还原绿」留证（上一次直跑 `node checks/gates/md-links.mjs` exit=0 未拿到红，不算证据）。
  2. **G1 + G2（台阶四 level 1，同一骨架）**：在 `tests/host/index/` 下新建 host-loader-composition spec——temp `cordis.yml` → `ctx.plugin(Loader)` → `ctx.loader.internal = { import: 白名单 }` → `loader.create({ name: 'cordis:include', config: { path } })` → `await ctx.loader.await()`；对 `packages/company-pack/cordis.patch.yml` 与全部 `presets/*/agent.cordis.yml` 各 boot 一次并断言组合激活；同一骨架 boot 两次（`handbookSkipPresets: ['ceo']` vs 不设）断言**两脸**：system prompt / 注入注册表含与不含 `# Company handbook`。原「真引擎组合」用例改名为 patch 代数并保留。
  3. **G3（台阶三两半）**：host 面 dispose 用例逐个补「邻居 built-in 仍在」断言（先注册一个外来贡献再 dispose 被测 fiber，断言外来贡献与服务 built-in 均在）；标题统一带 `(HMR safety)` 便于 census。
  4. **G5**：`.github/workflows/ci.yml` macOS job `pnpm test` → `pnpm test:coverage && pnpm coverage:ratchet --from-existing`；本地实跑同一命令链证明可行。
  5. **G6**：`checks/lanes/replay.e2e.mjs` 无 oracle 时对 `workspace.before/` 做 hash 快照 → 回放后 byte-identical；纯逻辑进 `checks/lib/replay-logic.mjs` 并带 spec 红→绿。
  6. **G7**：对表 policy 行保留张力说明；不扩场景。
  7. **收口**：对表状态 缺/部分 → 有；`tests/CENSUS.generated.md` 与 `checks/INDEX.generated.md` 刷新；Note；独立只读盲审。
- **不在范围内**：
  - 严禁修改 `vendor/dsh/` 任何字节；
  - 不为其余 7 个 preset 新建回放场景；
  - 不动 `docs/testing.md`（预算 10499/11136，扣 5% headroom 仅剩 80B）；
  - 不把 pre-push 重新接上 coverage（BUG-406 本机 CPU 顾虑仍成立）。

## 已知与未决

- **已确认事实（2026-11-30 实测）**：
  - `host-loader-and-testkit.spec.ts:224` 用例为同步函数，无 `loader.create` / `loader.await`；
  - `grep -rlE "description.*(变|随|config)" tests` 两脸用例 = 0；
  - `it()` 标题含 dispose/HMR/卸载/残留/重载 = 45，其中断言 built-in 不受影响 = 5；
  - `ci.yml:79` macOS job `pnpm test`；`fresh-clone.yml:86` 才跑 `coverage-ratchet`；
  - `replay.e2e.mjs:401` `if (!oracle) console.log('  SKIP workspace…')`；
  - vendor 钉住版 `installLlmReplay` 返回 `ReplayHandle.assertConsumed()`（L1107）；`judgeReplaySessions('full')` 按 `max(actual, expected)` 逐行比对，部分消费已间接覆盖，不另补。

## 方案与取舍

- **借台阶的形态，不借规模**：G1 用 DSH 原样骨架（白名单 import 顺带钉住 import 面），但只对 pack 入口与 preset 组合行各 boot 一次，不复制 DSH 的 45 个守卫文件。
- **Config 两脸挑 `handbookSkipPresets` 而非 `cultivationRoot`**：前者同时有模型可见面（手册文本）与行为面（注入注册表）；后者只有文件系统一面。
- **G3 不新增文件**：在现有 40 个缺半的用例里就地补断言，避免制造第二本账。
- **G5 只改 CI 不改 pre-push**：11-13 实测 `test:coverage` 24s ≈ `test` 29s，CI runner 无本机 CPU 顾虑。
- **G6 用 hash 快照而非树比较**：非写入场景没有 oracle 树，hash 足够且零维护。

## /goal 执行防踩坑手册

1. **开工必读**：`.agents/skills/test-asset-definition/SKILL.md`（已含步骤 2 五台阶）、`.agents/skills/close-out-definition/SKILL.md`、`.agents/skills/agent-note-definition/SKILL.md`。
2. **G1 编译面**：新 spec 直引 vendor `cordis-plugin-loader` / `cordis-plugin-include` 源码，须登记进 `tsconfig.test-vendor-bridge.json` include（`typecheck-coverage-claim.spec` 守卫并集零遗漏）。
3. **G3 负控**：每个补断言的用例须见一次真红——临时把被测 fiber 的 dispose 改成 `registry.clear()` 之类过度清理 → 红 → 还原绿，原话进 Note。
4. **G5 验证**：本地 `set -o pipefail && pnpm test:coverage && pnpm coverage:ratchet --from-existing` 实跑；YAML 改动后 `pnpm verify` 的 `command-refs` 门核对命令存在。
5. **G6 负控**：临时在非 oracle 场景的回放路径里写一个文件 → lane 红 → 还原绿。
6. **收口次序**：先翻对表状态 → `node tools/repo/test-census.mjs --write` + `node tools/repo/checks-index.mjs --write` → Note → `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit && pnpm test` → 独立只读盲审 → 归档。
7. **严禁中途自判完成**：对表任一行仍「缺 / 部分」= 未完成，不许写进 Note `## 未覆盖轴` 销账。

## 事实与读者

- 事实（新增/修改）：`tests/host/index/` 新 host-loader-composition spec 与同目录 testkit spec 改名、host 面 dispose 用例（补断言）、`ci.yml`、`checks/lib/replay-logic.mjs` + `checks/lanes/replay.e2e.mjs`、`tests/failure-classes.md` 对表状态、Note。
- 唯一入口：`tests/failure-classes.md §插件五台阶对表`。
- 读载体 / 写载体：`.agents/skills/test-asset-definition/SKILL.md`、`packages/company-pack/AGENTS.md §4`。
- 环境坏法：新 spec 漏登记 vendor-bridge tsconfig → `typecheck` 红；boot 用例的 import 白名单漏放行某个包 → 用例红（这正是它要抓的）；dispose 补断言误伤邻居 → `pnpm test` 红；`replay.e2e.mjs` hash 过滤项漏排 `startup-options.json` → 假红。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm vitest run tests/host/index/host-loader-composition.spec.ts` | 真 Loader boot：pack patch + 全部 preset 组合行各 boot 成功且断言激活；`handbookSkipPresets` 两脸用例两组断言齐 | 白名单外 import 被拒 / 组合未激活 / 两脸只随一面 |
| 临时破坏：把 `handbookSkipPresets` 的消费点改成常量 → 重跑 | 两脸用例红；还原绿 | 改成常量仍绿 = 用例无效 |
| `grep -rlE "HMR safety" tests/host --include="*.spec.ts" \| wc -l` + 抽样读 | 补断言的 host dispose 用例标题带 `(HMR safety)`，每个用例断言两半 | 任一用例只断言贡献消失 |
| 临时把某 host fiber dispose 改成过度清理 → 重跑该 spec | 红；还原绿 | 仍绿 = 断言无效 |
| `set -o pipefail && pnpm test:coverage && pnpm coverage:ratchet --from-existing` | 本地 exit 0；`ci.yml` macOS job 含此链 | ratchet 红 / YAML 命令不存在 |
| `source run/env.sh && node --import tsx/esm checks/lanes/replay.e2e.mjs` | 5 场景 ALL PASS；非 oracle 场景打印 `workspace unchanged` 而非 SKIP | SKIP 字样仍在 / 任一场景红 |
| 临时在非 oracle 场景回放后写一个文件 → 重跑 lane | 红；还原绿 | 仍绿 = 判据无效 |
| `pnpm vitest run tests/session/replay-logic.spec.ts` | 新 hash 判据 spec 正负例齐 | 缺负例 |
| `pnpm verify`（锚点打断负控） | SKILL.md 锚点改坏 → `md-links` 红「标题锚点不存在」；还原绿 | 打断仍绿 |
| `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit && pnpm test` | 全链 exit 0，`vendor/dsh/` 0 字节改动 | 任一红 |
| 独立只读 `research` 子代理盲审（Policy §P5） | 0 Blocker | 有 Blocker |

## 落地证据

- **Phase 1 G1+G2 真 Loader boot 与 Config 两脸（2026-11-30，已落工作树）**：新建 `tests/host/index/host-loader-composition.spec.ts`（4 用例）——`ctx.plugin(Loader)` + `loader.internal.import` 白名单（10 个真依赖，逐个钉 import 面）+ `loader.create({name:'cordis:include'})` + `await`，并对**每个 entry** 断言 `state === ACTIVE`（vendor 对 import 被拒的 entry 静默留空无 fiber，只 await 根部会假绿）；`handbookSkipPresets` 两脸 = 同骨架 boot 两次，断言 agent scope 的 `company:handbook` section 在场/不在场 **且** 真 `SystemPrompt.assemble` 渲染文本含/不含手���全文，第三个 agent（vp-eng）验证 override 不误伤。旧用例标题改「patch 代数」并指回新 spec（此前自称「真引擎组合」是过度声明）。
  - 实跑：`pnpm vitest run tests/host/index/host-loader-composition.spec.ts` → **4/4 passed**（~1.0s）；`pnpm typecheck` exit 0；`pnpm lint` 0 error（R5 抓到一次手搓 `{inject}` 替身，已改 class 形态）。
  - 负控 A（白名单面）：删掉白名单的 `@deepseek-ai/dsh-commands` → 实红 `Loader 组合未完全激活：@deepseek-ai/dsh-commands: import 未产生 fiber（被白名单拒绝或模块缺失）；dsh-company-pack: state=0`；还原 → 4/4 绿。
  - 负控 B（两脸面）：把 `registerHandbook` 的 skip 改成 `new Set(NON_ROLE_PRESETS)` 常量 → 实红 `expect(b.names).not.toContain(HANDBOOK_SECTION)`；还原 → 绿。
  - 接线：`vitest.config.ts` 加 9 条 vendor 源码面 alias（Loader/Include/agent/system-prompt/user-approval/commands/storage/storage-json/storage-domain/session-persistence-jsonl/workspace）；`tsconfig.test-vendor-bridge.json` 收编 + `tsconfig.test-company.json` 对应 exclude 交接。
- **Phase 0 内化（2026-11-30，已落工作树）**：`tests/failure-classes.md` 新增 `## 插件五台阶对表`（5 阶 × 抓什么 / DSH 原样最小形态 / 本仓载体 / 实测状态：台阶 3、4 标「部分」）与 `## 可靠性与性能`（归因阶梯 + 性能显式未覆盖 + 触发条件）；`.agents/skills/test-asset-definition/SKILL.md` 新增步骤 2「插件面改动：逐阶过五台阶对表」+ 两脸 / 两半判据进完成判据，description 加插件面触发分支；`packages/company-pack/AGENTS.md §4` 加 always-loaded 指针。
  - 实跑：`set -o pipefail && pnpm verify` → `verify: ALL PASS`（`md-links ×9959`、`doc-budget packages/company-pack/AGENTS.md 4490/4736B`）。
  - 负控（真红→绿）：`sed -i '' 's/#插件五台阶对表)/#插件五台阶对表-XXX)/' .agents/skills/test-asset-definition/SKILL.md` → `pnpm verify` 实红 `FAIL link: .agents/skills/test-asset-definition/SKILL.md:20 → ../../../tests/failure-classes.md#插件五台阶对表-XXX (标题锚点不存在)`，exit=1；还原后 `PASS md-links`。（此前直跑 `node checks/gates/md-links.mjs` exit=0 不算证据——门禁模块只经 run-gates 装配出结果。）

- **Phase 2 G3 台阶三两半（2026-11-30）**：三类 host 注册面各补「邻居 built-in 仍在」并标 `(HMR safety)`——`systemPrompt.section`（`for-each-agent.spec.ts` 用独立 neighborFiber 注册 `builtin:a1`，plugin dispose 后仍在）、`tools.restrict`（cfo scope 独立 `restrict({deny:['write']})` 在 diet 插件卸载后仍生效）、`tools.guard`（选择性邻居 guard 在插件卸载后仍 veto `read`）。负控：`for-each-agent` 的 detach 追加 `agent.ctx.fiber.dispose()` → 实红 `expected false to be true (builtin:a1)`；还原绿（3/3）。
- **Phase 3 G5 coverage 进 per-push CI（2026-11-30）**：`.github/workflows/ci.yml` macOS job 由 `pnpm test` 换 `pnpm test:coverage` + `pnpm coverage:ratchet --from-existing`（`set -o pipefail`）。本地实跑该链：`coverage-ratchet: PASS（253 文件；基线 2026-11-29；豁免 4 条）`；首跑暴露 `test:coverage` 红（新增 spec 使 `CENSUS.generated.md` / `BUG-COVERAGE.generated.md` 漂移），跑 `node tools/repo/test-census.mjs --write` 与 `node tools/repo/bug-coverage.mjs --write` 后 `tests/repo/budget` 38/38 绿。
- **Phase 4 G6 非写入场景断言未变化（2026-11-30）**：`checks/lib/replay-logic.mjs` 增 `diffWorkspaceSnapshots`（纯判据，含前缀豁免）+ `tests/session/replay-logic.spec.ts` 3 组断言；`tools/lib/core/workspace-oracle.mjs` 的 `workspaceTree` 增 `ignore` 前缀（遍历剪枝，避免 `.dsh/` 软链被拒）；`checks/lanes/replay.e2e.mjs` 非 oracle 场景捕获回放前用户工作区快照并断言零 diff，取代 `SKIP workspace`。全量 5 场景 ALL PASS。负控：非 oracle 分支写 `unexpected-user-file.txt` → 实红 `extra: unexpected-user-file.txt`；还原绿。另按「注入内容变化 ⇒ 同 diff 刷新」对 `foundation-workspace`（authored）`--refresh`——本次改 `test-asset-definition` description 使技能目录注入面漂移，`workspace.expected/` 未改写。
- **收口（2026-11-30）**：对表状态翻「有 / 部分→有」；`docs/reference/external.md` 登记 `_digested/test-strategy/`；Note = [2026-11-30-dsh-five-step-ladder-gap-closure](../../../notes/implemented/testing/2026-11-30-dsh-five-step-ladder-gap-closure.md)；生成物 `tests/CENSUS.generated.md` / `tests/BUG-COVERAGE.generated.md` 已刷新。

- **盲审修复（2026-11-30，首轮 4 Blocker 全清）**：
  - B1：`NON_ORACLE_IGNORE` 去掉 `.dsh-company/`（只剪 `.dsh/`、`.agents/`、`.snapshot-patches/`），使基线含播种 `kb/`、场景写 deliverables/journal 会被抓到；两向负控实红（`extra: unexpected-user-file.txt` 与 `extra: .dsh-company/deliverables/m9/drafts/prd.md`），全量 5 场景回到 ALL PASS。
  - B2：`tests/host/index/apply-lifecycle.spec.ts` 两例补邻居半边（`neighbor:keep` / `neighbor:live` 在各自 pluginFiber 卸载后仍在），负控（邻居注册到被卸载的 `scoped`）实红；对表 host 计数改为真实的 12 例口径（10 例两半 + 2 例只断根 ctx 且登记理由）。
  - B3：新增「真实 shipped `cordis.patch.yml` 入口 id/name/config 键经真 Loader boot 接受」用例（负控：把 `cultivationRoot` 改 `cultivationRoots` → 实红）；`insert` / `!!js` / `disabled` / id 覆盖显式登记为 level 2 未覆盖轴（原卡验收原文的进程内 patch 覆盖范围收窄，属已知偏差）。
  - B4：Note 新增 `## 语义审` 记首轮 4 Blocker 与修复，卡头 `审查：` 同步。
  - 二轮复核新 Blocker：`ci.yml` 的 `pnpm test:coverage` + `--from-existing` 依赖无人产出的 `runtime/coverage-ratchet/coverage-summary.json`（`test:coverage` 只配 text reporter；该文件被 gitignore，本地命中的是陈旧文件）→ 改为单命令 `pnpm coverage:ratchet`（该脚本自带 json-summary 与目录），并 `rm -rf runtime/coverage-ratchet` 后从零实跑 PASS 反证；同时补 `tests/tools/workspace-oracle.spec.ts` 覆盖 `ignore` 新分支（否则棘轮报 `workspace-oracle.mjs` 覆盖回退）。
  - 建议项 S1–S11 全部处置（对表两列一致、SKILL 的 preset 组合行改指 level 2 与 `§3.10` 指针改正、Note 矛盾、alias 计数、多次 boot 清理泄漏、`cultivationRoot` 单面豁免、fixture 既有漂移、索引空行、横幅措辞）。

## 关闭条件

- `## 验收标准` 全绿，对表五阶状态全部翻「有」（7 preset 行保留 policy 注）；
- 在 `notes/implemented/` 产出 `2026-11-30-dsh-five-step-ladder-gap-closure.md`（决定 / 输掉的方案 / 真红→绿原话 / 盲审结论 / `## 未覆盖轴` 四分类 + 实盘锚点）；
- 填实卡顶 `结论/去向` 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档，更新两边索引。

## 落地证据（收口补充）

- `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit && pnpm test` 全绿；`vendor/dsh/` 0 字节改动。
