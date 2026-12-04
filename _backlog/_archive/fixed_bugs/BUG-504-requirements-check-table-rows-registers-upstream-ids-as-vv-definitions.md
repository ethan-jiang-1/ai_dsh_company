---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-504：`requirements-check` `tableRowDefinitions` 在 `V&V` 表中按行扫描任意 `ID_PATTERN`，将追踪表里的上游编号误注册成重复定义

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit fe808030

## 症状

在 `layer: V&V` 且 `definition: table-rows` 的验证计划文档（如 `vv-plan.md`）中，[requirements-check.ts:348-386](../../../packages/company-pack/src/lib/docs/requirements-check.ts#L348-L386) 会扫遍文档里的**每一张 Markdown 表格**，并对每一行把**首个匹配 `MR|REQ|IF|TC-NNN` 的单元格**直接登记为一条 `V&V` 定义。只要 `vv-plan.md` 里包含需求汇总表或逆向矩阵表（首列为 `REQ-001`、后面列写出 `TC-001`），校验就会将 `REQ-001` 当成在 `V&V` 层二次定义，报 `重复定义 REQ-001` 与 `追溯指向了不该指的层 REQ-001 → TC-001`，并漏掉该行后面的 `TC-001`。

## 运行面

`lib`（`packages/company-pack/src/lib/docs/requirements-check.ts`）。

## 复现

```sh
pnpm exec tsx -e "
import { checkRequirements } from './packages/company-pack/src/lib/docs/requirements-check.ts';
const fm = (o) => '---\n' + Object.entries(o).map(([k,v]) => k + ': ' + v).join('\n') + '\n---\n\n';
const res = checkRequirements({
  meta: { rel: 'meta.md', text: '---\nslug: m\nlayers: [PRD, V&V]\nnumbering: identity\n---\n' },
  docs: [
    { rel: 'drafts/prd.md', text: fm({ layer: 'PRD', definition: 'headings' }) + '### REQ-001\n- status: draft\n- traces: MR-001\n' },
    { rel: 'drafts/vv-plan.md', text: fm({ layer: 'V&V', definition: 'table-rows' }) + '| req | cases | covers |\n|---|---|---|\n| REQ-001 | 1 | TC-001 |\n| TC-001 | ok | REQ-001 |\n' },
  ]
});
console.log(res.errors);
"
# 实测输出包含：'重复定义 REQ-001：drafts/prd.md:6 / drafts/vv-plan.md:8（一个号只能有一个定义点）'
```

## 根因与证据

[requirements-check.ts:368](../../../packages/company-pack/src/lib/docs/requirements-check.ts#L368) 盲目查找 `values.find(value => ID_PATTERN.test(...))`，既不限定 `table` 的 `id` 定义列（或限定 `V&V` 表格行定义只认 `TC-\d{3}` / 明确带 ID 表头的定义表），也不跳过非定义摘要表。

## 失败类与同类排查

- 失败类：**表格行解析无列定位与号型过滤，引用表与定义表混用**。
- 同类排查：`headings` 解析器（第 207 行）同样受 `MR|REQ|IF|TC` 启发式约束（并引发 `BUG-492`），而 `V&V` 层理论上仅定义 `TC-*`。

## 修复方案与范围

- `tableRowDefinitions` 只从定义列（如首列/显式 `id|用例` 列，且 `V&V` 层仅接受 `TC-\d{3}` 作为定义主体，避免把追溯矩阵里的上游 `REQ/MR/IF` 列误认为定义点）。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/requirements-check.ts`
- 红：`V&V` 表格 `covers` 列中的上游 `REQ-###`/`IF-###` 被重复登记成定义触发重号假错；运行 `npx vitest run tests/lib/docs/requirements-check.spec.ts` 中 `BUG-504` 相关断言红
- 绿：`tableRowDefinitions` 仅采信首列且在 `V&V` 层仅接受 `TC` 类型定义；同一命令 `npx vitest run tests/lib/docs/requirements-check.spec.ts` 全绿
- 提交：commit fe808030
