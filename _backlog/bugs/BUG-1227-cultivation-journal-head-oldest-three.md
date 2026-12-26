---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1227：培养 journal 预览只读了最旧 3 篇的 head，面板展示的最近 3 条标题全退成文件名

> 严重级别：P1（用户可见事实错：最新 3 条 journal 的标题读不到）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`cultivation-data.ts:294` 对 journal 名字 `slice(0, HEAD_LIMIT)` 按 listDir 的升序（vendor file-operations 用 localeCompare 升序）取了最旧 3 篇的 head；`lib/cultivation/cultivation-inbox.ts:88-89` 却 sort().reverse() 展示最新 3 篇。某角色 journal >3 篇时，面板最新 3 行的标题全回退成文件名（head 没命中）。脚本模拟 5 篇 → 显示 e/d/c，只有 c 有真标题。

## 运行面

client 培养：`projectCultivationJournalHeads`（收件箱/journal 预览）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-cultivation/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-cultivation/hunt-pure.spec.ts -t "HUNT B" --reporter=verbose
# heads exist only for the oldest names; newest visible rows fall back to filename
```

## 根因与证据

- `packages/company-pack/src/client/contract/cultivation-data.ts:294`：`names.slice(0, HEAD_LIMIT)`（升序的头部 = 最旧）。
- 对照 `packages/company-pack/src/lib/cultivation/cultivation-inbox.ts:88-89`：`sort().reverse()` 挑最新。
- vendor `util/file-operations/src/index.ts:635` localeCompare 升序。

## 失败类与同类排查

失败类 1（排序方向）。同族 BUG-1207（文件序当日期序）。去重：不同模块。

## 最低层下沉

client 纯函数。载体：`tests/client/contract/cultivation-data*.spec.ts`。

## 修复方案与范围

取最新 N 篇的 head（与展示选择同源；`names.slice().sort().reverse().slice(0, HEAD_LIMIT)`）。

## 已修判定

5 篇 journal 的最近 3 行都显示真标题；未选中的旧篇仍不强读。
