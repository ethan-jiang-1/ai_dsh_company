---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1081：consult-http.ts 与 duty-host.ts 未传递请求断开 AbortSignal，3 次断连即可占满并发槽

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
对端在请求体发送完毕后断开 TCP 连接，`consult-http.ts` 与 `duty-host.ts` 均未传递 `AbortSignal` 给 `DutyShell.consult`，导致 3 个已断连请求持续占满 `maxConcurrent = 3` 并发槽达 120s–30m，阻塞全部后续咨询。

## 运行面
host（company-node）

## 复现
```sh
sed -n '112,170p' packages/company-pack/src/host/company-node/consult-http.ts && sed -n '325,335p' packages/company-pack/src/host/company-node/duty-host.ts
# 定位：ConsultHttpDeps.consult 无 AbortSignal 参数；duty-host.ts:329 未传 signal
```

## 根因与证据
`packages/company-pack/src/host/company-node/consult-http.ts`（行 116,134-168） 与 `duty-host.ts:327-330` 缺失取消信号传递（对比 `hub-server.ts:56-73` 已正确接线 `reqAbort`）。

## 失败类与同类排查
资源耗尽 / 取消未传播（RE-31 Ch.04）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
在 `consult-http.ts` 监听 `req`/`res` `close`/`aborted` 创建 `AbortController` 并一路传给 `shell.consult(input, { signal })`。

## 已修判定
客户端断开后立即触发 `signal.abort()` 并释放并发槽。
