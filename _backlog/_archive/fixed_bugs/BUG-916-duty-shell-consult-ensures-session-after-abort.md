---
status: 已修
severity: P2
opened: 2026-12-21
---
# BUG-916：DutyShell.consult 在已 abort 的 signal 下仍先 ensure（打开/恢复值班会话）才检查 abort——取消后仍产生副作用

> 严重级别：P2（次要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 59879e2dd0b60f49c4185dd1f3ca24de1e7354b3

## 症状
`DutyShell.deliver` 先 `await this.options.agentPort.ensure({id: plan.id, ...})`，之后才 `if (abortRequested()) return {failure:'aborted'}`。调用方把已 abort 的 signal 传进来（排队期间取消/超时）时，reply 是 aborted，但 ensure 已被调用（会打开/恢复值班会话，产生副作用）。实跑：reply.failure = aborted，ensures called = 1。

## 运行面
`host`（`packages/company-pack/src/host/company-node/duty-shell.ts:157-179`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { DutyShell } from './packages/company-pack/src/host/company-node/duty-shell.ts'
let ensures = 0
const shell = new DutyShell({
  self: 'ceo',
  agentPort: { async ensure() { ensures += 1; return { id: 'duty-x', onEvent: () => () => {}, followup: () => {} } } },
  archivedIds: () => [],
})
const ac = new AbortController(); ac.abort()
const reply = await shell.consult({ consultId: 'c1', from: 'cfo', to: 'ceo', threadKey: 't1', prompt: 'hello' }, ac.signal)
console.log('reply.failure =', reply.failure, '| ensures called =', ensures)
shell.dispose()
EOF
```
实跑输出：
```text
reply.failure = aborted | ensures called = 1
```

## 根因与证据
- `packages/company-pack/src/host/company-node/duty-shell.ts:157-179`：`deliver()` 的 `try { agent = await this.options.agentPort.ensure(...) }` 在 `if (abortRequested()) { ... failure: 'aborted' }`（`:179-181`）之前。
- `consult()`（`:131-147`）的 `enqueue` 队列等待完成后直接 `deliver`；排队期间被 abort 的 signal 到 deliver 时才检查。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#2`（服务 / 生命周期）与 `#1`（状态机）。

- 同类排查：`waitForOutcome` 的 signal 处理（`:318`）已判 aborted；`watchOwnerAnswer` 也在 `!abortRequested()` 之后。属第二轮 plan §6 末 P2 候选，本轮实跑确认。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：在 `deliver` 入口先判 `abortRequested()` 再 `ensure`；补「已 abort → ensure 不被调用」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否（边界修复型）**。

## 已修判定
- 上述复现 ensures called = 0 且 failure = aborted；未 abort 的调用照常 ensure。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/duty-shell.ts`、`tests/host/company-node/duty-shell.spec.ts`
- 红：修复前 `pnpm test tests/host/company-node/duty-shell.spec.ts` 的 BUG-916 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/company-node/duty-shell.spec.ts` 通过（绿）。
- 提交：commit 59879e2dd0b60f49c4185dd1f3ca24de1e7354b3
