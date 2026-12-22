---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1028：applyBootstrap 写闸前先 mkdir，Windows 跳过父目录 symlink 检查，replace 缺复检

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
写闸激活时 `applyBootstrap` 仍执行 `mkdirSync(plan.workspace)`；Windows 上 `rel.split('/')` 让父段数组为空跳过全部 `lstatSync`；`mode: 'replace'` 缺少父目录 realpath 复检。

## 运行面
host（run-bundle）

## 复现
```sh
sed -n '352,374p;420,432p' packages/company-pack/src/host/run-bundle/bootstrap.ts
# :355 先 mkdir；:370 硬编码 '/'；:422-426 缺 recheckParent
```

## 根因与证据
`packages/company-pack/src/host/run-bundle/bootstrap.ts`（L355,370,422-431）。

## 失败类与同类排查
写前副作用 / 平台路径分裂 / TOCTOU。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
`mkdirSync` 置于 `assertCompanyWritesAllowed()` 之后；按平台 `splitPathSegments` 拆分父段；`mode: 'replace'` 复用 `writeAtomicAtRoot` 的父目录复检。

## 已修判定
写闸阻断时不建目录；Windows 路径含软链父段被拒绝；`replace` 复检父 realpath。
