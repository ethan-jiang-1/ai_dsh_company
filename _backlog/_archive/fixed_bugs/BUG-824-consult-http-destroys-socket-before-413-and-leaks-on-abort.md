---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-824：`consult-http.ts` 超大请求先毁 socket 致 413 丢失，且客户端中断挂死 Promise 与内存

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch B 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-multi-node-hub-duty-and-docs-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-multi-node-hub-duty-and-docs-hardening.md)

## 症状
直连 HTTP 模式（`POST /company-node/consult`）存在三处 Node HTTP 处理缺陷：
1. **超 512 KiB 请求先毁 socket 导致客户端收不到 413**：`readLimitedBody` 调 `req.destroy()` 立即销毁底层 TCP 连接，客户端收到 `ECONNRESET`/`fetch failed` 而非 HTTP 413（与 commit `207dc842` 在 `hub-server.ts` 修掉的同类 bug 一致，但漏修了 `consult-http.ts`）；
2. **传输中途断连导致 Promise 永久挂起并泄漏缓冲**：`readLimitedBody` 未监听 `aborted`/`close` 也无读体超时，客户端发一半断连后 Promise 永不 settle，最多 512 KiB `chunks` 与 `WebServer` 响应闭包永久滞留堆内存；
3. **403/405 未排空/未设 `connection: close`，且长等待后写响应未检 `writableEnded`/`destroyed`**，有 keep-alive 帧失步与向已销毁响应写入风险。

## 运行面
`host`（`packages/company-pack/src/host/company-node/consult-http.ts`）。

## 复现
静态核对（源码实证，未在本轮发真 HTTP 断连流量复跑）：
```sh
sed -n '138,203p' packages/company-pack/src/host/company-node/consult-http.ts
```
核对要点：`:177` 同步 `req.destroy()` 后 `reject(new BodyTooLargeError())`；`:170-194` 仅挂 `'data'`/`'end'`/`'error'` 无 `'aborted'`/`'close'`/`timeout`；`:139-143` 403/405 未设 `connection: close`；`:196-202` `writeJson` 未检查 `res.writableEnded || res.destroyed`。

## 根因与证据
- `packages/company-pack/src/host/company-node/consult-http.ts:138-203`：缺少优雅 413 排空/断开（`connection: close` + `res.once('finish', () => req.destroy())`）、缺 `aborted`/`close` 清理与读体超时、缺 `writableEnded`/`destroyed` 守卫。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（HTTP 边界契约）与 `#8`（网络异常资源回收）。
- 同类排查：现有 `tests/host/company-node/consult-http-route.spec.ts:101` 仅对纯解析函数 `parseCompanyNodeConsultBody` 传超长字符串，从未对真实 HTTP 路由发 >512 KiB 或中途断连请求。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：复刻 `hub-server.ts`（commit `207dc842`）的 HTTP 边界修法——413/403/405 响应加 `connection: close` 且待响应 `finish` 再销毁连接；`readLimitedBody` 监听 `aborted`/`close`、加读体超时并清理监听；`writeJson` 先检查 `res.writableEnded || res.destroyed`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（HTTP 传输边界健壮性 bug，不改业务契约）；按用户本轮指令只报不修。

## 已修判定
- 真 HTTP 发送 `> 512 KiB` 请求稳定收到 HTTP `413` JSON（非 `ECONNRESET`）；
- 中途断开 TCP 后 `readLimitedBody` 立即 reject 释放缓冲；长等待期间客户端断连不抛未捕获写入异常；补齐真 HTTP 集成测试。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/consult-http.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/consult-http-route.spec.ts` 对应 BUG 回归断言为红（旧实现超限直接毁 socket 丢 413 响应体，请求体读取无超时与断开清理。）。
- 绿：修复后同一 `pnpm test tests/host/company-node/consult-http-route.spec.ts` 通过（413/403/405/400 发送 connection: close，413 响应结束后销毁请求流，readLimitedBody 加 30s 超时与 aborted/close 清理。）。
- 提交：commit 9bd4117a930dd64c2a04e4d0baa5df93cef0573c
