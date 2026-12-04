---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-497：`cultivation` 对 `.dsh-company` 符号链接抛出未捕获的 `UnsafeCompanyPathError` 崩溃，且只读列表绕过 `.dsh-company` 符号链接检查

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 08ca1ed5

## 症状

1. 当工作区的 `<workspace>/.dsh-company`（或其内部父目录）为 symlink 或非常规目录时，写/改/清培养记录入口调用 [cultivation-storage.ts](../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts#L87-L93) 的 `assertCompanyResidency` 校验 `.dsh-company`，内部 `ensureCompanyDir` 抛出 **`UnsafeCompanyPathError`**；但 [cultivation.ts](../../../packages/company-pack/src/host/cultivation/cultivation.ts#L293-L302)（命令处理器）及第 867-873 行（`cultivation_propose` 工具）仅 `catch (UnsafeCultivationPathError)` 与 `CompanyWriteBlockedError`，导致 `UnsafeCompanyPathError` 逃逸为未捕获异常，直接打爆 `/cultivation` 命令与工具调用（而 `commandArchive` 第 649-654 行则静默吞错为 `failed += 1`）。
2. 读路径 [cultivation-storage.ts:241-250](../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts#L241-L250) 的 `recordsDirectoryState` 只对 `cultivation` 与 `records` 做 `lstat`，完全不校验 `.dsh-company` 自身是否为 symlink，读取时照常穿透。

## 运行面

`host`（`packages/company-pack/src/host/cultivation/cultivation-storage.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`）。

## 复现

```sh
grep -n "UnsafeCultivationPathError\|UnsafeCompanyPathError\|assertCompanyResidency" packages/company-pack/src/host/cultivation/cultivation.ts packages/company-pack/src/host/cultivation/cultivation-storage.ts
```

1. 将 `<workspace>/.dsh-company` 设为指向外部目录的符号链接。
2. 读路径 `/cultivation list` 或 `check` 调用 `recordsDirectoryState` 只检查 `dirname(recordsDir)`，不会拒绝，直接沿 symlink 读入外部培养记录。
3. 写路径 `cultivation_propose` 或 `/cultivation correct` 进入 `ensureDirectory` → `assertCompanyResidency` → `ensureCompanyDir` 抛出 `UnsafeCompanyPathError`；`cultivation.ts:294, 868` 未捕获该异常，直接 rethrow 崩溃。

## 根因与证据

`assertCompanyResidency`（[cultivation-storage.ts:92](../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts#L92)）复用了 `company-root.ts` 的 `ensureCompanyDir`（抛 `UnsafeCompanyPathError`），未将其转译为 `UnsafeCultivationPathError` 或在 `cultivation.ts` 显式捕获；同时 `recordsDirectoryState` 漏了检查 `dirname(dirname(recordsDir))`（`.dsh-company`）与 `assertCompanyResidency` 对称守卫。

## 失败类与同类排查

- 失败类：**安全边界异常类型不齐导致 `catch` 泄漏 + 读写路径校验不对称**。
- 同类排查：核查 `cultivation-storage.ts` 中 `journal`/`skill`/`method` 读写函数是否也只用了 `recordsDirectoryState` 样式的局部 `lstat`。

## 修复方案与范围

- 统一由 `assertCompanyResidency`（或在 `cultivation.ts` 所有读写捕获边界）将 `UnsafeCompanyPathError` 纳入培养安全路径错误分支（返回用户友好 error 而非崩溃）；并为只读 `recordsDirectoryState` 补上 `.dsh-company` 驻留非符号链接校验。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/host/cultivation/cultivation-storage.ts`
- 红：`.dsh-company` 为 symlink 时 `cultivation` 抛未捕获 `UnsafeCompanyPathError` 且读路径透穿；运行 `npx vitest run tests/host/cultivation/cultivation-command.spec.ts` 中 `BUG-497` 相关断言红
- 绿：统一守卫读路径安全并捕获转译 `UnsafeCompanyPathError` 为双语可读命令错误；同一命令 `npx vitest run tests/host/cultivation/cultivation-command.spec.ts` 全绿
- 提交：commit 08ca1ed5
