---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1227：培养 journal 预览只读了最旧 3 篇的 head，面板展示的最近 3 条标题全退成文件名

> 严重级别：P1（用户可见事实错：最新 3 条 journal 的标题读不到）｜发现：2026-12-27｜状态：已修（33ec9ffa）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 33ec9ffa → 889da077 复验）— PASS（BLOCKER=0；首轮 1 blocker 全修后 delta 复验通过）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 33ec9ffa9d31ccc83b8b29eea015f04cc0e23fad

## 症状

`cultivation-data.ts:294` 对 journal 名字 `slice(0, HEAD_LIMIT)` 按 listDir 的升序（vendor file-operations 用 localeCompare 升序）取了最旧 3 篇的 head；`lib/cultivation/cultivation-inbox.ts:88-89` 却 sort().reverse() 展示最新 3 篇。某角色 journal >3 篇时，面板最新 3 行的标题全回退成文件名（head 没命中）。脚本模拟 5 篇 → 显示 e/d/c，只有 c 有真标题。

## 运行面

client 培养：`projectCultivationJournalHeads`（收件箱/journal 预览）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/cultivation/cultivation-data.spec.ts -t "BUG-1227" --reporter=verbose
# 修复前（红）：head 取升序最旧 3 篇，最新 3 条标题全退成文件名；修复后（绿）：最新 3 行都是真标题，旧篇不强读。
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

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/cultivation-data.ts`、`tests/client/cultivation/cultivation-data.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1227 的回归测试）运行 `npx vitest run tests/client/cultivation/cultivation-data.spec.ts -t "BUG-1227"` 实测 1 failed | 31 skipped (32)（head 取升序最旧 3 篇，最新 3 条标题退成文件名）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/cultivation/cultivation-data.spec.ts -t "BUG-1227"` 实测 1 passed | 31 skipped (32)；同批 7 套 306 用例、typecheck/lint/dup 绿、全量 pnpm test 5096 passed。
- 提交：commit 33ec9ffa9d31ccc83b8b29eea015f04cc0e23fad
