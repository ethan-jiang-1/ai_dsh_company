---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-664：`readFileInsideState` 的不安全/不可读文案拼绝对路径与原始 errno，`/req`、`/prd`、`/delivery` 原样当回执

> 严重级别：P2（三条命令的用户回执泄漏主机绝对路径；同族第十二处）｜发现：2026-12-09｜状态：已修｜审查：agent — 用例 + 全链
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `f4801307`（safe-file 去路径）

## 症状

交付物文件是 symlink / 越界 / 不可读时，`/req check`、`/prd check`、`/delivery check` 会直接显示：

```
路径不安全（symlink）：<home>/company-workspace/.dsh-company/deliverables/<dir>/drafts/mrd.md
文件不可读（EACCES: permission denied, open '<home>/…/meta.md'）：<home>/…/meta.md
```

## 运行面

`packages/company-pack/src/host/fs/safe-file.ts` 的 `readFileInsideState`（`reasonZh` / `reasonEn`）；
三个调用点把 `read.reasonZh` 原样 `tr(...)` 成回执（`req-command.ts`、`delivery-command.ts`）。

## 复现

```sh
npx vitest run tests/host/fs/safe-file.spec.ts   # BUG-664 用例在本机复现同一形状
```

## 根因与证据

```ts
reasonZh: `路径不安全（${labelZh}）：${path}`,
reasonZh: `文件不可读（${(error as Error).message}）：${path}`,
```

`path` 是绝对路径，`error.message` 是含路径的 errno 原文；这段文案被三条命令直接当用户回执（BUG-512/513 当初只做了双语，
没做去路径）。

## 失败类与同类排查

- 失败类：#2 文案/内部细节泄漏（第十二处）。
- 同类排查：`host/fs/write-failure.ts::redactHostPaths` 只认 `.dsh-company/`、`company/methods/` 两个锚点，
  对"根外文件"（如 `<home>/outside.md`）无效——所以本卡改用**相对根或仅文件名**的 `displayPath(root, path)`，
  而不是复用 redact。

## 修复方案与范围

新增 `displayPath(root, path)`：在公司盘根内给 `.dsh-company/<相对>`，根外只给 `basename`；
不可读原因改用 `writeFailureClause`（errno 码 + 建议，无路径）。zh/en 同步。

## 已修判定

- 三类（symlink / 越界 / 不可读）文案都只含 `.dsh-company/…` 或纯文件名，不含 `<home>`，也不含 `EACCES: permission denied` 原文；
- `tests/host/fs/safe-file.spec.ts` 的 BUG-664 用例覆盖三类；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/safe-file.ts`、`tests/host/fs/safe-file.spec.ts`
- 红：`npx vitest run tests/host/fs/safe-file.spec.ts`
- 绿：`npx vitest run tests/host/fs/safe-file.spec.ts`
- 提交：commit f4801307

红 = 越界/symlink 文案含 `<home>/…`（`not.toContain(home)` 失败）、不可读文案含 `EACCES: permission denied, open '<home>/…'`；
绿 = 三类都只含 `.dsh-company/…` 或纯文件名，`pnpm test` 344 文件 3588 用例、typecheck/lint 全绿。
