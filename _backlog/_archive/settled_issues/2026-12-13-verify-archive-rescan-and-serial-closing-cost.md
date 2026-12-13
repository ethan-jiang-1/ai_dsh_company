---
status: 已结
opened: 2026-12-13
---

# 治理：本地收尾链路提速与冻结区重扫治理（verify 16.5s / typecheck 18–81s / 72 门全串行与重复扫描）

> 立卡：2026-12-13 ｜ 结案：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 c43579af-44bb-4781-b048-bb253f47cd0a）— blocker=0
>
> **结论/去向**：note — [关闭成本、CI 缓存与并行 Flake 治理 Note](../../../notes/implemented/process/2026-12-13-closing-cost-ci-cache-and-flake-governance.md)

**问题与期望结果：** 借鉴兄弟仓（`ai_dsh_bsimulation`）收尾成本根治调研，对本仓当前本地收尾链路逐项计时实测，发现随着归档池（`_backlog/_archive` 1,231 文件 / 13M、`notes/archived` 261 文件 / 2.2M）与历史提交（2,188 次）积累，每次收尾都会全量重复扫描冻结历史、重复执行 O(N²) 查找与 `git` 子进程，且 `checks/run-gates.ts`、`pnpm typecheck`、`pnpm lint` 全部严格串行。期望结果：先消除确定性的重复扫描、O(N²) 退化与不依赖结果的串行等待（Phase 1），再评估是否对冻结归档区引入内容寻址缓存与异步门禁池（Phase 2），使收尾验证时间与仓库历史规模脱钩且输出等价不降格。

**当前情况：** 2026-12-13 本机（macOS，当前环境实跑计时）实测数据如下：

1. **仓内冻结区规模**：
   - `_backlog/_archive` 共 1,231 个 tracked 文件（13M），其中 `.md` 共 1,108 份（`settled_issues` 196、`fixed_bugs` 669、`research` 237、`suspended_issues` 1、`suspended_bugs` 2、`legacy` 3），而活跃 `_backlog/`（`issues`/`bugs`/`research`/`methods`）仅 15 份 `.md`。
   - `notes/archived` 共 261 个文件（2.2M）。

2. **`pnpm verify`（72 门，单次实测 run 耗时 16,553.7 ms + 模块导入 660.6 ms ≈ 17.2s；CI `49074692187` 约 15s）**：
   - `checks/run-gates.ts`（L145–151）为严格 `for ... await gate.run(ctx)` 串行循环，Top 10 门禁占 13,857.5 ms（83.7%），Top 20 占 15,929.2 ms（96.2%）：
     - **`bare-path`（3,459.8 ms）**：扫描 332 份活跃文档与 1,109 份冻结观察档（`collectWarnFiles` 扫描 `_backlog/_archive/` 等，抽取 11,336 个 token），每次向 stdout 倾倒 **2,319 行（312,982 字节）** 不可修改的「观察项（只提醒不判红；改它就是篡改记录）」。实测静默 `console.log` 仅需 **889.7 ms**（热态 619.8 ms），说明 **~2.5s 纯粹耗在向终端/CI 日志打印三百多 KB 永远无法改动的历史观察行**。
     - **`backlog-liveness`（run-gates 内 3,027.0 ms；冷跑 4,408.3 ms → 热 AST 缓存 123.9 ms）**：每次遍历并解析 `_backlog/_archive` 全部 1,108 份冻结文件，耗时随归档卡片增加单调上升。
     - **`md-links`（run-gates 内 1,515.8 ms；冷跑 3,834.6 ms → 热 435.8 ms）**：`checks/gates/md-links.ts`（L34, L46）连续调用 `validateMarkdownLinks` **两遍**——第一遍扫全仓 290 份源文档，第二遍传 `companyDocs` 重新扫同一批 290 份源文档 + 17 份公司盘文档（共 307 份）后再把前 290 份结果 `.filter` 丢弃！
     - **`fix-evidence`（1,393.4 ms，单独跑 1,252.7 ms）**：每次跑完整 `git log --format=... --name-only HEAD`（全量 2,188 次提交、1.41 MB stdout、单次调用 776.3 ms）并重验 506 张新已修卡，耗时随提交数单调上涨。
     - **`company-root-carriers`（917.0 ms）** & **`link-debt`（915.0 ms）** & **`security-scan`（741.6 ms）** & **`tracked-portability`（669.8 ms）**。
     - **`guard-red-record`（644.0 ms，单独跑 320.6 ms）**：`checks/gates/guard-red-record.ts`（L32–33, L47）在 718 条守卫声明的循环内重复执行 `readdirSync('_backlog/_archive/fixed_bugs')` **718 次**（每次遍历 669 个文件）。
     - **`surface-coverage`（574.1 ms，单独跑 306.1 ms）**：`tools/lib/core/asset-lanes.ts`（L446）`matchesAny` 对 3,022 条 tracked 路径每次重新编译 `globToRegExp`（约 24 万次正则构造）。
     - **跨门共享缺失**：`checks/gates/*.ts` 内共 13 处独立 `spawnSync`/`execFileSync('git', ...)` 调用（如 `git ls-files`、worktree 文件枚举、`vendorTrackedPaths` 250 ms 枚举 24,002 条），无同轮共享快照；`security-scan`（741.6 ms，内部 6 并发 46 次子进程）是异步的却因单循环串行无法与其它门重叠。

3. **下游串行检查面（`package.json` L31–32）**：
   - `pnpm typecheck`：6 条 `tsc` 命令用 `&&` 串行执行——实测**冷跑总耗时 81.25s**（`tsc -b packages/company-pack` 1.85s + `tsconfig.test-client.json` 15.12s + `tsconfig.test-company.json` 16.89s + `tsconfig.test-harness.json` 13.56s + `tsconfig.test-vendor-bridge.json` 22.07s + `tsconfig.scripts.json` 11.76s），**热增量总耗时 18.21s**（0.13 + 7.46 + 2.43 + 2.27 + 2.81 + 3.11）。后 5 个 `--noEmit` 工程只依赖 `packages/company-pack` 的类型产物，彼此完全独立，并发执行理论上界可压至最慢单工程（热态 ~7.5s / 冷态 ~22s）。
   - `pnpm lint`：`oxlint`（13.95s）与 `company-static-audit`（7.15s）串行合计 **21.10s**；两者无写入依赖。
   - 其它基线实测：`pnpm dup` 0.41s、`pnpm smoke:fast` 3.12s、`pnpm test:checks` 30.07s（`vitest.checks.config.ts`）。

4. **关联历史卡**：挂起卡 [BUG-212](../suspended_bugs/BUG-212-pre-push-and-release-tail-budget-overrun.md) 曾以成本-only 理由挂起收尾链预算问题；当前仓规模（72 门 + 355 spec + 1,231 归档文件）已让冻结区扫描、stdout 倾倒与串行 `tsc`/`lint` 成为固定尾税。

**未决问题：**
1. **分阶段边界**：是否先立 Phase 1（**零缓存、零语义妥协**的纯算法/并发提速：`md-links` 合并单遍、预编译 `globToRegExp`、`guard-red-record` 一次 `readdirSync`、单轮共享 `git ls-files` / `vendorTrackedPaths` 快照、`typecheck` 后 5 路并发、`lint` 2 路并发），验证收益后再评估 Phase 2？
2. **`bare-path` 观察项降噪形式**：默认仅打印观察档命中条数摘要（加 `--verbose` 或 `probes/` 才展开 2,319 行清单），还是保留扫描但缩减 stdout？是否干脆跳过不判红的 `warnBare` 重扫（需先核对是否还有消费者依赖观察计数）？
3. **冻结区内容寻址缓存（Phase 2）**：是否允许对 `_backlog/_archive`（`backlog-liveness`、`fix-evidence` 的历史已修卡部分）在 `runtime/cache/` 下按 `git` tree-hash 缓存校验中间结果（严格附带冻结区修改必失活负测试，与跳过检查区分），并评估 `run-gates.ts` 是否有必要引入有界异步并发（保持门禁输出顺序与 `tests/checks/verify-cli.test.ts` 合同完全等价）？

**下一步：** 提交 Slice 2 并在远端 `ci.yml` 实证 `vendor-full-v2-*` cache 命中后进入 Slice 3。

## 验收标准

- `pnpm verify --no-cache` 与热缓存 `pnpm verify` 逐门 PASS/WARN/FAIL 输出完全等价（139 条输出行一致），且不引入任何判据放宽或静默跳过；
- `runtime/cache/verify/` 的 `archive-cache` 在 `--no-cache`、浅克隆、非 git 目录、监视区脏树/未跟踪文件（`-uall`）、`package.json` scripts 哈希变化或 `HEAD` 非祖先时一律 fail-closed 失活捕红；
- `pnpm typecheck`（`-b` 后 5 路 `-p` 并发）与 `pnpm lint`（`--with-static-audit` 并发）与串行基线结果等价，且 `tests/repo/docs/typecheck-coverage-claim.spec.ts` / `tests/repo/structure/layering.spec.ts` / `tests/repo/structure/face-boundaries.spec.ts` 全绿；
- 本机端到端耗时对比实测明显下降（`pnpm exec vitest run --config vitest.checks.config.ts`、`pnpm verify --no-cache`、`pnpm verify`、`pnpm typecheck`、`pnpm lint` 全绿）。

## 落地证据

- Slice 2 已落地：[gate-run-cache.ts](../../../checks/lib/gate-run-cache.ts)、[archive-cache.ts](../../../checks/gates/lib/archive-cache.ts)、[worktree-files.ts](../../../checks/gates/lib/worktree-files.ts)、[repo-closed.ts](../../../checks/gates/lib/repo-closed.ts)、[markdown-links.ts](../../../tools/lib/core/markdown-links.ts)、[md-links.ts](../../../checks/gates/md-links.ts)、[bare-path.ts](../../../checks/gates/bare-path.ts)、[guard-red-record.ts](../../../checks/gates/guard-red-record.ts)、[asset-lanes.ts](../../../tools/lib/core/asset-lanes.ts)、[fix-evidence.ts](../../../checks/gates/fix-evidence.ts)、[backlog-liveness.ts](../../../checks/lib/backlog-liveness.ts)、[backlog-liveness gate](../../../checks/gates/backlog-liveness.ts)、[run-gates.ts](../../../checks/run-gates.ts)、[typecheck.ts](../../../tools/dev/typecheck.ts)、[oxlint-check.ts](../../../checks/audit/oxlint-check.ts)、[package.json](../../../package.json)、[commands.md](../../../docs/reference/commands.md)；
- 测试资产：[gate-run-cache.spec.ts](../../../tests/tools/gate-run-cache.spec.ts)、[verify-cli.test.ts](../../../tests/checks/verify-cli.test.ts)（`--no-cache`/`--verbose` 等价性）、[fix-evidence.test.ts](../../../tests/checks/fix-evidence.test.ts) 与 [gates-negative.test.ts](../../../tests/checks/gates-negative.test.ts)（archive-cache 命中/脏树/未跟踪/改脚本/改 note/浅克隆失活负控）、[cli-entry-smoke.test.ts](../../../tests/checks/cli-entry-smoke.test.ts)（`typecheck.ts` fail-closed）；
- 本机实测前后对照：`pnpm verify` 17.2s（16.55s run + 0.66s import）→ `verify --no-cache` **6,738 ms** → `verify`（warm archive-cache hit）**4,120 ms**（`Equivalence cold==warm2: true`，139 行一致）；`pnpm typecheck` 热态 18.21s → **3,154 ms**；`pnpm lint` 21.10s → **5,302 ms**；`pnpm exec vitest run --config vitest.checks.config.ts`（22/22, 214/214）与 `checks/lib` scoped coverage 98.18%/94.81% 全绿；
- 提交与远端实证（`2bb179c5`）：`.githooks/pre-push` 全量 358/358 单测与增量覆盖全绿，远端 `ci.yml` Run `49081018356` 全绿通过。

## 范围与排除项

- **纳入**：`checks/run-gates.ts`、`checks/gates/{bare-path,backlog-liveness,md-links,fix-evidence,guard-red-record,surface-coverage,retired-path,link-debt}.ts`、`checks/gates/lib/`、`tools/lib/core/{markdown-links,asset-lanes}.ts`、`package.json` 中 `typecheck` / `lint` 执行编排（或 `tools/` 下的薄并发执行器）。
- **排除**：**绝不放宽任何门禁判定标准**；不修改 `notes/archived/` 与 `_backlog/_archive/` 正文；不突破 `MAX_GATES = 72` 与 `EXPECTED_SKIPS` 封顶；不动 `vendor/dsh/`。

## 已知与未决

- 历史 ADR 与否决边界核对（已核实 `pnpm notes:for` 与 `notes/rejected/`）：
  - [BUG-406 Note](../../../notes/implemented/process/2026-11-27-prepush-fast-path-and-test-budget.md) 与 [BUG-407 Note](../../../notes/implemented/process/2026-11-27-prepush-decouple-live-lanes-and-single-vitest.md)（已把 `coverage:ratchet` 与真浏览器车道移出 `pre-push`，并指出 `pre-push-surfaces.ts` Wave 1 并发曾引起 CPU 争抢，故仅建议针对独立的 `tsc` 与 `oxlint`+`static-audit` 做有界并发实测对比，不盲目打满全核）；
  - [单门重跑 Note](../../../notes/implemented/process/2026-12-08-single-gate-verify-rerun.md) 与 [WARN 通道 Note](../../../notes/implemented/process/2026-12-09-verify-warn-channel.md)（锁定 `--only`/`--fail-fast`/`--list` 行为与汇总行输出顺序）；
  - [防漂移 Note](../../../notes/implemented/process/2026-12-03-twelve-dim-drift-prevention.md)（锁定 `verifyPreflightProblems`）；
  - `notes/rejected/`（5 篇全扫）：无冲突；严禁以缓存或跳扫名义削弱机械门判据。
- 实测中 `pnpm typecheck` 并发在 CPU/内存（6 进程同启峰值内存）下是否优于串行，在 `待落地` 阶段必须用冷/热实测跑数验证，不可仅凭单核加总估算定案。

## 方案与取舍

- **先消除浪费，再决定是否上磁盘缓存**：`md-links` 双扫、`guard-red-record` 718 次 `readdirSync`、`surface-coverage` 24 万次重复编译正则、`bare-path` 打印 313 KB 不可改历史观察行、`git` 重复子进程与 `tsc` 5 路串行，**全部不需要引入任何磁盘缓存和失效复杂度**就能先砍掉大部分固定开销；若优化后 `verify` 已降至 ~3–5s，则无需为冻结区增加额外的 `runtime/cache/` 状态维护。
- **结果与顺序完全等价**：任何门禁内去重或并发改造必须通过 `tests/checks/verify-cli.test.ts`、`tests/checks/gates-negative.test.ts`、`tests/checks/gate-mutation.test.ts` 全量核对，确保 PASS/FAIL/WARN/SKIP 行与顺序零偏差。

## 事实与读者

- 事实（本轮实测）：72 门逐项耗时（`16,553.7 ms`）、`bare-path` 静默输出对照（`3,459.8 ms → 889.7 ms`）、`md-links` 双扫文件数（`290 + 307`）、`fix-evidence` `git log` 输出大小（`1.41 MB` / `776.3 ms`）、`typecheck` 6 工程冷热分项耗时（`81.25s` 冷 / `18.21s` 热）、`lint` 耗时（`21.10s`）。
- 唯一入口：本卡（本地收尾链性能与冻结区重扫）。
- 读载体 / 写载体：读 = `checks/run-gates.ts`、`checks/gates/*.ts`、`package.json`；写 = 本轮无代码写入。
- 环境坏法：算法退化与全量冻结区重扫叠加串行执行，导致每次本地收口与 CI 随仓龄线性变慢，诱发 `--no-verify` 逃生倾向。

## 关闭条件

- 确定 Phase 1 优化清单、`bare-path` 观察行默认静默策略及 Phase 2 冻结区缓存是否纳入；
- 决定做 → 写明可执行 `## 验收标准` 与 `去向` 并翻 `待落地`；决定延后/消化 → 写明理由与重启触发条件并归档。

## 抽象度

- 换公司要改吗？→ 不会：纯仓库门禁与构建脚本编排层。
- 换产品类型要改吗？→ 不会：同上。
- 换做法要改吗？→ 会：若更换 `typecheck` 工程拓扑或门禁发现机制，并发/快照装配须随改。
- 只有机制本身变才改吗？→ 是。
- 第二消费者：`checks/pre-push-surfaces.ts` 与 `.github/workflows/ci.yml` 直接调用 `pnpm verify`、`pnpm typecheck` 与 `pnpm lint`，收益同时覆盖本地推送与 CI。
- 搬家成本：中——涉及多个门禁共享快照契约时，需严格遵守 `checks/gates/lib/` 与 `tools/lib/` 分层边界。
