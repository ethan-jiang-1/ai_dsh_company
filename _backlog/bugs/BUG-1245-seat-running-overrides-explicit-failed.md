---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1245：authoritative tree 的 running 盖掉 presence 行明确的 failed：遇阻标签与「一键重派」消失

> 严重级别：P1（失败被吞：行源说 failed，tree 说 running → 显示 running）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`mergeExecutiveSeats` 只在 authStatus unknown/done 的分支看 rowStatus；authStatus==='running' 直接返回 running。实测 row failed + tree {status:'running'} → seat.status='running'，遇阻 Tag 与一键重派按钮消失。同族 BUG-1185 盲审的另一个方向。

## 运行面

client 本案现场：mergeExecutiveSeats 的 status 合并。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-desk/hunt-desk-vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-desk/seat-status.spec.tsx -t "probe C" --reporter=verbose
# row failed + tree running => running（failure hidden, redispatch gone）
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
