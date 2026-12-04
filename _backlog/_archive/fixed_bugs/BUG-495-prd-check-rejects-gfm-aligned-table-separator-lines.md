---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-495：`prd-check` 的 `parsePrdSlices` 拒绝标准带对齐冒号的 Markdown 表格分隔行（`|:---|` / `|:---:|`）

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit fe808030

## 症状

当 `drafts/prd.md` 的 `## Slices` 表使用了任何带 GFM 对齐冒号的分隔行（如 `|:---|`、`|:---:|`、`---:`，常见于 prettier / IDE 表格自动格式化或模型输出）时，[prd-check.ts](../../../packages/company-pack/src/lib/docs/prd-check.ts#L358-L364) 报错拒绝整份 PRD：`Slices 表首列必须是 slice id（S1…），实际：:---`。

## 运行面

`lib`（`packages/company-pack/src/lib/docs/prd-check.ts`；影响 `/prd check` 与 `prd-gate`）。

## 复现

```sh
pnpm exec tsx -e "
import { parsePrdSlices } from './packages/company-pack/src/lib/docs/prd-check.ts';
const errs = [];
parsePrdSlices('## Slices\n| Slice | Goal |\n|:---|:---:|\n| S1 | Go |\n', errs);
console.log(errs);
"
# 实测输出：["Slices 表首列必须是 slice id（S1…），实际：:---","slice S1 的 requirements 不能为空"]
```

## 根因与证据

[prd-check.ts:360](../../../packages/company-pack/src/lib/docs/prd-check.ts#L360) 仅用 `/^-+$/` 判断表格分隔行，未匹配 GFM 表格分隔行允许的左右冒号 `/^:?-{1,}:?$/`（或复用通用分隔行判定）。

## 失败类与同类排查

- 失败类：**手写正则窄化标准 Markdown/GFM 语法**。
- 同类排查：检查 `requirements-check.ts` 与 `markdown-shape-core.js` 的 `table-rows` 解析是否已用 `/^:?-+:?$/`（如已用则可收口共用）。

## 修复方案与范围

- 将分隔行判断改为匹配标准 GFM 表格分隔行格式 `/^:?-+:?$/`（或统一复用 `markdown-shape` helper），补充对齐表格测试用例。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/prd-check.ts`
- 红：`parsePrdSlices` 的分隔行正则拒绝带对齐冒号的 GFM 表格分隔行（`|:---|` / `|:---:|`）；运行 `npx vitest run tests/lib/docs/prd-check.spec.ts` 中 `BUG-495` 相关断言红
- 绿：允许表格分隔行单元两侧出现冒号并验证每列至少含 3 连字符；同一命令 `npx vitest run tests/lib/docs/prd-check.spec.ts` 全绿
- 提交：commit fe808030
