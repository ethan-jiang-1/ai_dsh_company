---
status: 已修
severity: P2
opened: 2026-12-21
---
# BUG-915：validateDeliveryRules 只查 file.startsWith('drafts/')——drafts/../../kb/company.md 这样的穿越能通过前缀检查

> 严重级别：P2（次要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 20f406800dd73b2e0223e408e4f55ab4493b845e

## 症状
`validateDeliveryRules` 对 `doc.file` 的路径判据只有 `file.startsWith('drafts/')`。规则里写 `drafts/../../kb/company.md` 时通过；调用方 `prd-gate.ts:345` 是 `join(base, rel)` → 变成 companyRoot 下的 `kb/company.md` 去读——可越出该交付物的 drafts 目录（读的是 company 盘内文件，所以不是越出 company root）。规则来自可信 content，只有规则内容出错/被改才会触发。

## 运行面
`lib`（`packages/company-pack/src/lib/docs/delivery-check.ts:90-95`；调用 `host/commands/prd-gate.ts:345`、`host/commands/delivery-command.ts:175`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { validateDeliveryRules } from './packages/company-pack/src/lib/docs/delivery-check.ts'
const seen = []
const res = validateDeliveryRules({ documents: { sow: { file: 'drafts/../../kb/company.md' } } }, (rel) => { seen.push(rel); return { kind: 'missing' } })
console.log('readDraft got =', seen, 'problems =', res.problems.map(p => p.code))
EOF
```
实跑输出：
```text
readDraft got = [ 'drafts/../../kb/company.md' ] problems = [ 'missing' ]
```

## 根因与证据
- `packages/company-pack/src/lib/docs/delivery-check.ts:90-95`：`const file = doc.file; if (typeof file !== 'string' || !file.startsWith('drafts/')) { ... }` —— 只做前缀检查，不 normalize/不防 `..`。
- 调用方 `host/commands/prd-gate.ts:345`：`deps.readFile(target.companyRoot, join(base, rel))` —— join 后 ../../ 逃出 base；`delivery-command.ts:175` 同形。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑 / 路径）与 `#12`（文档契约）。

- 同类排查：同文件的 `hasStructuralSection` 无路径；`delivery-rules.json` 的其它 file 字段（同一循环）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：对 rel 做 posix normalize 并拒绝 `..`/绝对路径/非 `drafts/` 开头；或 `resolve(base, rel)` 后断言仍 inside base。补「drafts/../../ → bad-file」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否（路径边界修复型）**。

## 已修判定
- 上述复现 `readDraft` 不被调用（或得到 bad-file problem）；正常 drafts 路径不回归。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/delivery-check.ts`、`tests/lib/docs/delivery-check.spec.ts`
- 红：修复前 `pnpm test tests/lib/docs/delivery-check.spec.ts` 的 BUG-915 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/lib/docs/delivery-check.spec.ts` 通过（绿）。
- 提交：commit 20f406800dd73b2e0223e408e4f55ab4493b845e
