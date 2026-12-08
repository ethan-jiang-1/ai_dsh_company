---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-663：`UnsafeCultivationPathError` / `UnsafeCompanyPathError` 的 message 带主机绝对路径，命令边界原样渲染给用户

> 严重级别：P2（用户回执出现 `<home>/…`；同族第十一处站点，且这两个 typed error 被多处共用）｜发现：2026-12-09｜状态：已修｜审查：agent — 用例 + 全链
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `56ad523e`（本轮修复批）

## 症状

把 `cultivation/records` 换成同名普通文件后跑 `/cultivation check`：

```
失败 | cultivation | 培养记录目录不是安全目录（文件/symlink）：拒绝不安全的培养路径：<home>/company-workspace/.dsh-company/cultivation/records；请修复后重试。
```

`UnsafeCompanyPathError` 侧同理（`公司盘路径越出根：<home>/…`、`公司盘路径经由 symlink 目录回退：<abs>`）。

## 运行面

`packages/company-pack/src/host/cultivation/cultivation.ts` 的 `unsafeCultivationErrorText`（渲染 `error.message` / `error.messageEn`）、
错误类 `cultivation-storage.ts::UnsafeCultivationPathError`、`run-bundle/company-root.ts::UnsafeCompanyPathError`。

## 复现

```sh
npx vitest run tests/host/cultivation/cultivation-command.spec.ts   # BUG-662/663 用例在本机复现同一形状
```

## 根因与证据

两个错误类的构造函数把**绝对路径**写进 `message`（`拒绝不安全的培养路径：${path}`），而命令边界的
`unsafeCultivationErrorText` 直接 `t(error.message, error.messageEn)` 渲染——BUG-657 只修了"目录不可达"这条平行分支，
没覆盖 typed error 这条。

## 失败类与同类排查

- 失败类：#2 文案/内部细节泄漏（第十一处）。
- 同类排查：`readFileInsideState` 的 `reasonZh/reasonEn` 是否也带路径待核（下一轮）；`plainFileProblem`、`catalog` 告警只进日志。

## 修复方案与范围

`host/fs/write-failure.ts` 新增 `redactHostPaths(text)`：把 `/…/.dsh-company/`、`/…/company/methods/` 前缀收敛成相对位置；
命令边界两处渲染前先过它（zh/en 都过）。零 `vendor/dsh/` 改动。

## 已修判定

- `records` 被同名文件占坑时回执为「培养记录目录不是安全目录（文件/symlink）：**.dsh-company/cultivation/records**；请修复后重试。」
  （不含 `<home>`）；
- `tests/host/cultivation/cultivation-command.spec.ts` 的 BUG-662/663 用例：行为面断言回执不含 workspace 路径；
  函数面断言两处前缀收敛、`company/methods/…` 同样收敛；
- `pnpm typecheck` / `lint` / `dup` / `test` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/write-failure.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`tests/host/cultivation/cultivation-command.spec.ts`
- 红：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 绿：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 提交：commit 56ad523e

红 = records 被同名文件占坑时回执含 `<workspace>` 绝对路径（`not.toContain(workspace)` 失败）；
绿 = `redactHostPaths` 后为「…：.dsh-company/cultivation/records；请修复后重试。」，函数面另钉两类前缀收敛。
`pnpm test` 344 文件 3587 用例、typecheck/lint/dup/verify 全绿。
