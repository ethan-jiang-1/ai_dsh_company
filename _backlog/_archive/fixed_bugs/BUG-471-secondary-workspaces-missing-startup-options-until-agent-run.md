---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-471：多工作区窗口下非启动盘缺少 `.dsh-company/startup-options.json` 预派生，冷切查看 HQ 策略显示无选项

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit f0c9d520

## 症状

与 `BUG-445` 修复前次工作区缺失 `deliverables-index.json` 相同，当 DSH Host 以工作区 A（`ws-alpha`）启动、同一窗口挂载或切换了尚未派生过策略可选项的次工作区 B（`ws-beta`，例如已有历史会话但尚未在该进程内触发新建 Agent 执行对话）时：
- 打开属于 `ws-beta` 会话对应的 HQ →「启动策略」标签，`StrategyPanel` 因读不到 `ws-beta/.dsh-company/startup-options.json` 落入 `nothingToPick`，页面显示无产品类型/交付模式可选（下拉菜单全空），用户无法通过 HQ UI 给次工作区配置初始策略。

## 运行面

`host`（`packages/company-pack/src/index.ts`、`packages/company-pack/src/host/startup/startup-watch.ts`）。

## 复现

```sh
git grep -n -C 5 "startupWatch.sync\|ensureSecondaryWorkspaceCatalog" packages/company-pack/src/index.ts
```

1. 核对 `packages/company-pack/src/index.ts:257`：`startupWatch.sync(workspace)` 仅在启动主 `workspace` 上调用一次。
2. 核对 `index.ts:229-240`（`api-session/added`）与 `index.ts:309-313`（`workspaceRegistry.list()`）：两处已按 `BUG-445` 对次工作区补齐了 `backfillWorkspaceRoles` 与 `ensureSecondaryWorkspaceCatalog`，却唯独没有对次工作区调用 `startupWatch.sync` 或 `refreshStartupOptions`。
3. 核对 `host/startup/startup-prompt.ts:174-179`：次工作区仅在真正进入 `injectEachAgent`（创建/跑 Agent）时才补一次 `watch.sync`，此前打开已有冷会话或打开 HQ 策略面板时文件始终缺失。

## 根因与证据

`startup-options.json` 派生只挂在启动主盘引导与运行期 Agent 创建两条钩子上，次工作区注册与 `api-session/added` 补齐逻辑遗漏了这一必需派生文件。

## 失败类与同类排查

- 失败类：**次工作区冷启派生文件漏补**（与已修 `BUG-445` 完全对称的派生文件遗漏）。
- 同类排查：`.dsh-company/kb/deliverables-index.json` 已在 `index.ts:239, 311` 补全；`.dsh-company/startup-options.json` 在同两处遗漏。

## 修复方案与范围

- 在次工作区补齐链路（`api-session/added` 与 `workspaceRegistry.list()` 中已有 `.dsh-company/kb` 的安全非启动盘）同步补一次非侵入式的 `startupWatch.sync(target)`（仅在缺失或安全条件允许时写，尊重 `dataBlocked`）。
- 零改 `vendor/dsh/`。

## 已修判定

- 在 `ws-alpha` 启动后打开一个尚未运行当前进程 Agent 的次工作区 `ws-beta` 会话并进入 HQ →「启动策略」，下拉框正常显示 `productTypes` 与 `deliveryModes` 选项；单测红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/index.ts`
- 红：次工作区冷挂载（`api-session/added` / `workspaceRegistry.list()`）漏调 `startupWatch.sync`，运行 `npx vitest run tests/host/index/host-loader-composition.spec.ts` 中 `BUG-471` 用例红
- 绿：`syncSecondaryCompanyWorkspace` 在安全次工作区同步回填角色、成品目录并调用 `startupWatch.sync`，同一命令 `npx vitest run tests/host/index/host-loader-composition.spec.ts` 全绿
- 提交：commit f0c9d520
