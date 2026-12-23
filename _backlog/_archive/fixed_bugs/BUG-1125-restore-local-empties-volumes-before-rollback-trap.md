---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1125：restore-local.sh 在注册 ERR 回滚 trap 前清空活卷且 rollback() 在 set -e 下中途中断

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（ab488e9e）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：2682e7f4 (3 BLOCKERs + NITs fixed: restore-local.sh RESTORING=0 guard & per-item exit aggregation & real failing-mv rollback test; host-observability/dev-instance/dev-tab-diag opposite-quote credential redaction & authority-bounded URL_USERINFO; team.ts try/finally around hubServer.close(); feedback-trace Basic prose non-FP & JSON Cookie; non-vacuous BUG-1132 assertion; BUG-1123 sibling survival check)
>
> **留痕**：commit ab488e9e
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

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
非原子回滚（RE-31 Ch.04）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
在首个 `mv` 之前注册 `ERR` trap；`rollback()` 内部临时 `set +e` 并尽力恢复所有已移动卷后汇报失败清单。

## 已修判定
模拟第 5 卷 `mv` 失败或回滚期单卷失败时，其余卷数据均被恢复回原位。

## 修复证据

- 改动面：`tools/deploy/restore-local.sh`、`tests/checks/deploy-scripts.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/deploy-scripts.test.ts` ERR trap 在 mv 之后注册、rollback 无 set +e 且会误删未移动活文件
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/deploy-scripts.test.ts` 10/10 passed（实跑 mv 失败注入，未移活文件与前序卷均完整保留/回滚）
- 提交：commit ab488e9e
