# Agent Note: S3 本节点 request_signoff 落 signoffs/<role>.md

Status: implemented

> Owns: `packages/company-pack/src/host/commands/signoff-tool.ts#registerSignoffTool`
> Pin: `tests/host/commands/signoff-file.spec.ts`
> Supersedes: 无
> Superseded-By: 部分 notes/implemented/architecture/2026-12-19-part2-multi-node-ux-and-collaboration-polish.md（扩展按动议路径与跨节点回执）

> （2026-12-19）

## 问题

`request_signoff` 的决定只留在本会话的 approval 事件里；跨节点请求方没有可读的共享签字
结果。S3 要求本节点 `request_signoff` 的结果写进 `signoffs/<role>.md` 并同步回请求方，但
签字通知、预填本人会话与四桶入口尚未实现。需要一个不改工具参数/重放 schema 的最小落点。

## 决定

- 审批决定返回后，以 `composedPresetOf(exec.agent.ctx)` 取本节点角色（只接受公司角色），用
  `resolveCompanySessionRoot({ bootWorkspace: options.workspace })` 得本节点公司盘根；原子写
  `.dsh-company/signoffs/<role>.md`。
- 记录是纯 Markdown（英文结构字段：decision / decidedAt / callId / line / summary / detail /
  metric / stance），由 `renderSignoffRecord` 生成；不新增工具参数，不改 tool schema 侧车。
- 路径已在 `sharedDocOwner` 白名单里，现有 Hub docs bridge 可同步给请求方；本片不负责通知、
  预填签字会话或 UI，也不生成 per-deliverable 的 `deliverables/<slug>/signoffs/`。
- 写文件失败不丢审批决定：返回原 decision，并在 note 后附写入错误。角色用 live preset，cwd
  用 boot workspace，不读冻结的 session header。

## 备选方案

- **给 `request_signoff` 加 `deliverable` 参数**：需要更新 tool schema 侧车与回放，且本节点尚无
  稳定 slug 来源；先用顶层 `signoffs/<role>.md`，否。
- **只保留 approval 事件**：请求方跨节点读不到共享结果；否。
- **在 signoff 工具里直接发 Hub notice**：需要 Hub token/thread 与额外路由，属于通知切片；否。

## 后果

- 买到：本节点签字结果在共享盘有可读记录；不增 schema，不改工具参数；既有 docs bridge 可同步。
- 付出：顶层按角色一个文件，重复签字覆盖“最新记录”；未做签字通知/预填会话；`workspace` 未设
  时不写；以 boot workspace 为根，次工作区会话不保证。
- 仍未覆盖：签字通知、预填本人根会话、四桶「指名要我签的字」入口、per-deliverable 文件。

## 验证

- `tests/host/commands/signoff-file.spec.ts`：CFO 角色签批后写 `signoffs/cfo.md`，非公司角色不写；
  改掉写入调用或角色判定会红。
- `tests/lib/accounting/signoff.spec.ts`：`renderSignoffRecord` 的决定/签字线/摘要/红线/立场字段。
- 现有 `signoff-language` / `signoff-tool` 测试保持绿；`composedPresetOf(undefined)` 安全返回。
