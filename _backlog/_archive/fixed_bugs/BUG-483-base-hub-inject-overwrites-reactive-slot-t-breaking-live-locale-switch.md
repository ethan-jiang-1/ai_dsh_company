---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-483：`baseHubInject` 用引用恒定的 `ctx.locale.bind` 覆盖槽位 `t`，导致右栏 `ArchiveHubTab` / `DeliverablesTab` 热切语言失灵

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit a6ce9253

## 症状

用户在右栏打开「公司档案室（`company-archive`，配置为 `keepAliveVisited` 与 `keepMounted: true`）」查看成品目录或文档预览后，于界面动态将公司语言从中文（`zh`）切换到英文（`en`）或反向切换时：
- 外围 DSH 界面与 HQ 内嵌同组件切换为新语言；
- 但右栏 `ArchiveHubTab` 内的依赖 `[t]` 的 `useMemo` 派生文案——包括 `DeliverablesTab` 的 `markdownLabels`（Copy/Copied/Footnotes）、未标注日期分组标题 `"日期未标"` 等——保持旧语言不动，直到重新挂载页签。

## 运行面

`client`（`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/tabs/DeliverablesTab.tsx`）。

## 复现

```sh
git grep -n -C 4 "ctx\.locale\.bind\|t: data\.t" packages/company-pack/src/client/
```

1. 核对 `vendor/dsh/packages/client/locale/src/client/index.ts:440-464`：`ctx.locale.bind(ns)` 对同一 namespace 缓存并返回完全相同的函数引用；`vendor/dsh/packages/client/ui-renderer/src/client/scoped-slots.tsx:303-317, 639` 在 `locale/change` 时为 `kit.t` 生成新引用以便依赖 `[t]` 的 `useMemo` 失效重算，但 `renderEntry` 把 `...injected` 展开在 `...kit` 之后，允许 `injected.t` 覆盖 `kit.t`。
2. 核对 `packages/company-pack/src/client/index.ts:384`（注入 `t: ctx.locale.bind(COMPANY_NS)`）与 `company-tab-registration.ts:55-65`（`baseHubInject` 注入 `t: data.t`），把引用不变的函数强行塞入 `ArchiveHubTab`/`OpsHubTab` 覆盖掉了槽位动态生成的 `kit.t`。
3. 核对 `packages/company-pack/src/client/tabs/DeliverablesTab.tsx:136, 191-198`：`markdownLabels` 与 `groups` 均以 `[..., t]` 为 `useMemo` 依赖，因此语言热切时 `t` 引用相等导致不会重算。

## 根因与证据

右栏聚合页签注册已按槽声明 `locale: COMPANY_NS`，却又在 `inject` 中手动透传了 `ctx.locale.bind(COMPANY_NS)` 引用不变的函数，把 `ui-renderer` 提供的响应式 `localeSeat` 包装覆盖掉。

## 失败类与同类排查

- 失败类：**`inject` 手写透传覆盖框架响应式 `locale` 代理**。
- 同类排查：HQ 内 `DeliverablesTab` 由全局面板重渲染传进新 `t` 故能刷新；右栏 `sidebar.right.pane.tab` 同注册组的 `OpsHubTab` 与 `ArchiveHubTab` 均中招，且 `keepMounted: true` 放大了失效范围。

## 修复方案与范围

- 移除 `registerCompanyTabs` / `baseHubInject` 中覆盖 `kit.t` 的 `t: data.t` 注入（直接消费 DSH 槽位基于 `locale: COMPANY_NS` 注入并随 `locale/change` 换引用的 `t`，保留测试直接传 prop 的兜底）。
- 零改 `vendor/dsh/`。

## 已修判定

- 右栏保持打开 `ArchiveHubTab`（含未标日期条目）并切换 `zh <-> en` 后，`markdownLabels`、分组标题 `"日期未标"` / `"Undated"` 等所有 `[t]` 派生文本实时切换到新语言。

## 修复证据

- 改动面：`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`
- 红：`baseHubInject` 注入恒定引用 `t: data.t` 覆盖槽位响应式 `kit.t`，热切语言不重算 `useMemo`；运行 `npx vitest run tests/client/tabs/company-tab-registration.spec.ts` 中 `BUG-483` 相关断言红
- 绿：移除静态 `t: data.t` 注入，改由 DSH 槽位按 `locale: COMPANY_NS` 动态传入最新 `t`；同一命令 `npx vitest run tests/client/tabs/company-tab-registration.spec.ts` 全绿
- 提交：commit a6ce9253
