---
status: 修复就绪
severity: P2
opened: 2026-12-27
---

# BUG-1257：sidebar-tree-keyboard 的 dispose 只清 data-* 标记，不还原 tabIndex 0/-1 → HMR 后树行仍可 Tab 但无处理器

> 严重级别：P2（HMR / 卸载残留：卸载后行还留着 roving tabindex）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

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
