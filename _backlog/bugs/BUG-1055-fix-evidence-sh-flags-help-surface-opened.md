---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1055：BUG-995 不完整：fix-evidence 放行 sh -ec/--command=、--help、越面 vitest 与缺 opened 卡

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
`sh -ec 'true'`、`sh --command='true'`、`pnpm test --help`、`vitest run tests/../README.md` 及缺 `opened:` 字段的已修卡均可绕过 `fix-evidence` 门禁。

## 运行面
checks（证据门禁）

## 复现
```sh
sed -n '79,88p;178,218p;454,458p' checks/gates/fix-evidence.ts
# :210 未调 hasDisallowedFlag；:83 仅判 === '-c'；:456 '' < EFFECTIVE 跳过
```

## 根因与证据
`checks/gates/fix-evidence.ts`（L79-86,179-182,194-217,456）。

## 失败类与同类排查
门禁元漏洞 / 第五轮修复不全（`ddc9f80d`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
`sh` 分支与 `pnpm` 脚本统一走 `hasDisallowedFlag`；识别组合短旗（含 `c`）；`vitest` 路径归一化后强制校验在 `EVIDENCE_SURFACE` 内；已修卡缺 `opened` 时 fail-closed。

## 已修判定
上述 5 类伪证据均被 `fix-evidence` 判红。
