---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1245：authoritative tree 的 running 盖掉 presence 行明确的 failed：遇阻标签与「一键重派」消失

> 严重级别：P1（失败被吞：行源说 failed，tree 说 running → 显示 running）｜发现：2026-12-27｜状态：已修（c0a42586）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 85ef86c4 → c0a42586 复验）— PASS（首轮 1 blocker：1242 只扣 stale pulse seat；修后 delta BLOCKER=0）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit c0a425864948d4673a38e092d4a34c4eb96ea471

## 症状

`mergeExecutiveSeats` 只在 authStatus unknown/done 的分支看 rowStatus；authStatus==='running' 直接返回 running。实测 row failed + tree {status:'running'} → seat.status='running'，遇阻 Tag 与一键重派按钮消失。同族 BUG-1185 盲审的另一个方向。

## 运行面

client 本案现场：mergeExecutiveSeats 的 status 合并。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1245" --reporter=verbose
# 修复前（红）：tree running 盖掉 row 明确 failed；修复后（绿）：failed 优先。
```

## 根因与证据

- `packages/company-pack/src/client/tabs/live-matter-desk.tsx:342-347`：authStatus running 直接返回，没查 rowStatus=failed。
- 同族 BUG-1185（unknown 不得盖 failed）的修法只覆盖了 unknown 分支。

## 失败类与同类排查

失败类 9（状态合并优先级）。同族 BUG-1185。

## 最低层下沉

client 纯函数。载体：`tests/client/tabs/live-matter-desk*.spec.tsx`。

## 修复方案与范围

failed 优先于 running（明确失败不得被 stale running 盖掉）；补 row failed × tree running 用例。

## 已修判定

该组合下 seat.status=failed，遇阻 Tag 与重派入口可见。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`tests/client/ux/company-hub-tabs.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1245 的回归测试）运行 `npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1245"` 实测 1 failed | 21 skipped (22)（tree running 盖掉 row 明确 failed）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1245"` 实测 1 passed | 21 skipped (22)；同批 4 套 76 用例、typecheck/lint/dup 绿。
- 提交：commit c0a42586
- 首修 85ef86c4 → 盲审 blocker 修复 c0a42586（最终）
