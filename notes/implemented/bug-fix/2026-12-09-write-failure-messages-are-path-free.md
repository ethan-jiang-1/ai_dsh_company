# Agent Note: 写入失败的文案一律经 `host/fs/write-failure.ts`，不回显路径

Status: implemented

> Owns: `packages/company-pack/src/host/fs/write-failure.ts`
> Pin: `tests/host/ledger/catalog.spec.ts`
> Supersedes: 无

> （2026-12-09）

## 问题

这一轮探索在**七个**不同站点撞到同一个形状：写入/删除失败时，命令面把 `(error as Error).message` 直接拼进用户可见文案，而 Node 的 errno 消息天然带**主机绝对路径**（常常还有含 UUID 的临时文件名）：

1. `cultivation correct` 记录盘只读 → `EACCES: permission denied, open '<home>/…/2026…md.<uuid>.tmp'`（BUG-647）
2. `cultivation adopt` 方法盘只读 → 同形（BUG-647/649）
3. `cultivation revoke` 删方法失败 → `Permission denied: '<home>/…/methods/<role>/<slug>'`（BUG-648）
4. `/deliverables audit` 索引写回 → `<home>/…/deliverables-index.json.<pid>.<uuid>.tmp`（BUG-650）
5. presented 账本写回 → `<home>/…/deliverables-presented.json.<uuid>.tmp`（BUG-651）
6. presented-domain 写入/损坏告警 → 同上，且损坏告警还拼了 `state.path`（BUG-652）
7. writer lease 获取失败 → `<dshHome>/company-pack.lock`（BUG-653）

除路径泄漏外还有两个副作用：zh 界面里夹英文 errno；用户拿不到任何行动建议（该修权限？该清空间？）。

## 决定

**写入语义的失败在 `host/fs/write-failure.ts` 统一归一，所有用户可见文案只用它**：

- `WRITE_ERRNO_CODES`（`EACCES/EPERM/EROFS/ENOSPC/EDQUOT`）+ `errnoCodeOf()` 做判定；
- `writeFailureClause(error, tr)` 给本地化短句：写入类 errno → 「目录不可写或磁盘已满（CODE）」；其它错误 → 只给**错误类名**，绝不带 message；
- 命令面（`cultivation`、`ledger/catalog`、`ledger/presented-*`、`run-bundle/lease`）一律经它拼文案，**不再出现 `(error as Error).message` 进用户回执**；
- 未知异常仍在命令边界**原样抛出**（fail-loud）：友好文案只覆盖"用户能自己修"的失败，不掩盖程序 bug。

只进**主机日志**的插值（`governance-export.ts`、`index.ts` 的 `logHost(...,'warn',…)`）**保留原文**——排障需要路径与 errno。

这一族后来扩到十处站点（含成功回执与交付物命令族），收口成一条更宽的规则：见 [用户可见回执绝不回显主机路径](./2026-12-09-user-facing-receipts-never-echo-host-paths.md)。

## 备选方案

- **在 UI 层遮罩路径（正则替换）**：被否。遮罩只作用于渲染，日志与第三方消费方仍拿到脏字符串，且容易遮掉有用信息；根因在文案构造处。
- **把 errno 完全吞掉、统一说「写入失败」**：被否。`EACCES` 与 `ENOSPC` 的处置完全不同（改权限 vs 清空间），码值是最小必要的可行动信息。
- **各站点各自实现一份归一**：被否。这正是七处泄漏的成因；放 `host/fs/` 既不引入域间边（`cultivation`/`ledger`/`run-bundle` 都能用），也让 `errnoCodeOf` 只有一份。
- **对未知异常也给友好文案**：被否。会把真实 bug 变成"用户可自修"的假象，与仓内 fail-loud 纪律相反。

## 后果

付出的代价：`src/host` 多了一处共享模块与两条成对（zh+en）文案，CJK 棘轮按既有惯例登记（`write-failure.ts` 4、`cultivation.ts` 218）；错误信息不再"自带现场"，排障要去看主机日志。

买到的：用户可见文案零主机路径、零临时文件名、零英文 errno 裸串；七个站点共用一份判定，新增写入路径只要接 `writeFailureClause` 就自动合规；`EACCES`/`ENOSPC`/`EROFS` 等码值仍然保留，用户知道该改权限还是清空间。

## 验证

- `tests/host/cultivation/cultivation-command.spec.ts`、`tests/host/ledger/catalog.spec.ts`、`tests/host/ledger/presented-domain.spec.ts`、`tests/host/run-bundle/lease.spec.ts` 各自用 chmod 造只读目录；把对应站点改回 `(error as Error).message` 时，该文件的用例会红在"文案不应包含公司根路径/临时文件名"这条断言上。
- 真浏览器侧看 `checks/lanes/ui-scene.entry.ts --isolated --seeded` 的种盘世界：把记录盘/方法盘/`kb` 任一置只读后跑对应命令，回执里只应出现 errno 码与建议句；出现 `'/` 开头的路径即回归。
- 若谁把某处改回 `(error as Error).message`，对应具名用例即红；shared helper 的改动面由 `host/fs/write-failure.ts` 的 `Owns` 约束。
