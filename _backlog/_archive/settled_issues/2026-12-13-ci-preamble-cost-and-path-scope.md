---
status: 已结
opened: 2026-12-13
---

# 推敲：CI 前导占单 job 93%、verify 只占 10.6s；六个 job 各自重装重构建，无路径过滤

> 立卡：2026-12-13 ｜ 结案：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 `72542051-bb57-44e5-824f-755e677dd261`）— blocker=0
>
> **结论/去向**：note — [repo-closed 门禁与 CI 治理 Note](../../../notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md)

**问题与期望结果：** 借鉴兄弟仓 `ai_dsh_bsimulation` 的 `ci-shared-preamble`（三个 job 各自重装重构建、无 concurrency 无路径过滤）核查本仓后，实测本仓存在同类前导浪费，但**形态不同**（本仓已有 `concurrency`，且重复触发不是问题）。期望结果：单次 run 的前导成本可被缓存或复用；只碰流程目录的提交不必付全链。

**当前情况（全部实跑）：**

### 1. 单 job 内前导 vs 判定（run 48998843728，ubuntu job，按日志 group 时间戳算）

| 步骤 | 秒 |
|---|---|
| `actions/checkout@v4`（`fetch-depth: 0` + `submodules: recursive`） | 38.3 |
| `corepack enable pnpm` | 2.1 |
| `actions/setup-node@v4`（`cache: pnpm`） | 4.6 |
| `pnpm install --frozen-lockfile` | 16.0 |
| `pnpm -C vendor/dsh install --frozen-lockfile --ignore-scripts` | 8.0 |
| `pnpm exec tsx tools/dev/setup.ts --types --skip-install` | **151.5** |
| `tsc -b packages/company-pack` | 7.6 |
| `tsdown` | 0.3 |
| **`pnpm verify`（72 门）** | **10.6** |

前导合计 **228.4s**，判定 **10.6s**——**前导占 95.6%**。本机同一条 `pnpm verify` 实测 6.2–9.1s，与 CI 的 10.6s 一致。

### 2. 跨 job 重复

- `ci.yml`：2 个 job（ubuntu 判定 + macos 回归/真挂载），macos job 另跑 `pnpm bundle:init` + `pnpm run setup`（全量 vendor 构建，`timeout-minutes: 55`）。
- `fresh-clone.yml`：4 个 job（`install-verify` × 2 平台 + `setup-macos` + `install-channel`），各自 checkout + install，其中 `setup-macos` 再跑一次全量 `pnpm run setup`。
- 合计 **6 个 job**，每个都从网络重拉依赖图；vendor 类型构建在 `ci.yml` 与 `fresh-clone.yml` 各付一次（全量构建在 macos 侧再付一次）。

### 3. 无路径过滤

`ci.yml` 触发条件是裸 `push` / `pull_request`（无 `paths`）。实测最近 300 次提交：**212 次（70.7%）触及** `docs/` / `notes/` / `_backlog/`，其中 **41 次（13.7%）只碰这三个目录**——后者仍跑全链（72 门 verify + `test:checks` + `typecheck` + `lint` + `dup`）。门禁内部已有 `--only` 窄入口（`checks/run-gates.ts` 的 `parseVerifyArgs`），但 CI 从不使用。

⚠ 口径更正（防误读）：70.7% 是「**触及**流程目录」，不是「只碰流程目录」；可安全跳过的上界是 13.7% 那部分，且还需逐门定性（见未决问题 2）。

### 4. 已核实**不成立**的相邻项（避免后来者重复劳动）

- **重复触发不是问题**：核了 6 组「同 sha 两次 run」（如 48927726205 / 48927726199、48548363833 / 48548363628），全部是**同一提交同时推到 `master` 与一条分支**；`concurrency` 按 `workflow-ref` 分组，两条 ref 都该跑。兄弟仓那条「同一 push 触发两个 run」在本仓不适用。
- **pnpm store 已有缓存**：`actions/setup-node@v4` 带 `cache: pnpm`，不是兄弟仓那种「从不缓存」。
- **pre-push 档位已基本治理**：本仓 pre-push 是「verify 无条件 + 其余按面精准触发」（BUG-406/407），coverage / mutants 早已移出 push 热路径，docs-only 只跑 verify。兄弟仓「记录基线/改 CI 触发全矩阵」的病在本仓不存在。

### 5. 唯一残留的 pre-push 窄缺口

`tools/lib/core/asset-lanes.ts` 的 `SURFACE_RULES` 把 `.github/**`、`.githooks/**`、`vendor/**`、根配置映射到 `coveredBy: ['verify', 'typecheck', 'test:spec']`——**改一行 CI 也要付 typecheck + vitest**。这正是兄弟仓卡里点名的「给修 CI 定价」，但在本仓只此一处，且与本卡第 3 节同源。

**未决问题（需人裁决）：**

1. 前导治理方向：**(a)** 缓存 vendor 类型构建产物（key 需含 `vendor/dsh` 的锁文件与 pin，兄弟仓的教训是 key 漏输入会恢复出缺件的树）；**(b)** 抽 setup job + artifact（兄弟仓实测不可行：符号链接农场跨 job 传递脆弱）；**(c)** 只做 `paths` 过滤，不动前导。选哪条取决于「省时间 vs 漏检」的取舍——兄弟仓明确选择不做 `paths` 过滤以免把省时间换成漏检。
2. `paths` 过滤能不能安全做：72 门里哪些门禁的判定对象在 `docs/` / `notes/` / `_backlog/` 之外还会被这些提交间接影响（例如 `dist-freshness` 的源码指纹、`doc-budget` 的字节预算）——需要逐门定性，本卡不做。
3. `.github/**` 在 pre-push 的档位是否下调（与 `tools/lib/core/asset-lanes.ts` 的 `UNCONDITIONAL_STEPS` / `SCOPED_STEPS` 词表绑定，改动要同步 `.githooks/pre-push` 与 `asset-lanes.spec`）。

**已定性（见 Note）：** 2026-12-13 用户拍板采用「vendor 产物缓存 + `--check-types`/`--check` 防毒预检 + `fresh-clone` 保留冷构建 + `ci.yml` 零盲区 `docs_only` 跳过 macOS 重构建 + pre-push 收窄 `.github/**`」，经 [Note](../../../notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md) 切片 S4 实施闭环。

## 验收标准

- `pnpm exec tsx tools/dev/setup.ts --check-types` 校验类型哨兵并在缺件时 fail-closed；`ci.yml` 实跑冷/热缓存两次对比通过。
- `pnpm test tests/tools/lane-match.spec.ts tests/repo/budget/asset-lanes.spec.ts` 证明 `.github/**` 精准只触发 4 条工作流 spec 且不含 `typecheck`。

## 范围与排除项

- 纳入：`ci.yml` 与 `fresh-clone.yml` 的前导步骤与触发条件；pre-push 对 `.github/**` 的档位。
- 排除：门禁判定依赖本机 gitignored 残留（另立卡）；浅克隆下门禁静默降级（另立卡）。
- 排除：本卡不改动 `vendor/dsh/` 一字节；不改任何工作流（只做事实立项）。

## 已知与未决

- 历史 ADR 与否决边界核对：本轮**未逐条核对** `pnpm notes:for .github/workflows/ci.yml` 与 `notes/rejected/`——本卡只做事实立项，不写修法；进入 `待落地` 前必须补齐。
- 本卡的收益数字是**单 run 实测**（228.4s 前导），不是多次中位数；兄弟仓那张卡也吃过「首次缓存 miss，降幅并非全部来自缓存」的教训，任何落地验收都必须给出第二次 run 的实测。

## 方案与取舍

本卡**不开 change**：前导治理三条方向（缓存 / 抽 job / 只做 paths）与「省时间 vs 漏检」的口径属人的选择，且 `paths` 过滤需要逐门定性才能安全。

## 事实与读者

- 事实（新增/修改）：无。本卡只记录实测事实与代码坐标。
- 唯一入口：本卡。
- 读载体 / 写载体：读 = CI run 日志的 group 时间戳、`git log` 统计、`tools/lib/core/asset-lanes.ts`；写 = 无。
- 环境坏法：来源（网络依赖图与 vendor 构建产物）与生命周期（push / 每周验收两条通道）相关。

## 关闭条件

未决问题 1–3 得到用户答复，结论与理由写进卡顶块。

## 落地证据

- S3/S4 提交 `68515abb`/`ecdc96bc`/`8bd01905`/`df238fd1`/`fa3f3a52`：上线 `tools/dev/setup.ts --check-types`、脱敏 `cli-entry-smoke.test.ts`、`tests/support/single-react.ts`（`module.registerHooks` 单 React 锚）、`ci.yml` `vendor-full` 缓存 + `docs_only` 快速通道及 `asset-lanes.ts` 收窄 `.github/**`。
- 远端 `ci.yml` Run `49073010480`（冷构建 4m54s、全校验含 `coverage:ratchet` 5m00s、`actions/cache` 写出 1m01s）已 `conclusion: success`；S5 推送后紧接着验证 `docs_only` 快速通道实耗；独立只读盲审 `72542051-bb57-44e5-824f-755e677dd261` VERDICT: APPROVE（blocker=0）。

## 抽象度

- 换公司要改吗？→ 不会：CI 前导与公司内容无关。
- 换产品类型要改吗？→ 不会：同上。
- 换做法要改吗？→ 会：若引入 vendor 产物缓存，缓存 key 的输入清单要随 `vendor/dsh` 的锁文件与 pin 变化，改动住工作流。
- 只有机制本身变才改吗？→ 是。
- 第二消费者：`fresh-clone.yml` 的四个 job 与 `drift-eval.yml` 共用同一套 install 前导，任何前导治理都应一次覆盖三份工作流。
- 搬家成本：中——缓存 key 的输入清单要一次定全，漏一项就会恢复出缺件的树。
