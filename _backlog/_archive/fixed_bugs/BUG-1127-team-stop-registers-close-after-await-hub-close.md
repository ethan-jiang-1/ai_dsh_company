---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1127：tools/dev/team.ts stop() 在 await hubServer.close() 后才挂 close 监听，致 10s 挂起与 SIGKILL

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（ab488e9e）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：2682e7f4 (3 BLOCKERs + NITs fixed: restore-local.sh RESTORING=0 guard & per-item exit aggregation & real failing-mv rollback test; host-observability/dev-instance/dev-tab-diag opposite-quote credential redaction & authority-bounded URL_USERINFO; team.ts try/finally around hubServer.close(); feedback-trace Basic prose non-FP & JSON Cookie; non-vacuous BUG-1132 assertion; BUG-1123 sibling survival check)
>
> **留痕**：commit ab488e9e
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
子进程先退出触发 `stop(1)` 后，先 `await hubServer.close()` 再挂 `entry.child.once('close', ...)`，若子进程在此前已触发 `'close'`，`remaining` 永不归零，挂满 10s 后强杀所有健康节点且漏刷 `log.end()`。

## 运行面
tools（dev / team）

## 复现
```sh
sed -n '472,502p' tools/dev/team.ts
# 定位：:480 await hubServer.close() 早于 :483 entry.child.once('close') 注册
```

## 根因与证据
`tools/dev/team.ts:472-499` 异步等待后才注册一次性生命周期事件监听。

## 失败类与同类排查
生命周期事件丢失 / 关闭挂死（RE-31 Ch.04）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
在任何 `await` 之前为仍未关闭的 `entry.child` 注册 `'close'` 监听（并跳过 `exitCode !== null || signalCode !== null` 的已结进程）。

## 已修判定
子进程在 `hubServer.close()` 完成前退出时，`stop()` 立即收尾退出且刷新所有日志流。

## 修复证据

- 改动面：`tools/dev/team.ts`、`tests/checks/round7-r8-ops.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-r8-ops.test.ts` stop() 在 await hubServer.close() 后才挂 close 监听且未跳过已结进程
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-r8-ops.test.ts` 5/5 passed（await 前注册监听、跳过已结进程并加 try/finally 防 close 异常挂起）
- 提交：commit ab488e9e
