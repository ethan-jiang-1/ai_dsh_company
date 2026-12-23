---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1094：company-team-mode.ts 与异步 sessionProjections 注入竞态，覆写用户显式 team/mode=false

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`selectionHandlePromise` 在 `scope.inject(['sessionProjections'], ...)` 内异步赋值；若 `agent/created` 先到达，`:124` 跳过显式禁用检查并无条件调 `teams.setEnabled(agent, true, ...)`。

## 运行面
host（delegation）

## 复现
```sh
sed -n '95,128p' packages/company-pack/src/host/delegation/company-team-mode.ts
# 定位：:97-102 异步赋值 selectionHandlePromise；:123-125 handle 为 undefined 时 fail-open 强开 team
```

## 根因与证据
`packages/company-pack/src/host/delegation/company-team-mode.ts`（行 95-103,121-125） 缺失就绪等待或 fail-closed 策略。

## 失败类与同类排查
异步初始化竞态 / 未请求副作用（RE-31 Ch.07 `ToFu`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
声明 `sessionProjections` 为必需依赖或未取得 handle 时等待就绪/不覆写已有设置。

## 已修判定
延迟挂载 `sessionProjections` 时，已有 `team/mode { enabled: false }` 不被覆盖为 `true`。
