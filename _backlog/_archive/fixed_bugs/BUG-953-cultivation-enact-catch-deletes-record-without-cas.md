---
status: 已修
severity: P2
opened: 2026-12-22
---

# BUG-953：commandEnact 外层 catch 无 CAS 校验即删除新建记录

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修（788941a1）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation 152 passed 与 typecheck 绿
>
> **留痕**：commit 788941a1

## 症状
当部署后 `storage.updateRecord` 抛错或并发修改了新记录时，外层 `catch` 无条件调用 `cleanupNewRecord()` 删除该记录，可能抹掉已被其他写入者修改或已提交生效的记录。

## 运行面
host（``（L））

## 复现
```ts
// 源码定位：packages/company-pack/src/host/cultivation/cultivation.ts:1035-1037
// } catch (error) { cleanupNewRecord(); throw error }
// 对比第 1019 行 deployFailure 分支已检查 latest === null || latest.text === found.text
```

## 根因与证据
第 1019 行已补并发 CAS 检查，但第 1035-1037 行外层 `catch` 漏掉同一保护，且未检查方法文件是否已成功落盘。

## 失败类与同类排查
side-effect loophole / 异常回滚竞态。

## 修复方案与范围
提取统一 CAS 清理函数，仅当 `latest === null || latest.text === found.text` 且方法未落地时删除。

## 已修判定
并发改动记录后 `updateRecord` 抛错，新记录不会被 `commandEnact` 误删。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：修复前 `pnpm exec vitest run tests/host/cultivation/cultivation-command-edges.spec.ts` BUG-953 enact catch 无 CAS 删除
- 绿：外层 catch 补 CAS 校验后 `pnpm exec vitest run tests/host/cultivation/cultivation-command-edges.spec.ts` 绿
- 提交：commit 788941a1
