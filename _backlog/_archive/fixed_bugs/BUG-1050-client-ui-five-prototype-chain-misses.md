---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1050：BUG-985/986 漏网 5 处 UI 原型链查找可将 Function 传入 t() 崩溃

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c207605c）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit c207605c
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
`TeamToolCard.tsx:186`、`command-views.tsx:61`、`TasksPanel.tsx:136`、`company-panels.tsx`（L112,559） 用普通对象动态下标/`in` 查询外部字符串（如 `constructor`/`toString`），命中原型函数后传入 `t()`。

## 运行面
client（UI）

## 复现
```sh
sed -n '184,190p' packages/company-pack/src/client/ui/TeamToolCard.tsx && sed -n '59,64p' packages/company-pack/src/client/ux/command-views.tsx && sed -n '134,139p' packages/company-pack/src/client/tabs/TasksPanel.tsx && sed -n '110,115p;557,562p' packages/company-pack/src/client/tabs/company-panels.tsx
```

## 根因与证据
第五轮 `BUG-985/986` 修复遗漏的 5 个渲染点。

## 失败类与同类排查
原型链崩溃 / 第五轮同类遗漏。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
统一改用 `Object.hasOwn`（或 `Map`）。

## 已修判定
外部输入 `constructor`/`toString`/`__proto__` 时不把函数传入 `t()`。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/TeamToolCard.tsx`、`packages/company-pack/src/client/ux/command-views.tsx`、`packages/company-pack/src/client/tabs/TasksPanel.tsx`、`packages/company-pack/src/client/tabs/company-panels.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/ui/team-tool-card.spec.ts tests/client/tabs/company-tabs-body.spec.ts` 存在 5 处未用 `Object.hasOwn` 原型链查表
- 绿：5 处全部改用 `Object.hasOwn` 后 `pnpm exec vitest run tests/client/ui/team-tool-card.spec.ts tests/client/tabs/company-tabs-body.spec.ts` 绿
- 提交：commit c207605c
