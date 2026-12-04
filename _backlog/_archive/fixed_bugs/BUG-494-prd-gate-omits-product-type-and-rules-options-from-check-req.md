---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-494：`prd-gate` 调用 `checkReq` 时未传入产品类型规则选项，导致 `present` 门禁放行 `/req check` 会拒绝的非法 `productType` 与越权需求层

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 43c802c8

## 症状

[prd-gate.ts](../../../packages/company-pack/src/host/commands/prd-gate.ts#L319-L322) 在拦截 `present_deliverables` 前校验需求文档时，仅调用 `deps.checkReq({ meta, docs })` 而未根据 `meta.md` 的 `productType` 加载 `content/product-types/<id>/check-rules.json`（`defaultLayers`、`retiredPrefixes` 及允许层约束）。结果：当动议声明未知 `productType` 或某产品类型禁止的层（如不启用 `SyRS` 的业务软件项目强行混入 `SyRS`）时，`/req check` 明确判红，但 `present` 门禁直接放行。

## 运行面

`host`（`packages/company-pack/src/host/commands/prd-gate.ts` 与 `packages/company-pack/src/host/commands/req-command.ts` 对比）。

## 复现

```sh
pnpm exec tsx -e "
import { gateToolCall } from './packages/company-pack/src/host/commands/prd-gate.ts';
import { checkRequirements } from './packages/company-pack/src/lib/docs/requirements-check.ts';
const res = gateToolCall(
  { toolName: 'present_deliverables', params: { path: '/repo/.dsh-company/motions/m3/deliverable.md' }, cwd: '/repo/.dsh-company' },
  {
    readFile: (_root, rel) => {
      if (rel.endsWith('meta.md')) return { kind: 'text', text: '---\nslug: m3\nproductType: unknown-BogusType\nlayers: [MRD, SyRS]\nnumbering: identity\n---\n' };
      if (rel.endsWith('mrd.md')) return { kind: 'text', text: '---\nlayer: MRD\ndefinition: json-ledger\n---\n\`\`\`json\n{\"version\":\"1.0\",\"status\":\"accepted\",\"opportunities\":[]}\n\`\`\`\n' };
      if (rel.endsWith('syrs.md')) return { kind: 'text', text: '---\nlayer: SyRS\ndefinition: headings\n---\n' };
      return { kind: 'missing' };
    },
    check: () => ({ ok: true, errors: [] }),
    checkReq: (input) => checkRequirements(input),
  }
);
console.log('gateToolCall result:', res);
"
# 实测输出：gateToolCall result: undefined（放行非法 productType 与跳过 StRS/PRD 直接声明 SyRS）
```

## 根因与证据

[prd-gate.ts:320](../../../packages/company-pack/src/host/commands/prd-gate.ts#L320) 处 `deps.checkReq({ meta: { rel: 'meta.md', text: meta.text }, docs: reqDocs })` 完全省略了第 2 参数 `CheckOptions`，也未与 `/req check` 共用 `productType` / `check-rules.json` 解析与允许层验证逻辑，使同一个动议在命令与提交门禁上出现两套口径。

## 失败类与同类排查

- 失败类：**同一规则两个消费者（命令 vs `preToolCall` 门禁）参数未共用（影子分支）**。
- 同类排查：`req-command.ts` 负责读取 `productType` 与 `check-rules.json`；需将两处校验参数组装收口到共享 helper。

## 修复方案与范围

- 抽取共享需求校验选项构建逻辑，使 `prd-gate` 与 `/req check` 对 `productType`、允许层、`defaultLayers` 与 `retiredPrefixes` 保持唯一口径。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/prd-gate.ts`、`packages/company-pack/src/host/commands/req-command.ts`
- 红：`prd-gate` 调 `checkReq` 漏传产品类型规则选项导致 `present` 门禁放行非法 `productType` 与越权层；运行 `npx vitest run tests/host/commands/prd-gate.spec.ts` 中 `BUG-494` 相关断言红
- 绿：抽取公共规则构建函数并在 `prd-gate` 中透传 `layers`/`retiredPrefixes` 等全部规则选项；同一命令 `npx vitest run tests/host/commands/prd-gate.spec.ts` 全绿
- 提交：commit 43c802c8
