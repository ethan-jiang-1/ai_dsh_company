---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-490：`hasActiveCompanySession` 放行未就绪/无 preset 会话致培养意图仍孤立滞留，且报错重试按钮破环 `Escape` 焦点还原

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit f3c73ffd

## 症状

两处客户端培养细节漏洞：
1. **`hasActiveCompanySession` 仍漏拦截无 preset 会话**：当工作区只存在尚未加载或无 `agentPreset` 的会话（`agentPreset` 为 `undefined` 或 `''`）时，`isNonCompanyPreset(undefined)` 返回 `false`，导致 `hasActiveCompanySession` 返回 `true`；点击 `openCultivation({ filePath })` 后依旧发出意图并弹绿色 Toast，但 `HqCultivationWorkshop` 的 `viewerRole === null` 不挂载 `CultivationCompose`，意图重新滞留成为跨会话幽灵（`BUG-469` 未尽边界）；
2. **上下文选择器重试按钮焦点还原失效**：在 `CultivationCompose` 中当预览读取失败出现错误提示旁的「添加上下文」重试按钮后，点击该按钮调的是 `setPickerOpen(true)` 而未通过 `togglePicker(event.currentTarget)` 更新 `pickerTriggerRef`，导致在弹出框按 `Escape` 关闭后焦点无法回归触发按钮。

## 运行面

`client`（`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/cultivation/CultivationCompose.tsx`）。

## 复现

```sh
git grep -n -C 5 "hasActiveCompanySession\|setPickerOpen(true)" packages/company-pack/src/client/
```

1. 核对 `packages/company-pack/src/client/data/workspace-text.ts:226-247`：`if (isNonCompanyPreset(preset)) continue; return true`，当 `preset === undefined` 或 `''` 时放行返回 `true`，但 `company-hq.tsx:766` 与 `CultivationBoard.tsx:139` 仅当 `isRoleId(viewerRole)` 时才允许渲染 `CultivationCompose`。
2. 核对 `packages/company-pack/src/client/cultivation/CultivationCompose.tsx:128-137, 397`：第 397 行重试按钮直接写 `onClick={() => { setPickerOpen(true) }}`，绕过了设置 `pickerTriggerRef.current` 的辅助函数。

## 根因与证据

守卫条件用否定排除 `isNonCompanyPreset` 而非正相要求 `isRoleId(preset)`；重试按钮绕过统一的状态开关 `togglePicker`。

## 失败类与同类排查

- 失败类：**安全兜底反向判定漏洞 + 弹窗焦点管理按钮旁路**。
- 同类排查：`CultivationCompose` 主按钮已用 `togglePicker`，仅第 397 行错误重选按钮直接 `setPickerOpen(true)`。

## 修复方案与范围

- `hasActiveCompanySession` 明确要求至少存在一条未归档且非工坊的公司角色会话（`isRoleId(preset)`）；
- `CultivationCompose.tsx:397` 统一使用 `togglePicker(event.currentTarget)` 打开并记录焦点返回锚点。
- 零改 `vendor/dsh/`。

## 已修判定

- 仅存在 `agentPreset === undefined` 的会话时 `hasActiveCompanySession` 返回 `false`；点击上下文报错行重选按钮并按 `Escape` 后，`document.activeElement` 准确回到该按钮。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/cultivation/CultivationCompose.tsx`
- 红：`hasActiveCompanySession` 放行无 preset 会话，且上下文报错重试按钮绕过 `togglePicker` 丢失 `Escape` 回焦；运行 `npx vitest run tests/client/data/workspace-text.spec.ts tests/client/cultivation/cultivation-compose-context.spec.ts` 中 `BUG-490` 相关断言红
- 绿：要求 `isRoleId(preset)` 才认作活跃公司会话，重试按钮改调 `togglePicker(event.currentTarget)`；同一命令 `npx vitest run tests/client/data/workspace-text.spec.ts tests/client/cultivation/cultivation-compose-context.spec.ts` 全绿
- 提交：commit f3c73ffd
