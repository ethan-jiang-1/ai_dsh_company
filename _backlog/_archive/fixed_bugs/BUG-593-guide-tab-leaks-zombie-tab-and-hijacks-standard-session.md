---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-593：DSH 0.2.2 下 `CompanyGuideHub` 切回已打开页签遗留僵尸「开始」页签，且无条件劫持 `standard` 会话原生指南页

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（`CompanyGuideHub` 关闭已切换旧页签，且 `sidebar.right.tab.guide` 链式槽位对 `standard`/工坊返回 `null` 透传原生指南）

## 症状

在 DSH 0.2.2 右栏「开始 / 今日案头」（`sidebar.right.tab.guide`）中存在两处平台契约回归：
1. 当右栏已打开「作战室」或「档案室」后，用户点 `+` 打开新「开始」页签再点击「作战室」卡片，旧「开始」页签不会关闭，在页签条里持续累积僵尸「开始」页签；
2. 在非公司 `standard` 会话中打开右栏「开始」页签，本包通过 `select: () => true` 强行接管并只渲染简化版 `wk-guide-neutral` 列表，导致 `standard` 会话丢失 DSH 0.2.2 原生 `GuideBody` 新增的「更多 / 钉选」控制（`sidebar.right.tab.guide.actions`）、自定义 guide 条目渲染与快捷键徽标。

## 运行面

`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/register-s2-ux.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/ux/company-guide.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts
```

并对照上游 DSH 0.2.2 `vendor/dsh/packages/client/ui-sidebar-right/src/client/tabs/guide/GuideBody.tsx:137-141` 与 `stores.ts:93`（`openTab(kind, { replaceTab: true })` 仅在新建页签时替换，切回已打开页签时不会自动关掉 Guide，须由调用方显式再调 `tab.actions.close()`）。

## 根因与证据

1. `company-guide.tsx:191-193` 中 `openEntry` 只调用 `tab.actions.openTab(kind, { replaceTab: true })`，漏调上游 `GuideBody.tsx:140` 要求的 `tab.actions.close?.()`；
2. `register-s2-ux.ts:107` 在 `sidebar.right.tab.guide` chain 槽注册了无条件 `select: () => true`，未对非公司 `standard` 会话与内嵌培养工坊返回 `false` 透传上游原生 `GuideBody`（反而进入 `CompanyGuideHub` 自己画一个残缺的 `wk-guide-neutral`）。

## 失败类与同类排查

- 失败类：#9 client UI / DSH 0.2.2 `sidebar.right.tab.guide` 链槽透传与关闭契约（`tests/failure-classes.md`）。
- 同类排查：核查 `company-guide.tsx` 中 `openEntry` 与 `openFinal` / `openHq` 行为，以及 `register-s2-ux.ts` 注册点对 `sessions` 与 `isEmbeddedWorkshopSession` 的可观测判别。

## 修复方案与范围

- `company-guide.tsx`：`openEntry` 调用 `tab.actions.openTab(kind, { replaceTab: true })` 后紧跟 `tab.actions.close?.()`（与上游 `GuideBody.tsx:139-140` 完全一致，彻底消灭僵尸「开始」页签）；
- `register-s2-ux.ts`：在 `sidebar.right.tab.guide` chain 槽的 `select` 中判断当前会话是否为非公司预设（`typeof preset === 'string' && preset !== '' && !isRoleId(preset)`）或内嵌培养工坊（`isEmbeddedWorkshopSession(sessionId)`），命中时返回 `null`/`false` **让链槽自然透传给 DSH 0.2.2 原生 `GuideBody`**（保留 0.2.2 原生 More/钉选与快捷键视图），同时保留 `CompanyGuideHub` 组件内联兜底以兼容直接渲染单测；
- 补充 `BUG-593` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-593` 回归用例验证：① 点击 `openEntry` 同时触发 `openTab(kind, { replaceTab: true })` 与 `close()`；② `sidebar.right.tab.guide` chain 槽在 `standard` 会话下 `select` 放手透传上游原生 `GuideBody`，在公司会话下正常渲染「今日案头」；先红后绿；
- `pnpm exec vitest run tests/client/ux/company-guide.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/register-s2-ux.ts`、`tests/client/ux/company-guide.spec.ts`、`tests/client/ux/register-s2-ux.spec.ts`
- 红：改前实跑 `npx vitest run tests/lib/company/charter-docs.spec.ts tests/client/ui/brand.spec.ts tests/client/ux/company-guide.spec.ts tests/client/ux/register-s2-ux.spec.ts` → 4 failed（`BUG-593`：切回已打开页签漏调 `tab.actions.close()` 遗留僵尸开始页签，且 chain `select` 劫持 `standard` 会话原生指南页）
- 绿：补 `tab.actions.close?.()` 且 chain `select` 返回 `null` 放行原生 fallback（经真实 `renderSlotChain` 验证）后复跑 `npx vitest run tests/lib/company/charter-docs.spec.ts tests/client/ui/brand.spec.ts tests/client/ux/company-guide.spec.ts tests/client/ux/register-s2-ux.spec.ts` → 24/24 PASS
- 提交：commit b0114c90
