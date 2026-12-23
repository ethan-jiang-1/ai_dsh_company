---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1078：hub-docs.ts needsPullRoots 在 .filter() 内置位 blockedPull 后仍拉取到 dutyRoot 造成双盘脑裂

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
双盘 `[ownerRoot, dutyRoot]` 同步时，若 `ownerRoot` 的文件在快照与 pull 之间被修改或删除，`filter()` 把 `doc.path` 加入 `blockedPull` 仅跳过 `ownerRoot`，却仍把 `dutyRoot` 留在 `needsPullRoots` 并继续拉取覆盖，造成双盘分裂并复活已删内容。

## 运行面
host（company-node / hub-docs）

## 复现
```sh
sed -n '342,376p' packages/company-pack/src/host/company-node/hub-docs.ts
# 定位：:355/:364 调用 blockedPull.add(doc.path)，但 filter 返回后未检查 if (blockedPull.has(doc.path)) continue
```

## 根因与证据
`packages/company-pack/src/host/company-node/hub-docs.ts:344-374` 在 `.filter()` 回调中变更 `blockedPull` 却未在循环体复用该守卫。

## 失败类与同类排查
并发保护违背（`BUG-811` 双盘回归，RE-31 Ch.07 `ToFu`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
在 `.filter()` 后立刻判断 `if (blockedPull.has(doc.path) || needsPullRoots.length === 0) continue`。

## 已修判定
`ownerRoot` 同步期变更/删除时，`dutyRoot` 绝不单独拉取或复活文件。
