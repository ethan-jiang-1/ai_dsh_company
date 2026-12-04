---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-451：单例 `StartupStore` 无会话/工作区隔离键，切盘切会话期间 `StrategyButton` 与 HQ `StrategyPanel` 串用旧策略与报错态

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit f0c9d520

## 症状

在多工作区或多会话切换场景下：
1. 从带有 `.dsh-company/startup.json` 覆盖配置的工作区 A 切换到缺省配置（应隐藏 `StrategyButton`）或配置报错的工作区 B，在新工作区异步读盘完成前或被取消时，`StrategyButton` 与 HQ `StrategyPanel` 会短暂闪烁甚至持久保留工作区 A 的覆盖标签与错误诊断；
2. 当前焦点为某个工作区/子会话时，编辑器内的 `StrategyButton` 绑定当前焦点 `sessionId`，而 HQ 内 `StrategyPanel` 绑定的是 `primarySession.id`（跳过已知培养会话），两者读写同一无键全局仓 `startupStore`，造成跨会话状态踩踏。

## 运行面

`client`（`packages/company-pack/src/client/startup/startup-store.ts`、`startup-handlers.ts`、`StrategyButton.tsx`、`StrategyPanel.tsx`、`client/index.ts`、`client/ux/company-hq.tsx`）。

## 复现

```sh
git grep -n "createStartupStore\|loadStartup" packages/company-pack/src/client/
```

1. 核对 `packages/company-pack/src/client/startup/startup-store.ts:16-61`：`StartupFace` 仅包含 `{ loaded, settings, options, optionsProblem, settingsProblem, settingsField }`，不含 `sessionId` 或 `cwd`。
2. 核对 `packages/company-pack/src/client/startup/startup-handlers.ts:51-64`：`loadStartup(sessionId, signal)` 仅在两路异步文件读盘都 settle 后的第 63 行调用 `startupStore.set(nextFace)`，从未在切换初始重置 `loaded: false` 或清空旧状态。
3. 核对 `StrategyButton.tsx:50-87` 与 `StrategyPanel.tsx:228-270`：渲染时直接读 `props.store.get()`，不校验该快照是否匹配当前 `sessionId`。
4. 核对 `client/index.ts:134` 与 `company-hq.tsx:264-278, 1054-1066`：全局唯一 `startupStore` 在底部按钮与 HQ 面板间共享，且两者的目标 `sessionId` 可能不同。

## 根因与证据

`StartupStore` 设计为无会话鉴别键（key）的进程级单一状态对象，且异步加载函数无竞态清理/切盘归零语义；组件侧未校验快照归属权即直接消费。

## 失败类与同类排查

- 失败类：**全局单例状态未按会话/工作区键控 + 异步切盘未复位**。
- 同类排查：`useCultivationPanelData` 存在同型未复位问题（另见 `BUG-452`）；而 `workspace-text.ts:165` 通过 `syncedSessionId !== sessionId` 显式拦住了陈旧数据。

## 修复方案与范围

- 为 `StartupFace`（或 store 内部状态表）增加 `sessionId`（或按 `cwd`/lead 归属键），切换会话/异步加载未匹配当前 `sessionId` 时呈现加载态/空白而非上一会话的值，并在 `loadStartup` 入口或请求返回前校验 `signal.aborted` 与目标 `sessionId` 一致性。
- 零改 `vendor/dsh/`。

## 已修判定

- 从有策略覆盖的工作区 A 会话切换至无覆盖/不同覆盖的工作区 B 会话时，任意时刻 `StrategyButton` 与 HQ `StrategyPanel` 绝不渲染 A 盘的覆盖标签、表单值或错误提示；单测覆盖切盘并发取消场景红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/client/startup/startup-store.ts`
- 红：无键单一 `StartupStore` 在切换会话或并发 `loadStartup` 未归位时残留上一会话策略/报错，运行 `npx vitest run tests/client/startup/startup-handlers.spec.ts tests/client/startup/strategy-panel.spec.ts` 中 `BUG-451` 用例红
- 绿：按 `sessionId` 独立键控 `bySession` 且入口清空未完成加载状态、`StrategyButton`/`StrategyPanel` 按会话订阅，同一命令 `npx vitest run tests/client/startup/startup-handlers.spec.ts tests/client/startup/strategy-panel.spec.ts` 全绿
- 提交：commit f0c9d520
