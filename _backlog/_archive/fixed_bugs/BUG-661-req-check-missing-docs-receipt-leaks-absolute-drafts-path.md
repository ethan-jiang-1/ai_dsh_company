---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-661：`/req check` 缺需求文档时回执拼 drafts 目录的绝对路径

> 严重级别：P2（用户可见回执泄漏 `<home>/…/deliverables/<slug>/drafts`；同族第十处）｜发现：2026-12-09｜状态：已修｜审查：agent — 用例 + 全链
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `691e545f`（req 回执相对路径）

## 症状

```
失败 | req | 缺需求文档：<home>/company-workspace/.dsh-company/deliverables/2026-12-05-wip-draft-only/drafts（至少要有 mrd.md / strs.md / prd.md）
```

## 运行面

`packages/company-pack/src/host/commands/req-command.ts`（`check` 的 docs.length === 0 分支）。

## 复现

```sh
npx vitest run tests/host/commands/req-command.spec.ts   # BUG-661 用例在本机复现同一形状
# 真浏览器：对没有 drafts 的交付物目录跑 /req check <slug>
```

## 根因与证据

`resolveDeliverablePath` 返回的 `dir` 是绝对路径（`<workspace>/.dsh-company/deliverables/<slug>/drafts`），
此处直接插值进 `tr(...)`。同族 `/deliverables`（相对位置）、`/delivery`（BUG-660 已修）都已去路径，本条漏了。

## 失败类与同类排查

- 失败类：#2 文案/内部细节泄漏（第十处）。
- 同类排查：`requirements-check.ts` / `prd-check.ts` 的报错用 `doc.rel`（`drafts/mrd.md` 之类相对位置），本轮核对无绝对路径；
  `req-command` 其它分支（`read.reasonZh`、`companyRead.reasonZh`）来自 `readFileInsideState`，文案本身不含路径。

## 修复方案与范围

改用 `.dsh-company/deliverables/<slug>/drafts`（zh/en 同步）。

## 已修判定

- 回执为「缺需求文档：.dsh-company/deliverables/<slug>/drafts（至少要有 mrd.md / strs.md / prd.md）」；
- `tests/host/commands/req-command.spec.ts` 的 BUG-661 用例：源内不得再出现 `缺需求文档：${dir}`；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/req-command.ts`、`tests/host/commands/req-command.spec.ts`
- 红：`npx vitest run tests/host/commands/req-command.spec.ts`
- 绿：`npx vitest run tests/host/commands/req-command.spec.ts`
- 提交：commit 691e545f

红 = 源内仍有 `缺需求文档：${dir}`（真浏览器实测回执含 `<home>/…/deliverables/2026-12-05-wip-draft-only/drafts`）；
绿 = 改为 `.dsh-company/deliverables/${parsed.slug}/drafts` 后用例通过。`pnpm test` 344 文件 3582 用例、
typecheck/lint/dup/verify 全绿。
