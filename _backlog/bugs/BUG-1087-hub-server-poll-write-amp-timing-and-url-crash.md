---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1087：hub-server.ts 长轮询每 25ms 执行 SQLite 写事务、sameSecret 泄露 token 长度且 new URL 未捕获

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`waitForInbox` / `waitForMessage` 每 25ms 调 `listMessages`/`getMessage`，每次无条件执行 `UPDATE messages`（8 个空闲席位 ≈ 320 次/秒 `synchronous=FULL` 写事务）；`sameSecret` 按长度早退泄露 `adminToken` 字节长；畸形 `request.url` 抛 `TypeError` 返 500。

## 运行面
host（hub）

## 复现
```sh
sed -n '43,48p;148,155p;425,468p' packages/company-pack/src/host/hub/hub-server.ts
# 定位：:427-431 sameSecret 长度早退；:433-466 25ms 轮询触发 hub-store.ts:351 UPDATE；:150 裸 new URL()
```

## 根因与证据
`packages/company-pack/src/host/hub/hub-server.ts`（行 45,150,427-431,433-466） 与 `hub-store.ts:351-358`。

## 失败类与同类排查
资源放大 / 时序侧信道 / 异常 HTTP 处理（RE-31 Ch.02/04）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
长轮询改为只读查询（定期或按需过期 lease）或事件通知唤醒；`sameSecret` 先做 SHA-256 再 `timingSafeEqual`；包裹 `new URL()` 返回 400；`token.trim() === ''` 拒绝。

## 已修判定
空闲长轮询不再触发 40 次/秒/连接 SQLite 写；`sameSecret` 常数时间；畸形 URL 返回 400。
