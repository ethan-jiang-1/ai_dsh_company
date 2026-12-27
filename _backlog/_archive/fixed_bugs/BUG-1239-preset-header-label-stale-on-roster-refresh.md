---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1239：CuratedPresetHeaderLabel 只订阅 snapshot.status：roster 刷新后 name/description 不更新

> 严重级别：P2（stale label：同 status ready→ready 不再渲染）｜发现：2026-12-27｜状态：已修（0a743349）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 0a743349）— PASS（BLOCKER=0；1241 按证伪+护栏收口，独立复验确认原诊断前提不成立）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7

## 症状

`CuratedPresetHeaderLabel` 的 `useCuratedPresetSettings(snapshot => snapshot.status)` 只按 status 选快照（useSyncExternalStoreWithSelector 的 Object.is）；roster 元数据刷新（status 仍 ready、allById 变了）不触发重渲染，label 的 name/description 留在旧值。注释却承诺「roster metadata refresh updates …」。

## 运行面

client preset-picker：header label 订阅。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1239" --reporter=verbose
# 修复前（红）：roster 元数据刷新（status 仍 ready）时 header label 仍显示旧 name/description；修复后（绿）：订阅整个快照后跟着变。
```

## 根因与证据

- `packages/company-pack/src/client/preset-picker/CuratedPresetHeaderLabel.tsx:37`（只选 status）、`:51`（读 allById）。
- vendor `ui-renderer/src/client/bind.ts:24` useSyncExternalStoreWithSelector 的 Object.is。

## 失败类与同类排查

失败类 9（订阅粒度）。去重：无。

## 最低层下沉

client 订阅单测。载体：`tests/client/preset-picker/*.spec.ts*`。

## 修复方案与范围

选择器返回实际渲染依赖（allById 对应项的 name/description，或引用比较按版本）；补刷新用例。

## 已修判定

roster 刷新（同 status）后 label 跟着变。

## 修复证据

- 改动面：`packages/company-pack/src/client/preset-picker/CuratedPresetHeaderLabel.tsx`、`tests/client/preset-picker/curated-preset-picker.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1239 的回归测试）运行 `npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1239"` 实测 1 failed | 13 skipped (14)（同 status 的 roster 元数据刷新不重渲染）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1239"` 实测 1 passed | 13 skipped (14)；同批受影响 spec 与 typecheck/lint/dup 绿、全量 pnpm test 之后跑。
- 提交：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7
