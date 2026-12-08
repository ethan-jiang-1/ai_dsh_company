---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-650：`/deliverables audit` 在索引写回失败时把 Node 原始 errno + 主机绝对路径 + 临时文件名拼进回执

> 严重级别：P2（用户可见回执泄漏主机绝对路径与内部临时文件名；与 BUG-647/648 同族，第三处站点）｜发现：2026-12-09｜状态：已修｜审查：agent — 只读 kb 真浏览器复跑 + 用例
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `bb0a252a`（索引写回失败归一）

## 症状

把 `.dsh-company/kb` 置为只读后执行 `/deliverables audit <final.md> true`，回执是：

```
审计已写入账本，但成品索引写入失败：catalog 写入失败：EACCES: permission denied,
open '<home>/…/.dsh-company/kb/deliverables-index.json.20854.<uuid>.tmp'
```

「审计已写入账本」这半句是对的（账本确实落盘了）；问题在另一半：**原始 errno + 主机绝对路径 + 临时文件名**。

## 运行面

`packages/company-pack/src/host/ledger/catalog.ts`（`regenerate` 写失败分支）→
`packages/company-pack/src/host/commands/deliverables-command.ts`（把 `writeError` 拼进回执）。

## 复现

```sh
npx tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep
bash -c 'K=$(ls -d runtime/tmp/ui-scene-*/*/.dsh-company/kb | tail -1); chmod a-w "$K"'
# 会话里执行：/deliverables audit .dsh-company/deliverables/2026-12-04-overflow-url-stress/final.md true
npx tsx runtime/tmp/explore/AE0-settings-deliverables-ro.ts   # 探针脚本（SEEDED_URL 指向该实例）
bash -c 'K=$(ls -d runtime/tmp/ui-scene-*/*/.dsh-company/kb | tail -1); chmod u+w "$K"'
```

## 根因与证据

`catalog.ts` 的写失败分支把 `(error as Error).message` 直接拼进 `writeError`：

```ts
const message = tr(`catalog 写入失败：${(error as Error).message}`, …)
```

Node 的 errno 消息天然带路径；`deliverables-command` 又把 `writeError` 原样拼进回执，内部细节直达用户面。
BUG-647/648 只在 `host/cultivation` 内做了归一，ledger 目录没接上。

## 失败类与同类排查

- 失败类：#2 文案/内部细节泄漏（第三处站点）。
- 同类排查：本轮复核 `correct` / `adopt` / `revoke` 三处已归一；`/company-settings set …` 写的是工作区设置
  （不在 `kb/` 下，只读 `kb` 不影响，回执正常）——未命中。

## 修复方案与范围

把归一逻辑下沉到 `host/fs/write-failure.ts`（`WRITE_ERRNO_CODES` / `errnoCodeOf` / `writeFailureClause`），
`catalog.ts` 改用 `writeFailureClause(error, tr)`；`cultivation.ts` 的本地实现改为委托同一实现（保留导出名稳住既有单测）。

## 已修判定

- 只读 `kb` 下同一命令回执变为「审计已写入账本，但成品索引写入失败：catalog 写入失败：目录不可写或磁盘已满（EACCES）」
  （无路径、无临时文件名）；
- `tests/host/cultivation/cultivation-command.spec.ts` 的 BUG-650 用例覆盖归一函数与 catalog 接线；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/write-failure.ts`（新）、`packages/company-pack/src/host/ledger/catalog.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`checks/lib/company-static-audit.ts`（CJK 棘轮登记）、`tests/host/cultivation/cultivation-command.spec.ts`
- 红：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 绿：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 提交：commit bb0a252a

红 = 把 `catalog.ts` 的写失败分支改回 `(error as Error).message` ⇒ 只读 kb 下回执含绝对路径与 `.tmp` 文件名；
绿 = 同档回执为「审计已写入账本，但成品索引写入失败：catalog 写入失败：目录不可写或磁盘已满（EACCES）」，
真浏览器（重建 host 后新实例 + 只读 kb）实测无路径；`pnpm test` 344 文件 3568 用例、typecheck/lint/dup/verify 全绿。
