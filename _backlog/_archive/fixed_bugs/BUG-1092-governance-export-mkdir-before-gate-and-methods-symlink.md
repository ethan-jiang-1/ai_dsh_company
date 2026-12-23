---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1092：governance-export.ts 写闸前创建 .dsh-company 且拷贝 methodsSource 未做软链与特殊文件检查

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（388215ef）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 a0599f2d）— 修复全部 6 处 blocker（自环软链 ELOOP、非 .dsh-company 父目录软链、lastIndexOf 真红用例、bootstrap .. 词法折叠、governance-export 写闸用例与 lstat 错误、signoff-tool 损坏收件箱 fail-closed）后复验通过
>
> **留痕**：commit 388215ef
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`exportGovernance` 在校验 `targetWorkspaceWriteBlockReason` 前先执行 `ensureCompanyRoot(..., { create: true })`；且 `BUG-1029` 只检查了 `oldMethods` 回填分支，主分支 `methodsSource` 仍用 `existsSync` + `cpSync` 直接拷贝软链/FIFO 进入模型可读 `exports/methods/`。

## 运行面
host（ledger）

## 复现
```sh
sed -n '120,160p' packages/company-pack/src/host/ledger/governance-export.ts
# 定位：:123 先 create 目录，:128 才查 block；:152-155 methodsSource 无 hasSymlinkDescendant 检查
```

## 根因与证据
`packages/company-pack/src/host/ledger/governance-export.ts`（行 122-129,152-155）。

## 失败类与同类排查
先写后验 + `BUG-1029` 不完整修复（RE-31 Ch.05/07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
把写闸检查移至 `ensureCompanyRoot(..., { create: true })` 之前，并对 `methodsSource` 同样执行 `lstatSync` / `hasSymlinkDescendant` 与仅普通文件检查。

## 已修判定
被封锁工作区不新建 `.dsh-company`；`methodsSource` 含软链/FIFO 时拒绝导出。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/governance-export.ts`
- 红：修复前 `pnpm exec vitest run tests/host/ledger/governance-export.spec.ts` BUG-1092 目标盘写闸前建目录且 methodsSource 软链未拒
- 绿：修复后 `pnpm exec vitest run tests/host/ledger/governance-export.spec.ts` 先查根安全与写闸再建目录，并对 methodsSource 执行 lstatSync/hasSymlinkDescendant
- 提交：commit 388215ef
