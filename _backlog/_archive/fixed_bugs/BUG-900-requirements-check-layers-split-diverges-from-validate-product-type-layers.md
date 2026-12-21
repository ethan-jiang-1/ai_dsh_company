---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-900：layers: 的空白/分号写法被 validateProductTypeLayers 接受、却被 checkRequirements 判未知层——同一 meta 两套分隔符解析

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 20f406800dd73b2e0223e408e4f55ab4493b845e

## 症状
同一份 meta 写 `layers: MRD StRS PRD`（或 `MRD;StRS;PRD`）时：`validateProductTypeLayers` 返回 null（通过）；紧接着 `checkRequirements` 的 `metaLayers` 用只按 `[,，、]` 拆的 `parseList`，把整串当一层 → 报 `meta 的 需求层 含未知层：MRD StRS PRD`，`/req check` 假红（prd-gate 同走）。`req-command.ts:83-91` 的注释还自称空白/分号是「历史上合法写法」。

## 运行面
`lib`（`packages/company-pack/src/lib/docs/requirements-check.ts:172-179`、`:571-584`）与 `host`（`host/commands/req-command.ts:83-91`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { readFileSync } from 'node:fs'
import { checkRequirements } from './packages/company-pack/src/lib/docs/requirements-check.ts'
import { validateProductTypeLayers } from './packages/company-pack/src/host/commands/req-command.ts'
const mrd = readFileSync('packages/company-pack/content/templates/mrd.md','utf8')
const strs = readFileSync('packages/company-pack/content/templates/strs.md','utf8')
const prd = readFileSync('packages/company-pack/content/templates/prd.md','utf8')
const rules = JSON.parse(readFileSync('packages/company-pack/content/product-types/business-software/check-rules.json','utf8'))
const meta = '---\nproductType: business-software\nnumbering: identity\nlayers: MRD StRS PRD\n---\n'
console.log('validateProductTypeLayers =', validateProductTypeLayers(rules, 'business-software', meta))
const r = checkRequirements({ meta: {rel:'meta.md', text: meta}, docs: [{rel:'drafts/mrd.md',text:mrd},{rel:'drafts/strs.md',text:strs},{rel:'drafts/prd.md',text:prd}] })
console.log('checkRequirements ok =', r.ok, r.errors.filter(e=>e.includes('层')))
EOF
```
实跑输出：
```text
validateProductTypeLayers = null
checkRequirements ok = false [ 'meta 的 `需求层` 含未知层：MRD StRS PRD' ]
```

## 根因与证据
- `packages/company-pack/src/host/commands/req-command.ts:83-91` 的 `parseDeclaredLayers` 裸值按 `/[,，、;；\s]+/` 拆（注释：空白/分号合法）。
- `packages/company-pack/src/lib/docs/requirements-check.ts:172-179` 的 `parseList` 只按 `/[,，、]/` 拆；`:571-584` 的 `metaLayers` 直接用它读 `layers`。
- 即同一字段两个消费者两套分词：`validateProductTypeLayers` 通过 → `checkRequirements` 假红。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑 / 数据变换）与 `#12`（文档 / 生成物 / 示例契约）。

- 同类排查：`parseDeclaredLayers` 只在 `validateProductTypeLayers` 用；`buildReqCheckOptions` 不传 layers，故 checkRequirements 无法复用同一解析。其它 meta 列表字段（`retiredPrefixes`、`numbering`）不受影响。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：让 `requirements-check` 的 `metaLayers` 复用 `parseDeclaredLayers` 的同一分词（或反向收窄两处到同一函数）；补「空白/分号写法两判据同判」的对照 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现 `checkRequirements ok = true`；`validateProductTypeLayers` 与 `checkRequirements` 对同一 meta 结论一致。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/requirements-check.ts`、`tests/lib/docs/requirements-check.spec.ts`
- 红：修复前 `pnpm test tests/lib/docs/requirements-check.spec.ts` 的 BUG-900 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/lib/docs/requirements-check.spec.ts` 通过（绿）。
- 提交：commit 20f406800dd73b2e0223e408e4f55ab4493b845e
