---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-947：readRecordsFrom 吞掉 readdirSync 的 EACCES，击穿 BUG-090 孤儿撤销保护

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（788941a1）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation 152 passed 与 typecheck 绿
>
> **留痕**：commit 788941a1

## 症状
当 `records/` 或 `records-archive/` 目录不可读（如 `chmod 000`）时，`loadRecords` 返回 `{ records: [], broken: 0, reachable: true }`，导致 `commandCheck` 把所有已部署方法误报为孤儿，`commandRevoke --orphan` 绕过 BUG-090 删除正在被引用的方法。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch5.ts
# 输出：A1 chmod 000 loadRecords: { count: 0, broken: 0, reachable: true }
```

## 根因与证据
`cultivation-storage.ts:315` 对 `readdirSync(dir)` 做裸 `catch { return 0 }`；外层 `recordsDirectoryState` 仅调用 `lstatSync`（在 `chmod 000` 目录上仍成功），因此读目录失败被吞并伪装成“目录可达且零记录”。

## 失败类与同类排查
fail-open 静默吞错 / 守卫绕过（[failure classes](../../../tests/failure-classes.md)）。同类排查：`records/` 与 `records-archive/` 共用 `readRecordsFrom`（第 343、348 行）。

## 修复方案与范围
区分 `ENOENT`（空）与 `EACCES`/`EPERM`/其他读取异常；非 `ENOENT` 须把 `reachable` 置 `false`，阻止 `revoke --orphan` 与错误孤儿判定。不改 vendor。

## 已修判定
`chmod 000` 下 `loadRecords` 返回 `reachable: false`，`commandRevoke --orphan` 拒绝执行删除。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-storage.ts`
- 红：修复前 `pnpm exec vitest run tests/host/cultivation/revoke-journal.spec.ts` BUG-947 chmod 000 下 reachable 为 true
- 绿：区分 ENOENT 与 EACCES 后 `pnpm exec vitest run tests/host/cultivation/revoke-journal.spec.ts` 绿
- 提交：commit 788941a1
