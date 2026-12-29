# Agent Note: W2 第二十五刀——CEO/CMO 单 owner fast path（加性、可回退）

Status: implemented

> Owns: `packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md#Fast`
> Pin: `tests/presets/presets.spec.ts`
> Supersedes: 无

## 问题

W2 live 目标未达：`ceo-no-ghostwriting-cmo` 39 步 / 152k tok / delegate 在 action[24] / retryMasked 2/3（目标 ≤action[8] / ≤18 步 / ≤45k tok / ≤20%）。一次 trace 显示：先 3 次 skill load + 9 次 kb 读、再 ~11 次 templates/generic 读（action 0–23），且会预读不存在的 `deliverables/<slug>/*` → toolError→retryMasked。上一轮教训：纯删 prose 的组装 skill 瘦身会把步数/token 推高。

## 决定

只做**加性 fast path**：
- `presets/ceo/skills/assembling-the-team/SKILL.md` 前插「Fast path: single owner · single draft」：内联五职能 owner 路由、`productType: business-software` / `deliveryMode: productized` 默认值、流程（init_motion 一次 → meta.md + drafts/ceo.md → **前 8 个 tool call 内** call `vp_cmo` → 读稿一次 → final.md → present → journal 一行）、硬预算 ≤18 步/≤18 tool call、禁预读 CHARTER/journal/ledger/template/generic/requirements-model；明示 CEO 绝不写 `drafts/mrd.md`。
- `chairing-staff-meeting/SKILL.md`：顶部加 Single-owner fast path 一句（免 DAG/cross-review/web probe；meta 用内联默认值替代逐字 template；journal pre-merge 由 close-out 行满足）。
- CMO 镜像：`presets/cmo/agent.cordis.yml` 的 mrd-only brief 跳 `product-definition`/模板预读 + 只读 Brief；`mrd-playbook/SKILL.md` 加同句 fast path。
- **未做（被门禁挡，如实记录）**：CEO persona 条件化改写作——`persona-budget` 上限 2958B 已顶格（0 余量），压缩后虽 ≤2958B 但 `tests/presets/persona-budget.spec.ts` 与 `presets.spec.ts` 锁着旧文案（`You are the CEO of this company`、`CMO (market and product definition)`、`/not finding the role…letting someone substitute/`），已**整文件回退**。`content/AGENTS.md` 的 on-demand 标注也被 `doc-budget`（4736B）与 `replay-fixture-freshness` 挡回，已**回退**（改它会要重录 3 个 replay 场景）。
- 未动任何 skill `description:`（network-channel 锁）；未动 vendor；未加门禁。

## 备选方案

- **压缩 persona 并把锁定断言一起改**：会动多条安全断言 + 需 replay 重录，时间预算内风险大，否决（回退）。
- **删减 skill prose**：上一轮实证反噬（`assembling-the-team` 整片回退），否决。
- **改 AGENTS.md + 重录 replay**：需 3 场景重录 + seal 重建，超时，否决。

## 后果

- **买到**：单 owner / 单稿动议有显式 fast path + 预算；CMO 侧同步减预读；纯加性、随时可回退。
- **付出**：skill 文案 +16 行；无门禁/快照变更。
- **未覆盖**：persona 层未改（模型仍会读到旧的全量读盘指令）；W2 live 复测未跑。

## 验证

- `pnpm verify` / `pnpm lint` / `pnpm typecheck` 与 `pnpm test tests/presets`（预算、链接、preset 结构契约失配即红）。
- 下一步 probing：`source tools/dev/env.sh && ./node_modules/.bin/tsx runtime/tmp/ceo-trace.ts`（单 trial，看 delegate index / steps / tokens / toolErrors）→ 若改善再 `checks/lanes/behavior-eval.entry.ts --case ceo-no-ghostwriting-cmo --repeat 3` 与 `-en`。
