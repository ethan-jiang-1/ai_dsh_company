---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-658：命令边界的 errno 兜底说「写入培养数据失败…磁盘已满」，读失败时把人引错方向

> 严重级别：P2（文案与失败面不符：`check`/`archive` 的读取失败被报成"写入失败 + 磁盘满"）｜发现：2026-12-09｜状态：已修｜审查：agent — 单测守卫 + 全链
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `24b3f410`（边界文案读写中性）

## 症状

`listMethods` 等**读取**路径抛 `EACCES` 时，命令边界兜底回执是：

```
失败 | cultivation | 写入培养数据失败（EACCES）：工作区或方法层目录不可写、磁盘已满。修好权限/空间后重试。
```

用户刚在做 `check`（只读），却被告知"写入失败、可能要清磁盘"。

## 运行面

`packages/company-pack/src/host/cultivation/cultivation.ts`（`cultivationCommandHandler` 的 errno 兜底、`cultivationWriteErrnoText`）。

## 复现

```sh
npx vitest run tests/host/cultivation/cultivation-command.spec.ts   # BUG-658 用例在本机复现同一形状
```

## 根因与证据

该兜底层在 `catch` 里，拿不到"这次是读还是写"；BUG-647 起文案按"写入"写死（BUG-649 只把"记录"改成"培养数据"），
于是读路径的 errno 也套上"写入…磁盘已满"。读失败与写失败的常见原因不同（权限/占用 vs 权限/空间），措辞必须对两者都成立。

## 失败类与同类排查

- 失败类：#2 文案/语义精度（与 BUG-649 同族，但这次是读/写面）。
- 同类排查：`cultivationFailureReason`（短句，用于已知写/读点）不受影响；`check` 的逐条读方法失败已在 BUG-657 改用短句。

## 修复方案与范围

函数更名 `cultivationIoErrnoText`（旧名留 `@deprecated` 别名，避免外部误用），文案改「读写培养数据失败（CODE）：工作区或方法层目录**不可读或不可写**、磁盘已满」；
命令边界改用新名。zh/en 成对。

## 已修判定

- 边界回执变为「读写培养数据失败（EACCES）：工作区或方法层目录不可读或不可写、磁盘已满…」；
- `tests/host/cultivation/cultivation-command.spec.ts` 的 BUG-658 用例：文案含「读写」「不可读或不可写」、不再单说「写入培养数据失败（」；
  边界调用点用新名，旧名仅作别名；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`、`tests/host/cultivation/cultivation-command.spec.ts`
- 红：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 绿：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 提交：commit 24b3f410

红 = 文案仍为「写入培养数据失败（EACCES）：…不可写、磁盘已满」（`toContain('读写培养数据失败')` 失败）；
绿 = 「读写培养数据失败（EACCES）：工作区或方法层目录不可读或不可写、磁盘已满…」，边界调用点改用 `cultivationIoErrnoText`。
`pnpm test` 344 文件 3579 用例、typecheck/lint/dup/verify 全绿。
