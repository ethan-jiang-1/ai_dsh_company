---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-509：`resolveEventWorkspace` 在 `session.header.cwd` 指向公司盘子目录时静默丢弃 `deliverables/presented` 事件

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 7de4815d

## 症状

当会话或子代理在公司工作区的子目录启动（例如 `header.cwd = "<workspace>/packages/app"`——[index.ts:267](../../../packages/company-pack/src/index.ts#L267) 明确将「会话工作目录设成了工作区子目录」列为已知运行态现象）时，该会话在触发 `deliverables/presented` 事件后，[index.ts:291-308](../../../packages/company-pack/src/index.ts#L291-L308) 的 `resolveEventWorkspace` 只比对严格相等 `cwd === workspace` 与子目录直挂 `.dsh-company/{kb,deliverables}`，两者皆否后返回空串 `''`——最终 `presented-ledger` 与成品目录更新被静默丢弃；讽刺的是，若 `header.cwd` 缺失或为危险根目录（如 `/`），第 307 行反而会回落到主 `workspace`。

## 运行面

`host`（`packages/company-pack/src/index.ts`）。

## 复现

```sh
sed -n '291,308p' packages/company-pack/src/index.ts
```

1. 构造带有 `session.header.cwd = join(workspace, 'packages/app')` 的会话，触发 `deliverables/presented` 事件。
2. `resolveEventWorkspace` 第 300-305 行：非危险根、非严格等于 `workspace`、`<workspace>/packages/app/.dsh-company` 不存在 → 第 305 行直接 `return ''`，事件处理提前返回，不写账本与目录。

## 根因与证据

[index.ts:291-308](../../../packages/company-pack/src/index.ts#L291-L308) 未像 `companyScopeOf` / `findCompanyRoot` 那样沿祖先目录归位到所属 `.dsh-company` 根（或先判是否处于已知公司 `workspace` / 次工作区子树内）。

## 失败类与同类排查

- 失败类：**精确路径相等判定遗漏工作区子目录（而缺省/危险根反而兜底回主工作区）**。
- 同类排查：可复用统一的工作区祖先归位逻辑（兼容主盘与已注册次工作区子树，拒绝跨公司盘逃逸）。

## 修复方案与范围

- `resolveEventWorkspace` 对有效 `cwd` 支持向上查找所属公司工作区根（或在 `cwd` 位于已知主/次工作区内部时归位到该工作区根）。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/index.ts`
- 红：从公司盘子目录会话触发的 `deliverables/presented` 因只比对精确 cwd 被丢弃；运行 `npx vitest run tests/host/index/host-loader-composition.spec.ts` 中 `BUG-509` 相关断言红
- 绿：向上查找祖先 `.dsh-company` 归位目标公司工作区并校验写入闸门；同一命令 `npx vitest run tests/host/index/host-loader-composition.spec.ts` 全绿
- 提交：commit 7de4815d
