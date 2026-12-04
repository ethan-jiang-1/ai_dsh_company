---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-518：`registerSidebarIdentity` 跨工作区错抓首会话品牌且 `registerTitle` 在切离会话后滞留旧 `document.title`

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 8def1831

## 症状

1. **多工作区 / 无活跃主视图时侧栏品牌串台**：在 [client/index.ts:511-522](../../../packages/company-pack/src/client/index.ts#L511-L522) 中，`registerSidebarIdentity` 的 `pickTarget()`（以及第 298-301 行的 `currentSessionId`）在没有 `retainedBy?.mainView > 0` 的会话时，仅在全局 `byId` 里无序取第一条非子代理会话（或 `rows[0]`）——既不排除已归档会话、`blank: true` 会话、工坊会话、也不按当前选中/默认工作区或 `updatedAt` 筛选；第 520 行也未防 `rows` 稀疏空洞。我们在第 7 轮真浏览器双盘实测中（`defaultWorkspaceId = ws-alpha`）已复现首屏侧栏品牌错误显示成 `Beta Workspace`（而非 `Alpha Product`），且仅点击 `ws-alpha` 工作区行时品牌仍停留在 `Beta Workspace` 直到点开 `ws-alpha` 内某个具体会话。
2. **离开公司会话后标签页标题滞留**：[client/index.ts:427-433](../../../packages/company-pack/src/client/index.ts#L427-L433) 的 `registerTitle` 当 `current === undefined`（或切到普通无 preset 会话且 `result.title === undefined`）时，只删去了 `root.dataset.wkRole`，却从不重置 `document.title`，浏览器标签页永久残留上一轮公司角色标题（如 `【CEO】...`）。

## 运行面

`client`（`packages/company-pack/src/client/index.ts`）。

## 复现

```sh
sed -n '298,301p;425,434p;511,522p' packages/company-pack/src/client/index.ts
```

实测第 7 轮浏览器日志（双工作区 `ws-alpha` = 默认工作区 / `"Alpha Product"`，`ws-beta` = `"Beta Workspace"`，首屏尚未打开 `ws-alpha` 会话时）：
```json
"landingBrand": { "sbBrand": "Beta Workspace" },
"afterClickWsAlpha": { "sbBrand": "Beta Workspace" }
```

## 根因与证据

- `pickTarget()`（`client/index.ts:511-522`）与 `currentSessionId`（`298-301`）未绑定活跃/默认工作区、未过滤非公司/归档/工坊会话、未按 `updatedAt` 择优。
- `registerTitle`（`430`）仅在 `result.title !== undefined` 时覆写 `document.title`，缺少清除旧角色标题或恢复默认应用标题的分支。

## 失败类与同类排查

- 失败类：**多工作区全局 `byId` 盲捞首元素导致状态串盘 + 标题状态只写不还原**。
- 同类排查：与 `BUG-481`（host `cultivation` 单盘假设）对称，client 侧 `pickTarget` / `currentSessionId` 同样缺乏多工作区隔离语义。

## 修复方案与范围

- `pickTarget()` / `currentSessionId` 过滤有效非归档/非工坊会话并优先绑定当前活跃工作区与当前打开会话；`registerTitle` 在切离公司角色会话时同步清理/恢复 `document.title`。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/wiring/title-state.ts`、`packages/company-pack/src/client/index.ts`
- 红：侧栏跨工作区抓取首会话品牌且离开公司工作区后 `document.title` 滞留旧品牌；运行 `npx vitest run tests/client/data/workspace-text.spec.ts tests/client/wiring/title-state.spec.ts` 中 `BUG-518` 相关断言红
- 绿：用 `pickCompanySessionTarget` 按工作区亲和过滤并可在无目标或关闭时清空还原 `document.title`；同一命令 `npx vitest run tests/client/data/workspace-text.spec.ts tests/client/wiring/title-state.spec.ts` 全绿
- 提交：commit 8def1831
