---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1125：restore-local.sh 在注册 ERR 回滚 trap 前清空活卷且 rollback() 在 set -e 下中途中断

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`restore-local.sh` 在 `:145-150` 先把全部 13 个活卷移入 `.s4-restore-backup-$$`，直到 `:151` 才注册 `ERR` trap；且 `rollback()` 在 `set -e` 下执行，任一卷恢复失败即中断后续卷回滚。

## 运行面
tools（deploy）

## 复现
```sh
sed -n '132,160p' tools/deploy/restore-local.sh
# 定位：:145-150 mv 活卷后才在 :151 注册 trap；rollback() 未 set +e
```

## 根因与证据
`tools/deploy/restore-local.sh:133-155`。

## 失败类与同类排查
非原子回滚（RE-31 Ch.04）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
在首个 `mv` 之前注册 `ERR` trap；`rollback()` 内部临时 `set +e` 并尽力恢复所有已移动卷后汇报失败清单。

## 已修判定
模拟第 5 卷 `mv` 失败或回滚期单卷失败时，其余卷数据均被恢复回原位。
