---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-502：`deliverables-catalog` 的 `parseMeta` 未过 `structuralLines`，受围栏代码块与 HTML 注释里的示例字段污染（与 `BUG-381` 分叉）

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit fe808030

## 症状

`BUG-381` 已将开发侧扫描器 [deliverables.mjs:107](../../../tools/lib/company/deliverables.mjs#L107) 修为经由 `structuralLines(body)` 解析 `meta.md`，忽略 HTML 注释与 Markdown 代码围栏中的示例键值；但包内真实运行时与编目入口 [deliverables-catalog.ts:26-43](../../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts#L26-L43) 的 `parseMeta` 仍直接 `body.split('\n')` 并采取「首现优先」。任何 `meta.md` 若在真实字段前出现过注释掉的旧状态或围栏示例（例如 `<!--\nslug: old\nresult: deferred\n-->`），运行时账本编目就会索引错的 `slug` / `result` / `events`。

## 运行面

`lib`（`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`；供 `host/ledger/catalog.ts` 与 `presented-ledger.ts` 调用）。

## 复现

```sh
pnpm exec tsx -e "
import { parseMeta } from './packages/company-pack/src/lib/deliverables/deliverables-catalog.ts';
console.log(Object.fromEntries(parseMeta('<!--\nslug: old\nresult: deferred\n-->\nslug: real\nresult: accepted\n').fields));
"
# 实测输出：{ slug: 'old', result: 'deferred' }
```

## 根因与证据

[deliverables-catalog.ts:29-41](../../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts#L29-L41) 直接逐行扫描 `body.split('\n')`，未复用 `markdown-shape.ts` 的 `scanDocument` 剔除围栏与 HTML 注释，导致与 `tools/lib/company/deliverables.mjs` 对同一 `meta.md` 得出相反字段。

## 失败类与同类排查

- 失败类：**同域双实现修复不同步（开发脚本修毕、pack 运行库仍裸 split）**。
- 同类排查：`deliverables.mjs` 与 `deliverables-catalog.ts` 同解 `meta.md`，应统一经由 `markdown-shape` 结构行切片。

## 修复方案与范围

- 让 `parseMeta` 复用 `scanDocument(body)`（仅消费 `structural === true` 的行，frontmatter 内字段若按现有规则同样保留或剥除界定符），补充注释与围栏污染用例。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`
- 红：`parseMeta` 裸切全文行，把代码围栏或 HTML 注释里的字段误当元信息；运行 `npx vitest run tests/lib/deliverables/deliverables-catalog.spec.ts` 中 `BUG-502` 相关断言红
- 绿：改用 `scanDocumentDetailed` 过滤围栏与注释后再解析 `meta.md`（保留 frontmatter）；同一命令 `npx vitest run tests/lib/deliverables/deliverables-catalog.spec.ts` 全绿
- 提交：commit fe808030
