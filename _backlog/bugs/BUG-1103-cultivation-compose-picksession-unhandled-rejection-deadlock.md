---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1103：CultivationCompose pickSession 漏 try/catch/finally 致 readPreview 拒绝后提交按钮永久锁死

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`pickSession` 置 `contextStatus='loading'` 后 `await sources.readPreview(...)` 无 `try/catch/finally`，5 处调用点均 `void pickSession(...)`；一旦 promise reject 便产生未捕获拒绝并永久禁用提交按钮与隐藏补充背景。

## 运行面
client（cultivation）

## 复现
```sh
sed -n '153,185p;445,455p;525,535p' packages/company-pack/src/client/cultivation/CultivationCompose.tsx
# 定位：:153-182 无 try/catch/finally；5 处调用均 fire-and-forget
```

## 根因与证据
`packages/company-pack/src/client/cultivation/CultivationCompose.tsx:153-182`。

## 失败类与同类排查
未捕获拒绝 / UI 状态死锁（`BUG-958`/`BUG-959` 同族）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
用 `try/catch/finally` 包裹 `readPreview`，异常时复位 `contextStatus`、`inflight.current` 并显式展示错误态。

## 已修判定
`readPreview` reject 后无 unhandled rejection，提交按钮恢复可用或显式报错。
