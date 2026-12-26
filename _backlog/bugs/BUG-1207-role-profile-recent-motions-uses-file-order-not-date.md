---
status: 修复就绪
severity: P2
opened: 2026-12-27
---

# BUG-1207：角色档案的「近期参与动议」取 ledger 文件顺序的末 8 条而非按日期 → 列表非单调、丢更新的动议

> 严重级别：P2（排序错：archive ledger 顺序不是日期序时，列表跳到 10-10 再回 10-17）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第二轮](../research/user-story-e2e-round2/README.md) 角色档案分支

## 症状

CMO 档案的近期参与动议日期序为 2026-12-10 → 12-08 → 11-05 → 10-28 → **10-10** → **10-17** → 10-16 → 10-13（sortedDesc=false）。因为实现拿 ledger 文件顺序的 `.slice(-8).reverse()`，`agri-agent-county-2026`(2026-10-13) 被挤出而 `ai-transformation-2026-v2`(10-10) 仍在。台账行不是按日期排（如 line 70 10-10 在 line 69 10-17 之后）。

## 运行面

client UI：RoleProfileTab「近期参与动议」（`company-resources.tsx:1452-1453`）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1206/1207"
cd "$(git rev-parse --show-toplevel)" && PLAYWRIGHT_BROWSERS_PATH="$PWD/runtime/pw-browsers" npx tsx runtime/tmp/hunt-resources-role-evidence.ts
# date order: 2026-12-10 > 2026-12-08 > 2026-11-05 > 2026-10-28 > 2026-10-10 > 2026-10-17 > 2026-10-16 > 2026-10-13 sortedDesc= false
```

## 根因与证据

`company-pack/src/client/ux/company-resources.tsx:1452-1453`：`.slice(-8).reverse()` 未按 `row.date` 排序。BUG-416 的 ledger fixture 已按时间序，所以 tests 没发现。

## 失败类与同类排查

失败类 9（client UI）/ 排序浅假设。同类：所有把「文件序 = 时间序」当真的消费者（ledger 的其它视图？）。去重：无。

## 最低层下沉

最低层 = 纯函数（排序）单测。可 `tests/client/ux/company-resources.spec.ts`。

## 修复方案与范围

按 `row.date` 降序排序再 slice(0,8)（保留同 date 顺序稳定）；补乱序 fixture。不影响 1206 的参与匹配修法。

## 已修判定

乱序 ledger 下 CMO 列表按日期严格降序，最新 8 条才出现。
