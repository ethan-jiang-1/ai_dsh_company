---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1082：duty-shell.ts 超时/中止不取消底层 turn 致同线程并发、忽视 dispose 且泄漏 watchOwnerAnswer 监听

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（5f20993d）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 30f51018）— 修复全部 2 处 blocker（consult-http 读体前同步挂断连监听消除竞态、duty-shell/duty-agent 补超时中止与 watchOwnerAnswer TTL/上限淘汰及 toolNames 回收/上限断言）及高价值 NIT 后复验通过
>
> **留痕**：commit 5f20993d
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`waitForOutcome` 超时/中止后直接释放队列尾，而 `DutyAgentSession` 无 `abort()`，导致同线程新咨询在旧 turn 仍运行时并发 `followup()`；`consult()` 未检查 `this.disposed`；未应答的 `ask_user_question` 会永久泄漏 `watchOwnerAnswer` 监听器。

## 运行面
host（company-node / duty-shell）

## 复现
```sh
sed -n '133,170p;235,245p;305,331p' packages/company-pack/src/host/company-node/duty-shell.ts
# 定位：dispose() 设标志但 consult() 不检查；waitForOutcome 无 session abort；watchOwnerAnswer 无 TTL/上限
```

## 根因与证据
`packages/company-pack/src/host/company-node/duty-shell.ts`（行 133-137,139-169,235-303,305-331） 缺失底层 cancel、dispose 门卫与监听 TTL/上限。

## 失败类与同类排查
生命周期/并发泄漏（RE-31 Ch.04/07）。同类：`duty-agent.ts:170` `toolNames` Map 无删除。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
为 `DutyAgentSession` 补 `abort()`；`consult()` 入口与排队后校验 `this.disposed`；`dispose()` 中止全部在途 `waitForOutcome`；为 `watchOwnerAnswer` 补 TTL/淘汰与会话销毁钩子。

## 已修判定
中止后同线程不并发重叠 `followup()`；`dispose()` 后拒绝新咨询；未应答提问不无限增长监听器。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/duty-shell.ts`、`packages/company-pack/src/host/company-node/duty-agent.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/duty-shell.spec.ts tests/host/company-node/duty-agent.spec.ts` BUG-1082 中止/超时不 cancel 底层 turn、dispose 后仍受理、watchOwnerAnswer 无上限/TTL
- 绿：修复后 `pnpm exec vitest run tests/host/company-node/duty-shell.spec.ts tests/host/company-node/duty-agent.spec.ts` 接通 agent.cancel、dispose 拒新并中止在途、watchOwnerAnswer 补 TTL 与上限淘汰、toolNames 按订阅隔离且回收/封顶 256
- 提交：commit 5f20993d
