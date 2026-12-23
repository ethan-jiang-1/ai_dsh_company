---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1097：verdict-hash-tool.ts check 分支漏 VERDICT_REL_RE 范围校验且无大小上限同步读盘

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`VERDICT_REL_RE` 仅在 `action === 'fix'` 中校验；`action === 'check'` 接受工作区内任意文件（如 `.dsh-company/collaboration.json`）返回 SHA-256 与 `body-sha256` 头；且两分支均无上限调用 `readFileSync`。

## 运行面
host（commands）

## 复现
```sh
sed -n '153,166p;195,224p' packages/company-pack/src/host/commands/verdict-hash-tool.ts
# 定位：:198 VERDICT_REL_RE 仅护 fix；:164 裸 readFileSync 无 size 上限
```

## 根因与证据
`packages/company-pack/src/host/commands/verdict-hash-tool.ts`（行 153-164,197-199,209-222）。

## 失败类与同类排查
守卫不对称 / 信息泄露与同步 DoS（RE-31 Ch.07 `RES-REM`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
将 `VERDICT_REL_RE` 提升为 `check`/`fix` 共同前置校验，并在读盘前校验 `stat.size` 上限。

## 已修判定
`check` 非 `quality-loop/*.md` 路径与超限文件均被显式拒绝。
