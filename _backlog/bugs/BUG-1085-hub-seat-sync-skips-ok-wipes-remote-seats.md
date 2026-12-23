---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1085：hub-seat-sync.ts 未校验 payload.ok === true，{ ok: false, seats: [] } 清空全部远程席位

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
当 `GET /seats` 返回 HTTP 200 `{ "ok": false, "seats": [] }`（如反代/中间件异常信封）时，`syncHubSeatSnapshot` 把 `.dsh-company/collaboration.json` 中所有远程席位清空，全部远端咨询静默改走本地 `spawn`。

## 运行面
host（company-node）

## 复现
```sh
sed -n '42,68p' packages/company-pack/src/host/company-node/hub-seat-sync.ts
# 定位：:59-62 asHubSeatsPayload 未校验 payload.ok === true；:45 options.token === '' 漏判纯空白
```

## 根因与证据
`packages/company-pack/src/host/company-node/hub-seat-sync.ts:59-62` 仅判 `Array.isArray(rows)`，未要求 `payload.ok === true`。

## 失败类与同类排查
缺信封校验 / 路由劫持（与 `BUG-1084` 同族，RE-31 Ch.07 `ToFu`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
要求 `payload.ok === true` 才接受 `seats` 更新，并对 `token.trim() === ''` fail-closed。

## 已修判定
`{ ok: false, seats: [] }` 返回失败且保留原 `collaboration.json` 远程席位。
