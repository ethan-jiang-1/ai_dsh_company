---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1042：prd-check、requirements-check 与 frontmatterEndOffset 三方解析分裂

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（e56d8e91）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit e56d8e91
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
含 `#### REQ-001` 的 PRD 过 `/req check` 却挂 `/prd check`；frontmatter 内有空行时被头解析器接受，却被 `frontmatterEndOffset` 当正文扫出假违规。

## 运行面
lib（文档检查）

## 复现
```sh
sed -n '92,98p;307,312p' packages/company-pack/src/lib/docs/prd-check.ts && sed -n '208,214p' packages/company-pack/src/lib/docs/requirements-check.ts && sed -n '210,222p' packages/company-pack/src/lib/docs/markdown-shape-core.ts
# 三处标题级别与空行判定不一致
```

## 根因与证据
`prd-check.ts`（L95,309）、`requirements-check.ts`（L154,210）、`markdown-shape-core.ts:212-221` 各写各的正则。

## 失败类与同类排查
双解析器分裂（RE-31 Ch.02）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
收口单一 frontmatter 切分与标题级别规则，三模块共用同一解析结果。

## 已修判定
同一含 `#### REQ-001` 或 frontmatter 空行的文档在三检查器下结论一致。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/prd-check.ts`、`packages/company-pack/src/lib/docs/markdown-shape-core.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/docs/prd-check.spec.ts` BUG-1042 `#### REQ-001` 与 frontmatter 空行行为分裂
- 绿：对齐 `#{2,4}` 标题级别并允许 frontmatter 空行/注释后 `pnpm exec vitest run tests/lib/docs/prd-check.spec.ts` 绿
- 提交：commit e56d8e91
