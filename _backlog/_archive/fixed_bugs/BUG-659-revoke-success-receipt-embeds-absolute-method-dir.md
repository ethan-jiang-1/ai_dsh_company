---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-659：撤回**成功**的回执把方法层绝对目录拼进去，与同族已去路径的失败文案不一致

> 严重级别：P2（成功回执泄漏主机绝对路径；与 archive 的相对位置口径不一致）｜发现：2026-12-09｜状态：已修｜审查：agent — 单测先红后绿
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `1455cd30`（撤回成功回执相对路径）

## 症状

`/cultivation revoke <method>` 成功回执：

```
已撤回方法 method-…（删除 <home>/company/methods/vp-eng/method-…；标记 1 条记录）。新开的 … 会话不再加载它。
```

而同一族的失败文案（BUG-648/657）已不再回显路径；`archive` 的成功回执用的是**相对**位置（`cultivation/records-archive/`）。

## 运行面

`packages/company-pack/src/host/cultivation/cultivation.ts`（`commandRevoke` 成功分支）。

## 复现

```sh
npx vitest run tests/host/cultivation/cultivation-command.spec.ts   # BUG-659 用例在本机复现同一形状
# 真浏览器：/cultivation adopt <id> 后用 /cultivation revoke method-<id>，看回执里的 "删除 …" 段
```

## 根因与证据

成功分支直接插值 `methodDir`（`<cultivationRoot>/<role>/<slug>`，即 `<dshHome>/company/methods/…`）；
去路径改造此前只覆盖失败文案，成功文案漏了，于是同一操作的两条回执口径不一致。

## 失败类与同类排查

- 失败类：#2 文案/内部细节泄漏（成功面）。
- 同类排查：`archive` 成功回执已用相对位置；`adopt` 成功回执只用 slug（不拼路径）；`purge` 只报条数——本轮核对后仅此一处。

## 修复方案与范围

成功回执改为工作区内相对位置 `company/methods/<role>/<slug>`（与 `archive` 同风格），zh/en 同步。

## 已修判定

- 成功回执为「已撤回方法 <slug>（删除 company/methods/vp-eng/<slug>；标记 N 条记录）」且不含 `<home>`；
- `tests/host/cultivation/cultivation-command.spec.ts` 的 BUG-659 用例：源内不得再出现 `删除 ${methodDir}` / `deleted ${methodDir}`；
- 修复前同用例红；`pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`、`tests/host/cultivation/cultivation-command.spec.ts`
- 红：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 绿：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 提交：commit 1455cd30

红 = 把成功回执改回 `删除 ${methodDir}` ⇒ 用例里 `not.toContain('删除 ${methodDir}')` 失败；
绿 = 改为 `company/methods/${targetRole}/${slug}` 后通过（zh/en 两处同步）。
`pnpm test` 344 文件 3580 用例、typecheck/lint/dup/verify 全绿。
