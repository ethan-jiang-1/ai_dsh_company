---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1185：delegation terminal=`unavailable` 的席位被显示为 done /「已交稿」

> 严重级别：P1（判据分裂：把「未知/缺终态」当「已完成」，席位与 DelegationFlowPanel 两处结论相反）｜发现：2026-12-27｜状态：已修（8a4e7ea1）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 8a4e7ea1）— PASS（首轮 1 blocker 修复后复验 BLOCKER=0；4 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) C-23
>
> **留痕**：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05

## 症状

delegation tree 节点 `status='inactive'` 且 `terminal='unavailable'`（缺终态）时，作战室席位状态算出 `done`；`DelegationNode` doc 写「缺时 unavailable，不当作“已完成”」。同一棵树里 DelegationFlowPanel 对它没有完成徽标，两边口径相反：右栏席位卡说已交稿，流程面板不认。

## 运行面

client UI：右栏 作战室 → 参与高管席位 `mergeExecutiveSeats` / `authoritativeTreeSeatStatus`，以及 `DelegationFlowPanel` 的 terminal 徽标。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run runtime/tmp/hunt-ops-more.spec.ts --config runtime/tmp/hunt-ops-vitest.config.ts -t "terminal unavailable" --reporter=verbose
# 1 passed，stdout：
# seat for terminal=unavailable: {"id":"child","roleId":"cfo",...,"status":"done","mode":"continuable",...}
```

## 根因与证据

- `packages/company-pack/src/client/tabs/live-matter-desk.tsx:294-300`：`authoritativeTreeSeatStatus` 对 `node.status !== 'running'` 只判非 `FAILURE_TERMINALS` → `done`；`unavailable` 不在失败集。调用点 `:332-340`、`:362-369`。
- `packages/company-pack/src/lib/delegation/delegation-tree.ts:104` 的 doc 明说不当作已完成；`DelegationFlowPanel` 不为 unavailable 上完成徽标。

## 失败类与同类排查

失败类 9（client UI / 浏览器）/ 1（纯映射逻辑）。同类：所有 terminal 字符串到展示态的映射（`FAILURE_TERMINALS`、`normalizeSeatMode`）；应当对未知 terminal 统一 fail-closed 为 unknown，不当完成。去重：`_backlog/_archive/fixed_bugs` 无 (status, terminal) 组合卡。

## 最低层下沉

最低层 = 纯函数单测（`mergeExecutiveSeats`/`authoritativeTreeSeatStatus`，已在 live-matter-desk 内导出的可测路径）。现有载体：`tests/client/tabs/live-matter-desk*.spec.ts` 同级；不需要浏览器。

## 修复方案与范围

把 `terminal !== undefined && !FAILURE_TERMINALS.has(...)` 的兜底改成白名单：只有明确成功终态（如 completed）才 done；否则 unknown/未完成。同步 DelegationFlowPanel 的终态徽标口径；补 inactive+unavailable 用例。

## 已修判定

同一输入：`mergeExecutiveSeats` 的席 status 不再是 `done`（为 unknown 或不展示完成），DelegationFlowPanel 也不出现完成徽标；inactive+completed 仍为 done（负控）。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/locales.ts`、`tests/client/ux/company-hub-tabs.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1185 的回归测试）运行 `npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1185"` 实测 1 failed（inactive+unavailable → done）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1185"` 实测 1 passed；同批 3 套 84 用例全绿，typecheck/lint 绿。
- 提交：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05
