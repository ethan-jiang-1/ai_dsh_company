---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-652：presented 账本的写入/损坏告警把主机绝对路径与原始 errno 拼进用户可见文案

> 严重级别：P2（用户可见文案泄漏 DSH_HOME 绝对账本路径、临时文件名与原始 errno；同族第五、六处站点）｜发现：2026-12-09｜状态：已修｜审查：agent — 单测先红后绿
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `dbf788a8`（presented 账本告警去路径化）

## 症状

presented 账本写不进去（目录只读）或账本损坏时，用户会看到：

```
presented 账本文件写入失败（EACCES: permission denied, open '<dshHome>/company/ledger/<hash>.json.<pid>.<uuid>.tmp'）
presented 审计账本损坏（<dshHome>/company/ledger/<hash>.json：<原始 errno>）；已保留原文件…
```

两处都带**主机绝对路径**（前者还带临时文件名），后者还带原始 errno。

## 运行面

`packages/company-pack/src/host/ledger/presented-domain.ts`（`fileStore.write` / `domainStore.write` 的 catch、`read` 的 corrupt 分支、`ensureLedgerUnlocked` 的损坏告警）。

## 复现

```sh
npx vitest run tests/host/ledger/presented-domain.spec.ts   # BUG-652 用例在本机复现同一形状
```

## 根因与证据

四处直接插值 `(error as Error).message`（含路径的 errno 原文），损坏告警还拼了 `state.path`（DSH_HOME 下的绝对账本路径）。
这是 BUG-647/648/650/651 之外的**第五、六处**同类站点——同族但住在 `presented-domain` 这层。

## 失败类与同类排查

- 失败类：#2 文案/内部细节泄漏。
- 同类排查：`presented-ledger.ts`（BUG-651）、`catalog.ts`（BUG-650）、`cultivation.ts`（BUG-647/648）已归一；
  `presented-domain` 的 `logDomain` 两处（`lifecycle hook failed` / `domain 打开失败`）只进主机日志，不进用户回执，保留原样。

## 修复方案与范围

写入/损坏文案统一走共享 `writeFailureClause`（`host/fs/write-failure.ts`），只留 errno 码或错误类名；
损坏告警**去掉** `state.path` 绝对路径（保留"已保留原文件，presented 暂按未核处理"的语义）。zh/en 成对保留。

## 已修判定

- `tests/host/ledger/presented-domain.spec.ts` 的 BUG-652 用例：写入失败 warning 含 `EACCES`、不含 `env.home` 与 `.tmp`（zh/en 两侧）；
  损坏 warning 含「presented 审计账本损坏」且不含 `env.home`；
- 修复前同用例红（实测收到含 `<env.home>/company/ledger/<hash>.json.<pid>.<uuid>.tmp` 的原文）；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-domain.ts`、`tests/host/ledger/presented-domain.spec.ts`
- 红：`npx vitest run tests/host/ledger/presented-domain.spec.ts`
- 绿：`npx vitest run tests/host/ledger/presented-domain.spec.ts`
- 提交：commit dbf788a8

红 = 把 `fileStore.write` 的文案改回 `(error as Error).message` ⇒ 用例实测收到
`presented 账本文件写入失败（EACCES: permission denied, open '<env.home>/company/ledger/<hash>.json.<pid>.<uuid>.tmp'）`
（`not.toContain(env.home)` 失败）；绿 = 改走 `writeFailureClause` 后为
`presented 账本文件写入失败（目录不可写或磁盘已满（EACCES））`，损坏告警也不再带绝对路径。
`pnpm test` 344 文件 3570 用例、typecheck/lint/dup/verify 全绿。
