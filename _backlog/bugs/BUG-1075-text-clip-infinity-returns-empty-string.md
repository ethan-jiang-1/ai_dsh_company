---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1075：shared/text.ts clip(text, Infinity) 回归返回空字符串而非原串

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
B10（`e56d8e91`）在 `clip(text, max)` 中将判断改为 `if (!Number.isFinite(max) || max <= 0) return ''`，导致代表「无上限」的 `Infinity` 反而把整段文本清空。

## 运行面
lib（shared / text）

## 复现
```sh
node --import tsx/esm -e "
import { clip } from './packages/company-pack/src/lib/shared/text.ts';
console.log(JSON.stringify(clip('hello', Infinity)));"
# 实测输出：""（应为 "hello"）
```

## 根因与证据
`packages/company-pack/src/lib/shared/text.ts:43` 误将 `Number.isFinite(max)` 用于拦截 `NaN`，把合法的 `Infinity` 一并归零。

## 失败类与同类排查
代数边界回归（B10，RE-31 Ch.03）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
仅对 `Number.isNaN(max) || max <= 0` 返回 `''`；对 `max === Infinity` 直接返回原文本（或 `text.length <= max`）。

## 已修判定
`clip('hello', Infinity)` 返回 `'hello'`，`clip('hello', NaN)` / `clip('hello', -1)` / `clip('hello', 0)` 仍返回 `''`。
