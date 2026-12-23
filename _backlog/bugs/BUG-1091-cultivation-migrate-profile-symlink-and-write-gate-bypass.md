---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1091：migrateLegacyMethodLayers 漏检 <profile> 隔离软链子目录且绕过 assertCompanyWritesAllowed

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`BUG-708` 检查了 `.legacy-invalid` / `.legacy` 本身，但漏检下一层 `<profile.name>` 软链子目录，导致 `copyFileSync` 跟随软链写出 `methodRoot`；同时该函数从未调用 `assertCompanyWritesAllowed()`。

## 运行面
host（cultivation）

## 复现
```sh
sed -n '145,155p;178,225p' packages/company-pack/src/host/cultivation/cultivation-storage.ts
# 定位：:147 无写闸检查；:179-185 仅查 .legacy-invalid/.legacy，未查 <profile.name> 子目录
```

## 根因与证据
`packages/company-pack/src/host/cultivation/cultivation-storage.ts`（行 147,179-186,199-201,218-221）。

## 失败类与同类排查
部分软链检查 + 绕过写闸（RE-31 Ch.07 `ToFu` / `BUG-708` 同族遗漏）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
入口调用 `assertCompanyWritesAllowed()`，并在创建/拷贝前校验 `quarantine`/`conflict` 每一级子目录非软链。

## 已修判定
写闸封锁时拒绝迁移；`<profile.name>` 为软链时拒绝写出 `methodRoot`。
