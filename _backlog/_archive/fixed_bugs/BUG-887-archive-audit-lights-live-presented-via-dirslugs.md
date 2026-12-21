---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-887：`applyAuditToLedger` 对 archive 的 `presented=true` 仍写 `dirSlugs[完整目录名]`，把同名 live 交付物直接点成 presented

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit f18a9c7aacd13075d787c171061c6670598af63d

## 症状
BUG-801 已把 `mergePresented` / `presentedFromEvent` 收窄为只认 live，但 `applyAuditToLedger` 对 archive 路径的 `presented=true` 仍写 `dirSlugs[dirName]=true`（`presented-ledger.ts:335-345`）。对 `.dsh-company/deliverables-archive/2026-12-20-deal/final.md` 跑 `/deliverables audit … true` 后，从未 present 过的 `.dsh-company/deliverables/2026-12-20-deal/final.md` 的 `presentedOf` 直接返回 `true`（`:207-212`）。与 BUG-801 的已修判定「不会让活交付物变为 presented: true」字面冲突。

## 运行面
`host`（`packages/company-pack/src/host/ledger/presented-ledger.ts:335-345` 与 `:207-212`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setPresentedAudit, presentedOf } from './packages/company-pack/src/host/ledger/presented-ledger.ts'
const ws = mkdtempSync(join(tmpdir(), 'ledger-801-')); const dir = '2026-12-20-deal'
mkdirSync(join(ws, '.dsh-company/deliverables', dir, 'drafts'), { recursive: true })
mkdirSync(join(ws, '.dsh-company/deliverables-archive', dir), { recursive: true })
writeFileSync(join(ws, '.dsh-company/deliverables', dir, 'meta.md'), 'slug: deal\nnumbering: identity\n')
writeFileSync(join(ws, '.dsh-company/deliverables', dir, 'final.md'), '# live never presented\n')
writeFileSync(join(ws, '.dsh-company/deliverables-archive', dir, 'final.md'), '# archive\n')
writeFileSync(join(ws, '.dsh-company/deliverables-archive', dir, 'meta.md'), 'slug: deal\n')
const r = setPresentedAudit(ws, `.dsh-company/deliverables-archive/${dir}/final.md`, true)
console.log('dirSlugs:', JSON.stringify(r.ledger?.dirSlugs))
console.log('live presentedOf:', presentedOf(r.ledger, `.dsh-company/deliverables/${dir}/final.md`, 'deal'))
EOF
```
实跑输出：
```text
dirSlugs: {"2026-12-20-deal":true}
live presentedOf: true
```

## 根因与证据
- `packages/company-pack/src/host/ledger/presented-ledger.ts:335-345`：`applyAuditToLedger` 在 `presented` 为真时不论 rel 属于 live 还是 archive，都写 `dirSlugs: { ...next.dirSlugs, [dirName]: true }`。
- `:207-212`：`presentedOf` 用 `dirSlugs[dirKey] === true` 回退 true（`dirKey` 为完整目录名，archive 与 live 同名）。
- 对照 `mergePresented:110-116` 与 `presentedFromEvent:478-481` 已被 BUG-801 收窄为 `deliverables/` live only；`applyAuditToLedger` 漏了同一收窄。`auditRelPath` 明确接受 archive 路径。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（台账契约）与 `#13`（质量门禁）。
- 同类排查：`applyAuditToLedger` 的 `presented=false` 仍写 `dirVeto[dirName]`（archive audit false 会否决同名 live）；`slugs[metaSlug]=true` 对 archive 也写。修复需统一「archive 不得反向写 live 域」的口径。`BUG-801` 的两条负例（`presentedFromEvent` / `mergePresented`）没覆盖 `applyAuditToLedger`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`applyAuditToLedger` 对 archive 路径的审计结论只写 `paths`（精确路径），不写会反向点亮 live 的 `dirSlugs` / `dirVeto` / `slugs`；或对 archive 单独建键；补 archive audit 负例。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（未过质量门的 live 交付物被 archive 审计误标 presented）。

## 已修判定
- 上述复现 `live presentedOf` 不再为 true（archive audit true 只影响 archive 精确路径）；archive 的既有行为与 live audit 不回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-ledger.ts`、`tests/host/ledger/catalog.spec.ts`
- 红：修复前 `pnpm test tests/host/ledger/catalog.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/ledger/catalog.spec.ts` 通过（绿）。
- 提交：commit f18a9c7aacd13075d787c171061c6670598af63d
