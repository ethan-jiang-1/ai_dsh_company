---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-660：`/delivery check` 缺 meta.md 时回执带主机绝对路径；共用 resolver 的三条形状错误同形

> 严重级别：P2（`/delivery`、`/req`、`/prd` 三条命令的用户回执都会露出 `<home>/…/deliverables/<dir>`）｜发现：2026-12-09｜状态：已修｜审查：agent — 真浏览器复现 + 用例
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `1623ff5d`（交付物回执相对路径）

## 症状

```
失败 | delivery | 缺 meta.md：<home>/company-workspace/.dsh-company/deliverables/nonexistent-dir（交付模式写在动议户口）
```

同族的 `/deliverables audit` 用的是相对位置（`审计目标不存在：.dsh-company/deliverables/…/final.md`），口径不一致。
`resolveDeliverablePath` 的三条形状错误（symlink / 不是目录 / 真实路径越界）也各拼一次 `${root}`，而它被
`/delivery`、`/req`、`/prd` 共用。

## 运行面

`packages/company-pack/src/host/commands/delivery-command.ts`、`packages/company-pack/src/host/commands/deliverable-path.ts`。

## 复现

```sh
npx vitest run tests/host/commands/delivery-command.spec.ts   # BUG-660 用例在本机复现同一形状
# 真浏览器：/delivery check nonexistent-dir → 回执里出现 <home>/… 绝对路径
```

## 根因与证据

`root` 是 `join(workspace, '.dsh-company/deliverables', slug)` 的绝对路径，直接插进 `text(...)`/`tr(...)`；
与 BUG-647…659 同族（内部路径直达用户面），只是这次在 deliverables 家族。

## 失败类与同类排查

- 失败类：#2 文案/内部细节泄漏（第九处站点）。
- 同类排查：`/deliverables audit` 已用相对位置；`/cultivation` 全族已清；`catalog.ts` 的告警只进日志（BUG-654 起不再当回执数字）。

## 修复方案与范围

两处（命令回执 + resolver 三条）改用工作区内的相对位置 `.dsh-company/deliverables/<slug>`，zh/en 同步。

## 已修判定

- 缺 meta.md 回执为「缺 meta.md：.dsh-company/deliverables/nonexistent-dir（交付模式写在动议户口）」；
- `tests/host/commands/delivery-command.spec.ts` 的 BUG-660 用例：两文件内不得再出现 `${root}` 插值，且含相对位置；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/delivery-command.ts`、`packages/company-pack/src/host/commands/deliverable-path.ts`、`tests/host/commands/delivery-command.spec.ts`
- 红：`npx vitest run tests/host/commands/delivery-command.spec.ts`
- 绿：`npx vitest run tests/host/commands/delivery-command.spec.ts`
- 提交：commit 1623ff5d

真浏览器红证（修复前）：`/delivery check nonexistent-dir` 的回执为
`未通过 缺 meta.md：<home>/company-workspace/.dsh-company/deliverables/nonexistent-dir（交付模式写在动议户口）`；
绿 = 用例断言两文件内不再有 `${root}` 插值且含 `.dsh-company/deliverables/${slug}`。
`pnpm test` 344 文件 3581 用例、typecheck/lint/dup/verify 全绿。
