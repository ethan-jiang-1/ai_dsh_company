---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-514：`registerLocalizedCommand` 与 `signoff-tool` 非原子 `dispose(); register()` 产生能力真空窗口且在 `UNLOADING` 期抛 `INACTIVE_EFFECT`

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 9cc47fc0

## 症状

在 [localized-command.ts:24-28](../../../packages/company-pack/src/host/commands/localized-command.ts#L24-L28)（包裹全部公司斜杠命令）与 [signoff-tool.ts:69-73](../../../packages/company-pack/src/host/commands/signoff-tool.ts#L69-L73)（`request_signoff`）中，每次语言切换回调均按固定顺序执行：
`dispose(); dispose = ctx.commands.register(definition())`（或 `ctx.tools.register`）。
这触发两个确定性故障：
1. **同步能力空窗与双重列表变更事件**：`dispose()` 先同步删除命令/工具并向订阅者广播一次不含任何公司命令 / `request_signoff` 的变更事件，随后第二次 `register()` 再加回——观察者与自动补全会闪烁失踪瞬间。
2. **Fiber 卸载微任务窗口抛 `CordisError('INACTIVE_EFFECT')`**：Cordis 卸载插件时立即将 `fiber.state` 设为 `FiberState.UNLOADING` 并通过 `await Promise.resolve()` 异步执行清理回调；若语言切换/设置更新事件在此期间触发回调，旧句柄先被 `dispose()` 撤除，紧接着 `register()` 内部再调 `ctx.effect(...)` 直接抛出 `INACTIVE_EFFECT` 未捕获异常。

## 运行面

`host`（`packages/company-pack/src/host/commands/localized-command.ts`、`packages/company-pack/src/host/commands/signoff-tool.ts`）。

## 复现

```sh
sed -n '19,29p' packages/company-pack/src/host/commands/localized-command.ts
sed -n '68,74p' packages/company-pack/src/host/commands/signoff-tool.ts
```

1. 核对两处回调：均写 `language.subscribe(() => { dispose(); dispose = ctx.commands.register(...) })`（`ctx.tools.register(...)`）。
2. 在插件停用/热重载 `fiber.dispose()` 刚把 `fiber.state` 置为 `UNLOADING`、尚未跑到 `effect` cleanup 微任务前触发 `language` 更新：先 `dispose()` 清空注册表，再调 `register()` 抛 `CordisError('INACTIVE_EFFECT')`。

## 根因与证据

[localized-command.ts:26-28](../../../packages/company-pack/src/host/commands/localized-command.ts#L26-L28) 与 [signoff-tool.ts:71-73](../../../packages/company-pack/src/host/commands/signoff-tool.ts#L71-L73) 在重新注册前无活性标记保护，且先销毁再重建而非幂等切换/先查活性；同时注册生命周期未直接挂进 `ctx.effect` 内闭环。

## 失败类与同类排查

- 失败类：**Cordis 异步卸载窗口下订阅回调重注册触碰已失活 fiber（`INACTIVE_EFFECT`）**。
- 同类排查：对照检查其余直接订阅 `language.subscribe` 的 host 注册点（如 `cultivation.ts` 是否复用 `registerLocalizedCommand`）。

## 修复方案与范围

- 将订阅回调包裹进活跃生命周期旗标（`ctx.effect` cleanup 第一时间置 `active = false` 并退订），若已失活直接 return；如运行时支持优先走更新/平滑替换或吞掉卸载期已失活重注册，避免空窗与 `INACTIVE_EFFECT`。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/localized-command.ts`、`packages/company-pack/src/host/commands/signoff-tool.ts`
- 红：语言切换先 `dispose()` 再 `register()` 在插件卸载竞态下抛 `INACTIVE_EFFECT` 并丢命令；运行 `npx vitest run tests/host/commands/command-language.spec.ts tests/host/commands/signoff-language.spec.ts` 中 `BUG-514` 相关断言红
- 绿：先注册新回调或捕 `active` 状态后原子替换并挂载卸载清理函数；同一命令 `npx vitest run tests/host/commands/command-language.spec.ts tests/host/commands/signoff-language.spec.ts` 全绿
- 提交：commit 9cc47fc0
