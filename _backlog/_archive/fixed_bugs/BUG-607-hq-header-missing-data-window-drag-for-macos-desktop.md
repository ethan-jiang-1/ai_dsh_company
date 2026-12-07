---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-607：`CompanyHqPage` 顶栏 `.wk-hq-header` 缺失 DSH 0.2.2 macOS Desktop 必需的 `data-window-drag`，打开总部页时窗口无法拖动

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

在 DSH 0.2.2 macOS Desktop（`html[data-platform="darwin"]`）中打开梦之队总部（`CompanyHqPage`）时，顶部占据标题栏高度的 `.wk-hq-header` 计算样式 `-webkit-app-region` 保持 `initial`（不可拖动）；当左侧边栏收起时，整个窗口顶部不再存在任何可拖动区域，用户无法拖拽移动桌面窗口。

## 运行面

`packages/company-pack/src/client/ux/company-hq.tsx`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ux/company-hq.spec.ts
```

渲染 `CompanyHqPage` 检查 `<header className="wk-hq-header">` 是否带有 `data-window-drag` 属性 → 缺失（对比上游 `vendor/dsh/packages/client/ui-plugin-manager/src/client/PluginManagerPage.tsx:1700` 与 `vendor/dsh/packages/client/web/src/base.css:67-107`）。

## 根因与证据

1. DSH 0.2.2 移除了 frame 级 darwin 窗口拖动（参见升级指南 `window-drag-regions` 与 `vendor/dsh/packages/client/web/src/base.css:67-107`），要求所有占领顶部标题栏的 main 面板顶栏显式声明 `data-window-drag`（同时 `base.css:99-107` 会自动将其内部所有 `button`/`[role="tab"]`/`a`/`input` 排除为 `no-drag`）；
2. `packages/company-pack/src/client/ui/styles.ts:1929-1931` 已为 `:root[data-platform="darwin"] .wk-hq-header` 预留标题栏高度 `var(--dsh-frame-top-clearance, 0px)`，但 `packages/company-pack/src/client/ux/company-hq.tsx:1201` 的 `<header className="wk-hq-header">` 漏加 `data-window-drag=""`。

## 失败类与同类排查

- 失败类：#9 client UI / DSH 0.2.2 Desktop 窗口拖动契约（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：扫描本包注册的全部 `main` 级全局面板（`ctx.panels.register`），仅 `dsh-company-pack/hq`（`CompanyHqPage`）占领全窗顶部标题栏。

## 修复方案与范围

- 在 `packages/company-pack/src/client/ux/company-hq.tsx:1201` 的 `<header className="wk-hq-header">` 补加 `data-window-drag=""`；
- 补充 `BUG-607` 单测断言 `.wk-hq-header` 具备 `data-window-drag` 属性（先红后绿）。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-607` 用例验证 `CompanyHqPage` 渲染出的 `.wk-hq-header` 带有 `data-window-drag` 属性；先红后绿；
- `npx vitest run tests/client/ux/company-hq.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/ux/company-hq.spec.ts`
- 红：`.wk-hq-header` 缺失 `data-window-drag` 属性（1 failed），实跑 `npx vitest run tests/client/ux/company-hq.spec.ts` 失败
- 绿：补齐 `data-window-drag=""` 对齐 DSH 0.2.2 macOS Desktop 窗口拖动契约（29/29 PASS），实跑 `npx vitest run tests/client/ux/company-hq.spec.ts` 全绿
- 提交：commit 01319ad8
