---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-482：`openContext(session)` 未收起 HQ 遮罩且 `HqCultivationWorkshop` 取消竞态会在返回前把废弃会话写入 `localStorage`

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit f3c73ffd

## 症状

两处交叉收口疏漏：
1. 在 HQ →「培养工坊」内点击一条引用了**会话上下文**（`context.kind === 'session'`，如关联子代理或原高管会话）的培养记录时，`uiWorkspace.openSession(target)` 在后台切走了会话，但全屏 HQ 主面板（`layout.selectPanel(...)`）不会关闭，用户依然停留在 HQ 界面看不到打开的会话；
2. 用户正在开启 HQ 培养聊天（`sessions.create(...)` 异步未归期间）突然切换主会话/角色或关闭 HQ（`cancelled = true`）时，`create` 完成后在第 476-479 行**先于 `if (cancelled) return`** 执行了 `safeStorageSet`、`onCultivationSessionCreated` 与 `renameWorkshopSession`，往 `localStorage` 写进一条未被当前工坊接管的幽灵培养会话并污染登记表。

## 运行面

`client`（`packages/company-pack/src/client/wiring/context-wiring.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`）。

## 复现

```sh
git grep -n -C 8 "context.kind === 'session'\|safeStorageSet(storageKey" packages/company-pack/src/client/wiring/context-wiring.ts packages/company-pack/src/client/ux/company-hq.tsx
```

1. 核对 `packages/company-pack/src/client/wiring/context-wiring.ts:70-89`：`context.kind === 'file'` 时通过 `openOnSessionSurface(..., returnToMain, ...)` 退出了 HQ，而第 79 行 `context.kind === 'session'` 仅调用 `scoped.uiWorkspace.openSession(target)` 未调用 `returnToMain?.()`（此外第 83 行 `new AbortController().signal` 亦未连取消信号）。
2. 核对 `packages/company-pack/src/client/ux/company-hq.tsx:472-481`：`await sessions.create(...)` 后的 `safeStorageSet`、`onCultivationSessionCreated`、`renameWorkshopSession` 全部放在 `if (cancelled) return`（第 480 行）之前。

## 根因与证据

`BUG-464` 只修补了文件预览上下文与 Ops/Archive 页签的 `returnToMain`，遗漏了同一函数 `openContext` 内的 `session` 分支；`BUG-449` 补写 `safeStorageSet`/`renameWorkshopSession` 时误将其插在 `cancelled` 守卫之前。

## 失败类与同类排查

- 失败类：**全局遮罩清理漏支线 + 异步 effect 取消校验后置**。
- 同类排查：`openContext` 第 87 行 file 分支正常调 `returnToMain`；`company-hq.tsx` 第 481 行 `open` 前才检查 `cancelled`。

## 修复方案与范围

- `context-wiring.ts` 在 `context.kind === 'session'` 打开目标后同步调用 `returnToMain?.()`（并绑定合理超时/取消信号）；
- `company-hq.tsx` 在 `sessions.create` 返回后先检查 `if (cancelled) return` 再写 `localStorage`、触发回调与重命名（如已取消可释放/跳过）。
- 零改 `vendor/dsh/`。

## 已修判定

- 在 HQ 点击培养记录中的 `session` 上下文卡片立即收起 HQ 并展示该会话；在 `sessions.create` 挂起期间卸载/切角，不向 `localStorage` 写入该次废弃 ID。

## 修复证据

- 改动面：`packages/company-pack/src/client/wiring/context-wiring.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：`openContext(session)` 打开会话未调用 `returnToMain()` 收起 HQ，且创建未归时取消仍先写 `localStorage`；运行 `npx vitest run tests/client/wiring/company-context-wiring.spec.ts tests/client/ux/company-hq.spec.ts` 中 `BUG-482` 相关断言红
- 绿：`context.kind === "session"` 调用 `returnToMain()`；取消后跳过 `localStorage` 持久化并安全释放；同一命令 `npx vitest run tests/client/wiring/company-context-wiring.spec.ts tests/client/ux/company-hq.spec.ts` 全绿
- 提交：commit f3c73ffd
