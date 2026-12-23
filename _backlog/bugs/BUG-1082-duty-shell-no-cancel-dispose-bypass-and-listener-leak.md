---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1082：duty-shell.ts 超时/中止不取消底层 turn 致同线程并发、忽视 dispose 且泄漏 watchOwnerAnswer 监听

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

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
生命周期/并发泄漏（RE-31 Ch.04/07）。同类：`duty-agent.ts:170` `toolNames` Map 无删除。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
为 `DutyAgentSession` 补 `abort()`；`consult()` 入口与排队后校验 `this.disposed`；`dispose()` 中止全部在途 `waitForOutcome`；为 `watchOwnerAnswer` 补 TTL/淘汰与会话销毁钩子。

## 已修判定
中止后同线程不并发重叠 `followup()`；`dispose()` 后拒绝新咨询；未应答提问不无限增长监听器。
