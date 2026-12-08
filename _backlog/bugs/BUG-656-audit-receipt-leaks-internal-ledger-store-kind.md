---
status: 修复就绪
severity: P2
opened: 2026-12-09
---

# BUG-656：审计成功回执把内部存法 `store.kind`（`domain`/`file`）直接当产品语言给用户

> 严重级别：P2（用户可见文案泄漏实现术语：`presented 账本 = domain` 对用户无意义）｜发现：2026-12-09｜状态：修复就绪
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

## 症状

`/deliverables audit <final.md> true` 成功回执：

```
已审计 .dsh-company/deliverables/d/final.md = true（presented 账本 = domain；索引已重生成）。
```

`domain` / `file` 是**内部存法**（Cordis 存储域 vs 工作区文件）；en 面同样吐 `presented ledger = domain`。

## 运行面

`packages/company-pack/src/host/commands/deliverables-command.ts`（成功回执拼 `store.kind`）。

## 复现

```sh
npx vitest run tests/host/commands/deliverables-command.spec.ts   # BUG-656 用例在本机复现同一形状
```

## 根因与证据

```ts
`已审计 …（presented 账本 = ${store.kind}；索引已重生成…）`
```

`store.kind` 是 `PresentedLedgerStore` 的实现细节（`'domain' | 'file'`），此前没有任何面向用户的映射；
同一回执里其它部分都走 `text(zh, en)` 的人话。

## 失败类与同类排查

- 失败类：#2 文案/内部术语泄漏（与写入失败七站点同族：内部信息直达用户面）。
- 同类排查：`/cultivation check` 的「方法层与已采纳记录一致」等回执不含内部枚举；`presented 账本未初始化（无 workspace）`
  这条本身就是人话、且带 absent-workspace 语境，保留；`error` 分支的 `result.warning` 是已本地化诊断串。

## 修复方案与范围

新增 `ledgerStoreLabel(kind, text)`：`domain → 应用存储 / app storage`、`file → 工作区文件 / workspace file`，
未知 kind 原样保留（fail-visible，新增存法没配话术时能被看到）；回执改用「presented 账本存于应用存储」。

## 已修判定

- 成功回执为「…（presented 账本存于应用存储；索引已重生成）」且不含 `= domain`；
- `tests/host/commands/deliverables-command.spec.ts` 的 BUG-656 用例覆盖 domain/file/未知/英文四档；
- 修复前同用例红（收到 `presented 账本 = domain`）；`pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。
