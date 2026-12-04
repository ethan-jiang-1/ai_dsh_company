---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-533：`HqCultivationWorkshop` 脱靶调用 `Session.prototype.rename`，真实 DSH 下所有工坊会话重命名静默失败

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（绑定 Session 实例调用 rename，回归锁于 tests/client/ux/company-hq.spec.ts）

## 症状

在真实 DSH 客户端打开总部 HQ 内嵌培养工坊并创建培养会话（以及在创建竞态取消时清理孤儿会话）时，重命名调用静默抛出 `TypeError: Cannot read properties of undefined (reading 'remote')` 并被 `.catch(() => {})` 吞掉，导致所有新建工坊会话在 Host 侧保持未命名（`title === undefined`），跨刷新/跨窗口直接泄漏进侧栏、`CompanyHqPage` 会话墙与上下文选择器。

## 运行面

- `client`：`packages/company-pack/src/client/ux/company-hq.tsx`（第 418-430、432-445、480-496 行）
- 上游权威：`vendor/dsh/packages/api/session-controller/src/client/contract/sessions.ts:49-168`、`vendor/dsh/packages/api/session-controller/src/client/sessions/session.ts:372-378`。

## 复现

```sh
npx vitest run tests/client/ux/company-hq.spec.ts -t BUG-533
```

实测挂载真实 `vendor/dsh` `Session` 实例执行 `renameWorkshopSession` 复现：`renameCallsOnRemote: []`，`swallowedErrors: ["TypeError: Cannot read properties of undefined (reading 'remote')"]`。

## 根因与证据

真实 `ISessions`（`ctx.sessions`）不提供 `.rename`，因此 `renameWorkshopSession` 走到 `const sessionRename = ref?.binding?.session?.rename; await sessionRename(workshopTitle)`。但上游 `Session.prototype.rename` 读取 `this.remote.session.rename` 与 `this.projections.apply`；把方法从实例解构出来直接调用导致 `this === undefined` 必抛 `TypeError`，且原有单测用 `vi.fn()` mock 掩盖了此 `this` 绑定错误。

## 失败类与同类排查

- 失败类：**JS 类方法解构离体调用丢失 `this` 绑定且 `.catch(() => {})` 吞错**。
- 同类排查：检查 `company-hq.tsx` 中全部 `sessions.rename` / `binding.session.rename` 调用。

## 修复方案与范围

- 对 `binding.session.rename` 改用 `session.rename(workshopTitle)` 保留方法接收者 `this`（或调用 `sessionRename.call(session, workshopTitle)`）。
- 零改 `vendor/dsh/`。

## 已修判定

- 对接真实 `vendor/dsh` `Session` 实例的测试中 `remote.session.rename` 收到预期标题且无吞错。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：旧版 `HqCultivationWorkshop` 脱靶解构调用 `sessionRename(...)` 丢失 `this` 绑定导致真实 `Session.prototype.rename` 失败；运行 `npx vitest run tests/client/ux/company-hq.spec.ts -t BUG-533` 红
- 绿：改为 `sessionRename.call(boundSession, ...)` 绑定会话实例并在测试桩校验真实 `this` 语义；同一命令 `npx vitest run tests/client/ux/company-hq.spec.ts -t BUG-533` 全绿
- 提交：commit 46bc57a1
