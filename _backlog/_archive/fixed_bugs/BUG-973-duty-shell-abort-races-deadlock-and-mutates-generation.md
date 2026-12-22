---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-973：duty-shell 存在唤醒后 abort 死锁、threadTails 排队 abort 挂起及误调 plan()

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（f63c6380）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagents bc2f5a8d (B6) & d679ca98 (B7) — 盲审抓出 pendingOwnerAnswers 1MB 反压、run.finally 提前删键、pollSignal 死重试与 parentId trim 残留，全部修复复核；140/140 + typecheck 绿
>
> **留痕**：commit f63c6380

## 症状
1) `acquireSlot` 被唤醒后、微任务恢复前若 `signal` abort，第 399 行在 `try/finally` 外抛错导致 `active=0` 而下一等待者永久挂死；2) BUG-933 只改了 `acquireSlot`，同线程排队等 `threadTails` 时 abort 仍挂起最高 30 分钟；3) abort catch 调可变 `generations.plan()` 吞掉 `archived-rotated`。

## 运行面
host（``（L））

## 复现
```ts
// 源码定位：duty-shell.ts:359-376,379-406,149-160
// previous.then(() => acquireSlot(signal)) 未监听 abort；acquireSlot line 399 抛出前未 releaseSlot；
// catch 中调用 this.generations.plan(identity) 吞掉 kind === 'archived-rotated'
```

## 根因与证据
槽位释放与 `active` 移交非原子；同线程串行链未挂 abort 竞争；错误处理路径调用有副作用的 `plan()`。

## 失败类与同类排查
有状态并发 / 取消传播缺陷（相邻 BUG-933 回咬）。

## 修复方案与范围
移交槽位时原子占位并在 abort 时补唤醒下一位；对 `previous` 增加 abort racing；abort 分支改用只读查询不递增代次。

## 已修判定
唤醒瞬间 abort 不阻塞后续请求；同线程排队 abort 立即返回 `aborted`；不吞 `archived-rotated`。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/duty-shell.ts`、`packages/company-pack/src/host/company-node/duty-sessions.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/duty-shell.spec.ts tests/host/company-node/duty-sessions.spec.ts` BUG-973 排队 abort 挂起与槽位/代次竞态
- 绿：原子移交槽位、waitPrevious abort 竞争、tail.finally 清理与只读 peek 后 `pnpm exec vitest run tests/host/company-node/duty-shell.spec.ts tests/host/company-node/duty-sessions.spec.ts` 绿
- 提交：commit f63c6380
