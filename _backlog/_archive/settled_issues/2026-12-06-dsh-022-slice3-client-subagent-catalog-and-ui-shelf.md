---
status: 已结
opened: 2026-12-06
closed: 2026-12-06
---

# 推敲：DSH 0.2.2 迁移 Slice 3 — Client 数据面切 `subagentCatalog` v3、工具卡适配与 UI 货架过账

> 立卡：2026-12-06 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — Round-1 (`9a4d202d`) 发现 2 Blocker（`running`/`agent-1` 经 `TasksTableView`/`diffActivity`/`memberNames` 同步与 `external`/`one-shot` 目录过滤）及 5 项建议全修后，Round-2 (`9a4d202d`) 独立只读盲审 APPROVE（0 Blocker，`vendor/dsh/` 零改动）
>
> **结论/去向**：note — [`notes/implemented/feature/2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui.md`](../../../notes/implemented/feature/2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui.md)

**问题与期望结果：** 在 DSH `0.2.2` 中，浏览器客户端面临四项实质变化：① `TeamProjection` 彻底删除了 `members` 字段（仅留 `{ enabled, tasks, failure? }`，任务行新增 `ownerName`），本仓 `use-company-data.ts`、`presence.ts`、`board.ts`、`delegation-tree.ts`、`live-matter-desk.tsx`、`cultivation-context-data.ts`、`contextual-actions.tsx` 仍依赖 `agentTeam.members` 渲染团队在场、席位与角色标签；② `TeamToolCard.tsx` 与 `company-turn-tail.tsx` 对 `send_message` / `interrupt_agent` 只读 `args.target`/`args.name`，在 `0.2.2` 新参数 `args.agent` 下抬头会丢失目标名；③ `web-app` 新增 `ui-agent-team` 往输入框模型菜单注入「启用智能体团队」技术开关与关闭确认弹窗，直接冲击 V6.5 董事长零技术噪声工作台；④ 上游已将 `surface-purification.ts` 中的**两项**目标——#3（`conversation.session.header.utilities/open-in-app`）与 #4（`sidebar.workspaces.session.menu.item/session-id`）——双双迁入只增不删的 `ctx.contextMenus`（`MenuRegistry` 无 `priority` 且重名即抛错），原两条 `priority: -1` 遮蔽均已静默失效。期望按已定案的 Owner 决策（D2-UI / D3），完成 Client 全数据面切轨、工具卡兼容、Layer 0 精准瘦身、11 条新出厂行货架收口与双语双主题真浏览器验收。
**当前情况：** 已于 2026-12-06 全部实施落地并通过两轮独立只读盲审（Round-2 `9a4d202d` APPROVE 0 Blocker），`vendor/dsh/` 工作树保持 0 字节改动；5 路 `pnpm typecheck` 0 错、`pnpm lint` 0 错、`pnpm dup` 0 克隆、`pnpm test` 330/330 文件全绿、`pnpm test:checks` 19/19 全绿、`client-load.entry.mjs` 与双语双主题真 Chromium `ui-scene.entry.mjs` ALL PASS、`pnpm verify` 71/72（仅预期暂缓 `vendor-pin`）。
**未决问题：** 无。
**下一步：** 已归档收口，转入 Slice 4。

---

## 范围与排除项

### 纳入本卡（Slice 3 · Client 数据面换轨、工具卡适配与 UI 货架收口）

1. **Client 数据面从 `agentTeam.members` 迁至 `subagentCatalog` v3 + 子会话树**：
   - [packages/company-pack/src/client/data/use-company-data.ts](../../../packages/company-pack/src/client/data/use-company-data.ts)、[packages/company-pack/src/lib/presence/presence.ts](../../../packages/company-pack/src/lib/presence/presence.ts)、[packages/company-pack/src/lib/presence/board.ts](../../../packages/company-pack/src/lib/presence/board.ts)：任务板读 `agentTeam.tasks`（优先展示 `ownerName ?? ownerId`）；在场席位与名册映射改读 `subagentCatalog` v3（`SubagentCatalogEntry`：`id`/`name`/`label`/`mode`）+ `sessions.byId` 子会话树 + `useSessionStatus`（保留对旧日志 `agentTeam.members` 的历史快照降级）；
   - [packages/company-pack/src/lib/delegation/delegation-tree.ts](../../../packages/company-pack/src/lib/delegation/delegation-tree.ts)、[packages/company-pack/src/client/tabs/live-matter-desk.tsx](../../../packages/company-pack/src/client/tabs/live-matter-desk.tsx)、[packages/company-pack/src/client/cultivation/cultivation-context-data.ts](../../../packages/company-pack/src/client/cultivation/cultivation-context-data.ts)、[packages/company-pack/src/client/ux/contextual-actions.tsx](../../../packages/company-pack/src/client/ux/contextual-actions.tsx)：移除对已删 `agentTeam.members` 的依赖，以 `subagentCatalog` v3 `name` + 子会话 `byId[id].projectionValues.agentPreset` 作为权威角色身份源（即便模型漏传 `name` 落成 `agent-1`，UI 仍准确展示真实高管职衔）；
   - **打包红线**：`packages/company-pack/tsdown.config.ts` 中 `@deepseek-ai/dsh-agent-team/client` 与 `@deepseek-ai/dsh-subagent/client` 严格保持 `import type`（不新增 runtime value 导入），不触碰浏览器模块表边界。
2. **工具卡、回合尾卡与浏览器场景夹具适配**：
   - [packages/company-pack/src/client/ui/TeamToolCard.tsx](../../../packages/company-pack/src/client/ui/TeamToolCard.tsx) 与 [packages/company-pack/src/client/ux/company-turn-tail.tsx](../../../packages/company-pack/src/client/ux/company-turn-tail.tsx)：`send_message` 与 `interrupt_agent` 优先读取 **`args.agent`**（回落兼容历史日志 `args.target`/`args.name`）；`spawn_teammate` 保留只读历史渲染并补齐 `subagent`/`subagent_fork` 与命名 VP 工具协同展示；
   - 同步更新 `checks/lanes/ui-scene.entry.mjs`（L191–202 补覆盖 `args.agent` 与历史兼容回落）、`tests/client/ui/team-tool-card.spec.ts` 与 `tests/client/ux/company-turn-tail.spec.ts`。
3. **Layer 0 净化与 `0.2.2 web-app` 新增出厂行货架收口（D2-UI · D3）**：
   - **D2-UI**：在 `packages/company-pack/cordis.patch.yml` 声明禁用 `ui-agent-team`（`- id: ui-agent-team` / `disabled: true`；已实证零下游 `inject` 依赖），隐藏模型菜单「启用智能体团队」开关、禁用确认弹窗与重复 `TeamBoard`；同步更新 `tests/ui/ui-surface.spec.ts`；
   - **D3**：更新 [packages/company-pack/src/client/ux/surface-purification.ts](../../../packages/company-pack/src/client/ux/surface-purification.ts) 与 `tests/client/ux/surface-purification.spec.ts`——**同时移除已迁入 `ctx.contextMenus` 的两条空转遮蔽（#3 `conversation.session.header.utilities/open-in-app` 与 #4 `sidebar.workspaces.session.menu.item/session-id`）**，保留仍生效的 #1（`open-document`）与 #2（`developer-tools`）零 CSS 遮蔽；保留 `ui-open-in-app`（保文档预览本机打开）；
   - 真 Chromium 核对 `ui-context-menu`（右键与 `...` 菜单均工作正常，包括 `SessionRowHqMenuItem` 与 `dsh-company-pack/tab-actions`）、Header More 菜单（`session-log-download` 禁用后的其余条目干净无异常）、`message-quotes`、`ui-file-actions`、`ui-file-drag`、`office-kit`，以及 macOS Desktop `window-drag-regions`（确认 `CompanyHq` 共享 `Modal` 与浮出面板不阻断页头拖拽）。
4. **客户端全量测试与契约更新**：
   - 同步更新 `tests/client/**`（含 `company-panel-contract-generator.spec.ts`、`company-client-composition.spec.ts`、`company-client-lifecycle-and-surface.spec.ts`、`company-data-lifecycle.spec.ts`、`company-tabs-body.spec.ts`、`cultivation-context-data.spec.ts`）与 [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md)、[docs/contracts/data-model.md](../../../docs/contracts/data-model.md)。

### 明确排除项

- **严禁改动 `vendor/dsh/` 任何字节**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
- 不动 Host 委派模型与团队 Skill（归 Slice 2）；
- 不重录 5 组 `snapshots/replay/`、不改 `pin.mjs` / `AGENTS.md` / `compat-tags.json` 与发版（归 Slice 4）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同：[client-ui.md](../../../docs/contracts/client-ui.md)、[data-model.md](../../../docs/contracts/data-model.md)；
  - `pnpm notes:for` 命中主 owner：`notes/implemented/feature/2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md`（`Owns: surface-purification.ts#registerLayer0SurfaceShadows`）与 `notes/implemented/feature/2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk.md`（`companySessionPulse` / `live-matter-desk`），须在交付 Note 中清晰标注局部演进关系；
  - `notes/rejected/` 全目录（5 篇）：无冲突禁区；
  - 上游源码实证：`vendor/dsh/packages/client/ui-context-menu/src/client/registry.ts:30-34`、`vendor/dsh/packages/client/ui-open-in-app/src/client/session-open-with.ts:44-50`、`vendor/dsh/packages/client/ui-agent-team/src/client/mount.ts:27-71`、`vendor/dsh/packages/subagent/subagent/src/catalog.ts:120-140`。

---

## 方案与取舍

- **`subagentCatalog` v3 + `agentPreset` 双源身份解析**：`subagentCatalog` v3 给同级唯一短名 `name`，子会话 `byId[id].projectionValues.agentPreset` 给引擎真实角色；完整替代已删 `agentTeam.members`，且即便模型漏传 `name` 也不露出 `agent-1`。
- **禁用 `ui-agent-team` 前端壳（D2-UI）+ 撤两条死遮蔽守零 CSS（D3）**：拒绝脆弱 CSS hack 覆盖 `ctx.contextMenus`，拒绝留着不干活的死遮蔽骗人；保留原生后端与投影，界面干净且抗升级漂移。
- **遵循 `company-ui-change-definition` 六轴验收**：状态、几何、隔离、交互、缝隙、Vendor 边界全检，真 Chromium 跑通 `zh`/`en` × `light`/`dark`。

---

## 事实与读者

- **事实（新增/修改）**：Client 团队名册数据源切 `subagentCatalog` v3、`TeamToolCard` `args.agent` 优先解析、`ui-agent-team` 禁用声明、Layer 0 移除 #3/#4 两条失效遮蔽并保留 #1/#2、11 条新出厂行货架结论。
- **唯一入口**：`packages/company-pack/src/client/data/use-company-data.ts`、`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`packages/company-pack/src/client/ui/TeamToolCard.tsx`、`packages/company-pack/src/client/ux/surface-purification.ts`、`docs/contracts/client-ui.md`。
- **读载体 / 写载体**：纯只读消费 DSH `sessions` store（`projectionsBySession` / `byId`）与 `tool.call.toolview` wire block，零新增写盘路径。
- **环境坏法**：① 历史旧会话可能只有 `agentTeam` 无 `subagentCatalog` v3 `name`（需保兼容回落，不崩不空）；② 禁用 `ui-agent-team` 不可影响 `dsh.client.inject`；③ 不可在客户端引入 `@deepseek-ai/dsh-agent-team/client` 的非 type 运行时值导入。

---

## 抽象度

- **换公司要改吗？** → 不会（`subagentCatalog` v3 折树与 `args.agent` 工具卡是纯机制适配）。
- **换产品类型要改吗？** → 不会。
- **换做法要改吗？** → 不会。
- **只有机制本身变才改吗？** → 是（仅随 DSH 客户端投影、工具参数与 Slot 机制变更）。
- **第二消费者**：作战室（`OpsHubTab`）、委派流（`DelegationFlowPanel`）、培养上下文（`cultivation-context-data`）与快捷动作（`contextual-actions`）4 处共同消费统一的 `subagentCatalog` v3 身份解析。
- **搬家成本**：低（集中于 `src/lib/delegation/`、`src/lib/presence/` 与 `src/client/` 消费端）。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm typecheck && pnpm test` | 全量 0 错、Client 全量 spec 全绿（含 `subagentCatalog` v3 身份、`args.agent` 工具卡、历史旧会话回落、`surface-purification` 2 项存活正负例） | 读已删 `agentTeam.members`、未读 `args.agent` 或残留已死 #3/#4 断言时必红 |
| `source tools/dev/env.sh && node checks/lanes/client-load.entry.mjs` | 浏览器加载 `lib/client.js` 零 console error、零悬空 inject、`ui-agent-team` 已禁用 | 禁用包破坏 `dsh.client.inject` 或模块表报错即红 |
| `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check && node checks/lanes/ui-scene.entry.mjs --isolated --lang en` | 真 Chromium 中英双语 × 浅深双主题渲染通过，无文字截断、右键与 `...` 菜单（`SessionRowHqMenuItem` / `tab-actions` / Header More）正常、`pageerror=0` | `ui-context-menu` 回归、模型菜单露出技术开关或 `pageerror > 0` 即红 |
| `pnpm verify` | 71/72 全绿（仅剩 `vendor-pin` 待 Slice 4），含 `ui-expected-freshness` / `client-halves` / `src-layering` / `preset-row-deps` | 货架行与依赖镜像不一致即红 |

---

## 落地证据

- **红→绿测试资产前置**：
  - `delegation-tree.spec.ts`、`cultivation-context-data.spec.ts`、`team-tool-card.spec.ts` 4 条新断言先红后绿；补齐 `company-data-lifecycle.spec.ts`、`contextual-actions.spec.ts`、`presence-board.spec.ts` 与 `company-panels.spec.ts`（`running` 态、`external`/`one-shot` 目录过滤、屏蔽 `agent-1`、`args.agent` 优先与历史兼容）。
- **全量验证**：
  - `node tools/dev/build-client.mjs` PASS；
  - `pnpm typecheck`（5/5 = 0 errors）、`pnpm lint`（0 errors，`company-static-audit` 0 violations）、`pnpm dup`（0 clones）；
  - `pnpm test`（330/330 文件全绿）、`pnpm test:checks`（19/19 PASS）、`pnpm notes:audit --strict`（0 hard findings）；
  - `source tools/dev/env.sh && node checks/lanes/client-load.entry.mjs`（ALL PASS）；
  - `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check` 与 `--isolated --lang en`（真 Chromium 双语双主题 ALL PASS，`consoleProblems=[]`/`exceptions=[]`/`leakedCount=0`）；
  - `pnpm verify`（71/72 PASS，仅预期暂缓 `vendor-pin`）；`git -C vendor/dsh status --porcelain` 空（0 字节改动）。
- **独立盲审**：Policy §P5 无历史上下文独立只读子代理两轮盲审（`9a4d202d`）——Round-1 发现 2 Blocker（`presenceStatusFromPhase('running')` + `memberDisplayKey` 全消费面统一与 `synthesizeTeamViewFromCatalog` 过滤 `external`/`one-shot`）及 5 项建议全修后，Round-2 **APPROVE（0 Blocker）**。
- **毕业去向**：[notes/implemented/feature/2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui.md](../../../notes/implemented/feature/2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui.md)。

---

## 关闭条件

Slice 1–2 已结、本卡全部验收标准绿灯（含真 Chromium 中英双语 × 浅深双主题验收）、更新 `docs/contracts/client-ui.md` / `docs/contracts/data-model.md`、经 Policy §P5 无历史上下文独立只读子代理盲审 0 Blocker 并落 `notes/implemented/feature/` Note 后归档。
