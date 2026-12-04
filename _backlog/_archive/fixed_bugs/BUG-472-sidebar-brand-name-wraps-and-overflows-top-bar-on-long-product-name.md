---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-472：侧栏品牌词标 `DreamTeamBrandName` 缺单行省略与溢出约束，长 `productName` 多行撑破顶栏（`top: -12px`, 高度 96px）

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit d9edecdc

## 症状

当公司盘 `.dsh-company/kb/company.md` 的 `productName` 较长（例如真实多词企业产品名 `"Beta Super Long Enterprise Workspace Platform Name 2026"`，56 字符）时，左侧边栏顶部的品牌徽标与词标区（设计高度 `24px`）：
- `DreamTeamBrandName` 将整串名称无截断折行成了 4 行（高 `96px`），垂直方向上超出并顶出视口顶部（实测 `top: -12px`, `height: 96px`），与图标及顶栏边缘发生挤压裁切，且没有 `title` 悬浮完整提示。

## 运行面

`client`（`packages/company-pack/src/client/ui/Brand.tsx`、`packages/company-pack/src/client/ui/styles.ts`）。

## 复现

```sh
git grep -n -C 4 "DreamTeamBrandName" packages/company-pack/src/client/
```

1. Playwright E2E 实测（`ws-beta` 配置 `productName: "Beta Super Long Enterprise Workspace Platform Name 2026"`，1280×840 桌面视口）：检查 `[data-slot="sidebar.brand.name"] > span`，实测 `rect = { x: 48, y: -12, width: 184, height: 96, top: -12, bottom: 84 }`（对比短名称 `ws-alpha` 的父按钮仅 `24px` 高、位于 `y: 24..48`），`title` 属性为 `null`。
2. 核对 `packages/company-pack/src/client/ui/Brand.tsx:24-29`：`DreamTeamBrandName` 仅返回裸 `<span>{useBrandLabel(t, identityStore)}</span>`，既没有类名也没有 `title` 属性，`styles.ts` 中亦没有任何针对 `.wk-sidebar-brand-name` 或 `[data-slot="sidebar.brand.name"]` 的 `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;` 约束。

## 根因与证据

假设 `productName` 始终是 2~4 个字的短词组，未比照 `StrategyButton`（`styles.ts:904` `.wk-strategy-button-label` 加单行 ellipsis 与 `title` 补全）对侧栏顶部品牌槽做溢出收敛。

## 失败类与同类排查

- 失败类：**长文本容器溢出 / 缺单行省略与无障碍 `title`**。
- 同类排查：`Brand.tsx` 的 `DreamTeamHeroMark` 在 `.wk-hero-title-group` 中处居中大展示区允许换行（`styles.ts:421`），唯侧栏窄 header 处的 `DreamTeamBrandName` 毫无溢出限制。

## 修复方案与范围

- 在 `DreamTeamBrandName` 为渲染 `<span>` 加上专属类名与 `title={label}`，并在 `styles.ts` 中约束 `min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`（不突破 `24px` 顶栏高度）。
- 零改 `vendor/dsh/`。

## 已修判定

- 在 `productName` 为 56 字符英文长串的部署中，侧栏品牌 `<span>` 高度保持单行不撑破顶栏（`top >= 0`、`height <= 28px`），文字超出时以省略号收口并可通过 `title` 查看全名。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/Brand.tsx`、`packages/company-pack/src/client/ui/styles.ts`
- 红：`DreamTeamBrandName` 无 `.wk-sidebar-brand-name` / `title` 且 `styles.ts` 无单行溢出省略规则，运行 `npx vitest run tests/client/ui/brand.spec.ts` 中 `BUG-472` 用例红
- 绿：补充 `className="wk-sidebar-brand-name"`、`title={label}` 与单行 ellipsis CSS 约束，同一命令 `npx vitest run tests/client/ui/brand.spec.ts` 全绿
- 提交：commit d9edecdc
