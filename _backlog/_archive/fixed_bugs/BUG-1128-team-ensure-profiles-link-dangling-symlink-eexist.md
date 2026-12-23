---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1128：tools/dev/team.ts ensureProfilesLink() 对悬空软链永远报 EEXIST 无法启动

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（388215ef）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 a0599f2d）— 修复全部 6 处 blocker（自环软链 ELOOP、非 .dsh-company 父目录软链、lastIndexOf 真红用例、bootstrap .. 词法折叠、governance-export 写闸用例与 lstat 错误、signoff-tool 损坏收件箱 fail-closed）后复验通过
>
> **留痕**：commit 388215ef
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`existsSync(link)` 跟随软链对悬空软链返回 `false`，随后 `symlinkSync` 每次均抛 `EEXIST`，使 dev-home 迁移/清理后 `pnpm dev:team` 永久起不来。

## 运行面
tools（dev / team）

## 复现
```sh
sed -n '190,198p' tools/dev/team.ts
# 定位：:191-196 if (existsSync(link)) return; symlinkSync(...)（未复用 BUG-865 的 lstatSync 模式）
```

## 根因与证据
`tools/dev/team.ts:191-196`（`BUG-865` 未修同类；对比 `node-entry.ts:83-90` 与 `e2e-runtime.ts:99-118`）。

## 失败类与同类排查
悬空软链处理遗漏。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
改用 `lstatSync` 检查并在悬空/错目标软链时安全 `unlinkSync` 后重建。

## 已修判定
预置悬空 `profiles` 软链时 `ensureProfilesLink` 正常重建并成功启动。

## 修复证据

- 改动面：`tools/lib/dev/team.ts`、`tools/dev/team.ts`
- 红：修复前 `pnpm exec vitest run tests/tools/team.spec.ts` BUG-1128 悬空 profiles 软链触发 existsSync=false 后 EEXIST
- 绿：修复后 `pnpm exec vitest run tests/tools/team.spec.ts` 抽共享 ensureProfilesLink 用 lstatSync/readlinkSync 安全重建软链
- 提交：commit 388215ef
