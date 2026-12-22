---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1029：governance-export.ts 未检查 exports/methods 与 exports/ledger.json 子路径 symlink

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
BUG-827 仅检查了 `exportRoot` 自身。模型把 `.dsh-company/exports/ledger.json` 或 `exports/methods` 换成盘外软链后，`readFileSync` 会跟随读取盘外文件，`cpSync(..., { dereference: false })` 会原样把软链永久保留进新导出。

## 运行面
host（账本导出）

## 复现
```sh
sed -n '105,166p' packages/company-pack/src/host/ledger/governance-export.ts
# 仅 :107 检查 exportRoot；:130,:137,:150,:163 未校验子路径
```

## 根因与证据
`packages/company-pack/src/host/ledger/governance-export.ts:107-165`。

## 失败类与同类排查
symlink 围栏绕过（RE-31 Ch.07）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
读取/拷贝 `exports/ledger.json` 前校验 `plainFileProblem === null`，拷贝 `exports/methods` 前递归拒绝 symlink。

## 已修判定
子路径为软链时导出拒绝读取并清理或报错，不跨次保留软链。
