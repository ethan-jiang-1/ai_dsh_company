---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-466：`session/event` 监听的 `deliverables/presented` 实时写账本与索引重生成只对启动主盘生效，次工作区实时失效

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit f0c9d520

## 症状

尽管 `BUG-445` 已在冷启动与 `api-session/added` 时补齐次工作区的初始 `deliverables-index.json`，但当用户在多工作区窗口中于非启动工作区（Workspace B）内完成交付并由模型真实触发 `present`（写入 `deliverables/presented` 会话事件）后：
- Host 不会向 Workspace B 写入 `presented` 账本，也不会重生成 `ws-beta/.dsh-company/kb/deliverables-index.json`；
- 右栏/HQ 的「成品目录」在当前进程内永久显示该新/刚交付成品为 `待核验`，必须重启 DSH Host 才刷新。

## 运行面

`host`（`packages/company-pack/src/index.ts`）。

## 复现

```sh
git grep -n -C 12 "deliverables/presented" packages/company-pack/src/index.ts
```

1. 核对 `packages/company-pack/src/index.ts:116-119, 270-289`：Host 只为启动主 `workspace` 创建了唯一的 `ledgerStorePromise`。
2. `ctx.on('session/event', (_session, event) => ...)`（第 270-289 行）收到 `deliverables/presented` 后直接忽略 `_session` 参数，第 274 行把 `event` 强行按主盘 `workspace` 算相对路径 `presentedFromEvent(event, workspace)`；次工作区文件相对主盘必为 `../*`，导致 `observed.paths` / `slugs` 为空而在第 275 行直接 `return`。

## 根因与证据

Host 插件顶层仍保留单 `workspace` + 单 `ledgerStorePromise` 假设，收到实时 `session/event` 时未从 `_session.header.cwd` 定位事件所属工作区并为次工作区按需打开/复用对应账本和重生成该盘索引。

## 失败类与同类排查

- 失败类：**单工作区启动闭包假设破坏次工作区实时增量投影**（对照 `BUG-445` 只修到冷启动初始化）。
- 同类排查：`ctx.on('api-session/added')`（`index.ts:222-249`）与 `workspaceRegistry`（`index.ts:305-313`）已做次工作区启动补齐，唯 `ctx.on('session/event')` 未泛化。

## 修复方案与范围

- 在 `index.ts:270-289` 根据 `_session?.header?.cwd`（回退 `workspace`）解析命中事件路径的公司盘根，按工作区缓存/打开对应的 `PresentedLedgerStore` 并仅对该盘执行 `recordLedger` + `regenerateCatalog`（遵循 `dataBlocked` 与危险根防护）。
- 零改 `vendor/dsh/`。

## 已修判定

- Host 启动于 Workspace A 时，Workspace B 会话触发 `deliverables/presented` 后，`ws-beta/.dsh-company/kb/deliverables-index.json` 实时更新为 `presented: true`（无须重启 Host）。

## 修复证据

- 改动面：`packages/company-pack/src/index.ts`、`packages/company-pack/src/host/ledger/presented-domain.ts`
- 红：`session/event` 固定把 `deliverables/presented` 路由到启动盘单账本致使次工作区成品索引不更新，运行 `npx vitest run tests/host/ledger/presented-domain.spec.ts tests/host/index/host-loader-composition.spec.ts` 中 `BUG-466` 用例红
- 绿：新增 `createPresentedLedgerOpener` 按事件会话工作区路由账本写入与 `regenerateCatalog` 并拦截普通无公司盘，同一命令 `npx vitest run tests/host/ledger/presented-domain.spec.ts tests/host/index/host-loader-composition.spec.ts` 全绿
- 提交：commit f0c9d520
