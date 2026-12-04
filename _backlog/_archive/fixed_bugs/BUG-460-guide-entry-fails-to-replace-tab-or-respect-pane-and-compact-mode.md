---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-460：`sidebar.right.tab.guide.entry` 未走原窗格替换打开且无视紧凑模式描述折叠规则

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit d9edecdc

## 症状

在右侧边栏通过 `+` 打开原生指南页签（Guide Tab，含内置页面入口与公司扩展入口）后，点击「Dream Team 作战室」或「Dream Team 档案室」入口时：
1. 与原生 Files/Browser 入口“在当前窗格原地替换掉指南页签”不同，公司扩展入口不会关闭/替换指南页签，而是在旁边新增一个页签并留下多余的指南页签；
2. 当指南页签位于次级分栏或浮出窗格时，点击公司入口会被打开到 `activeDockPaneId` 主 dock 窗格，而非用户点击所在的指南页签原窗格；
3. 当右栏指南总入口数 `> MAX_DESCRIBED_ENTRIES`（`4`）时，上游故意不传 `description` 以紧凑展示，但 `tab-icons.tsx` 强制回 fallback 描述文案导致排版与原生卡片不齐。

## 运行面

`client`（`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/ui/tab-icons.tsx`）。

## 复现

```sh
git grep -n -C 4 "guide\.entry\|openTab(kind" packages/company-pack/src/client/tabs/company-tab-registration.ts packages/company-pack/src/client/ui/tab-icons.tsx
```

1. 核对上游契约 `vendor/dsh/packages/client/ui-sidebar-right/src/client/tabs/guide/GuideBody.tsx:141-153` 与 `service.ts:420-450`：上游向 `sidebar.right.tab.guide.entry` 传入 `hookContext: useTabInfo` 以便入口通过 `tab.actions.openTab(kind, { replaceTab: true })` 在自身所在窗格替换打开；且超出 `MAX_DESCRIBED_ENTRIES`（4）时不传递 `description`。
2. 核对 `packages/company-pack/src/client/tabs/company-tab-registration.ts:127-129`：硬注入 `openTab = (kind: string) => { scoped.sidebarRight.openTab(kind) }`，既未接收 `useTabInfo`，也未传 `{ replaceTab: true }`。
3. 核对 `packages/company-pack/src/client/ui/tab-icons.tsx:252`：无条件写 `props.description ?? copy.description`，绕过上游省略控制。

## 根因与证据

扩展指南入口绕开上游 `useTabInfo` 窗格动作上下文而改调全局 `sidebarRight.openTab`，同时未区分“宿主明确传 `undefined`（折叠）”与“缺省文案”，导致行为和密度与原生指南卡分叉。

## 失败类与同类排查

- 失败类：**上游槽位运行时合同（`useTabInfo` / `replaceTab` / `MAX_DESCRIBED_ENTRIES`）未对齐**。
- 同类排查：`sidebar.right.tab.guide.entry` 为唯一注册指南入口处。

## 修复方案与范围

- `CompanyGuideEntry` 消费槽位上下文 `useTabInfo`（若存在优先调 `actions.openTab(kind, { replaceTab: true })`，无 `useTabInfo` 时才退回注入回调），仅在 `props.description !== undefined` 时渲染描述（在注册元数据声明描述，交由 `GuideBody` 决定何时下发）。
- 零改 `vendor/dsh/`。

## 已修判定

- 在右栏任意窗格的 Guide 页签点击「Dream Team 作战室 / 档案室」时，原 Guide 页签在同一窗格被原地替换为目标页签；入口超 4 个时描述显隐与原生入口一致。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/tab-icons.tsx`
- 红：扩展指南入口未消费 `useTabInfo.tab.actions.openTab(kind, { replaceTab: true })` 且有 `entryId` 时强制回退描述，运行 `npx vitest run tests/client/tabs/company-tab-registration.spec.ts` 中 `BUG-460` 用例红
- 绿：增加 `GuideEntryWithTabInfo` 消费原窗格动作且有 `entryId` 时尊重宿主省略 `description`，同一命令 `npx vitest run tests/client/tabs/company-tab-registration.spec.ts` 全绿
- 提交：commit d9edecdc
