---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1132：tools/repo/converge.ts rewriteRefs 非递归扫描 notes/implemented/，漏改全部子目录 Note

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`notes/implemented/` 已按 `{class}/` 子目录分层，但 `rewriteRefs()` 仅 `readdirSync(implDir)` 并跳过非 `.md` 目录，导致收敛后全部活跃 implemented Note 中的交付路径保持过期死链。

## 运行面
tools（repo / converge）

## 复现
```sh
sed -n '302,332p' tools/repo/converge.ts
# 定位：readdirSync(implDir) 无递归遍历 class 子目录
```

## 根因与证据
`tools/repo/converge.ts:303-328` 未随 `notes/{lifecycle}/{class}/` 布局迁移同步递归（RE-51 Ch.04）。

## 失败类与同类排查
目录布局漂移 / 静默漏改。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
复用 `tools/lib/core/agent-note-tree.ts` 遍历器递归扫描 `notes/implemented/<class>/*.md`。

## 已修判定
`notes/implemented/process/*.md` 内的旧交付路径在 `converge` 后被正确改写。
