---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-653：writer lease 拿不到时的 reason 直接拼原始 errno（含主机绝对路径与锁文件名），而它会进用户可见的 blocked 文案

> 严重级别：P2（用户可见文案泄漏主机绝对路径与内部锁文件名；写入失败家族第七处站点）｜发现：2026-12-09｜状态：已修｜审查：agent — 单测先红后绿
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `460d0503`（lease 失败原因归一）

## 症状

lease 目录不可写时，`acquireCompanyLease` 返回：

```
无法写 writer lease：EACCES: permission denied, open '<dshHome>/company-pack.lock'
```

该 `reason` 会经 `blockedCompanyText(reason, action)` 进入写命令的 blocked 回执（「无法…：<reason>」）。

## 运行面

`packages/company-pack/src/host/run-bundle/lease.ts`（`acquireCompanyLease` 的写失败分支）、
`packages/company-pack/src/host/commands/blocked-text.ts`（消费 reason）。

## 复现

```sh
npx vitest run tests/host/run-bundle/lease.spec.ts   # BUG-653 用例在本机复现同一形状
```

## 根因与证据

```ts
return { acquired: false, path, reason: `无法写 writer lease：${(error as Error).message}`, … }
```

Node 的 errno 消息里既有主机绝对路径也有锁文件名；`blockedCompanyText` 又把 reason 原样插进用户回执。
与 BUG-647/648/650/651/652 同族，只是住在本仓最底层的 run-bundle。

## 失败类与同类排查

- 失败类：#2 文案/内部细节泄漏。
- 同类排查：`governance-export.ts` 的两处同名插值只进 host 日志（`logHost(...,'warn',…)`），不进用户回执，保留原文以便排障；
  `index.ts` 里若干 `result.warnings` 同样只进日志。

## 修复方案与范围

`reason` / `reasonEn` 改用共享 `writeFailureClause`（`host/fs/write-failure.ts`），只留 errno 码；不改变 blocked 文案的前缀语义。

## 已修判定

- `tests/host/run-bundle/lease.spec.ts` 的 BUG-653 用例：租约目录 0o500 时 `reason` 含 `EACCES`、不含 dshHome 与 `company-pack.lock`；
  `reasonEn` 不含 dshHome；`blockedCompanyText(reason, …)` 渲染后同样不含路径；
- 修复前同用例红（实测 reason 为 `无法写 writer lease：EACCES: permission denied, open '<home>/company-pack.lock'`）；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/lease.ts`、`tests/host/run-bundle/lease.spec.ts`
- 红：`npx vitest run tests/host/run-bundle/lease.spec.ts`
- 绿：`npx vitest run tests/host/run-bundle/lease.spec.ts`
- 提交：commit 460d0503

红 = 把 `reason` 改回 `(error as Error).message` ⇒ 用例实测收到
`无法写 writer lease：EACCES: permission denied, open '<home>/company-pack.lock'`（含 `home` 与锁文件名）；
绿 = 改走 `writeFailureClause` 后为 `无法写 writer lease：目录不可写或磁盘已满（EACCES）`，
`reasonEn` 与 `blockedCompanyText` 渲染同样不含路径。`pnpm test` 344 文件 3571 用例、typecheck/lint/dup/verify 全绿。
