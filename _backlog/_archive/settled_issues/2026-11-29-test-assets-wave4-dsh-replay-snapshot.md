---
status: 已结
opened: 2026-11-29
---

# 推敲：测试资产整备 Wave 4 — 基于 DSH `session-snapshot` / `llm-replay` 彻底关闭失败类 #5（模型可见文本）

> 立卡：2026-11-29 ｜ 状态：已结（2026-11-29） ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立只读盲审 `5efa6311-2e19-4225-b6f7-307a88ccb74b` 首轮 1 Blocker 3 Suggestion 修复后，`2dac95c9-cf56-4134-9af1-68d89ac2b8b1` 二轮复核 PASS 0 Blocker）
>
> **结论/去向**：note — [Wave 4 实施 Note](../../../notes/implemented/testing/2026-11-29-test-assets-wave4-dsh-replay-snapshot.md)

**问题与期望结果：** 2026-11-29 审计发现本仓 `tests/failure-classes.md` 第 5 行（**模型可见文本：prompt / 工具描述 / 诊断 → 组装转录 keyless 回放**）长期处于「**缺**」状态，且现存回放体系有三大硬伤：① `snapshots/replay/` 仅覆盖 11 个 preset 中的 1 个（`company-handbook-smoke`：仅 CEO 回答 `"READY"`，0 工具调用、0 子会话），其余 5 个经营角色与 5 个 support preset 全部无组装回放安全网；② `checks/lanes/replay.e2e.mjs` 自写 **794 行**（逼近 800 行拆分线），绕开 `devDependencies` 已装的 `@deepseek-ai/dsh-session-snapshot` 并深引构建产物 `lib/*.js`；③ 已提交的两份夹具（`foundation-workspace/replay/session.v3.jsonl` 与 `company-handbook-smoke/replay/session.v3.jsonl`）**文件名叫 `.v3.jsonl` 但首行声明 `"version": 4`**，违反 DSH `session-files.ts` 校验规则，升 `vendor/dsh` pin 必爆。期望彻底修复版本名暗雷、收编并瘦身回放驱动，并建成多角色 + 工具调用 + 委派链的 100% keyless 确定性组装回放矩阵，正式把失败类 #5 从「缺」翻「有」。
**当前情况：** `package.json` 已在 `devDependencies` 声明 `@deepseek-ai/dsh-llm-replay` 与 `@deepseek-ai/dsh-session-snapshot`；`replay-scene-liveness` 与 `replay-fixture-freshness` 两道门禁已在 `pnpm verify` 运行。建议在 Wave 1–3 之后作为收官波次执行。
**未决问题：** 需在 Slice 4A 实测对比 `@deepseek-ai/dsh-session-snapshot` 的 headless/SDK 套件入口与本仓 `replay.e2e.mjs` 的 `web` profile 路径，择优复用上游原语（绝不改 `vendor/dsh/`）。
**下一步：** 用户以 `/goal` 触发本卡后，按 Slice 4A → 4B → 4C 顺序落地并独立盲审归档。

## 范围与排除项

- **在范围内**：
  1. **Slice 4A（拆除 `.v3.jsonl` 装 `v4` 暗雷 & 复用 `@deepseek-ai/dsh-session-snapshot` 瘦身 `replay.e2e.mjs`）**：
     - 核对 `vendor/dsh/packages/test-support/session-snapshot/` 公开 API 与 `session-files.ts` 规则，将 `snapshots/replay/*/replay/session.v3.jsonl` 规范迁移为与 `"version": 4` 一致的命名（同步更新 `replay-scene-liveness` / `replay-fixture-freshness` / `replay-logic` 及相关单测，确保不破坏任何已有门禁）；
     - 清理 `checks/lanes/replay.e2e.mjs`（794L → 显著瘦身或模块化复用 `dsh-session-snapshot` / `dsh-llm-replay` 公共原语，消除脆弱的深路径 `lib/types/*.js` 硬编码耦合，使其清晰可维护且远低于 800 行）。
  2. **Slice 4B（补齐多角色 + 工具/委派组装转录 keyless 回放场景）**：
     - 在现有 `company-handbook-smoke`（CEO）之外，新增至少 **3 组高价值 keyless 组装回放场景**（全部 `replayEligible: runnable`，零真实 API key 依赖）：
       - **场景 A（工程角色 + 工具面）**：`vp-eng` 组装 `system-prompt.expected.md` + `tool-schemas.expected.json` + 至少 1 次真实工具调用回合（如只读/文档校验或 `prd-gate` 拒绝路径，配独立编写的 `workspace.expected/`）；
       - **场景 B（经营角色 + 双签/交付面）**：`cmo` 或 `cfo` 组装转录 + 角色专属工具/命令面；
       - **场景 C（support 能力档隔离面）**：`worker-researcher` 或 `quality-loop-verifier` 组装转录，在回放层直接钉死「无公司角色手册注入 + `team-seat-guard` 生效边界」。
     - 所有新增场景均需纳入 `replay-fixture-freshness` 与 `snapshots-budget` 校验，确保 `checks/lanes/replay.e2e.mjs` 在 `surface` + `weekly`（`ciSafe: true`）全量秒级通过。
  3. **Slice 4C（账本与文档正式翻绿）**：
     - 更新 `tests/failure-classes.md` 第 5 行（状态由「**缺**」更新为「**有**」，点名真实载体）；
     - 更新 `tools/lib/core/asset-lanes.mjs` 中 `replay` 说明与 `snapshots/README.md` 场景表；
     - 核对 `docs/testing.md` 与 `tests/README.md` 对应描述与当前事实一致。
- **不在范围内**：
  - 严禁修改 `vendor/dsh/` 任何字节；
  - 不在 `snapshots/replay/` 引入需真实 `DEEPSEEK_API_KEY` 才能跑的场景（全部新增场景必须 100% keyless `ciSafe: true`）；
  - 不把多角色长会话真实业务录制搬回产品仓（仍遵守 `docs/testing.md §2`「产品仓只保留合成/规范回放场景」）。

## 已知与未决

- **已确认事实（2026-11-29 审计）**：
  - `snapshots/replay/foundation-workspace/replay/session.v3.jsonl` 与 `company-handbook-smoke/replay/session.v3.jsonl` 首行均为 `"version": 4`；
  - `checks/lanes/replay.e2e.mjs` 当前 794 行，直接深引 `vendor/dsh/packages/test-support/{session-snapshot,llm-replay}/lib/*.js`；
  - `tests/failure-classes.md` 第 5 行至今仍标「**缺**：待组装回放场景」。

## 方案与取舍

- **覆盖 4 类角色原型（CEO + VP-Eng + 经营 VP + support 档）而非铺满 11 个 preset**：4 类原型已覆盖全部 4 种不同的注入/工具/隔离分支，兼顾 `snapshots-budget` 体积上限与 `replay.e2e.mjs` 速度（目标整套回放 ≤ 25s）。
- **坚持 `workspace.expected/` 独立编写原则**：遵守 `docs/testing.md §4`，绝不拿录制输出直接拷贝作期望文件。

## /goal 执行防踩坑手册（流程顺畅保障）

1. **开工必读 Skill**：`.agents/skills/test-asset-definition/SKILL.md` 与 `.agents/skills/close-out-definition/SKILL.md`。
2. **迁移 `.v3.jsonl` → `.v4.jsonl` 的精确次序（防 4 道门禁同时红）**：
   - 先用 `rg -n "session\.v3\.jsonl" checks/ tools/ tests/ snapshots/ docs/ notes/` 摸清全部硬编码点（重点：`checks/gates/replay-scene-liveness.mjs`、`checks/gates/replay-fixture-freshness.mjs`、`checks/lib/replay-logic.mjs`、`tests/session/replay-*.spec.ts`）；
   - 先更新读取器与门禁支持/切换 `.v4.jsonl`，再重命名夹具文件，并立刻跑 `pnpm vitest run tests/session/replay-logic.spec.ts tests/session/replay-fixture-freshness.spec.ts` + `pnpm verify`！
3. **盯紧 `snapshots-budget` 与 `snapshot-index` 两道门禁**：
   - 新增场景必须登记进 `snapshots/README.md` 场景表（否则 `snapshot-index` 报红）；
   - 控制每个新场景的 `replay/` 轮次极简（1–2 轮），避免膨胀触碰 `checks/gates/snapshots-budget.mjs` 字节上限。
4. **真红反证（防“回放空转假绿”）**：
   - 必须实做一次负控：临时修改某一角色的 `system-prompt.expected.md` 或 `tool-schemas.expected.json`（或改动对应 `content/`/`presets/`），确认 `node --import tsx/esm checks/lanes/replay.e2e.mjs` 与 `replay-fixture-freshness` 真实报红并精准指出差异，还原后转绿，将红→绿原话写入实现 Note！
5. **严禁中途自判完成**：跑完 `node --import tsx/esm checks/lanes/replay.e2e.mjs` + `set -o pipefail` 全量门禁链 + 独立只读 `research` 子代理盲审（0 Blocker）后归档。

## 事实与读者

- 事实（新增/修改）：`snapshots/replay/*` 规范 `.v4.jsonl` 与多角色/工具回放矩阵、`checks/lanes/replay.e2e.mjs` 驱动瘦身、`tests/failure-classes.md` 第 5 行状态转「有」。
- 唯一入口：`snapshots/README.md`、`checks/lanes/replay.e2e.mjs`、`tests/failure-classes.md`。
- 读载体 / 写载体：`checks/gates/replay-scene-liveness.mjs`、`checks/gates/replay-fixture-freshness.mjs`、`checks/gates/snapshot-index.mjs`、`checks/gates/snapshots-budget.mjs`。
- 环境坏法：`.v3.jsonl` 改名漏改消费方触发 `replay-scene-liveness`；新增场景漏登 `snapshots/README.md` 触发 `snapshot-index`；夹具过大触发 `snapshots-budget`。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `rg -n '"version":\s*4' snapshots/replay/**/session.v3.jsonl`（或检查文件名） | `snapshots/replay/` 下零 `.v3.jsonl` 装 `v4` 错配；全部 runnable 场景均符合 DSH `session-files` 规范 | 仍存在 `.v3.jsonl` 与 `"version": 4` 错配 |
| `node --import tsx/esm checks/lanes/replay.e2e.mjs` | 全部 runnable 场景（≥ 4 个公司场景，覆盖 CEO + VP-Eng + 经营 VP + support 档，含至少 1 次工具调用与独立 `workspace.expected/`）100% keyless 通过，且总耗时 ≤ 30s；完成至少 1 次篡改期望真红→还原真绿反证 | 任一场景失败、超时、需 API key 或篡改期望仍绿 |
| 核对 `checks/lanes/replay.e2e.mjs` 行数与 `tests/failure-classes.md` 第 5 行 | `replay.e2e.mjs` 瘦身至 **< 600 行**（复用 DSH `session-snapshot` / `llm-replay` 原语）；`tests/failure-classes.md` 第 5 行状态翻「有」且指向真实场景载体 | `replay.e2e.mjs` 仍逼近 800 行或第 5 行仍写「缺」 |
| `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit && pnpm test` | 全链 exit 0（含 `replay-scene-liveness`、`replay-fixture-freshness`、`snapshot-index`、`snapshots-budget` 全绿），`vendor/dsh/` 0 字节改动 | 任一门禁/单测红或改动 `vendor/dsh/` |
| 独立只读 `research` 子代理盲审（Policy §P5） | 0 Blocker（确认 `workspace.expected/` 独立编写、无空转假绿、Note 红→绿证据真实） | 存在未清零 Blocker |

## 落地证据

- **Wave 4 终态实测（2026-11-29，0 字节 `vendor/dsh/` 改动，`link-debt` 4/0/0 不变）**：
  - `find snapshots/replay -name '*v3.jsonl'` 为空；`foundation-workspace` 与 `company-handbook-smoke` 均迁至 `session.v4.jsonl`，且 `replay-scene-liveness` ×5 与 `replay-fixture-freshness` ×3 强制校对文件名世代与首行 `"version"` 及 support preset 零手册泄漏；
  - `checks/lanes/replay.e2e.mjs` 瘦身为 **512 行**（< 600 行），复用 `@deepseek-ai/dsh-session-snapshot/src/{normalize,identity,launcher,session-files}.ts` 与 `@deepseek-ai/dsh-llm-replay`，`tests/session/` + `asset-lanes.spec.ts` 全绿；
  - 新增 `company-vp-eng-prd-gate`（独立预写 `workspace.before/` + `workspace.expected/`，实测 `prd-gate` pre-execute 拦截 `MR-999` 后 `write` 落盘 `review-blocked.txt` 零 diff）、`company-cfo-signoff-surface`（49 工具 schema + 手册注入）与 `company-support-isolation`（`worker-researcher` 26 个受限工具 schema 无 `write`/`edit`/`subagent`/`bash`/`workflow` + 零公司手册）；
  - `source run/env.sh && node --import tsx/esm checks/lanes/replay.e2e.mjs` 5 场景 keyless 全绿 **14.578s**（≤ 30s）；3 组真红反证（sidecar 篡改、support 手册注入与手册漂移、`.v4`→`version:3` 错配）均实红→还原转绿；`tests/failure-classes.md` 第 5 行已翻「有」。

## 关闭条件

- 完成 Slice 4A–4C 与上述 `## 验收标准` 全绿，独立盲审 0 Blocker；
- 在 `notes/implemented/` 产出 `2026-11-29-test-assets-wave4-dsh-replay-snapshot.md`（记录版本错配修复、驱动瘦身、多角色回放矩阵、真红反证与盲审结论）；
- 填实卡顶 `结论/去向` 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档。
