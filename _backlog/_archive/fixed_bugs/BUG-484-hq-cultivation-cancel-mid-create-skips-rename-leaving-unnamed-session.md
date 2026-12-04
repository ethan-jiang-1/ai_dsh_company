---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-484：`CompanyHqPage` 缺 `keepAliveVisited` 且 `ISessions` 无 `rename` 方法，取消或切页签中断 `sessions.create` 会跳过命名并产生永久 `"未命名"` 孤儿会话

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit f3c73ffd

## 症状

在 HQ →「培养工坊」点击「启动培养对话」后，只要在 `await sessions.create(...)` 尚未返回时（或启动后随时）切到 HQ 的「总部总览/台账与成品」页签或关闭 HQ：
1. 因 `CompanyHqPage` 的 `SegmentedTabPanels` 缺少 `keepAliveVisited`，`HqCultivationWorkshop` 立即卸载，丢失全部未提交草稿且设 `cancelled = true`；
2. 核对 DSH `ISessions` 契约根本没有 `.rename` 方法，`hasManagerRename` 运行期恒为 `false`，培养会话唯一一次重命名在 `open(created, !hasManagerRename)`（第 481 行）内执行；但代码在第 480 行先因 `if (cancelled) return` 退出，导致刚在 Host 建出的会话永远处于**无培养前缀的 `"未命名"`** 状态并泄漏进左侧栏；
3. 若后续 `open(created, true)` 因 `ready` 失败抛错，没有像上面重连分支那样 `safeStorageRemove(storageKey)`，会在 `localStorage` 留下死链 ID。

## 运行面

`client`（`packages/company-pack/src/client/ux/company-hq.tsx`）。

## 复现

```sh
git grep -n -C 6 "hasManagerRename\|SegmentedTabPanels" packages/company-pack/src/client/ux/company-hq.tsx packages/company-pack/src/client/tabs/company-hub-tabs.tsx
```

1. 核对 `vendor/dsh/packages/api/session-controller/src/client/contract/sessions.ts:49-168`：`ISessions` 上不存在 `rename()` 方法（只有打开后 `reference.binding.session.rename()` 可用），因此 `company-hq.tsx:478` 恒为 `false`。
2. 核对 `packages/company-pack/src/client/ux/company-hq.tsx:472-481` 与 `:885-889`：`SegmentedTabPanels` 相比 `company-hub-tabs.tsx:161, 239` 缺 `keepAliveVisited`；一旦在 `sessions.create` 完成前卸载，`cancelled` 阻塞 `open(created, true)` 执行，错失唯一的 `[培养工坊]` / `[Workshop]` 命名机会。

## 根因与证据

`BUG-449` 修复假定了“要么 `sessions.rename` 存在、要么必走进 `open(created)` 命名”，但在异步卸载/切页期间两者皆不成立；且 `CompanyHqPage` 页签切换卸载导致频繁重启 workshop 会话。

## 失败类与同类排查

- 失败类：**异步创建期间组件卸载破坏唯一命名/清理事务 + 假想接口方法名**。
- 同类排查：`company-hub-tabs.tsx:161, 239` 已使用 `keepAliveVisited`，唯 `company-hq.tsx:885` 缺失。

## 修复方案与范围

- `CompanyHqPage` `SegmentedTabPanels` 对高频切页的培养工坊考虑状态保留（或创建期即不因切 HQ 子 tab 销毁，且若在 `create` 返回前已 `cancelled`，仍确保完成规范命名/或显式废弃回收再返回，`open(created)` 失败时清理无效 `storageKey`）。
- 零改 `vendor/dsh/`。

## 已修判定

- 在 `sessions.create()` 尚未返回时切走 HQ 页签或关闭 HQ，新创建的培养会话仍被完整命名或干净废弃回收，绝不留下一条持久化的 `"未命名"` 根会话。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`
- 红：`CompanyHqPage` 缺 `keepAliveVisited` 且创建期取消跳过 `retain.binding.session.rename` 留下未命名根会话；运行 `npx vitest run tests/client/ux/company-hq.spec.ts` 中 `BUG-484` 相关断言红
- 绿：工坊页签启用 `keepAliveVisited` 保活；取消时仍完成短持命名并清理失效 `storageKey`；同一命令 `npx vitest run tests/client/ux/company-hq.spec.ts` 全绿
- 提交：commit f3c73ffd
