---
status: 已结
opened: 2026-12-03
---

# 12 维健康度全绿恢复与防绿转黄红劳动纪律收口

> 立卡：2026-12-03（用户授权以 repo owner 显性化统筹改造）｜ 状态：已结 ｜ 毕业：做 ｜ 类型：Task ｜ 审查：agent（独立只读子代理 eabb4354-7e38-4c51-a91f-b59d4c37eeb8 盲审）— 三轮 PASS，0 blocker ｜
>
> **结论/去向**：note — [防漂移与劳动纪律 Note](../../../notes/implemented/process/2026-12-03-twelve-dim-drift-prevention.md)

**问题与期望结果：** 2026-11-30 D77 收口时 12 维健康度曾达绿态，仅过 3 天（2026-12-03 `6106fe58`）经只读 L1 体检再次出现 **1 红 10 黄**（`pnpm test` 5 文件 8 用例失败、`release --check` exit 1、`notes:audit` 96 篇收据候选、`bugs/README.md` 208KB、R4 `silentCatch=44`）。本卡显性化全部整改项，并从“为什么写着写着就从绿变黄/红”抽出长期防滑坡的机械护栏与劳动纪律。

**当前情况：** Batch 1 止血已率先在工作树落地（`tools/lib/core/repo-markdown.mjs` 视图缓存与两支重型 client spec 优化），`pnpm test` 已从 223.50s / 8 失败恢复为 `307 passed / 3072 passed`（85.10s）；本卡补齐显性化账本后按 Batch 2–4 推进。

## 为什么「每次绿着写着就变成黄或红」（4 条漂移病根与防复发设计）

| 漂移病根 | 本次实证现场（`6106fe58`） | 为什么旧流程没拦住 | 防复发劳动纪律与机械护栏 |
|---|---|---|---|
| **1. 增量快测绕过全量并发预算** | `scale-budget` `auditNotes(300)` 单跑 `3056ms > 2500ms`；全量 `pnpm test` 下 4 个 client spec `30s` 超时 | `pre-push` 只跑 `vitest related`（单文件不并发争抢）；`repo-markdown` 同文被 `notes-audit` 重复解析 ~10 次 | ① `repo-markdown.mjs` 缓存 `parseStructuralView`；② 禁止在 `tests/` `it()` 内做阻塞动态 `import()`；③ 重型 client 契约复用引导上下文、控制单用例 `<10s`；④ `pnpm test` 纳入整仓收口必跑且不靠加超时掩盖 |
| **2. 改 pack 源码后 `_dist` 脱节，`verify` 照样全绿** | `8a658732` 改 `workspace-fence.ts` 后未重打 `_dist`，`release --check` exit 1，但 `verify` `dist-freshness` 打印 PASS | `dist-freshness` 只查 `_dist` 自身 sha 与 patch 数组长度，不提示 `sourceFingerprint` 已落后 | ① `dist-freshness` 在 `_dist` 存在时明确输出 `sourceFingerprint` 是否落后 `HEAD`（非发版不硬阻 WIP 提交，但消灭静默假绿）；② 凡改动 `packages/company-pack/` 的交付收口必须核对 `_dist` 状态 |
| **3. 治理资产只写不代谢、棘轮只封顶不消减** | `notes:audit` 96 篇 `implemented` 留 `## 验证` 收据、5 篇零入链；`bugs/README.md` 208KB；`R4` `silentCatch=44` 长期封顶不降 | `notes-format` 按 `FORMAT_ADOPTED` 豁免存量收据；`R4` 只守不升；`_backlog/bugs/README.md` 无限追加已修流水表 | ① 本轮清零 96 篇 Note 验证收据后，退掉 `notes-format` 对 `## 验证` 收据的日期豁免（全量强制，彻底防复发）；② 归档 `_backlog/bugs/README.md` 历史流水；③ 审计并压低 `R4_RATCHET_CAPS.silentCatch` |
| **4. 易腐快照数字写进活文档且长期不对齐** | `tests/README.md:92` 仍写 `5–24s`（实测 85s）；`AGENTS.md` / `pack/AGENTS.md` 紧贴 95–99% 预算并多点复述 | `D28` 原则未覆盖手工耗时快照；多文档同时维护同一条规则描述 | ① `tests/README.md` 撤掉易腐秒数快照，改为预算结构原则；② 压缩 `AGENTS.md` 与 `pack/AGENTS.md` 重复规则并同步下调 `DOC_BYTE_BUDGETS` 留出余量 |

## 范围与改造清单

- **Batch 1（止血红灯与内环提速，已先行落盘待复验）**：
  1. `tools/lib/core/repo-markdown.mjs`：`parseStructuralView` 轻量缓存 `{ lines, allHeadings }`（上限 512 / 128KB，不保留 AST），消除同文 10+ 次重复 `mdast` 解析。
  2. `tests/client/tabs/company-tab-registration.spec.ts`：静态化 `translateWithLocaleRuntime` 导入，消除测试期内模块图编译阻塞。
  3. `tests/client/company-panel-contract-generator.spec.ts`：合并 `flushMicrotasks` 单轮 `act()` 并去除重复切换渲染。
  4. `tests/README.md`：更新回归层预算描述，消除过期 `5–24s` 幻觉。
- **Batch 2（资产代谢、上下文卫生与静态可观测清债）**：
  1. `notes/implemented/**`：清理 96 篇 Note 的 `## 验证` 输出收据行（只留指针）；将 5 篇零入链活跃 Note（含按 `2026-11-30-disposition-worklist` 确认为活跃 owner 的 `2026-11-20-quality-prevention-contract-pilot.md`）补齐活区入链并清净其头部残留；随后收紧 `checks/gates/notes-format.mjs` 与 `tests/checks/notes-format.test.mjs`，全量禁止 `## 验证` 收据（退日期豁免）。
  2. `_backlog/bugs/README.md`：将已结批次流水迁移至 `_backlog/_archive/fixed_bugs/` 下历史归档文件并在 `bugs/README.md` 保留指针，瘦身活索引。
  3. `tools/archive/`：保留有 `docs/testing.md` 引用的 `candidate-scan-eval.mjs`；核查其余 2 个已耗脚本引用并做清理/保留决策。
  4. `packages/company-pack/src/**` & `checks/lib/company-static-audit.mjs`：逐条审计 44 处无标记 `silentCatch`，补充结构化告警或明确 `// intentional-fallback:`，下调 `R4_RATCHET_CAPS.silentCatch`。
  5. `AGENTS.md` / `packages/company-pack/AGENTS.md`：压缩与 `docs/policy.md` 重叠的叙述并下调字节预算留余量；评估 `handbook.ts` 前缀目录行稳定性。
- **Batch 3（冷启动、上游对齐与门禁无盲区）**：
  1. `checks/run-gates.mjs`：缺失 `vendor/dsh` 解析依赖时直接输出 `pnpm -C vendor/dsh install --frozen-lockfile --ignore-scripts` 引导。
  2. `checks/gates/dist-freshness.mjs`：输出中明示 `sourceFingerprint` 与当前源码是否一致，避免暖 `_dist` 假绿。
  3. `tools/repo/sync-dsh.mjs`：升 pin 人审项补齐 `tsdown.client.ts`（`ModuleLoader` 外壳）与 `snapshots` schema 分叉比对提示。
- **Batch 4（真挂载闭环、发布物对齐与独立盲审）**：
  1. 全量跑通 `pnpm verify`、`pnpm lint`、`pnpm dup`、`pnpm typecheck`、`pnpm test`、`pnpm test:checks`。
  2. 实跑 `pnpm company --install-only`、`preset.entry.mjs`、`client-load.entry.mjs`、`ui-scene.entry.mjs --isolated --expected`。
  3. 执行 `pnpm release --bump patch` → `pnpm release --prepare` → `pnpm release --verify` → `--stamp` → `pnpm release --check --allow-pre-publish-index` 对齐 `0.11.13` 发布物。
  4. 形成防漂移劳动纪律 Note（`notes/implemented/process/<日期>-twelve-dim-drift-prevention.md`），经无历史上下文只读子代理盲审清零 blocker 后归档本卡。

## 验收标准

- `pnpm verify`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm test:checks` 全部 exit 0，且 `pnpm test` 0 failed / 0 timeout。
- `pnpm notes:audit` 输出 `## 验证 收据候选 0`、`零任何当前文档入链 0`、`死路径 0`、`取代缺回链 0`；`notes-format` 对全部 `implemented` Note 强制校验 `## 验证` 无收据。
- `node checks/audit/company-static-audit.mjs --strict` `violations=0`，`silentCatch` 基线压低至显式审计后水平（目标 `0` 未说明空 catch）。
- `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs && node checks/lanes/client-load.entry.mjs && node checks/lanes/ui-scene.entry.mjs --isolated --expected` 全部通过。
- `pnpm release --check --allow-pre-publish-index` 输出当前 `HEAD` 的 `READY` 行且退出码为 0。
- 独立只读 `research` 子代理对照 `git diff` 与 `policy §P5` 四输入盲审 PASS（0 blocker）。

## 落地证据

- Batch 1–3 全量验证已通过：`pnpm typecheck`（5 套 tsconfig 0 errors）、`pnpm lint`（`oxlint` 0 warnings/0 errors + `company-static-audit --strict` `scanned=184 violations=0 silentCatch=0`）、`pnpm dup`（0 clones）、`pnpm verify`（ALL PASS，73 门，含退切片后的 `notes-format`、严口 `doc-budget`、`dist-freshness` 与 `gate-wiring`）、`pnpm notes:audit --strict`（`## 验证 收据候选 0`、`死路径 0`、`取代缺回链 0`、`零任何当前文档入链 0`、`状态行不符 0`）、`pnpm test:checks`（`17 PASS / 0 FAIL`）、`pnpm test`（`307 passed / 3072 passed`、`32.64s`、`0` 超时失败）。
- 真构建与真挂载已通过：`node tools/dev/company.mjs --install-only --rebuild`、`node checks/lanes/preset.entry.mjs`（6 角色 + 5 非角色 preset + 67 client 模块闭包零缺失）、`node checks/lanes/client-load.entry.mjs` 与 `node checks/lanes/ui-scene.entry.mjs --isolated --expected`（2 页签金样一致 + `PASS client-error-chain`）。
- `vendor/dsh/` 工作树零改动（`git -C vendor/dsh status --porcelain` 为空）；独立只读子代理（`eabb4354-7e38-4c51-a91f-b59d4c37eeb8`）三轮盲审 **PASS（0 blocker）**。
- 紧随归档提交后在干净树完成 `pnpm release --bump patch` → `pnpm release --prepare` → `pnpm release --verify` → `pnpm release --stamp` → `pnpm release --check --allow-pre-publish-index`。
