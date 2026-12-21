---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-902：headings PRD 接受旧 json-ledger 专属 verification: demo|review——判据宽于模板合同

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 20f406800dd73b2e0223e408e4f55ab4493b845e

## 症状
`content/templates/prd.md:67` 明写 headings PRD 的 `verification ∈ test | demonstration | analysis | inspection`；`prd-check.ts` 的 `VERIFICATIONS` 却包含 legacy 的 `demo`/`review`，且 `parsePrdHeadings` 的 verification 校验用同一数组。把模板的 `verification: test` 改成 `verification: demo`（或 `review`）→ `validateProductDocs` 仍返回 `ok: true`，`/prd check`、`prd-gate` 放行。

> 复核定级（2026-12-21）：`/prd check` 的判据把旧 json-ledger 专属枚举（demo/review）当合法值 → 与模板合同冲突的判据盲区（第二轮口径「gate/判据盲区 = P1」）。

## 运行面
`lib`（`packages/company-pack/src/lib/docs/prd-check.ts:313`、`:550-552`；合同 `packages/company-pack/content/templates/prd.md:67`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { readFileSync } from 'node:fs'
import { validateProductDocs } from './packages/company-pack/src/lib/docs/prd-check.ts'
const mrd = readFileSync('packages/company-pack/content/templates/mrd.md','utf8')
const prd = readFileSync('packages/company-pack/content/templates/prd.md','utf8')
const demo = prd.replace(/(-\s*verification:\s*)(test|demonstration|analysis|inspection)/, '$1demo')
console.log('validateProductDocs(demo) ok =', validateProductDocs(mrd, demo).ok)
EOF
```
实跑输出：
```text
validateProductDocs(demo) ok = true
```

## 根因与证据
- `packages/company-pack/src/lib/docs/prd-check.ts:313`：`VERIFICATIONS` 同时含新值 4 个 + 旧值 `demo|review`（注释 :23-24 自称旧 json-ledger 兼容值）。
- `:550-552`：headings 的 verification 校验直接用这个合并数组；json-ledger 的 `:241` 只认 `test|demo|review`。两层枚举被合并成一个常量。
- 合同：`packages/company-pack/content/templates/prd.md:67` 只列 4 个 ISO 值。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑 / 数据变换）与 `#12`（文档契约）。

- 同类排查：旧 `coerceLegacyPrd` 只认 `test|demo|review`（`:241`），不认 demonstration/analysis/inspection；两层枚举互补却共用同一常量。其它 headings 枚举（type/priority/status）分别只接受新值，无同类宽放。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：headings 校验用只含 4 个新值的集合，legacy 枚举仅用于 json-ledger 兼容层；补「headings PRD verification: demo → 红」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现 `validateProductDocs(demo) ok = false`；四个合法值仍通过。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/prd-check.ts`、`tests/lib/docs/prd-check.spec.ts`
- 红：修复前 `pnpm test tests/lib/docs/prd-check.spec.ts` 的 BUG-902 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/lib/docs/prd-check.spec.ts` 通过（绿）。
- 提交：commit 20f406800dd73b2e0223e408e4f55ab4493b845e
