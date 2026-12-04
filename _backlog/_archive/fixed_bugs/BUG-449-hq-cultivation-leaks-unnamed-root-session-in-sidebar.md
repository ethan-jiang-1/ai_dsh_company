---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-449：HQ 培养工坊新建的内嵌培养对话会作为 `"未命名"` 顶级根会话暴露并污染左侧工作区边栏

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit a99be0ca

## 症状

在 Dream Team 总部（HQ）→「培养工坊」标签点击「启动培养对话」后，右侧虽内嵌渲染培养聊天框，但左侧工作区会话列表会立刻多出一条标题为 `"未命名"`、`刚刚` 的顶级普通根会话。用户回到主聊天界面后容易误点进入被当成普通对话的工坊会话，且刷新页面后内存态 `knownCultivationIds` 失去当前进程外识别能力。

## 运行面

`client`（`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/workshop-sessions.ts` 及关联会话创建机制）。

## 复现

```sh
git grep -n -C 5 "sessions.create" packages/company-pack/src/client/ux/company-hq.tsx
```

1. Playwright E2E 实测：打开 `ws-alpha` 的 `ceo` 主会话并进入 HQ →「培养工坊」；记录启动前左侧会话行，点击「启动培养对话」。
2. 待内嵌培养会话就绪后，检查 `[data-slot="sidebar.session.row"]` 行文本：`sidebarRowsAfter` 在第 2 行新增 `"未命名刚刚"`。
3. 核对源码 `packages/company-pack/src/client/ux/company-hq.tsx:404-409`：直接调用 `sessions.create({ cwd, ...(viewerRole === null ? {} : { agentPreset: viewerRole }) })` 创建标准顶级根会话，且仅把 ID 写入进程内存集合与单端 `localStorage`（仅驱动内部嵌入识别），左侧工作区树照常展示该会话。

## 根因与证据

HQ 培养工坊使用普通根会话接口 `sessions.create` 创建会话，该会话持久化在工作区目录并在左侧工作区列表公开枚举，既没有上游子/隐藏会话标识机制，也没有在工作区边栏做持久化的来源标记过滤或统一收口机制。

## 失败类与同类排查

- 失败类：**UI 结构边界泄漏 / 内嵌内部会话污染主导航**。
- 同类排查：`company-hq.tsx:221-232` 的 `readKnownCultivationIds` 仅靠解析 `localStorage` 中 `dsh-company-hq-cultivation:*` 的已知值并在客户端 `sessionSummaryList` 过滤 HQ 自身视图，而左侧原生边栏与多标签/重装浏览器场景均直接读取工作区持久会话列表。

## 修复方案与范围

- 评估并采用 DSH 原生支持的会话隐藏/命名/子会话或专用标识方案，使内嵌培养工坊会话在创建时带有明确可区分标题/元数据且不以 `"未命名"` 顶级空白对话污染用户主工作区边栏（或提供清晰折叠/归类而不混入普通对话）。
- 若需调整会话创建能力边界，先核对 `vendor/dsh/` 现有契约再定方案（零改 `vendor/dsh/`）。

## 已修判定

- 在 HQ 点击「启动培养对话」后，左侧工作区会话列表不新增裸露的 `"未命名"` 顶级普通对话行，或经明确规范隔离/标识后重启刷新仍稳定一致；
- 原有的 `isEmbeddedWorkshopSession` 与重连持久化功能保持正常。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/workshop-sessions.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/index.ts`
- 红：新建培养工坊会话既未命名（显示为 `"未命名"`）也未注入侧栏隐藏规则，运行 `npx vitest run tests/client/ux/company-hq.spec.ts` 中 `BUG-449` 用例红
- 绿：创建即持久化命名为 `[培养工坊] <role>`/`[Workshop] <role>`，按 title + storage 识别并在 `workshop-sessions.ts` 按 owner 维护 `#wk-hidden-workshop-rows`（关闭 HQ 卸载不误删 `'title'` 持有样式，补于 `a99be0ca`，前序提交 `98aad91d`），同一命令 `npx vitest run tests/client/ux/company-hq.spec.ts` 全绿
- 提交：commit a99be0ca
