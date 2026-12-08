---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-651：presented 账本写失败的 warning 把 Node 原始 errno + 主机绝对路径 + 临时文件名拼进审计回执

> 严重级别：P2（用户可见回执泄漏主机绝对路径与内部临时文件名；写入失败家族第四处站点）｜发现：2026-12-09｜状态：已修｜审查：agent — 单测先红后绿
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `6374f25d`（presented 账本写失败归一）

## 症状

`.dsh-company/kb` 不可写时，`/deliverables audit …` 的账本写回失败分支返回：

```
审计未写账本：EACCES: permission denied, open '<home>/…/.dsh-company/kb/deliverables-presented.json.86359.<uuid>.tmp'
```

## 运行面

`packages/company-pack/src/host/ledger/presented-ledger.ts`（`setPresentedAudit` 的 catch）。

## 复现

```sh
npx vitest run tests/host/ledger/catalog.spec.ts   # BUG-651 用例在本机复现同一形状（chmod kb 0o500）
```

真浏览器路径同上：只读 `kb` 后 `/deliverables audit …`，账本写回失败的 warning 即带路径。

## 根因与证据

```ts
} catch (error) {
  return { warning: `审计未写账本：${(error as Error).message}` }
}
```

`writePresentedLedger` 走 `writeCompanyAtomic`（temp + rename），失败时 errno 消息里含绝对路径与临时文件名；
warning 又被 `/deliverables audit` 直接当回执文本返回。这是 BUG-647/648/650 之外的**第四处**同类站点。

## 失败类与同类排查

- 失败类：#2 文案/内部细节泄漏（同族第四处）。
- 同类排查：`catalog.ts`（BUG-650）与 `cultivation.ts`（BUG-647/648）已归一；本卡补 presented 账本这条；
  `governance-export` / `lease` 的同类插值只进日志与启动原因，未进命令回执（下一轮复核）。

## 修复方案与范围

`setPresentedAudit` 的 catch 改用共享 `writeFailureClause(error, …)`（`host/fs/write-failure.ts`），
只留 errno 码；不改 warning 的前缀语义（「审计未写账本」保留）。

## 已修判定

- `tests/host/ledger/catalog.spec.ts` 的 BUG-651 用例：kb 不可写时 warning 含 `EACCES` 且**不含**公司根路径与 `.tmp`；
- 修复前同用例红（实测收到含 `/var/folders/…/deliverables-presented.json.<uuid>.tmp` 的原文）；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-ledger.ts`、`tests/host/ledger/catalog.spec.ts`
- 红：`npx vitest run tests/host/ledger/catalog.spec.ts`
- 绿：`npx vitest run tests/host/ledger/catalog.spec.ts`
- 提交：commit 6374f25d

红 = 把 catch 改回 `(error as Error).message` ⇒ 用例实测收到
`审计未写账本：EACCES: permission denied, open '<公司根>/.dsh-company/kb/deliverables-presented.json.<uuid>.tmp'`
（`not.toContain(公司根)` 断言失败）；绿 = 改走 `writeFailureClause` 后 warning 为
`审计未写账本：目录不可写或磁盘已满（EACCES）`。`pnpm test` 344 文件 3569 用例、typecheck/lint/dup/verify 全绿。
