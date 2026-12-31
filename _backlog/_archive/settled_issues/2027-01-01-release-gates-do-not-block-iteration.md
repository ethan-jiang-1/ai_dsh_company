---
status: 已结
opened: 2027-01-01
---

# 推敲：发布门禁不要堵住迭代——硬门禁对齐、便宜先行、同树同身份、绿线纪律

> 立卡：2027-01-01 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent (Standards+Spec)
>
> **结论/去向**：note — [2027-01-01-release-gates-aligned-and-tree-ready.md](../../../notes/implemented/process/2027-01-01-release-gates-aligned-and-tree-ready.md)

**问题与期望结果：** 0.15.0 的 release 花了约 45 分钟：`release --verify` 的硬门禁集合不含 pre-push / CI 的 typecheck、lint、dup、test:checks，READY 打出来之后 push 仍被拦；修完 READY 作废又要重跑 8–10 分钟的 verify；同树 squash/amend 也作废 READY；25 个未 push 的 commit 让门禁第一次在发布时跑。期望：发布是 checkpoint 不是补债，READY 覆盖 CI 的无条件硬门禁，不再出现 READY 后还被 lint/dup 拦；失败早发现、便宜先跑、同内容同身份。

**当前情况：** 已实测并修：`release --verify` 补齐 6 项硬门禁并按耗时升序；readiness 强制 12 项 checks；`--check` / `--stamp` / `--verify` 接受同树 commit；命令表用 `REQUIRED_RELEASE_*` 对账（缺命令即 fail）；dup 两处抽公共；`src-lib-mutation` 的 zod 解析、lease 测试子进程 cwd 落 home（ps 被沙箱挡时走 lsof 回退）；`docs/testing.md` §5 写入四条绿线纪律。

**未决问题：** 无。

**下一步：** 按验收标准复核、独立双轴盲审后归档本卡。

## 范围与排除项

- **范围**：[`tools/release/release.ts`](../../../tools/release/release.ts)、[`tools/lib/release/readiness.ts`](../../../tools/lib/release/readiness.ts)、[`tests/repo/release/docs-only.spec.ts`](../../../tests/repo/release/docs-only.spec.ts)、[`docs/testing.md`](../../../docs/testing.md)、[`docs/contracts/release.md`](../../../docs/contracts/release.md)、[`docs/guides/release-runbook.md`](../../../docs/guides/release-runbook.md)、两篇 Note、`packages/company-pack/src/client/**` 的 dup 去重、`tests/checks/**` 的 CI 红修复。 `tests/host/fs/safe-file.spec.ts`、`tests/host/delegation/compliance-guards.spec.ts`（Linux 覆盖补测）。
- **排除项**：不改 `vendor/dsh/`；不改 `coverage-baseline.json` 基线（补测后仍守旧基线）；不删门禁。

## 已知与未决

- 历史 ADR 与否决边界核对：`pnpm notes:for tools/release/release.ts`（见 `2026-12-24` CI 成本治理、`2026-12-15` window handoff 等）；`notes/rejected/` 全树无冲突否决项。

## 方案与取舍

- 选「硬门禁对齐 + 便宜先行 + 同树同身份」：`release --verify` 先跑 CI 的无条件硬门禁（`REQUIRED_RELEASE_CHECKS`）再跑 coverage 与 smoke，按耗时升序；READY 绑 tree；同树 commit 不作废。pre-push 的 `smoke:fast`、CI 按面的 `ui-scene` 仍各自兜底（不宣称 READY = 一切门都过）。放弃「多跑几遍」「砍门禁」「只加 pre-push 慢门禁」。

## What 契约

- **Current -> Desired**：READY 与 CI 的无条件硬门禁不一致（READY 后还被 lint / dup 拦）→ 硬门禁对齐、便宜先行，READY 覆盖这些门。
- **失败路径 User Stories**：缺任一硬门禁 → `readinessProblems` 报缺发布前检查；改内容提交 → READY 红；同树 commit → 仍 READY。
- **Schema / 硬不变量**：`REQUIRED_RELEASE_CHECKS`（verify / typecheck / lint / dup / test:checks / test）与 `REQUIRED_RELEASE_SMOKES`（6 条）是唯一清单；`release.ts` 命令表逐项对账，manifest checks 全 pass 才 READY。
- **预约定公开 Seam**：`tests/repo/release/docs-only.spec.ts`（抓 readiness 必选项、同树判据、命令表对账接线；漏真实 git tree 的集成与 CI 清单；<1s）；`pnpm release --verify`（抓命令表与顺序；~10 分钟）。
- **Out of Scope**：不做 `--verify` 断点续跑；不生成 CI 清单。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm exec vitest run tests/repo/release/docs-only.spec.ts` | readiness 要求 typecheck/lint/dup/test:checks，缺一即报缺发布前检查 | 去掉 `REQUIRED_RELEASE_CHECKS` 新项即红 |
| `pnpm release --verify` | 便宜硬门禁先跑，再 coverage:ratchet 与 6 条 smoke | 命令表缺任一 `REQUIRED_RELEASE_*` 项即 fail（对账守卫） |
| `pnpm release --check --allow-pre-publish-index` | 同树 commit 后仍 READY | 同树被 docs-only 判据拒绝即红 |
| `pnpm dup` | 0 clone | 重复未抽公共即红 |

## 事实与读者

- 事实（新增/修改）：release --verify 命令表与必选项、同树判据、绿线纪律文档。
- 唯一入口：`tools/release/release.ts` → `tools/lib/release/readiness.ts`。
- 读载体 / 写载体：`_dist/release-manifest.json`（checks）、`docs/testing.md` §5。
- 环境坏法：根（门禁清单不同源）/ 叶（`REQUIRED_RELEASE_CHECKS` 与 commands 漂移）/ 内容（文档宣称同一集合）/ 生命周期（同树 commit 作废 READY）/ 来源（pre-push 与 CI 清单各自手写）。

## 关闭条件

验收标准全绿 + 独立双轴盲审 BLOCKER=0 + CI 绿 → 归档。

## 落地证据

- 改了哪些系统面：`tools/release/release.ts`、`tools/lib/release/readiness.ts`、`tests/repo/release/docs-only.spec.ts`、`docs/testing.md`、`docs/contracts/release.md`、`docs/guides/release-runbook.md`、`docs/guides/repo-handoff.md`、`docs/guides/publish-handoff.md`、`notes/implemented/process/2027-01-01-release-gates-aligned-and-tree-ready.md`、`notes/implemented/process/2027-01-01-green-line-gate-discipline.md`、`packages/company-pack/src/client/**`（dup 去重）、`tests/checks/dev-instance-and-probe.test.ts`、`tests/checks/src-lib-mutation.test.ts`。 `tests/host/fs/safe-file.spec.ts`、`tests/host/delegation/compliance-guards.spec.ts`。
- 实跑命令与结果：`pnpm release --verify`（12 项 pass）、`pnpm release --check --allow-pre-publish-index`（READY 0.15.0）、`pnpm dup`（0 clone）、CI 全量绿（789c6781，run 53025459807）。
- 提交：74af504c（门禁对齐）· 4111c8bc（单一来源/措辞/测试）· a55292e6 / 789c6781（CI Linux 覆盖补测）。
