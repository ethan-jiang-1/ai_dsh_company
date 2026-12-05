---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-547：多工作区 / `standard` 会话下 HQ「查看档案」与无作用域 `company-role://` 跨盘错配

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit e9b51358
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
1. 当用户当前主视图 `mainView` 停在非公司 `standard` 会话或工作区 B 的会话，打开「梦之队总部（HQ）」（HQ 自身已过滤 `standard` 与异盘会话、锚定工作区 A 的 `primarySession`）并点击高管卡上的**「查看档案」（`openRoleProfile`）**时，打开的资源地址为 `dsh-resource://company-role/<roleId>?session=<Workspace B / standard 会话>`，导致 `RoleProfileTab` 去读工作区 B 的 `motion-ledger.md`（若工作区 B 不是公司盘则直接报 `ledger.unreadable`，或是展示错盘台账）。
2. 当无 `?session=` 参数打开 `dsh-resource://company-role/<roleId>` 且当前右栏宿主会话在工作区 B（`sess-ws-b`）、而 `pickCompanySessionTarget` 选中工作区 A（`sess-ws-a`）时：资源提供方从工作区 A 读出 `recentMotions`，但 `RoleProfileTab` 点击其中任意动议行时却用右栏宿主 `sess-ws-b` 去打开 `dsh-resource://company-motion/session/sess-ws-b/<slug>`，直接报 `未找到对应的动议卷宗`。

影响面：`client`（`CompanyHqPage`、`register-s3-ux.ts`、`RoleProfileTab`）。

## 运行面
`client`（`packages/company-pack/src/client/ux/register-s3-ux.ts`、`packages/company-pack/src/client/ux/company-resources.tsx`）。

## 复现
使用真实 DSH `createClientTest`（`WEB_PROFILE_BUNDLES + dsh-company-pack`）构造双工作区 + `standard` 主视图并触发 `openRoleProfile` / `RoleProfileTab` 点击：

```sh
pnpm vitest run tests/client/company-client-composition.spec.ts
```

实测构造路径（在 `createClientTest` 下已红证复现）：
1. 注册 `sess-ws-a`（`cwd: /ws-a`, `agentPreset: 'ceo'`）与 `sess-std-ws-b`（`cwd: /ws-b`, `agentPreset: 'standard'`），将 `sess-std-ws-b` retain 为 `mainView`。
2. 调用 `main` 槽注入的 `openRoleProfile('vp-eng')` → `sidebarRight.openResource` 收到 `'dsh-resource://company-role/vp-eng?session=sess-std-ws-b'` 而非 `sess-ws-a`。
3. 打开无参数 `dsh-resource://company-role/vp-eng`（`currentSessionId()` 解析到 `sess-ws-a`），在 `sessionId="sess-ws-b"` 宿主右栏点击 `.wk-role-motion-row` → `openResource` 收到 `'dsh-resource://company-motion/session/sess-ws-b/ws-a-motion'` 导致 `notFound`。

## 根因与证据
1. `register-s3-ux.ts:150-157` 的 `openRoleProfile` 忽略了 `CompanyHqPage` 已解析的 `primarySession`，直接找 `mainView > 0` 的任意会话。
2. `company-resources.tsx:739` 的 `company-role` provider 用 `activeSid = target.sessionId ?? deps.currentSessionId()` 读台账，但返回值 `CompanyRoleResourceData` 未携带解析到的 `sessionId`，导致 `RoleProfileTab`（`company-resources.tsx:412`）只能回退使用宿主右栏 `props.sessionId` 拼 `company-motion://`。

## 失败类与同类排查
- 失败类：#9 Client UI / 多工作区与 `standard` 隔离（D1/D2 维度）。
- 同类排查：
  - `packages/company-pack/src/client/ux/register-s3-ux.ts:146-149`（`startRoleSession` 未传 `primarySession` 的 `workspaceId`，当 `mainView` 在工作区 B 时从 HQ 启动高管会建在工作区 B）。
  - `packages/company-pack/src/client/index.ts:327-342`（`openCultivation` 从跨工作区 `MotionDossierTab` 携带 `{ filePath }` 未绑定所属工作区/会话）。

## 修复方案与范围
- 让 `CompanyHqPage` 向 `openRoleProfile` 传入 `primarySession?.id`（并向 `startRoleSession` 传入对应 `workspaceId`）。
- 在 `CompanyRoleResourceData` 增加可选 `sessionId?: SessionId` 由 provider 写入实际读台账用的 `activeSid`，`RoleProfileTab` 点击动议优先取 `snap.value?.sessionId ?? target?.sessionId ?? sessionId`。
- 在 `tests/client/` 新增多工作区 + `standard` 主视图下的组合回归测试。

## 已修判定
无论 `mainView` 处于 `standard` 会话还是异盘工作区，从 HQ 点击「查看档案」与从无参 `company-role://` 点击近期动议均准确锚定公司目标工作区的会话并成功打开动议卷宗。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/register-s3-ux.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/company-resources.tsx`
- 红：`pnpm test tests/client/ux/company-hq.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/ux/company-hq.spec.ts`（修复后同命令实跑通过）
- 提交：commit e9b51358
