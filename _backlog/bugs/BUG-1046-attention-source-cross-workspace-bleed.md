---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1046：attention-source 切工作区或晚到 cwd 属于他盘时保留跨工作区条目

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
从 A 盘切到 B 盘且 `excludedSig` 不变时跳过 `recompute()`（B 扫描失败则旧条目卡死）；live 条目先于他盘 `cwd` 到达时，`plan.key === lastScanKey` 早退不重算，他盘条目留在角标。

## 运行面
client（注意力源）

## 复现
```sh
sed -n '287,346p' packages/company-pack/src/client/contract/attention-source.ts
# :289 附近未覆盖 baseCwd 切换与 live session cwd 变化
```

## 根因与证据
`packages/company-pack/src/client/contract/attention-source.ts:289-344`（第四轮 BUG-938 同类残留）。

## 失败类与同类排查
跨作用域泄漏 / 陈旧缓存。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
`baseCwd` 变化立即清空/重算历史与可见视图，并把 live 条目所属 session 的 `cwd` 签名纳入失效条件。

## 已修判定
切盘或他盘 `cwd` 迟到时角标立即清除他盘条目。
