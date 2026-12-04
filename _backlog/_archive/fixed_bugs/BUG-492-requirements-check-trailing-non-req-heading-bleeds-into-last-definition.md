---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-492：`requirements-check` 将末尾非需求小节（如 `## Open items`）吞入最后一个 `REQ`/`IF` 定义导致字段覆盖与虚假编号错误

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit fe808030

## 症状

在任意 `headings` 形态需求文档（`StRS`/`PRD`/`SyRS`/`IRS`）中，若最后一个 `### REQ-NNN` 或 `### IF-NNN` 小节之后出现普通二级/三级非编号标题（例如 `## Open items`、`## 风险与待定`、`## Appendix`），[requirements-check.ts](../../../packages/company-pack/src/lib/docs/requirements-check.ts#L202-L246) 会把这些后续小节的全部正文当作最后一个需求条目的正文继续解析，覆盖其 `- status:` / `- traces:` / `- source:` / `- covers:` 字段并把附录中的 `AC-*` / 退役号算进该条目或报错。

## 运行面

`lib`（`packages/company-pack/src/lib/docs/requirements-check.ts`）。

## 复现

```sh
pnpm exec tsx -e "
import { checkRequirements } from './packages/company-pack/src/lib/docs/requirements-check.ts';
const fm = (o) => '---\n' + Object.entries(o).map(([k,v]) => k + ': ' + v).join('\n') + '\n---\n\n';
const res = checkRequirements({
  meta: { rel: 'meta.md', text: '---\nslug: m2\nlayers: [MRD, StRS]\nnumbering: identity\n---\n' },
  docs: [
    { rel: 'drafts/strs.md', text: fm({ layer: 'StRS', definition: 'headings' }) + '### REQ-001\n- status: draft\n- traces: MR-001\n\n## Open items\n- status: blocked\n- traces: MR-999\n' },
  ]
});
console.log(JSON.stringify(res.index.definitions));
"
# 实测输出：REQ-001 被篡改为 status: "blocked", traces: ["MR-999"]
```

## 根因与证据

[requirements-check.ts:207-214](../../../packages/company-pack/src/lib/docs/requirements-check.ts#L207-L214) 只收集匹配 `/^[ ]{0,3}(#{2,4})\s+((?:MR|REQ|IF|TC)-\d{3})\b/` 的标题索引，并用 `const end = headings[position + 1]?.index ?? lines.length` 决定每个小节的结束行，完全没有在遇到同级或更高级普通 Markdown 标题（`#{1,4} ...` 且级别 `<= heading.level`）时截断。

## 失败类与同类排查

- 失败类：**标题切片器仅认目标 ID 标题、忽略同级/更高级结构边界**。
- 同类排查：可同步检查 `prdRequirementBlocks`（`prd-check.ts`）如何界定小节边界，避免两套 `headings` 解析行为分叉。

## 修复方案与范围

- 解析需求小节范围时，遇到同级或更高级非目标 Markdown 标题（且不在代码块内）即结束当前 `REQ`/`IF`/`MR` 切片。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/requirements-check.ts`
- 红：标题流末非编号小节如 `## Open items` 渗入最后一个定义块并触发伪字段覆盖；运行 `npx vitest run tests/lib/docs/requirements-check.spec.ts` 中 `BUG-492` 相关断言红
- 绿：在 `<= current.headingLevel` 的非编号标题处提前截断 `headingDefinitions` 收集范围；同一命令 `npx vitest run tests/lib/docs/requirements-check.spec.ts` 全绿
- 提交：commit fe808030
