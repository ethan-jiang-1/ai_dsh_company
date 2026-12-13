---
status: 已结
opened: 2026-12-13
---

# 推敲：浅克隆下两道门禁静默丢掉判定面却仍打印 PASS——同一棵树在两条 CI 通道上的覆盖面不等价

> 立卡：2026-12-13 ｜ 结案：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 `72542051-bb57-44e5-824f-755e677dd261`）— blocker=0
>
> **结论/去向**：note — [repo-closed 门禁与 CI 治理 Note](../../../notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md)

**问题与期望结果：** 借鉴兄弟仓 `ai_dsh_bsimulation` 的 `ci-shared-preamble`（缓存 key 漏输入 / 同一提交在不同 job 判定面不同）与 `closing-cost-root-cause` 根因 4（`fetch-depth: 0` 是为迁就一个 gate）核查本仓后，实锤一处**假绿**：两道结构门禁在浅克隆上各自静默放弃一个判定面，输出仍是 `PASS`。期望结果：门禁在环境降级时要么保住判定面，要么 fail-closed；同一棵树在不同 CI 通道上的覆盖面差异必须显性。

**当前情况（全部实跑）：**

### 1. 两条 CI 通道的克隆深度不同

| 工作流 | job | checkout | 后果 |
|---|---|---|---|
| `ci.yml` | `verify-and-typecheck` | `fetch-depth: 0`（全历史） | 两道门的 git 面全开 |
| `fresh-clone.yml` | `install-verify`（ubuntu + macos）、`setup-macos` | 默认（浅克隆） | 两道门的 git 面被静默放弃 |

### 2. 实测：浅克隆上两门各丢一个面，仍 PASS

`fresh-clone` run 47825413785（2026-12-07）日志原文：

- `PASS retired-path ×294 文件 + 608 脚本注释面（手工前缀 17 条；浅克隆：git 自动退役面跳过（只查手工表）；活跃面零残留）`
- `PASS fix-evidence ×413 张新已修卡（改动面真实 + 红/绿齐 + 证据提交改到改动面；浅克隆/无 git：413 张跳过提交解析）`

同一棵树在 `ci.yml`（run 48998843728）上：`retired-path` 跑满自动推导面（2375 条旧路径 / 77 个退役目录），`fix-evidence ×506` 全部解析提交。本机用 `git clone --depth 1` 复现：`retired-path` 打印 `PASS` 并自述「浅克隆：git 自动退役面跳过（只查手工表）」。

### 3. 代码坐标

- [`checks/gates/retired-path.ts`](../../../checks/gates/retired-path.ts) 的 `autoRetired`：浅克隆时直接返回空 map + `shallow: true`；`run` 里只有在 `!auto.shallow && auto.map.size === 0` 时才报「判据没有对象」——**浅克隆分支不触发任何报告**，于是「自动退役面」这条判据在浅克隆上等于不存在，规则 A（手工表）与规则 C（配置面）照常 PASS。
- [`checks/gates/fix-evidence.ts`](../../../checks/gates/fix-evidence.ts)：浅克隆时跳过提交解析，并在 PASS 行点名跳过数——**这一门做了显性化**（413 张点名），`retired-path` 没有。两门对同一种环境降级的处理不一致。

### 4. 为什么这不只是「覆盖面差异」

`retired-path` 的自动推导面正是本轮另一张卡（门禁判定依赖本机 gitignored 残留）里第三条机制的载体。浅克隆把这一面整体关掉，等于**在最需要它的地方（干净 clone 的每周验收）恰好不检查**。同一棵树的「结构自洽」结论在两条通道上不可比。

**未决问题（需人裁决）：**

1. 修法方向：**(a)** 浅克隆时 `retired-path` 改 fail-closed（与它自己「判据没有对象，不许当成通过」的既有口径一致）；**(b)** `fresh-clone` 的三个 job 改 `fetch-depth: 0`，用成本换覆盖面等价；**(c)** 保留降级但把跳过面写进 `WARN` 通道并进汇总行（当前 `warn` 通道已存在，见 `checks/run-gates.ts` 的 `formatVerifySummary`）。三者对「环境降级是否允许静默」的态度不同。
2. `fetch-depth: 0` 的成本要不要一并治理：`ci.yml` 的 checkout 实测 38.3s（见另一张前导成本卡），而 `fresh-clone` 三个 job 各自 checkout + install。
3. `fix-evidence` 的「点名跳过数」是否足够：它点名了 413 张，但 PASS 语义仍是「已修卡证据齐」；是否该在浅克隆下改判 SKIP。

**已定性（见 Note）：** 2026-12-13 用户拍板采用「门禁走 `warn()` 显性告警（不扩 `EXPECTED_SKIPS`）+ `fresh-clone.yml` 主仓补 `fetch-depth: 0`」，经 [Note](../../../notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md) 切片 S2 实施闭环。

## 验收标准

- 在 `git clone --depth 1` 浅克隆上 `pnpm verify` 汇总行显式打印 `retired-path-shallow` 与 `fix-evidence-shallow` WARN；无 `warn` 通道时 fail-closed。
- `.github/workflows/fresh-clone.yml` 的 `install-verify` 与 `setup-macos` 均具备 `fetch-depth: 0` 且实跑 zero shallow WARN；`pnpm test:checks` 与 `pnpm test` 全绿。

## 范围与排除项

- 纳入：`retired-path` 与 `fix-evidence` 在浅克隆 / 无 git 环境下的判定面与报告语义；`ci.yml` 与 `fresh-clone.yml` 的克隆深度差异。
- 排除：门禁判定依赖本机 gitignored 残留（另立卡）；CI 前导成本与路径过滤（另立卡）。
- 排除：本卡不改动 `vendor/dsh/` 一字节。

## 已知与未决

- 历史 ADR 与否决边界核对：本轮**未逐条核对** `pnpm notes:for checks/gates/retired-path.ts` 与 `notes/rejected/`——本卡只做事实立项，不写修法；进入 `待落地` 前必须补齐。
- 已实测的边界：浅克隆下 `retired-path` 的规则 A（手工退役表）与规则 C（配置/入口面）**仍然生效**，丢的只有规则 B（git 自动推导面）；因此「浅克隆 = 全部不检」是错的说法，本卡只主张规则 B 被静默放弃。

## 方案与取舍

本卡**不开 change**：修法三选一（fail-closed / 加深度 / 降为 WARN）取决于「环境降级是否允许静默」这条口径，属人的选择。

## 事实与读者

- 事实（新增/修改）：无。本卡只记录实测事实与代码坐标。
- 唯一入口：本卡。
- 读载体 / 写载体：读 = 两份 CI run 日志、本机浅克隆复现、门禁源码；写 = 无。
- 环境坏法：来源（克隆深度）与生命周期（每周验收通道）两条相关。

## 关闭条件

未决问题 1–3 得到用户答复，结论与理由写进卡顶块。

## 落地证据

- S2 提交 `46f4475d`：为 `retired-path` 与 `fix-evidence` 接入 `retired-path-shallow`/`fix-evidence-shallow` 显性 `warn()` 及无 `warn` fail-closed，补齐单测（`tests/checks/fix-evidence.test.ts`、`gates-negative.test.ts`、`gate-mutation.test.ts`）并在 `fresh-clone.yml` 的 `install-verify` 与 `setup-macos` 补全 `fetch-depth: 0`。
- 本地真实 `git clone --depth 1` 验证触发两条 WARN；远端 `fresh-clone.yml` Run `49074160545` 中 `install-verify` 已 `success`（`setup-macos`/`install-channel` 并发执行中）；独立只读盲审 `72542051-bb57-44e5-824f-755e677dd261` VERDICT: APPROVE（blocker=0）。

## 抽象度

- 换公司要改吗？→ 不会：与环境无关。
- 换产品类型要改吗？→ 不会：同上。
- 换做法要改吗？→ 会：若选 fail-closed，`retired-path` 的 `autoRetired` 返回值形状要改，调用方与既有负例留证要同步。
- 只有机制本身变才改吗？→ 是。
- 第二消费者：`checks/run-gates.ts` 已有 `skip` / `warn` 两条通道与 `EXPECTED_SKIPS` 登记制，任何降级语义都应落在那两条通道之一，而不是各门自造。
- 搬家成本：低——通道已存在。
