---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-478：`applyAuditToLedger(..., true)` 未清除旧 `dirVeto[dirName] = false`，成品归档后仍翻案退回 `未呈递`

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 9cc47fc0

## 症状

一条成品先被人工审计为未呈递（`/deliverables audit .dsh-company/deliverables/<dir>/final.md false`），返工修正后再次人工审计为已呈递（`/deliverables audit .dsh-company/deliverables/<dir>/final.md true`）：
- 在活区期间，精确 `paths[live]` 为 `true`，表面显示正常；
- 一旦该目录移入 `.dsh-company/deliverables-archive/<dir>/final.md` 并重新生成目录索引，`paths[archive]` 缺失，`presentedOf` 先检查 `dirVeto[dir]` 再检查 `slugs[slug]`，读到当年残留的 `dirVeto[dir] === false`，**把已通过复审的成品默默翻回 `presented: false`**。

## 运行面

`host`（`packages/company-pack/src/host/ledger/presented-ledger.ts`、`packages/company-pack/src/host/ledger/presented-domain.ts`）。

## 复现

```sh
git grep -n -C 8 "applyAuditToLedger\|dirVeto" packages/company-pack/src/host/ledger/
```

1. 核对 `packages/company-pack/src/host/ledger/presented-ledger.ts:166-170`：`presentedOf` 先查 `byPath`、紧接着查 `dirVeto?.[dirKey]`（优先级高于 `ledger.slugs[slug] === true`）。
2. 核对 `packages/company-pack/src/host/ledger/presented-ledger.ts:278-290`：`applyAuditToLedger` 在 `presented === true` 时只追加 `slugs` / `dirSlugs`，**从未清理 `next.dirVeto?.[dirName]`**。

## 根因与证据

`BUG-457` 抽出的 `applyAuditToLedger` 只处理 `false -> 写 dirVeto` 与 `true -> 写 slugs/dirSlugs`，忘记了状态流转中「人工 `false` 否决后经返工重新审计为 `true`」需要撤销该目录上的 `dirVeto`。

## 失败类与同类排查

- 失败类：**逆向状态转移未清理前序否决标志（状态机残留）**。
- 同类排查：`mergePresented`（live `present` 事件后若同目录再次呈递，也应核对是否清除原目录 `dirVeto` 或仅人工审计可清）；`applyAuditToLedger` 人工 `true` 必应清理该目录的 `dirVeto`。

## 修复方案与范围

- `applyAuditToLedger` 当 `presented === true` 且 `dirName !== ''` 存在既有 `dirVeto[dirName]` 时，复制移除该键；避免归档迁移后旧 `false` 翻案。
- 零改 `vendor/dsh/`。

## 已修判定

- 对 `.dsh-company/deliverables/<dir>/final.md` 依次审计 `false` → `true` 后移至 `deliverables-archive/<dir>/final.md`，重生成索引时 `presented` 仍为 `true`；单测红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-ledger.ts`
- 红：`applyAuditToLedger(..., true)` 未清除旧 `dirVeto: false` 导致归档后成品仍被判未呈递；运行 `npx vitest run tests/host/ledger/presented-domain.spec.ts` 中 `BUG-478` 相关断言红
- 绿：显式审计为 `true` 时同步清除 `dirVeto` 并合并更新 `dirSlugs`；同一命令 `npx vitest run tests/host/ledger/presented-domain.spec.ts` 全绿
- 提交：commit 9cc47fc0
