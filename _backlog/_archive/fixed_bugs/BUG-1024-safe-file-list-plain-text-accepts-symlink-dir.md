---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1024：listPlainTextFilesInside 不拒绝指向盘内的 symlink 目录 dir 自身

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（9fa8b887）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent dcfcfba6 — 盲审 PASS 并规范化返回相对路径
>
> **留痕**：commit 9fa8b887
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
若 `dir`（如 `<root>/.dsh-company`）自身是指向 `<root>/other-dir` 的 symlink，`isInside` 与 `hasSymlinkBetween`（只查中间段）都放行，使 `hub-docs.ts` 同步枚举软链目标目录中的非预期文件。

## 运行面
host（FS 围栏）

## 复现
```sh
sed -n '210,235p' packages/company-pack/src/host/fs/safe-file.ts
# 缺少 lstatSync(dir) / plainDirectoryProblem(root, dir) === null 检查
```

## 根因与证据
`packages/company-pack/src/host/fs/safe-file.ts:212-233` 未对齐 `plainDirectoryProblem`。

## 失败类与同类排查
symlink 围栏遗漏（RE-31 Ch.07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
入口改为校验 `plainDirectoryProblem(root, dir) === null`。

## 已修判定
`dir` 为指向盘内其他目录的 symlink 时返回 `[]`。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/safe-file.ts`
- 红：修复前 `pnpm exec vitest run tests/host/fs/safe-file-edges.spec.ts` BUG-1024 枚举指向盘内的 symlink 目录
- 绿：入口校验 `plainDirectoryProblem(root, dir) === null` 后 `pnpm exec vitest run tests/host/fs/safe-file-edges.spec.ts` 绿
- 提交：commit 9fa8b887
