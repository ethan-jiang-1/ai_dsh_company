---
status: 已修
severity: P2
opened: 2026-12-22
---

# BUG-977：hub-duty handleConsult 抛错/回传失败后悬空 10m 循环重跑；DutyGenerationBook 仅 +1

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修（f63c6380）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagents bc2f5a8d (B6) & d679ca98 (B7) — 盲审抓出 pendingOwnerAnswers 1MB 反压、run.finally 提前删键、pollSignal 死重试与 parentId trim 残留，全部修复复核；140/140 + typecheck 绿
>
> **留痕**：commit f63c6380

## 症状
1) `DutyGenerationBook.plan()` 在 `g1` 与 `g2` 均已归档时仅递增 `+1` 返回已归档的 `g2`；2) `hub-duty` 的 `consult()` 抛错或 `postResult` 4 次重试失败后不回传 `{ ok: false }`，租约 10m 过期后静默重跑整轮。

## 运行面
host（``（L）；`duty-sessions.ts:59-67`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch2.ts
# 输出：D8 DutyGenerationBook plan into archived: { archived: ['duty-...-g1', 'duty-...-g2'], second: { kind: 'archived-rotated', id: 'duty-...-g2', generation: 2 } }
```

## 根因与证据
`plan()` 未计算 `max(archivedGeneration) + 1`；`handleConsult` 异常分支漏发失败终态回执。

## 失败类与同类排查
边界不变量 / 非幂等重复执行。

## 修复方案与范围
`plan()` 跳过全部已归档代次；`handleConsult` 捕获非取消异常后补发 `{ ok: false, diagnostic }`。

## 已修判定
`g1/g2` 均归档时直接返回 `g3`；`consult` 抛错即时收敛为 `failed`。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/duty-sessions.ts`、`packages/company-pack/src/host/company-node/hub-duty.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/duty-sessions.spec.ts tests/host/company-node/hub-duty.spec.ts` BUG-977 仅 +1 落入已归档代次且 consult 抛错悬空 10m
- 绿：plan 跳越全部归档代次且 handleConsult 异常即时回传 failed 后 `pnpm exec vitest run tests/host/company-node/duty-sessions.spec.ts tests/host/company-node/hub-duty.spec.ts` 绿
- 提交：commit f63c6380
