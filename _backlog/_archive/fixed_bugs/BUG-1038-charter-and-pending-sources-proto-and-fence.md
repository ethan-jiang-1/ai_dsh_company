---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1038：parseLegacyCharterFields 原型键污染；两处自写 fence 剥离与 scanDocumentDetailed 分裂

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c207605c）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit c207605c
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
无 frontmatter 的 `company.md` 含 `toString: "unclosed` 会污染 `Map` 键并在 `strictScalar` 下返回 `null` 丢弃整份身份；`charter-docs.ts` 与 `pending-sources.ts` 按行首 `` ``` `` 翻转状态，被行内三反引号、四反引号、`~~~` 与 HTML 注释骗过。

## 运行面
lib（章程/待办）

## 复现
```sh
node --import tsx/esm -e "import { parseLegacyCharterFields } from './packages/company-pack/src/lib/company/charter-docs.ts'; console.log(parseLegacyCharterFields('toString: \"unclosed', { strictScalar: true }))"
# 输出：null
```

## 根因与证据
`packages/company-pack/src/lib/company/charter-docs.ts`（L53-68,96-101,173-177） 与 `lib/presence/pending-sources.ts`（L40-50,62-66）。

## 失败类与同类排查
原型链 + 双解析分裂（RE-31 Ch.02）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`LEGACY_CHARTER_KEY_MAP` 加 `Object.hasOwn`；两处 fence 剥离统一复用 `scanDocumentDetailed`。

## 已修判定
原型键被忽略；含行内三反引号/`~~~`/四反引号的文档解析结果与 `scanDocumentDetailed` 一致。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/charter-docs.ts`、`packages/company-pack/src/lib/presence/pending-sources.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/presence/pending-sources.spec.ts` BUG-1038 手写 fence 剥离分裂且原型键污染
- 绿：统一复用 `scanDocumentDetailed` 并加 `Object.hasOwn` 后 `pnpm exec vitest run tests/lib/presence/pending-sources.spec.ts` 绿
- 提交：commit c207605c
