---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-648：撤回失败的回执把 Node 原始消息（含方法层主机绝对路径）拼进用户可见文案

> 严重级别：P2（用户可见回执泄漏主机绝对路径与内部目录结构；与 BUG-647 同族、另一处站点）｜发现：2026-12-09｜状态：已修｜审查：agent — 真浏览器只读盘复跑 + 用例
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `8abe25f2`（撤回失败原因归一）

## 症状

把方法层置为只读后执行 `/cultivation revoke method-…`，回执是：

```
失败 | cultivation | 撤回 method-… 失败（EACCES, Permission denied: '<home>/…/methods/vp-eng/method-…'）；记录已回滚。
```

「记录已回滚」这半句是对的、也有用；问题在前半句：**原始 errno 消息 + 主机绝对路径 + 内部方法目录结构**。

## 运行面

`packages/company-pack/src/host/cultivation/cultivation.ts`（`commandRevoke` 的失败分支）。

## 复现

```sh
# 1) 隔离实例
npx tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep
# 2) 先造一条可撤回的方法（会话里 /cultivation correct … 然后 /cultivation adopt <id>）
# 3) 把方法层置为只读
bash -c 'M=$(ls -d runtime/tmp/ui-scene-*/*/company/methods | tail -1); chmod -R a-w "$M"'
# 4) 会话里执行：/cultivation revoke method-<id>
npx tsx runtime/tmp/explore/AC3-revoke-ro.ts   # 探针脚本（SEEDED_URL / METHOD_SLUG 指向该实例）
# 5) 复原：bash -c 'M=$(ls -d runtime/tmp/ui-scene-*/*/company/methods | tail -1); chmod -R u+w "$M"'
```

## 根因与证据

`commandRevoke` 的 catch 里直接拼 `(error as Error).message`：

```ts
text: t(`撤回 ${slug} 失败（${(error as Error).message}）；${note.zh}。`, …)
```

Node 的 errno 消息天然带路径（`rmdir '<abs>'`）。BUG-647 已把「写入类 errno」在**命令边界**归一，
但撤回是在命令体内部自己拼文案，绕过了那层边界。

## 失败类与同类排查

- 失败类：#2 文案/内部细节泄漏（与 BUG-647 同族）。
- 同类排查：本轮逐一验过 `correct`（记录盘只读）与 `adopt`（方法盘只读）——两者都已走本地化归一，不再带路径；
  `archive`/`purge`/`reject` 的失败分支不拼 `error.message`（返回结构化原因），本轮未命中。

## 修复方案与范围

新增 `cultivationFailureReason(error, t)`：errno 码归一为「目录不可写或磁盘已满（EACCES）」，其它错误只给
**错误类名**（不含 message），绝不带路径；撤回失败分支改用它。`cultivationWriteErrnoText` 与它共用
`WRITE_ERRNO_CODES` 与 `cultivationErrnoCodeOf()`。零 `vendor/dsh/` 改动。

## 已修判定

- 只读方法盘下同一命令回执变为「撤回 … 失败（目录不可写或磁盘已满（EACCES））；记录已回滚。」（无路径、无原始消息）；
- `tests/host/cultivation/cultivation-command.spec.ts` 的 BUG-648 用例覆盖 errno/非 errno 两种归一与回执接线；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`、`checks/lib/company-static-audit.ts`（CJK 棘轮按惯例登记 +4）、`tests/host/cultivation/cultivation-command.spec.ts`
- 红：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 绿：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 提交：commit 8abe25f2

红 = 把撤回失败分支改回 `(error as Error).message` ⇒ 只读方法盘下的回执是
`撤回 method-… 失败（EACCES, Permission denied: '<home>/…/methods/vp-eng/method-…'）；记录已回滚。`；
绿 = 同档回执为「撤回 method-… 失败（目录不可写或磁盘已满（EACCES））；记录已回滚。」，
用例另覆盖非 errno（只给类名、不带 message）与 `cultivationErrnoCodeOf` 的正负输入。
`pnpm test` 344 文件 3566 用例、typecheck/lint/dup/verify 全绿。
