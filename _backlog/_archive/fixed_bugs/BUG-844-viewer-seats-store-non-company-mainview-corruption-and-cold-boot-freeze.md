---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-844：`viewerSeatsStore` 遇非公司 `mainView` 被重置为单机 `ceo`，且瞬态读盘失败致冷启动永久冻结

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
多节点客户端侧栏身份与总部四桶视图依赖全局 `viewerSeatsStore`：
1. **双投影撕裂与误重置**：在多节点 `cfo` 节点上，若用户打开任意非公司 `standard` 会话（`retainedBy.mainView: 1`）并切回总部，`pickCompanySessionTarget` 在过滤 `excludedIds`（非公司 preset）前直接返回该 `standard` 会话（且第 529 行还会回落到未过滤的 `rows[0]`）；`registerSidebarIdentity` 读取该临时目录缺少 `.dsh-company/collaboration.json` 后把全局 `viewerSeatsStore` 重置为 `LEGACY_VIEWER_SEATS`（`single-host` / `ceo`），导致总部四桶消失、席位全变 `local`；
2. **冷启动 / 变更永久冻结**：`lastTargetKey` 在异步 `identityFiles.read` 之前即锁定且出错不清空，同时未订阅 `connection/reset`、`window.focus` 或 `CULTIVATION_CHANGED_EVENT`——启动瞬态 RPC 报错或席位配置文件更新后，`viewerSeatsStore` 永久冻结在旧值/单机默认值，直至切会话或整页刷新。

## 运行面
`client`（`packages/company-pack/src/client/contract/workspace-text.ts`、`packages/company-pack/src/client/index.ts`）。

## 复现
直测 `pickCompanySessionTarget`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { pickCompanySessionTarget } from './packages/company-pack/src/client/contract/workspace-text.ts'
console.log(pickCompanySessionTarget({
  byId: {
    std: { id: 'std', cwd: '/tmp/scratch', retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'standard' } },
    cfo: { id: 'cfo', cwd: '/cfo', projectionValues: { agentPreset: 'cfo' } },
  },
}, new Set(), new Set()))
EOF
```
实跑结果：返回 `'std'` 而非 `'cfo'`；`registerSidebarIdentity` 读取 `/tmp/scratch/.dsh-company/collaboration.json` 得 ENOENT 后即重置 `viewerSeatsStore` 为 `single-host`/`ceo`。

## 根因与证据
- `packages/company-pack/src/client/contract/workspace-text.ts`（L496-504,524-530）：`pickCompanySessionTarget` 未在取 `mainView` 与 `fallback[0] ?? rows[0]` 前过滤非公司 preset、子代理与研讨会话（对照 `company-hq.tsx:396-411` 的 `sessionSummaryList` 已正确过滤）。
- `packages/company-pack/src/client/index.ts:911-949`：`lastTargetKey` 在 `await identityFiles.read(...)` 之前写入且失败路径未清空；未订阅重连/聚焦/配置变更事件，且若 `mainView` 为子代理未走 `leadOf(target.id)`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client 双投影 / 状态同步与异步竞态）。
- 同类排查：`BUG-812` 仅加了 `!isDutySessionId(s.id)`，`BUG-828` 仅处理了损坏 JSON 重置与晚到 workspace 订阅，两者均未修复非公司 `mainView` 优先级与读盘失败冻结问题。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：先对 `rows` 完成非公司 preset、子代理、研讨与归档过滤后再选 `mainView` 并移除第 529 行 `?? rows[0]` 越界回落；`registerSidebarIdentity` 在读失败时不锁死 `lastTargetKey`（或记录成功状态），补齐 `connection/reset`、`focus` 与 `CULTIVATION_CHANGED_EVENT` 刷新及 `leadOf` 归一。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（多节点节点切到普通会话即塌缩为单机 CEO 视图，瞬态故障永久冻结身份）。

## 已修判定
- 存在 `mainView: 1` 的 `standard` 会话与 `cfo` 会话时，`pickCompanySessionTarget` 返回 `'cfo'`；
- `identityFiles.read` 瞬态失败后在 `connection/reset` / `focus` 时自动重试恢复 `viewerSeatsStore`；
- 补齐 Slot/unit 双投影与重试单测。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/workspace-text.ts`、`packages/company-pack/src/client/index.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/client/contract/workspace-text.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/client/contract/workspace-text.spec.ts` 通过（绿）。
- 提交：commit 00890da0a45c92fa709d0b7e679679b036b55153
