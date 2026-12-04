---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-469：`openCultivation` 在无有效公司主会话时仍发布孤立意图并弹成功 Toast，造成后续跨盘延迟误触

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit a99be0ca

## 症状

当公司盘没有任何未归档的公司主会话（例如只打开了一个 `final.md` 预览或只剩已归档会话，`primarySession === undefined`）时，点击文档预览头部的「发起复盘培养」等入口调用 `openCultivation`：
1. 页面打开 HQ →「培养工坊」后实际处于 `hq.cultivationWaiting` 空等待态（表单根本未渲染，无法发起）；
2. 但系统仍立刻弹出绿色成功 Toast「已进入培养工坊（来源：...）」造成假成功错觉；
3. 更隐蔽的是 `composeIntentStore` 里的这条未消费意图长期滞留内存，直到未来用户在**任何时间甚至切换工作区**打开有效公司会话并访问培养工坊时，表单会突然自动弹出并预填当时那份毫无关系的旧文件/消息背景。

## 运行面

`client`（`packages/company-pack/src/client/ux/register-s1-ux.ts`、`client/index.ts`、`client/cultivation/compose-intent-store.ts`、`client/ux/company-hq.tsx`）。

## 复现

```sh
git grep -n -C 8 "toast\.cultivationDraft" packages/company-pack/src/client/ux/register-s1-ux.ts
```

1. 核对 `packages/company-pack/src/client/ux/register-s1-ux.ts:165-176`：无论是否存在可用公司会话（也不检查目标会话与 HQ `primarySession` 是否同一工作区），直接 `composeIntentStore.publish` + `openHq('cultivation')` + 弹 `toastSource.notify(..., 'success')`。
2. 核对 `packages/company-pack/src/client/ux/company-hq.tsx:429-431`：`mainSessionId === undefined` 时直接渲染 `hq.cultivationWaiting` 文本，不渲染 `CultivationBoard` / `CultivationCompose`，致使意图从未被消费。

## 根因与证据

全局单例 `composeIntentStore` 只发布不设过期/作用域校验，触发端未验证 HQ 培养工坊当前是否具备可承接上下文的活跃公司会话便提前报喜。

## 失败类与同类排查

- 失败类：**无目标就绪守卫的 Fire-and-Forget 跨页意图存储 + 虚假成功 Toast**。
- 同类排查：`deliverablesFocusStore`（`deliverables-focus-store.ts`）若 `CompanyArchive` 挂载前无对应工作区条目也会滞留，但只在 DeliverablesTab 匹配 `entry.dir === target` 才消费高亮，影响面窄于带 `viewerRole`/表单副作用的 `composeIntentStore`。

## 修复方案与范围

- `composeIntent` 增加来源作用域或短失效判定（若切出源工作区/逾期未消费则丢弃）；
- `openCultivation` 在无可用公司主会话时给出提示性引导（info/warning）而非 `success` Toast，并不留下跨工作区未过期幽灵意图。
- 零改 `vendor/dsh/`。

## 已修判定

- 无可用公司主会话时触发 `openCultivation` 不弹误导性 `success` Toast，不遗留跨工作区延迟自动弹出的培养表单意图。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/ux/register-s1-ux.ts`、`packages/company-pack/src/client/index.ts`
- 红：无活跃非归档公司主会话时仍 `publish` 孤立意图并弹 `success` Toast（`client/index.ts` 分支还漏 `archivedSessionIds`），运行 `npx vitest run tests/client/ux/contextual-actions.spec.ts tests/client/company-client-composition.spec.ts` 中 `BUG-469` 用例红
- 绿：共用 `archivedSessionIdsFromContext` + `hasActiveCompanySession` 拦截并在缺会话时 `composeIntentStore.clear()` 且提示 `toast.cultivationNeedSession`（前序提交 `98aad91d`，全链路闭环 `a99be0ca`），同一命令 `npx vitest run tests/client/ux/contextual-actions.spec.ts tests/client/company-client-composition.spec.ts` 全绿
- 提交：commit a99be0ca
