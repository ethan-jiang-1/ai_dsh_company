---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-864：多节点 HQ Bucket 3 角色错配失败、四桶不自动刷新、preset 选择器漏 `{ force: true }` 与 `StrategyPanel` 永久锁死

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
多节点总部与策略/preset 客户端交互存在四处状态与并发缺陷：
1. **Bucket 3 同事建议采纳/拒绝恒败**：多节点主机可同时托管多个 `local` 席位（如 `self: 'ceo'` + `vp-eng: 'local'`）；若用户当前 `primarySession` 是 `vp-eng`，点击 Bucket 3 任何面向 `ceo` 的同事建议执行 `/cultivation adopt|reject` 必被主机拒绝（“仅建议权：`targetRole` 是 CEO，请在 CEO 会话里采纳”）；
2. **四桶/脉搏/名片开着不自动刷新**：`company-hq.tsx:1093-1165` 仅监听 `CULTIVATION_CHANGED_EVENT` 与 `window.focus`，不轮询也不响应 HQ 页签切换，远端新到达的签核请求、建议与每 5s 刷新的脉搏在 HQ 打开期间永久停滞；
3. **`BUG-829` 漏传 `{ force: true }`**：`register-curated-preset-picker.ts:209` 在 `settings/document-updated` 与 `connection/reset` 回调里仍调无参 `settingsController.load()`，前一次 RPC 在途时直接丢弃新事件，菜单永久停留陈旧默认 preset；
4. **`StrategyPanel` 失联永久锁死且漏 `leadOf`**：`startup-handlers.ts:46-63` 的 `runSettingsCommand` 无超时/Abort 保护（断开后 `StrategyPanel.tsx:287-314` `busy` 永为 `true`），且直接传子代理原始 `sessionId` 未经 `leadOf` 归一。

## 运行面
`client`（`company-hq.tsx`、`register-curated-preset-picker.ts`、`startup-handlers.ts`、`StrategyPanel.tsx`）。

## 复现
四条路径均可由 keyless Slot/单测确定性复现：
```sh
node --import tsx/esm --input-type=module <<'EOF'
// 1. Bucket 3：multi-node self='ceo' + local vp-eng 为 primarySession -> adopt/reject 返回 targetRole !== face.role
// 2. 四桶刷新：挂载多节点 HQ，更新 collaboration-inbox.json 模拟返回并推进 fake timer 60s -> 零重读
// 3. picker：启动挂起中的 load() -> 派发 settings/document-updated -> resolve 旧结果 -> 不触发第二次 RPC
// 4. StrategyPanel：mock remote.commands.execute 永不 resolve -> commit 后 busy 永久为 true
EOF
```
完整源码定位见下文根因与证据。

## 根因与证据
- `packages/company-pack/src/client/ux/company-hq.tsx`（L417-436,969,1500-1522） 与 `packages/company-pack/src/host/cultivation/cultivation.ts`（L1164-1166,1219-1221）：`handleSuggestionAdopt`/`Reject` 固定向 `primaryId` 发令，未路由到 `viewerSeats.self` 对应会话。
- `packages/company-pack/src/client/ux/company-hq.tsx:1093-1165`：无周期刷新定时器且依赖数组不含当前 tab `section`（对照 `useCultivationPanelData` 30s 轮询与 `duty-host.ts:242` 5s 写入）。
- `packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts:207-222` 与 `packages/company-pack/src/client/preset-picker/picker-store.ts`（L276-286,331）：`BUG-829` 仅在 `makeDefault` 传 `{ force: true }`，漏掉 `settings/document-updated` 与 `connection/reset` 两个外部失效入口。
- `packages/company-pack/src/client/startup/startup-handlers.ts`（L39,46-63） 与 `packages/company-pack/src/client/startup/StrategyPanel.tsx:287-314`：`loadStartup` 调了 `leadOf` 而 `runSettingsCommand` 未调，且无 20s deadline（对照 `cultivation-actions.ts:328-347`）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client 交互、异步竞态、刷新与超时恢复）。
- 同类排查：直接暴露 `BUG-829` 补丁不完整；同文件/同层其他 `remote.commands.execute` 调用点应顺手排查是否缺失 `leadOf` 与 deadline。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：Bucket 3 动作路由至匹配 `viewerSeats.self` 的本地会话（无会话时明确引导）；为多节点 HQ 四桶/脉搏/名片补有界轮询及 tab 切回刷新；`register-curated-preset-picker.ts` 的 `refresh` 改为 `settingsController.load({ force: true })`；`runSettingsCommand` 补 `leadOf(sessionId)` 与超时/Abort 保护。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（阻断同事建议采纳/拒绝、仪表盘长期陈旧、preset 菜单失同步及策略面板断连冻结）。

## 已修判定
- `primarySession` 为非 `self` 本地角色时仍可正常采纳/拒绝 Bucket 3 同事建议；
- HQ 保持打开时收件箱与脉搏能自动更新；
- 在途 `load()` 期间触发 `settings/document-updated` 或 `connection/reset` 后必发起二次刷新；
- `remote.commands.execute` 挂起时 `StrategyPanel` 超时解锁且子代理视角经 `leadOf` 执行。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts`、`packages/company-pack/src/client/startup/startup-handlers.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/client/ux/company-hq.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/client/ux/company-hq.spec.ts` 通过（绿）。
- 提交：commit 00890da0a45c92fa709d0b7e679679b036b55153
