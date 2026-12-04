---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-491：`requirements-check` 在含 `TC` 时将上游 `MR`/`REQ`/`IF` 全部要求被 `TC` 直接覆盖，且绕过 `downstreamLayer` 相邻层覆盖检查

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit fe808030

## 症状

在启用四层以上追溯链（例如 `MRD → StRS → PRD → SyRS → V&V`）时，[requirements-check.ts](../../../packages/company-pack/src/lib/docs/requirements-check.ts#L646-L670) 的覆盖校验同时出现「误杀合法链」与「放行跳层缺口」两个对称错误：
1. 若 `V&V` 中的 `TC-001` 仅直接 `covers` 下游 `IF-001`（由 `IF-001` 回指 `PRD` 的 `REQ-002`，再由 `REQ-002` 回指 `StRS` 的 `REQ-001`），校验仍对 `REQ-001`、`REQ-002` 报 `未覆盖 REQ-001`、`未覆盖 REQ-002`。
2. 反过来，若 `TC-001` 直接 `covers: [REQ-002]` 且 `SyRS` 完全未覆盖 `REQ-002`，校验因命中 `tcCovered.has(definition.id)` 后直接 `continue`，彻底跳过了后续 `downstreamLayer['PRD'] === 'SyRS'` 的相邻层覆盖检查。

## 运行面

`lib`（`packages/company-pack/src/lib/docs/requirements-check.ts`；`/req check` 与 `prd-gate` 共用入口）。

## 复现

```sh
pnpm exec tsx -e "
import { checkRequirements } from './packages/company-pack/src/lib/docs/requirements-check.ts';
const fm = (o) => '---\n' + Object.entries(o).map(([k,v]) => k + ': ' + v).join('\n') + '\n---\n\n';
const mrd = JSON.stringify({ version: '1.0', status: 'accepted', opportunities: [{ id: 'MR-001', title: 'o1', segment: 's', pain: 'p', evidence: [{ kind: 'fact', source: 'x' }], recommendation: 'go' }] });
const res = checkRequirements({
  meta: { rel: 'meta.md', text: '---\nslug: m1a\nlayers: [MRD, StRS, PRD, SyRS, V&V]\nnumbering: identity\n---\n' },
  docs: [
    { rel: 'drafts/mrd.md', text: fm({ layer: 'MRD', definition: 'json-ledger' }) + '\`\`\`json\n' + mrd + '\n\`\`\`\n' },
    { rel: 'drafts/strs.md', text: fm({ layer: 'StRS', definition: 'headings' }) + '### REQ-001\n- status: draft\n- traces: MR-001\n' },
    { rel: 'drafts/prd.md', text: fm({ layer: 'PRD', definition: 'headings' }) + '### REQ-002\n- status: draft\n- traces: REQ-001\n- ac:\n  - AC-002-01: ok\n' },
    { rel: 'drafts/syrs.md', text: fm({ layer: 'SyRS', definition: 'headings' }) + '### IF-001\n- status: draft\n- traces: REQ-002\n' },
    { rel: 'drafts/vv-plan.md', text: fm({ layer: 'V&V', definition: 'table-rows' }) + '| id | covers | title |\n|---|---|---|\n| TC-001 | IF-001 | verify |\n' },
  ]
});
console.log(res.index.uncovered);
"
# 实测输出包含 ["REQ-001","REQ-002"]：即便 REQ-001→REQ-002→IF-001→TC-001 链完整，仍判 REQ-001/REQ-002 未覆盖；
# 反之若 TC-001 改写 covers: REQ-002, IF-001 而 IF-001 不覆盖 REQ-002，REQ-002 的 SyRS 相邻层缺口被 continue 放过
```

## 根因与证据

[requirements-check.ts:661-664](../../../packages/company-pack/src/lib/docs/requirements-check.ts#L661-L664) 在 `tcScope`（文档存在 `V&V` 层且有 `TC`）成立时，对所有 `REQ` 与 `IF` 要求直接出现在 `tcCovered` 中并直接 `continue`；这既把非末端 `REQ`（应由相邻下游层 `PRD`/`SyRS` 覆盖）硬绑成必须被 `TC` 直接点名，又在命中 `tcCovered` 时跳过相邻下游层检查。

## 失败类与同类排查

- 失败类：**多层 DAG 传递覆盖误简化为单跳集合成员判断**。
- 同类排查：`UPSTREAM_LAYER` 与 `downstreamLayer` 同文件第 46-53、638-645 行定义相邻层关系，仅第 661 行 `tcScope` 分支以全称判断替代相邻层与传递覆盖。

## 修复方案与范围

- 将相邻层覆盖检查（`downstreamLayer`）与 `V&V` 覆盖检查正交拆开（不得 `continue` 跳过相邻层）；`tcScope` 对 `REQ` 允许通过已覆盖的下游 `REQ`/`IF` 传递满足（或仅检查最末端可测条目 / 传递闭包），并补充 `MRD→StRS→PRD→SyRS→V&V` 单测。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/requirements-check.ts`
- 红：含 `TC` 时要求直接被 `TC` 覆盖且跳过 `downstreamLayer` 相邻层覆盖检查；运行 `npx vitest run tests/lib/docs/requirements-check.spec.ts` 中 `BUG-491` 相关断言红
- 绿：改为沿 `traces`/`source` 传递闭合判定 `tcScope`，并与 `downstreamLayer` 正交校验；同一命令 `npx vitest run tests/lib/docs/requirements-check.spec.ts` 全绿
- 提交：commit fe808030
