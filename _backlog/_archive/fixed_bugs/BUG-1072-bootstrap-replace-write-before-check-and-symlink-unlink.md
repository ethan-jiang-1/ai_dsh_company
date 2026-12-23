---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1072：bootstrap.ts applyBootstrap replace 模式先写临时文件后验 containment 且 TOCTOU 失败经软链 unlink

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（388215ef）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 a0599f2d）— 修复全部 6 处 blocker（自环软链 ELOOP、非 .dsh-company 父目录软链、lastIndexOf 真红用例、bootstrap .. 词法折叠、governance-export 写闸用例与 lstat 错误、signoff-tool 损坏收件箱 fail-closed）后复验通过
>
> **留痕**：commit 388215ef
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
B8（`d92ac972` / `BUG-1028`）在 `mode: 'replace'` 下未先校验 `expectedParentReal` 位于 `workspaceReal` 内就调用 `writeFileSync(temporary, ...)`；若父目录被切换为指向外部的软链，后置 TOCTOU 检测抛错进入 `catch` 后仍执行 `unlinkSync(temporary)`，跟随软链删除工作区外同名文件。

## 运行面
host（run-bundle）

## 复现
```sh
sed -n '430,448p' packages/company-pack/src/host/run-bundle/bootstrap.ts
# 定位：:432 未验 workspaceReal，:435 直接 writeFileSync(temporary)，:444 catch 无条件 unlinkSync(temporary)
```

## 根因与证据
`packages/company-pack/src/host/run-bundle/bootstrap.ts:431-446` 缺失前置 containment 检查，且 `catch` 回滚删除前未核验父目录仍未变更为软链。

## 失败类与同类排查
TOCTOU 不安全回滚（B8，RE-31 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
写入前先核验 `dirname(target)` 无软链且在 `workspaceReal` 内；`catch` 中仅当 `realpathSync(dirname(target)) === expectedParentReal` 时才执行 `unlinkSync(temporary)`。

## 已修判定
父目录被替换为外部软链时，既不在外部写入，也不触发外部 `unlinkSync`。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/bootstrap.ts`
- 红：修复前 `pnpm exec vitest run tests/host/run-bundle/bootstrap.spec.ts` BUG-1072 replace 模式父目录越界与 .. 词法折叠仍写入
- 绿：修复后 `pnpm exec vitest run tests/host/run-bundle/bootstrap.spec.ts` 前置 containment 校验、拒绝 .. 并仅在父目录未漂移时 unlink 临时文件
- 提交：commit 388215ef
