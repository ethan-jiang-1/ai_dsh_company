---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-505：`requirements-check` 对坏语法或空的 `layers:` 静默吞错并回退到 `DEFAULT_LAYERS`

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit fe808030

## 症状

当 `meta.md` 声明了格式损坏的 `layers:`（例如未闭合引号 `layers: "PRD, SyRS`、尾随垃圾 `layers: "MRD" trailing` 或显式空列表 `layers: []`）时，[requirements-check.ts](../../../packages/company-pack/src/lib/docs/requirements-check.ts#L443-L447,L496-L506) 不报任何 YAML 标量/空列表错误，而是静默当成「未覆盖配置」，悄悄回落到 `DEFAULT_LAYERS`（`['MRD', 'StRS', 'PRD']`）继续校验——于是用户写错范围后看到的全是无关的缺层报错（`缺层 MRD/StRS`），或者相反地若文件刚好凑齐默认三层就直接绿灯通过，完全看不出 `layers:` 解析失败。

## 运行面

`lib`（`packages/company-pack/src/lib/docs/requirements-check.ts`）。

## 复现

```sh
pnpm exec tsx -e "
import { checkRequirements } from './packages/company-pack/src/lib/docs/requirements-check.ts';
const res = checkRequirements({
  meta: { rel: 'meta.md', text: '---\nslug: m\nlayers: \"PRD, SyRS\nnumbering: identity\n---\n' },
  docs: []
});
console.log(res.layers, res.errors);
"
# 实测输出：[ 'MRD', 'StRS', 'PRD' ] + 缺层 MRD/StRS/PRD，没有任何 layers 语法报错
```

## 根因与证据

1. [requirements-check.ts:443-447](../../../packages/company-pack/src/lib/docs/requirements-check.ts#L443-L447) 中 `metaListField` 在 `field.problem !== null` 时直接返回 `[]` 丢弃了 `problem` 错误原因；
2. [requirements-check.ts:496-505](../../../packages/company-pack/src/lib/docs/requirements-check.ts#L496-L505) 判断 `metaScalarField(meta, 'layers').declared` 为真后，紧接着调用 `metaListField` 且对 `layers.length === 0` 返回 `{ layers: undefined }`——随后第 516 行再按 `options.defaultLayers ?? DEFAULT_LAYERS` 兜底，彻底掩盖坏标量与空列表。

## 失败类与同类排查

- 失败类：**校验解析器的坏标量静默吞错导致回退默认值（与同文件第 464 行 `numberingMarker` 显式防范相反）**。
- 同类排查：`numberingMarker` 与 `metaProductType` 在遇到 `field.problem !== null` 时均保留或显式报错，唯独 `metaListField` / `metaLayers` 悄悄退化为 `[]` / `undefined`。

## 修复方案与范围

- `metaLayers` 直接读取 `metaScalarField(meta, 'layers')`，对 `field.problem !== null` 或声明了空列表报错；同时不为坏 `layers:` 再套默认三层造成次生干扰报错。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/requirements-check.ts`
- 红：畸形或空 `meta` `layers:` 静默回退 `DEFAULT_LAYERS` 放行未覆盖错误；运行 `npx vitest run tests/lib/docs/requirements-check.spec.ts` 中 `BUG-505` 相关断言红
- 绿：对 `layers:` 语法异常或空列表显式报错并返回 `invalidLayers` 不静默回 fallback；同一命令 `npx vitest run tests/lib/docs/requirements-check.spec.ts` 全绿
- 提交：commit fe808030
