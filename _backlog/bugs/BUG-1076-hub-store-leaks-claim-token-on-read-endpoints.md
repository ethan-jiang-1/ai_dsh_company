---
status: 调查中
severity: P0
opened: 2026-12-23
---

# BUG-1076：HubStore.messageView 在 GET /messages 与 GET /messages/:id 明文泄露 claimToken 击穿 fencing

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`HubStore.messageView()` 无条件把 `claim_token` 返给所有读/写接口调用方（含发起方 `ceo` 与同 seat 竞争/过期 worker），使任何拿到响应的一方都能伪造/终止/回收活 worker 的任务，彻底击穿 `BUG-842`/`BUG-969` 的租约 fencing。

## 运行面
host（hub）

## 复现
```sh
rg -n "claimToken" packages/company-pack/src/host/hub/hub-store.ts packages/company-pack/src/host/hub/hub-server.ts packages/company-pack/src/host/company-node/hub-duty.ts
# 定位：hub-store.ts:693 无条件返回 claimToken: String(row.claim_token)，而 hub-duty.ts 零消费该字段
```

## 根因与证据
`packages/company-pack/src/host/hub/hub-store.ts:693` 在所有消息视图中暴露私有 fencing secret；`hub-server.ts`（行 246-259,288-295） 直接透出，且校验用 `===` 而非常数时间比较。

## 失败类与同类排查
认证/fencing 凭证泄露（RE-31 Ch.07 `RES-REM`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
从 `messageView()` 移除 `claimToken`（仅保留在内部校验或 `claimMessage` 响应中按需返回），并用 `timingSafeEqual` 比较 fencing token。

## 已修判定
`GET /messages` 与 `GET /messages/:id` 响应不含 `claimToken`；仅持真 token 的 worker 能续期/提交/回收。
