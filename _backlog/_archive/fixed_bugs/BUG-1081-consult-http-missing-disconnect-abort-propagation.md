---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1081：consult-http.ts 与 duty-host.ts 未传递请求断开 AbortSignal，3 次断连即可占满并发槽

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（5f20993d）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 30f51018）— 修复全部 2 处 blocker（consult-http 读体前同步挂断连监听消除竞态、duty-shell/duty-agent 补超时中止与 watchOwnerAnswer TTL/上限淘汰及 toolNames 回收/上限断言）及高价值 NIT 后复验通过
>
> **留痕**：commit 5f20993d
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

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
资源耗尽 / 取消未传播（RE-31 Ch.04）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
在 `consult-http.ts` 监听 `req`/`res` `close`/`aborted` 创建 `AbortController` 并一路传给 `shell.consult(input, { signal })`。

## 已修判定
客户端断开后立即触发 `signal.abort()` 并释放并发槽。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/consult-http.ts`、`packages/company-pack/src/host/company-node/duty-host.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/consult-http-route.spec.ts` BUG-1081 客户端断连后 consult 未收到 AbortSignal
- 绿：修复后 `pnpm exec vitest run tests/host/company-node/consult-http-route.spec.ts` 读请求体前同步挂载 req/res 断连监听并经 duty-host 传递 AbortSignal
- 提交：commit 5f20993d
