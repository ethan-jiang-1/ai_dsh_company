---
status: 调查中
severity: P0
opened: 2026-12-23
---

# BUG-1114：company-static-audit.ts 静默忽略拼错或未知 CLI flag，带违规仍退出 0

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
CI 或开发调用误写 `--strcit` / `--strict=true` 时，因仅使用 `args.includes('--strict')` 且无未知 flag 校验，脚本零告警静默关闭严格门禁并退出 `0`。

## 运行面
checks（AST 审计）

## 复现
```sh
node --import tsx/esm checks/audit/company-static-audit.ts --strcit 2>&1 | tail -n 5; echo "exit=$?"
# 实测输出：零未知参数告警，exit=0
```

## 根因与证据
`checks/audit/company-static-audit.ts:15-36` 缺失 CLI flag 白名单校验（对比 `checks/run-gates.ts:46-77` 已拒未知 flag）。同类：`oxlint-check.ts:122-125`。

## 失败类与同类排查
CLI fail-open 假绿（RE-31 Ch.07）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
对未知参数或缺值 flag 显式打印用法并 `process.exit(2)`。

## 已修判定
`--strcit` / `--strict=true` 均返回 exit `2`。
