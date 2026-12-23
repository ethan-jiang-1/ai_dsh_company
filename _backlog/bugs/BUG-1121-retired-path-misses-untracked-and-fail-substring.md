---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1121：retired-path.ts 漏扫未跟踪配置文件且任何含 'FAIL ' 的行整行跳过规则 A

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`configFaceFiles` 只跑 `git ls-files`（未加 `-co --exclude-standard`），未跟踪新 `.yml`/`.sh` 带退役路径可过 `verify`；Markdown 行含 `'FAIL '` 子串会直接整行豁免规则 A。

## 运行面
checks（结构门禁）

## 复现
```sh
sed -n '75,88p;148,158p' checks/gates/retired-path.ts
# 定位：:77-86 仅扫 tracked；:152 if (line.includes('FAIL ')) return
```

## 根因与证据
`checks/gates/retired-path.ts`（行 77-86,152）。

## 失败类与同类排查
扫描面遗漏 + 过宽豁免（RE-51 Ch.05）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
复用 `worktree-files.ts` 纳入未跟踪非忽略配置；将规则 A 豁免收敛到精确示例语法而非整行 `'FAIL '`。

## 已修判定
未跟踪 `zz-new.sh` 引用退役路径与含 `'FAIL '` 的死路径行均判红。
