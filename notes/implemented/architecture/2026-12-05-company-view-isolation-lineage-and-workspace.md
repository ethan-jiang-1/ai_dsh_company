# Agent Note: 公司视图隔离 — 沿父链判公司根、归档展开与工作区 cwd 收口

Status: implemented

> Owns: `packages/company-pack/src/client/contract/workspace-text.ts`
> Pin: `tests/client/contract/workspace-text.spec.ts`
> Supersedes: 无

> （2026-12-05）

## 问题

`standard` 会话、`subagent` 子代理、已归档父会话与次工作区四类边界在同一批 UI/UX 缺陷里再次以不同症状复发（`BUG-549`/`547`/`558`/`563`，同族前科 = `BUG-450`/`473`/`438`/`323`）。根因不是某一个调用点写错，而是「公司视图包含哪些会话」缺少一个沿会话谱系与工作区统一收口的读模型：

1. 判定子代理时只看它自身继承的 `agentPreset`：公司父会话下的 `subagent`/`standard` 子代理被当成非公司会话，待办从 HQ、待办页签与合并角标同时隐身（`BUG-558`）。
2. 已归档集合只用上游 `archiveSession` 记录的根会话 id，不沿 `parentId` 展开：归档父会话名下的子代理待办继续泄漏（`BUG-563`）。
3. 活体待办不带工作区过滤：异盘工作区的审批/问询直接进本盘 HQ 与合并角标；工作区未知时又默认「都在本盘」fail-open（`BUG-563`）。
4. `@` 角色补全源不看会话预设，`standard` 会话泄漏公司角色语义（`BUG-549`）。

## 决定

把「会话是否属于公司视图」收敛为 `workspace-text.ts` 的四个共享原语，HQ 总览、`AttentionTab`、合并待办角标与 `@` 角色源共用同一判据：

1. `collectNonCompanySessionIds` 沿 `parentId`/`parentSessionId` 父链找根会话，只有根本身是公司角色（`isRoleId`）且未被排除时，子代理才留在公司视图；根缺失或非公司 → 整链 fail-closed 排除。
2. `expandArchivedSessionIds` 把 `archivedSessionIds` 沿父链向子代理展开；归档父会话的整棵子树退出所有公司消费面。
3. `sessionCwdOf` 沿父链解析会话工作区（子代理继承父会话 `cwd`）；`filterLivePendingByWorkspace` 以当前主会话（HQ 主会话 → mainView 兜底）的 `cwd` 收口活体待办。HQ 总览在工作区未知时 fail-closed 返回空集；`AttentionTab` 在冷启动尚未解析 cwd 时保留本会话活体条目（其边界文案已声明「只覆盖本会话」），已知 cwd 时仍做跨盘收口。
4. 委派树以父会话 `agentTeam.members[].name` 覆盖继承的 `agentPreset`，并把 `lead`/`ceo` 归属从 `DagTab` 的 depth>0 回落中排除（`BUG-555`），避免把成员误标为 CEO 或把 CEO 任务错路由到成员。

## 备选方案

1. **继续按各消费面各写一遍 `isCompanySession`/归档过滤**：被否。`BUG-450`/`473`/`438` 已经证明同一条判据在 HQ、`AttentionTab`、合并角标与资源页签之间会漏一处；本批再次在四处复发，局部补丁无法阻止下一个消费面。
2. **子代理一律按自身 `agentPreset` 排除（`subagent`/`standard` 即非公司）**：被否。`spawn_teammate` 子会话继承父预设是上游既定行为；按自身预设排除会让公司父会话的成员待办永久隐身，正是 `BUG-558`。
3. **`archivedSet` 不展开，只过滤父会话自身**：被否。上游只记根 id，子代理条目仍会冒头；展开沿父链是唯一与上游归档语义对齐的做法。
4. **活体待办不按 `cwd` 收口，靠归档/预设集合兜底**：被否。异盘工作区的实时审批与归档无关；不比较工作区就会把另一块盘的待办混进本盘 HQ。

## 后果

- **买到**：公司视图的成员判据只有一个家；新增消费面只需消费这四个原语，不再重写隔离逻辑。`@` 角色源、HQ 待办、待办页签与合并角标对 `standard`/子代理/归档/异盘四类边界的结论一致。
- **付出**：新增会话来源（新的父字段、新的工作区解析方式）必须同时更新 `workspace-text.ts` 并补 `workspace-text.spec.ts` 的矩阵行；消费面不得再自写过滤。
- **显式未覆盖缺口**：根会话不在客户端快照里的子代理会被 fail-closed 判为非公司（宁可不显示也不冒充公司）；`session-chrome.tsx` 等未点名的消费面仍读原始 `archivedSet`，归档父会话的子代理在其徽标/菜单面仍按未归档处理，待后续按同一原语收口。

## 验证

- 判据矩阵：[workspace-text.spec.ts](../../../tests/client/contract/workspace-text.spec.ts)（公司父链保留 / 非公司父链整链排除 / 归档沿父链展开 / cwd 继承与未知工作区 fail-closed）。
- 三个消费面：[attention-source.spec.ts](../../../tests/client/wiring/attention-source.spec.ts)、[attention-tab.spec.ts](../../../tests/client/tabs/attention-tab.spec.ts)、[company-hq.spec.ts](../../../tests/client/ux/company-hq.spec.ts)（归档子代理与异盘活体条目不可见）。
- `@` 角色源门控：[register-s2-ux.spec.ts](../../../tests/client/ux/register-s2-ux.spec.ts)；委派身份：[delegation-tree.spec.ts](../../../tests/lib/delegation/delegation-tree.spec.ts)。
- 真浏览器面：`node checks/lanes/ui-scene.entry.mjs --isolated --expected --audit-layout` 与 `pnpm window` 下的 `cdp-probe.mjs --audit-layout`。
