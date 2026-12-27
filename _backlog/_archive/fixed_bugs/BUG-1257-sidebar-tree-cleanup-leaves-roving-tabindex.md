---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1257：sidebar-tree-keyboard 的 dispose 只清 data-* 标记，不还原 tabIndex 0/-1 → HMR 后树行仍可 Tab 但无处理器

> 严重级别：P2（HMR / 卸载残留：卸载后行还留着 roving tabindex）｜发现：2026-12-27｜状态：已修（5518851e）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 5518851e → 483b0388 复验）— PASS（首轮 1 blocker：1253 真实 DOM 结构；修后 delta BLOCKER=0）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 5518851eda7bee84f94e80a30701658742d4722d

## 症状

cleanup（:227-235）删掉了 data-company-kbd-* 标记但其此前写出的 tabIndex 0/-1 没还原（syncRovingTabIndex :97-108 改的）。install → dispose 之后树行仍 tabbable、却没有 key 处理器 — 键盘困住 / 无效焦点。

## 运行面

client wiring sidebar-tree-keyboard 的 disposer。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/wiring/sidebar-tree-keyboard.spec.ts -t "BUG-1257" --reporter=verbose
# 修复前（红）：install→dispose 后 tabindex 仍是 roving 0/-1；修复后（绿）：还原原 tabindex 并清 data-* 残留。
```

## 根因与证据

- `packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts:227-235`（cleanup 不清 tabIndex 恢复）；`:97-108`（sync 写入 tabIndex）。

## 失败类与同类排查

失败类 2（HMR/卸载残留） + 9。去重：无。

## 最低层下沉

client dispose 单测。载体：`tests/client/wiring/sidebar-tree-keyboard*.spec.ts`。

## 修复方案与范围

cleanup 记录并恢复原来的 tabIndex（或移除属性）。

## 已修判定

install→dispose 后 rows 的 tabIndex 与装前一致、无 data-* 残留。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/sidebar-tree-keyboard.ts`、`tests/client/wiring/sidebar-tree-keyboard.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1257 的回归测试）运行 `npx vitest run tests/client/wiring/sidebar-tree-keyboard.spec.ts -t "BUG-1257"` 实测 1 failed | 15 skipped (16)（dispose 后 tabindex 0/-1 未还原）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/wiring/sidebar-tree-keyboard.spec.ts -t "BUG-1257"` 实测 1 passed | 15 skipped (16)；同批 5 套 53 用例、typecheck/lint/dup 绿。
- 提交：commit 5518851e
- 首修 5518851e；1253 盲审 blocker 后最终提交 483b0388。
