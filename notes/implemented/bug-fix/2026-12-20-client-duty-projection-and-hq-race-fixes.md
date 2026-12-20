# Agent Note: 客户端值班投影、HQ 并发竞态与表单边界加固

Status: implemented

> Owns: `packages/company-pack/src/client/contract/viewer-seats.ts#createViewerSeatsStore`
> Pin: `tests/client/wiring/viewer-seats.spec.ts`
> Supersedes: 无

> （2026-12-20）
> 关联：[Part 2 多节点协作 Note](../architecture/2026-12-19-part2-multi-node-ux-and-collaboration-polish.md) · 第一轮全仓审计 Batch C（`BUG-812, 828, 829`）。

## 问题

多节点与日常操作路径在客户端暴露出三类投影反转、竞态与错投缺陷：

- **`duty-*` 主会话劫持与反向漏排**（`BUG-812, 828`）：`duty-*` 会话强制住独立 `duty-workspace`（无 `collaboration.json`），但 `pickCompanySessionTarget`、`pickBaseSessionId` 与 `company-hq.tsx` 的 `sessionSummaryList`/`activeMainRootId`/`pinnedSessionIdRef` 均未排除 `duty-*`，打开或冷启动选中 `duty-*` 即触发 `viewerSeatsStore` 退回单机 `ceo`；反过来 `filterLivePendingByWorkspace`、`summarizeCrossWorkspacePending`、`AttentionTab.tsx` 与 `company-hq.tsx` 又未豁免 `duty-*`，把远端升级提问误报为“其它工作区待办”。
- **席位污染与 HQ 异步竞态**（`BUG-828`）：`viewerSeatsStore.applyText` 遇到损坏 `collaboration.json` 时返回 `false` 却不 reset，导致工作区 A 的多节点席位污染工作区 B；`registerSidebarIdentity` 未处理晚就绪的 `workspaces` 服务；`company-hq.tsx` 的 `await workspaceFileExists` 缺 abort 守卫，五个多节点桶动作处理器缺同步 ref 重入锁、`charterScopeKey` 校验与切换重置。
- **表单注入、错投、归档截断与默认角色回滚**（`BUG-829`）：HQ `request-signoff` 允许签字线含 `::` 或 `--slug=` 劫持后续命令解析，且 `bucketFeedback` 仅在 `overview` 渲染；`InlineCoachingOverlay` 点“先记一笔”按子代理自身角色判 `isSelfRole`，但命令经 `leadOf` 打向 `lead-ceo`，把 `child-cfo` 培养错投为 `ceo`；`useCultivationPanelData` 第二轮硬编码读 `records/<id>.md` 导致归档记录 100% ENOENT 截断；`CuratedPresetSettingsController.makeDefault` 复用更新前的在途 `this.loading`，读回旧 `defaultId` 回滚界面。

## 决定

1. **统一 `isDutySessionId` 正反向分流**（`BUG-812, 828`）：在 `pickCompanySessionTarget`、`pickBaseSessionId`、`sessionSummaryList`、`activeMainRootId` 与 `pinnedSessionIdRef` 统一排除 `duty-*`，保持主会话与席位表锚定 owner 工作区；在 `filterLivePendingByWorkspace`、`summarizeCrossWorkspacePending` 与 `AttentionTab` 统一豁免 `duty-*`，确保远端升级提问正常显示且不计入跨工作区提醒。
2. **席位 store fail-closed 与晚注入补订阅**（`BUG-828`）：`viewerSeatsStore.applyText` 在解析失败时显式重置为 `LEGACY_VIEWER_SEATS` 并返回 `false`；`registerSidebarIdentity` 保留最小测试兼容，并在 `workspaces` 服务缺席时嵌套 `scoped.inject(['workspaces'], ...)` 补齐订阅与同步。
3. **HQ 异步守卫、同步锁与切换重置**（`BUG-828`）：`await workspaceFileExists` 后补 `if (controller.signal.aborted) return`；五个多节点桶处理器共用同步 `bucketBusyRef` 与 `capturedScope` 校验，`charterScopeKey` 变更时重置锁、反馈与表单草稿。
4. **参数校验、可见反馈、真实执行角色、归档路径与世代号**（`BUG-829`）：`handleRequestSignoff` 拒绝含 `::` 或 `--slug=` 的签字线（对称新增 `hq.requestSignoff.invalidLine` `zh`/`en` 键），并在 `cultivation` 高管卡片区顶部渲染 `bucketFeedback`（确保表单提交关闭后成功与报错提示均仍可见）；`register-s1-ux.ts` 向 `InlineCoachingOverlay` 透传 `leadOf`，`isSelfRole` 改按实际执行会话（Lead）角色比对；`useCultivationPanelData` 第二轮复用第一轮记录的 `pathById`；`CuratedPresetSettingsController` 增加 `loadSeq` 世代号并在 `makeDefault` 更新后调 `load({ force: true })`。

## 备选方案

- **在 `registerSidebarIdentity` 顶层强制注入 `'workspaces'`**：被否——会破坏不提供 `'workspaces'` 的最小客户端测试桩；改为嵌套可选 `scoped.inject(['workspaces'], ...)` 兼容晚就绪与缺席两种装配。
- **在 `deliverables-command.ts` 改用 `lastIndexOf('::')` 猜分隔符**：被否——摘要文本本身可能合法包含 `::`，猜切分会破坏摘要语义；改为客户端提交前显式拒绝签字线中的 `::` 与 `--slug=`。
- **在 `viewerSeatsStore.applyText` 失败时保留旧快照以防瞬态闪回**：被否——工作区切换至损坏 `collaboration.json` 时残留旧工作区席位比短暂回退单机视图危险得多（单机写闸仍由 host 侧 fail-closed 兜底）。

## 后果

- 买到：打开 `duty-*` 或过夜冷启动不再崩塌多节点模式；远端升级提问不再丢失或误报跨工作区；损坏席位表切换不再串染；HQ 异步探测中止与双击重入不再覆写数据或双发请求；`child-cfo` 延迟培养、归档记录正文与默认 preset 切换全部回归正确。
- 付出：`viewer-seats.spec.ts` 中旧版“坏文本保留上一快照”断言按 `BUG-828` 新契约更新为重置回 `LEGACY_VIEWER_SEATS`；`locales.ts` 增加 1 条对称中英文案。
- 未覆盖：跨容器真浏览器多节点联动与真模型场景不在本批 keyless 范围；`BUG-813/816/831` 与 `BUG-806/814/815/830` 由 Batch D/E 收口。
- 不改变：`vendor/dsh/` 零字节；单机模式四桶与普通角色会话路由不变。

## 验证

- `pnpm test tests/client/contract/workspace-text.spec.ts tests/client/wiring/viewer-seats.spec.ts tests/client/wiring/attention-source.spec.ts tests/lib/company/charter-docs.spec.ts`：`BUG-812, 828` 红→绿。
- `pnpm test tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/cultivation/cultivation-data.spec.ts tests/client/preset-picker/curated-preset-picker.spec.ts`：`BUG-812, 828, 829` 红→绿。
- 包构建、`pnpm test tests/client`、真浏览器 `checks/lanes/client-load.entry.ts` 与 `checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` / `--lang en` 以及 `pnpm verify && pnpm notes:audit --strict` 在 Commit 1 前实跑。
