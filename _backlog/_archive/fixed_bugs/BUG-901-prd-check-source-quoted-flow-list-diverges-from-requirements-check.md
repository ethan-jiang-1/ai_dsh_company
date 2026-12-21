---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-901：source: ["MR-001"] 在 /req check 通过、/prd check 判红——列表引号解析双投影

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 20f406800dd73b2e0223e408e4f55ab4493b845e

## 症状
PRD headings 字段 `- source: ["MR-001"]`（合法 YAML flow 序列写法，模板与 `/req check` 的 `parseList` 都接受并去引号）：`checkRequirements` → ok；`validateProductDocs` → false：`REQ-002.source 含非法 MR id："MR-001"` + `指向不存在的 MR："MR-001"`。同一文档两个判据结论相反（prd-gate 走 validateProductDocs 会 deny；/req check 会放过）。

## 运行面
`lib`（`packages/company-pack/src/lib/docs/prd-check.ts:332-342`、`:535-537`）对照 `lib/docs/requirements-check.ts:172-179`。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { readFileSync } from 'node:fs'
import { checkRequirements } from './packages/company-pack/src/lib/docs/requirements-check.ts'
import { validateProductDocs } from './packages/company-pack/src/lib/docs/prd-check.ts'
const mrd = readFileSync('packages/company-pack/content/templates/mrd.md','utf8')
const strs = readFileSync('packages/company-pack/content/templates/strs.md','utf8')
const prd = readFileSync('packages/company-pack/content/templates/prd.md','utf8')
const quoted = prd.replace(/(-\s*source:\s*)\[([^\]]+)\]/, (m,p,inner)=>`${p}[${inner.split(',').map(s=>`"${s.trim()}"`).join(', ')}]`)
const meta = '---\nnumbering: identity\n---\n'
const r = checkRequirements({meta:{rel:'meta.md',text:meta}, docs:[{rel:'drafts/mrd.md',text:mrd},{rel:'drafts/strs.md',text:strs},{rel:'drafts/prd.md',text:quoted}]})
console.log('checkRequirements ok =', r.ok, r.errors.slice(0,2))
console.log('validateProductDocs ok =', validateProductDocs(mrd, quoted).ok, validateProductDocs(mrd, quoted).errors.slice(0,2))
EOF
```
实跑输出：
```text
checkRequirements ok = true []
validateProductDocs ok = false [
  'REQ-002.source 含非法 MR id："MR-001"',
  'REQ-002.source 指向不存在的 MR："MR-001"'
]
```

## 根因与证据
- `packages/company-pack/src/lib/docs/prd-check.ts:332-342` 的 `splitListItems` 只 split + trim，不去成对引号；`:535-537` 直接对含引号项跑 `/^MR-\d{3}$/` → 判非法；`:644-646` 又判「不存在」。
- `packages/company-pack/src/lib/docs/requirements-check.ts:172-179` 的 `parseList` 明确去首尾引号（同一写法在 `/req check` 合法）。
- `traces` / `dependsOn` 走同一 `splitListItems`，同样受影响。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑 / 数据变换）与 `#12`（文档 / 示例契约）。

- 同类排查：`prd-check.ts` 的 `parseBracketList` 对内联 `[]`、全角逗号/顿号有处理，但始终不去引号；`requirements-check` 的 `parseList` 去引号但只支持部分写法。`coerceLegacyPrd` 的 source 是 JSON 字符串，无此问题。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`splitListItems` 与 `requirements-check` 的 `parseList` 共用同一项归一（去引号）；补「source/traces/dependsOn 引号写法两判据同判」的对照 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现 `validateProductDocs ok = true`；两判据对同一 PRD 结论一致。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/prd-check.ts`、`tests/lib/docs/prd-check.spec.ts`
- 红：修复前 `pnpm test tests/lib/docs/prd-check.spec.ts` 的 BUG-901 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/lib/docs/prd-check.spec.ts` 通过（绿）。
- 提交：commit 20f406800dd73b2e0223e408e4f55ab4493b845e
