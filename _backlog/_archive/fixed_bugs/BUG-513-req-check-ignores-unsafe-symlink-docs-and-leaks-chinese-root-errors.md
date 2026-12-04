---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-513：`/req check` 对 symlink/目录型 `meta.md` 与需求草稿静默跳过（回退默认 `productType`/层规则）且 `ensureCompanyRoot` 在英文下泄漏中文

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 43c802c8

## 症状

1. 与 [prd-gate.ts:231-232, 315-317](../../../packages/company-pack/src/host/commands/prd-gate.ts#L315-L317) 遇 symlink/越界文件即 fail-closed 拒绝不同，[req-command.ts](../../../packages/company-pack/src/host/commands/req-command.ts#L161-L162,L230-L233,L253-L254) 使用只返回 `string | undefined` 的 `readTextInside` 读取 `drafts/*.md`、`meta.md` 与 `company.md`。若 `meta.md` 是 symlink 或目录，`readTextInside` 返回 `undefined` 并被当作「不存在」，导致 `metaText`、`productType` 与 `deliveryMode`（回退成 `'productized'`）全部静默丢失，令禁用层/坏 `numbering:`/非法 `deliveryMode` 的动议逃过校验或以旧动议豁免放行；若某个额外文档（如 `syrs.md`、`allocation.md`）是 symlink，也被当不存在跳过，而 `prd-gate` 对同一动议直接拒绝。
2. [req-command.ts:221](../../../packages/company-pack/src/host/commands/req-command.ts#L221) 与 [deliverable-path.ts:40](../../../packages/company-pack/src/host/commands/deliverable-path.ts#L40) 调用 `ensureCompanyRoot(workspace)` 时未传 `{ lang }`，`.dsh-company` 为 symlink 或被占坑时英文模式下报错泄漏纯中文。

## 运行面

`host`（`packages/company-pack/src/host/commands/req-command.ts`、`packages/company-pack/src/host/commands/deliverable-path.ts`）。

## 复现

```sh
sed -n '220,255p' packages/company-pack/src/host/commands/req-command.ts
sed -n '39,42p' packages/company-pack/src/host/commands/deliverable-path.ts
```

1. 将合法动议目录的 `meta.md`（或 `drafts/syrs.md`）换成外部 symlink，保证其余 3 份基础草稿完整。
2. 触发 `present_deliverables` 被 `prd-gate` 以 `unsafe-root-meta`/`unsafe-req-doc` 拦截；运行 `/req check <slug>` 则因 `readTextInside` 返回 `undefined` 而静默跳过 `meta.md` 或 `syrs.md`，不再按不安全路径拒绝。

## 根因与证据

`/req check` 仍在使用早期只返回 `string | undefined` 的 `readTextInside` 读盘，未接入区分 `'missing'` 与 `'unsafe'` 的 `readCompanyFileAt`；同时 `ensureCompanyRoot` 默认中文抛出 `UnsafeCompanyPathError`。

## 失败类与同类排查

- 失败类：**安全检查 `unsafe` 与 `missing` 混为一谈（fail-open），与 `prd-gate` 判据分裂**。
- 同类排查：与 `BUG-512` 同源，需连同 `prd-command.ts` 等命令统一收口 `readCompanyFileAt` 与 `ensureCompanyRoot(workspace, { lang })`。

## 修复方案与范围

- `/req check` 与 `resolveProductType` 改用区分 `unsafe` 的读文件接口并在 `unsafe` 时直接 fail-closed 返回错误；`req-command.ts` 与 `deliverable-path.ts` 向 `ensureCompanyRoot` 传入当前语言，并补 symlink/dir 回归用例。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/safe-file.ts`、`packages/company-pack/src/host/commands/req-command.ts`、`packages/company-pack/src/host/run-bundle/company-root.ts`
- 红：`/req check` 静默忽略不安全 symlink 文档且英文下 `ensureCompanyRoot` 回退中文报错；运行 `npx vitest run tests/host/commands/req-command.spec.ts` 中 `BUG-513` 相关断言红
- 绿：识别 `unsafe` 文档立即阻断报 `error`，并支持 `ensureCompanyRoot` 按 `lang` 出双语报错；同一命令 `npx vitest run tests/host/commands/req-command.spec.ts` 全绿
- 提交：commit 43c802c8
