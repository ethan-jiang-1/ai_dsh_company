---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-944：`migrate-team --apply` 在目标已存在（未给 --force）时仍报「applied N actions」/返回 `copied=N`，实际 0 个文件被拷

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit adb94b1b16e8cc0349183a07c0ea2ada4b83bcbb

## 症状
重复执行 `pnpm exec tsx tools/dev/migrate-team.ts --apply`（幂等场景）时，`applyTeamMigration` 用 `cpSync(..., force:false, errorOnExist:false)` 对已存在的目标文件静默跳过，但函数无条件返回 `{ copied: plan.actions.length }`，CLI 打印 `migrate-team: applied N actions`。用户以为迁移已落地，实际一个字节没写，后续照常启动 team 节点，席位拿到旧 journal/interface/record。只影响计数/回执，不丢数据。

## 运行面
`tooling`（`tools/lib/dev/team-migration.ts:124-135` 的 `applyTeamMigration`；`tools/dev/migrate-team.ts:73` 的打印）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w9-probe-migration.ts
```
实跑输出：
```text
returned copied = 1
destination content after apply = "EXISTING DEST CONTENT
"
second run copied = 1
```

## 根因与证据
- `tools/lib/dev/team-migration.ts:124-135`：
  ```ts
  export function applyTeamMigration(plan, options = {}) {
    for (const action of plan.actions) {
      ...
      cpSync(action.from, action.to, { recursive: true, force: options.force === true, errorOnExist: false, dereference: false })
    }
    return { copied: plan.actions.length }
  }
  ```
  复制结果（是否跳过/是否成功）完全没统计；`copied` 恒等于计划数。
- `tools/dev/migrate-team.ts:73`：`console.log(...applied ${result.copied} actions...)`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑）与 `#12`（文档 / 生成物）。
- 同类排查：`applyTeamMigration` 全仓只有此 CLI 与单测调用；`planTeamMigration` 不做存在性过滤。`force` 缺省保护本身是文档化设计（existing destination files are kept unless force），坏的是回执计数。

## 修复方案与范围
- 根因方向（未修）：统计实际复制数（能比较 or 用 `cpSync` 前 existence/返回值），并区分 skipped；回执不得把 skipped 说成 applied。补「目标已存在 → copied=0 / skipped=N」负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- 无 `--force` 且目标已存在时回执为 copied=0（或 skipped=N）而非 applied N；`--force` 时按实际写入计数。

## 修复证据

- 改动面：`tools/lib/dev/team-migration.ts`、`tools/dev/migrate-team.ts`、`tests/tools/team-migration.spec.ts`
- 红：临时回退本批源码后 `pnpm exec vitest run tests/tools/team-migration.spec.ts tests/host/fs/safe-file.spec.ts tests/host/fs/workspace-fence-rules.spec.ts` → 3 failed / 48 passed（BUG-944 断言红）
- 绿：接回后 `pnpm exec vitest run tests/tools/team-migration.spec.ts tests/host/fs/safe-file.spec.ts tests/host/fs/workspace-fence-rules.spec.ts` → 51 passed
- 提交：commit adb94b1b16e8cc0349183a07c0ea2ada4b83bcbb
