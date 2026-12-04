---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-522：`RoleProfileTab` 按紧凑 roleId 过滤 `motion-ledger.md` 时忽略 `VPE`/`VPS` 缩写与中文角色名，丢失近期动议

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 7235e2b6

## 症状

在点击角色名片打开的 `company-role://<id>` 资源页签中，[company-resources.tsx:732-741](../../../packages/company-pack/src/client/ux/company-resources.tsx#L732-L741) 通过以下逻辑筛选 `.dsh-company/kb/motion-ledger.md` 里该角色参与的近期动议：
`const token = roleId.replace(/-/g, '').toLowerCase()` → 对 `vp-eng` 只匹配 `'vpeng'`、对 `vp-sales` 只匹配 `'vpsales'`。

然而真实动议账本的 `participants` 列经常写入公司缩写（`VPE`、`VPS`——即 `ROLE_SHORT`）或中文角色标签（如 `工程副总裁`、`销售副总裁`、`营销官`），此时 `compact.includes(token)` 全部落空，`RoleProfileTab` 的「近期参与动议」空空如也。

## 运行面

`client`（`packages/company-pack/src/client/ux/company-resources.tsx`）。

## 复现

```sh
sed -n '730,744p' packages/company-pack/src/client/ux/company-resources.tsx
```

1. 在 `.dsh-company/kb/motion-ledger.md` 写入一行 `participants = ceo, VPE, 销售副总裁`。
2. 在客户端分别打开 `company-role://vp-eng` 与 `company-role://vp-sales` 页签：因为 `compact` 分别为 `'ceovpe销售副总裁'`，既不包含 `'vpeng'` 也不包含 `'vpsales'`，两条动议均从 `recentMotions` 消失。

## 根因与证据

[company-resources.tsx:732-738](../../../packages/company-pack/src/client/ux/company-resources.tsx#L732-L738) 只从英文 kebab `roleId` 去连字符派生单个 `token`，未复用 `role-copy.ts` 中的 `ROLE_SHORT`（`VPE`/`VPS` 等）及 `zh`/`en` 角色标签集合做规范化匹配。

## 失败类与同类排查

- 失败类：**单格式 ID 子串匹配漏掉同角色既有缩写与本地化显示名**。
- 同类排查：`RoleBadge.tsx` 已统一使用 `ROLE_SHORT`/`ROLE_COPY`，`RoleProfileTab` 漏接同源别名集合。

## 修复方案与范围

- 由 `ROLE_COPY` / `ROLE_SHORT` 为每个 `roleId` 构造别名 token 集（`roleId` 去连字符、缩写、`zh`/`en` label/short 词条）并在过滤 `motion-ledger.md` 时匹配，补充 `VPE`/`VPS`/中文角色名账本单测。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-resources.tsx`
- 红：`RoleProfileTab` 仅按 `roleId` 去连字符匹配 `motion-ledger.md` 漏掉 `VPE`/`VPS` 与中文名；运行 `npx vitest run tests/client/ux/company-resources.spec.ts` 中 `BUG-522` 相关断言红
- 绿：由 `ROLE_COPY` 与 `ROLE_SHORT` 派生全部别名集匹配参与者行；同一命令 `npx vitest run tests/client/ux/company-resources.spec.ts` 全绿
- 提交：commit 7235e2b6
