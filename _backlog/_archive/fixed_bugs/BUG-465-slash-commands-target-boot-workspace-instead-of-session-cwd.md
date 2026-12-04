---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-465：`/req`、`/prd`、`/delivery` 与 `/deliverables audit` 在非启动工作区会话运行仍静默读写启动工作区

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit f0c9d520

## 症状

当 DSH 以项目 A（`ws-alpha`）启动后，用户在同窗口内打开或切换到项目 B（`ws-beta`）的会话并在其中执行：
- `/req check <slug>`、`/prd check <slug>`、`/delivery check <slug>`；
- `/deliverables audit .dsh-company/deliverables/<slug>/final.md true|false`。
命令实际读写的却是启动工作区 A 的 `.dsh-company/`（在 B 中查不到 B 的动议却能查到 A 的动议，或直接把审计写进 A 盘/报错找不到路径）。

## 运行面

`host`（`packages/company-pack/src/host/commands/command-workspace.ts`、`deliverables-command.ts`、`src/index.ts`）。

## 复现

```sh
git grep -n -C 5 "commandWorkspace\|registerDeliverablesCommand" packages/company-pack/src/
```

1. 对照 `packages/company-pack/src/host/startup/startup-workspace.ts:10-14`（优先用会话 `agent.session.header.cwd`，缺失或不安全才回退 `bootWorkspace`）。
2. 核对 `packages/company-pack/src/host/commands/command-workspace.ts:20-23`：顺序完全相反——`if (workspace !== '') return workspace` 将启动 `workspace` 置于会话 `cwd` 之上，导致 `/req`、`/prd`、`/delivery` 只要 `bootWorkspace` 非空就永远无视当前会话的 `cwd`。
3. 核对 `packages/company-pack/src/host/commands/deliverables-command.ts:70-86` 与 `src/index.ts:200`：handler 连 `agent` 都未接收，永远操作启动时写死的 `options.workspace` 与单一 `options.ledgerStorePromise`。

## 根因与证据

多工作区切换后，只读与写命令层未像 `startupWorkspace` 那样以当前命令所在会话的 `cwd`（经安全根校验与工作区归一化）为主工作区，`commandWorkspace` 把全局启动盘放在最高优先级，`/deliverables` 则干脆未按会话切换账本。

## 失败类与同类排查

- 失败类：**多工作区环境下命令工作区绑定僵化于启动主盘**（同类：`BUG-466` live `present` 事件监听与 `BUG-451` `StartupStore`）。
- 同类排查：`/company-settings` 通过 `resolveStartupWorkspace`（`settings-command.ts:11`）正确优先使用会话 `cwd`；`/req`、`/prd`、`/delivery`、`/deliverables` 全部中招。

## 修复方案与范围

- 修复 `commandWorkspace(workspace, agent)`，在非危险根下优先采用 `agent?.session?.header?.cwd`（无会话或无效时回退 `workspace`）；
- 使 `/deliverables audit` 能根据调用会话 `cwd` 解析对应公司盘与账本/索引（而不局限启动单盘）。
- 零改 `vendor/dsh/`。

## 已修判定

- 在 `ws-alpha` 启动的 DSH 会话中切到 `ws-beta` 会话运行 `/req check`、`/prd check`、`/delivery check` 与 `/deliverables audit`，全部真实读写 `ws-beta/.dsh-company/` 且不串扰 `ws-alpha`。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/command-workspace.ts`、`packages/company-pack/src/host/commands/deliverables-command.ts`
- 红：`commandWorkspace` 优先启动盘 `workspace` 且 `/deliverables audit` 忽略 `agent.session.header.cwd` 固定写启动盘，运行 `npx vitest run tests/host/commands/deliverables-command.spec.ts` 中 `BUG-465` 用例红
- 绿：`commandWorkspace` 优先采用安全的 `agent.session.header.cwd` 且 `/deliverables` 按目标工作区解析账本与导出，同一命令 `npx vitest run tests/host/commands/deliverables-command.spec.ts` 全绿
- 提交：commit f0c9d520
