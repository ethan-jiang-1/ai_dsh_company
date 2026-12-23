---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1118：preset-row-deps.ts src-dep-mirror 漏检动态/副作用 import、require 且未扫 src 实验包

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
正则 `/from\s+['"](@deepseek-ai\/[^/'"]+)/g` 必须含 `from` 关键字，漏检 `import('@deepseek-ai/...')`、`import '@deepseek-ai/...'` 与 `require(...)`；且 `findDisallowedExperimentalPackage` 未在 `src/` 上执行。

## 运行面
checks（组合门禁）

## 复现
```sh
sed -n '155,176p' checks/gates/preset-row-deps.ts
# 定位：:159 仅匹配 from '...'；实验包检查仅在 YAML 行执行
```

## 根因与证据
`checks/gates/preset-row-deps.ts:159-173`。

## 失败类与同类排查
正则导入扫描盲区（RE-51 Ch.05）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
改用 TS AST 或共享导入提取原语覆盖 static/side-effect/dynamic `import`/`require`，并对 `src/` 同跑实验包禁用检查。

## 已修判定
动态 `import('@deepseek-ai/dsh-nonexistent')` 与 `import '@deepseek-ai/dsh-cua'` 均判红。
