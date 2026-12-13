---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-711：`archive` 会把仍在生效的 adopted 记录移出读模型：check 报孤儿、revoke 拒撤并误导 `--orphan`、verify 失联、面板失去撤回入口、purge 永久删唯一引用

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

对“今天采纳、但记录 id 时间戳为旧的” adopted 记录执行 `/cultivation archive 30`：记录被移入 `cultivation/records-archive/`；`check` 说方法无本 workspace 记录（可能属于其它 workspace）；`revoke <slug>` 拒绝并引导 `--orphan`；`revoke --orphan` 删方法但“标记 0 条记录”，归档记录仍 `adopted` 且无 `revokedAt`；`verify` 报记录不存在；UI 培养页/总部规矩库只读 `cultivation/records`，失去撤回/验证入口；`purge 30` 再删除该归档记录，唯一引用永久丢失。

## 运行面

host/cultivation（archive/check/revoke/verify/purge）+ client 读模型（`cultivation-data.ts` 只读 `records`）。

## 复现

```sh
./node_modules/.bin/tsx runtime/tmp/e2e-2026-12-14/cultivation-hunt/repro.ts
```

关键输出（§4）：archive 后 check 报“可能属于其它 workspace”；revoke 拒撤；verify 失联；purge 删除。

## 根因与证据

1. `cultivation.ts:1149-1151` 的 archive 只跳过 `open` 并按 id 创建时间算窗口，不看 `status:'adopted'` 与方法是否仍 deployed。
2. `:1207/1235/1244` 的 check/revoke/verify 只读 live `records`；`:939-945` 无记录时直接引导 `--orphan`；`:1100` verify 报不存在；`:1169-1188` purge 删除归档。
3. 客户端读面 `cultivation-data.ts:196` 只列 `cultivation/records`，归档记录对 UI 不可见。

## 失败类与同类排查

- **失败类**：#1 账本读写面遗漏归档；#13 生效方法失去管理入口。
- **同类排查**：`revoke-journal` 的 pending 状态；`archive` 的窗口按 id 时间戳（设计）；HQ 规矩库的 adopted 列表。

## 修复方案与范围

- **改动面**：`cultivation.ts`：adopted 且未 revoke 的记录不进 archive（或 archive 时同步标记/告警）；check/revoke/verify/panel 把 `records-archive` 纳入读模型；purge 只在引用已失效后允许。
- **不改面**：已处理/已 revoke 记录的正常归档；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 生效方法被账本“消失”，撤回/验证闭环断裂。

## 已修判定

- archive 不移动仍生效的 adopted 记录；若移动，check/revoke/verify/面板仍能看见并撤回；purge 不删唯一引用。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-storage.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：把本卡的迁移 symlink/slug 文法/重复键收敛/归档跳过/跨角色 check 任一处退回 → 该 spec 对应断言红 → `pnpm test tests/host/cultivation/cultivation-regressions.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/cultivation/cultivation-regressions.spec.ts` 全绿
- 提交：commit 2704e0a0
