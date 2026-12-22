---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-933：`DutyShell` 排队中的 consult 被 abort 后仍排到队头才返回——最长等一整个 30min 值班回合

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 0f098b55e0995dc16bdf6254befcf4cd588764c7

## 症状
hub duty worker 收到 cancel 会 `localAbort.abort()`；若这条 consult 还在 `threadTails` / `maxConcurrent` 队列里等，`consult()` 的 Promise 不会立即以 aborted settle，而是等前序任务结束、`acquireSlot()` 拿到槽、进入 `deliver` 才在 `:162` 检查 abort。前序回合是 30 分钟预算（hub 模式）时，被取消的 consult 占着 `inFlightConsults` / `inFlightControllers` 最多 30min。取消语义被延后（不是双跑：最终仍返回 aborted）。

## 运行面
`host`（`packages/company-pack/src/host/company-node/duty-shell.ts:338-352` `enqueue`、`:356-361` `acquireSlot`、`:162` 的 abort 检查、`:131-145` `consult`）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w3-h2-dutyqueue-repro.ts
```
实跑输出：
```text
queued consult aborted at ~40ms; settled after +100ms: false | ensures: 1
first: timeout | second: aborted | ensures: 1
```

## 根因与证据
- `duty-shell.ts:338-352` 的 `enqueue` 用 `previous.then(async () => { await this.acquireSlot(); ... task() ... })`，`acquireSlot`（`:356-361`）的 `while (this.active >= this.maxConcurrent) await new Promise(...)` 不看 signal；signal 只在 `deliver`（`:162`、`:183`）才看。
- 对照 BUG-916 只修「已 abort 仍先 ensure」（入口检查在 deliver）——排队等待段未覆盖。
- 查重：`_backlog/_archive/fixed_bugs/BUG-916-*.md` 的「同类排查」已点名「排队期间被 abort 的 signal 到 deliver 时才检查」，未修（本轮实跑确认）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#8`（子进程 / 沙箱 / 并发）与 `#2`（服务 / 注册表 / 生命周期）。
- 同类排查：`DutyShell` 的等待点中，`waitForOutcome` 有 abort listener（`:284-290`）；`acquireSlot` 与 `threadTails` 前序 `.then` 是仅有的两段无 signal 出口等待。

## 修复方案与范围
- 根因方向（未修）：`acquireSlot`/`enqueue` 的等待对 signal 可取消（归还队列位置并立即返回 aborted），`consult()` 入口也先看 signal；补 maxConcurrent=1+timeout 下「排队 abort 立即 settle」负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- 排队中的 consult 在 signal abort 后（例如 ≤50ms）以 aborted settle，不等前序回合结束；前序不受影响。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/duty-shell.ts`、`tests/host/company-node/duty-shell.spec.ts`
- 红：临时回退本批源码后 `pnpm exec vitest run tests/host/company-node/hub-duty.spec.ts tests/host/company-node/duty-shell.spec.ts` → 2 failed / 27 passed（BUG-933 断言红）
- 绿：接回后 `pnpm exec vitest run tests/host/company-node/hub-duty.spec.ts tests/host/company-node/duty-shell.spec.ts` → 29 passed
- 提交：commit 0f098b55e0995dc16bdf6254befcf4cd588764c7
