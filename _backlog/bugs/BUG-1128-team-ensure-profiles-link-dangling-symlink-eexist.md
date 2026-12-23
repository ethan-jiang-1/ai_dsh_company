---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1128：tools/dev/team.ts ensureProfilesLink() 对悬空软链永远报 EEXIST 无法启动

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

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
悬空软链处理遗漏。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
改用 `lstatSync` 检查并在悬空/错目标软链时安全 `unlinkSync` 后重建。

## 已修判定
预置悬空 `profiles` 软链时 `ensureProfilesLink` 正常重建并成功启动。
