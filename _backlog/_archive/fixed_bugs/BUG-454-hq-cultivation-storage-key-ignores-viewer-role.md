---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-454：HQ 培养工坊缓存会话的 `localStorage` 键未区分 `viewerRole`，切换预设角色后重开仍连到旧高管的培养聊天

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit 98aad91d

## 症状

在主会话 `S1`（初始角色 `ceo`）打开 HQ →「培养工坊」启动培养聊天后，生成并缓存了 `ceo` 角色子会话 `W1`。之后用户在 `S1` 中执行 `/preset cfo` 将当前会话切换为 `cfo` 后重开 HQ →「培养工坊」，工坊右侧聊天仍静默打开旧的 `ceo` 会话 `W1`，且由于 `viewerRole` 已是 `cfo`，造成左侧查看/操作的 `cfo` 看板与右侧实际对话的 `ceo` 代理角色错位。

## 运行面

`client`（`packages/company-pack/src/client/ux/company-hq.tsx`）。

## 复现

```sh
git grep -n -C 5 "CULTIVATION_STORAGE_PREFIX" packages/company-pack/src/client/ux/company-hq.tsx
```

1. 核对 `packages/company-pack/src/client/ux/company-hq.tsx:348-350, 370, 391-424`：
   `const key = mainSessionId === undefined ? null : \`${CULTIVATION_STORAGE_PREFIX}${String(mainSessionId)}\``
2. `useEffect` 依赖数组包含 `viewerRole`（第 424 行），但读取与写入 `localStorage` 用的键始终不含 `viewerRole`，也没有检查重连会话 `stored` 的 `agentPreset` 是否仍等于当前 `viewerRole`。

## 根因与证据

培养工坊认为同一个 `mainSessionId` 只对应唯一角色，将存储键写死为仅含 `mainSessionId`，忽略了用户可以在同一会话生命周期内用 `/preset` 动态切换公司高管角色。

## 失败类与同类排查

- 失败类：**客户端持久化索引键缺维度（缺 `viewerRole`）**。
- 同类排查：`StartupStore`（`BUG-451`）与 `useCultivationPanelData`（`BUG-452`）同样存在键/作用域缺失；`company-hq.tsx` 中只有培养缓存键受 `localStorage` 影响。

## 修复方案与范围

- 将培养工坊缓存键调整为含角色维度（如 `dsh-company-hq-cultivation:<mainSessionId>:<viewerRole>`），并在重连已存会话后校验其 `agentPreset === viewerRole`（若不匹配则不复用），使角色切换后启动或重连到对应角色的培养会话。
- 零改 `vendor/dsh/`。

## 已修判定

- 同一主会话在 `ceo` 启动培养工坊后切换为 `cfo`，再进入 HQ 培养工坊时不会把 `ceo` 培养会话当成 `cfo` 工坊重连，新开启/缓存均按当前 `viewerRole` 正确隔离。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：存储键未包含 `viewerRole` 且重连不校验目标会话 `agentPreset` 与 `archived`，运行 `npx vitest run tests/client/ux/company-hq.spec.ts` 中 `BUG-454` 用例红
- 绿：`workshopStorageKey(mainSessionId, viewerRole)` 按角色隔离并校验 `agentPreset` / `archivedSet` 一致性，同一命令 `npx vitest run tests/client/ux/company-hq.spec.ts` 全绿
- 提交：commit 98aad91d
