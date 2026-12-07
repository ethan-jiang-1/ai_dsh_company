# Agent Note: DSH 0.2.2 Slice 3 —— Client 数据面迁 `subagentCatalog` v3、工具卡适配与 Layer 0 货架收口

Status: implemented

> Owns: packages/company-pack/src/lib/presence/presence.ts#synthesizeTeamViewFromCatalog
> Pin: tests/client/contract/company-data-lifecycle.spec.ts
> Supersedes: 部分 notes/implemented/feature/2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md

## 问题

DSH `0.2.2` 对浏览器客户端带来四项实质性变更：

1. `TeamProjection` 彻底移除 `members` 字段（仅保留 `{ enabled, tasks, failure? }`，任务行携带 `ownerId`/`ownerName`），依赖 `agentTeam.members` 的客户端数据面（`use-company-data.ts`、`presence.ts`、`board.ts`、`delegation-tree.ts`、`live-matter-desk.tsx`、`cultivation-context-data.ts`、`contextual-actions.tsx`）若不换轨，团队在场与角色身份会丢失；
2. `send_message` 与 `interrupt_agent` 工具入参由 `args.target` 改为 `args.agent`，`TeamToolCard.tsx` 原读取路径会导致抬头退回泛称「成员」；
3. `web-app` 内置新增 `ui-agent-team`（向输入框模型菜单注入「启用智能体团队」技术开关、关闭确认弹窗与重复 `TeamBoard`），破坏 V6.5 董事长零技术噪声工作台；
4. 上游将 `surface-purification.ts` 原 4 项遮蔽中的 #3（`conversation.session.header.utilities/open-in-app`）与 #4（`sidebar.workspaces.session.menu.item/session-id`）迁入只增不删的 `ctx.contextMenus`，原两条 `priority: -1` list-slot 遮蔽已静默空转。

## 决定

1. **Client 团队名册统一由 `subagentCatalog` v3 + 子会话真实 `agentPreset` 合成**：
   - 在 `packages/company-pack/src/lib/presence/presence.ts` 新增 `synthesizeTeamViewFromCatalog`，当 `agentTeam.members` 缺席时从 Lead 的 `subagentCatalog` v3 与 `sessions.byId` 合成 Lead + 子代理在场名册（保留历史 `agentTeam.members` 快照兼容）；`board.ts` 与 `teamWithEventTasks` 同步读取 `ownerName`/`ownerId` 并防泄漏自动生成的 `agent-1`；
   - `use-company-data.ts` 保持 `@deepseek-ai/dsh-agent-team/client` 仅 `import type`（零新增 runtime value 导入，守住 `tsdown` 浏览器模块表边界），从 `sessions` store 结构化读取 `subagentCatalog` 与 `byId`；
   - `delegation-tree.ts`、`live-matter-desk.tsx`、`cultivation-context-data.ts`、`contextual-actions.tsx` 统一以子会话真实 `agentPreset` 与 `subagentCatalog` v3 `name` 为权威身份源（自动 `agent-N` 不外泄，保留历史 `agentTeam.members` 降级）。
2. **`TeamToolCard` 优先读 `args.agent` 并兼容历史日志**：`send_message` / `interrupt_agent` 优先读 `args.agent`，回退 `args.target`/`args.name`；`checks/lanes/ui-scene.entry.mjs` 补齐 `args.agent` 种子覆盖。
3. **Layer 0 精准瘦身（D2-UI · D3）**：
   - `packages/company-pack/cordis.patch.yml` 显式禁用 `ui-agent-team`（零下游 `inject` 依赖，Host `agent-team` 服务与 `agentTeam` 投影不受影响）；
   - `packages/company-pack/src/client/ux/surface-purification.ts` 撤除已空转的 #3/#4 两条死遮蔽，仅保留真实生效的 #1（`settings.action/open-document`）与 #2（`settings.general.item/developer-tools`），继续保留 `ui-open-in-app` 服务右栏交付物预览并严守零 CSS 遮蔽红线。

## 备选方案

- **用 CSS `display: none` 隐藏 `ctx.contextMenus` 里的 `open-in-app`/`session-id`**：违反 V6.5 零 CSS 遮蔽纪律且极易随上游 DOM 重构脆裂，故否决（D3）。
- **整行禁用 `ui-open-in-app`**：会连带破坏右栏 `.dsh-company/deliverables/.../final.md` 交付文档的本机打开能力，故否决。
- **在客户端 runtime 导入 `@deepseek-ai/dsh-subagent/client`**：会扩大浏览器模块表依赖面且不需要运行时值；改用 `SessionsStoreLike` 结构型声明，零打包膨胀。

## 后果

- **正面**：DSH `0.2.2` 下无 `agentTeam.members` 的新会话与 `0.2.1` 历史会话日志均可正确呈现高管席位、委派树、培养候选与消息级动作；模型漏传 `name` 落成 `agent-1` 时界面仍展示真实高管职衔；模型菜单零技术噪声且无死遮蔽残留。
- **约束**：因 #3/#4 已进入上游只增不删 `ctx.contextMenus`，在本包零改 `vendor/dsh/` 前提下不再通过 slot 遮蔽隐藏它们；若未来上游为 `ctx.contextMenus` 增加隐藏/过滤契约，可按需重新接入。

## 验证

- 合成名册与数据面生命周期：`tests/client/contract/company-data-lifecycle.spec.ts`、`tests/lib/delegation/delegation-tree.spec.ts`、`tests/client/cultivation/cultivation-context-data.spec.ts`、`tests/client/ux/contextual-actions.spec.ts`。
- 工具卡与 Layer 0 净身：`tests/client/ui/team-tool-card.spec.ts`、`tests/client/ux/surface-purification.spec.ts`、`tests/ui/ui-surface.spec.ts`、`tests/client/company-client-composition.spec.ts`、`tests/client/company-client-lifecycle-and-surface.spec.ts`。
- 真实浏览器加载与双语双主题布局：`checks/lanes/client-load.entry.mjs`、`checks/lanes/ui-scene.entry.mjs`。
