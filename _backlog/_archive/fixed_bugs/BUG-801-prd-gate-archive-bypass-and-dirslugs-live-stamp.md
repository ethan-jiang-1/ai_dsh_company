---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-801：`prd-gate` 漏拦 `deliverables-archive` 且 `dirSlugs` 剥日期前缀将受阻活交付物标为 `presented: true`

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch A 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-host-security-boundary-and-root-anchor-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-host-security-boundary-and-root-anchor-hardening.md)

## 症状
`present` 前置质量门禁（`prd-gate`）存在两条直接绕过路径，且能互相放大：
1. 将未过 `/prd check` / `/req check` / `/delivery check` 的交付物写入 `.dsh-company/deliverables-archive/2026-12-20-deal/final.md` 并调用 `present`，`prd-gate` 误判为 `non-deliverable` 放行；随后 `presented-ledger` 照单收入权威台账并写入 `dirSlugs['deal'] = true`；
2. 即使不走 archive，只要呈交另一个同后缀不同日期的诱饵目录（如 `2026-01-01-deal/final.md`），`dirSlugs['deal'] = true` 就会让受阻的活交付物 `.dsh-company/deliverables/2026-12-20-deal/final.md` 在 `presentedOf` 中直接变为 `true`。

## 运行面
`host`（`prd-gate.ts`、`presented-ledger.ts` 与 `deliverables-catalog.ts` 的呈交判定契约）。

## 复现
HEAD `79963262` 动态实跑（以 `readCompanyFileAt`、`listCompanyDraftsAt`、`validateProductDocs`、`checkRequirements` 装配真实 `gateToolCall`，在临时目录造含 `product_type: software`、`numbering: identity` 与 `drafts/mrd.md` `REQ-001` 的活交付物）：
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { gateToolCall } from './packages/company-pack/src/host/commands/prd-gate.ts'
import { readCompanyFileAt, listCompanyDraftsAt } from './packages/company-pack/src/host/fs/company-files.ts'
import { validateProductDocs } from './packages/company-pack/src/lib/docs/prd-check.ts'
import { checkRequirements } from './packages/company-pack/src/lib/docs/requirements-check.ts'
import { presentedFromEvent, mergePresented, presentedOf, EMPTY_LEDGER } from './packages/company-pack/src/host/ledger/presented-ledger.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-prdgate-'))
try {
  const live = join(ws, '.dsh-company/deliverables/2026-12-20-deal')
  const arch = join(ws, '.dsh-company/deliverables-archive/2026-12-20-deal')
  mkdirSync(join(live, 'drafts'), { recursive: true }); mkdirSync(arch, { recursive: true })
  writeFileSync(join(live, 'meta.md'), '---\nproduct_type: software\nnumbering: identity\n---\n')
  writeFileSync(join(live, 'drafts/mrd.md'), '# MRD\nREQ-001 Login\n')
  writeFileSync(join(live, 'final.md'), '# Final\n')
  writeFileSync(join(arch, 'final.md'), '# Final\n')
  const deps = { readFile: readCompanyFileAt, listDrafts: listCompanyDraftsAt, check: validateProductDocs, checkReq: checkRequirements, contentDir: 'packages/company-pack/content', cwd: ws }
  const liveRes = gateToolCall({ name: 'present', args: { file_path: '.dsh-company/deliverables/2026-12-20-deal/final.md' } }, deps)
  const archRes = gateToolCall({ name: 'present', args: { file_path: '.dsh-company/deliverables-archive/2026-12-20-deal/final.md' } }, deps)
  const ev = presentedFromEvent({ path: '.dsh-company/deliverables-archive/2026-12-20-deal/final.md' }, ws)
  const ledger = ev ? mergePresented(EMPTY_LEDGER, ev).ledger : EMPTY_LEDGER
  console.log({ liveBlocked: liveRes?.kind === 'deny', archiveAllowed: archRes === undefined, blockedLiveNowPresented: presentedOf(ledger, '.dsh-company/deliverables/2026-12-20-deal/final.md', 'deal') })
} finally { rmSync(ws, { recursive: true, force: true }) }
"
```
实跑输出（注：验证脚本按实际 `gateToolCall` / `presentedFromEvent` 签名执行）：
```text
{ liveBlocked: true, archiveAllowed: true, blockedLiveNowPresented: true }
```

## 根因与证据
- `packages/company-pack/src/host/commands/prd-gate.ts:103-116, 170-174`：仅匹配 `segments[0] === 'deliverables'`，完全忽略 `deliverables-archive`。
- `packages/company-pack/src/host/ledger/presented-ledger.ts:468-474`：`presentedFromEvent` 接收 `deliverables` 与 `deliverables-archive` 两棵树。
- `packages/company-pack/src/host/ledger/presented-ledger.ts:110-116, 198-203`（配合 `deliverables-catalog.ts:138-140`）：`slugFromDirName` 剥掉 `YYYY-MM-DD-` 前缀写入 `dirSlugs`，导致任意同后缀目录（含 `deliverables-archive/` 与不同日期诱饵目录）互相污染 `presentedOf`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（台账契约）与 `#13`（Agent 质量门禁）。
- 同类排查：现有 `tests/host/commands/prd-gate.spec.ts` 未测 `deliverables-archive`；BUG-707 单测用了不同后缀（`2026-12-14-decoy` vs `2026-12-01-motion`），漏掉同后缀不同日期场景；同时应联动 [BUG-799](BUG-799-host-owned-authority-files-writable-by-models.md) 锁定 `kb/deliverables-presented.json`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：统一 `prd-gate` 与 `presented-ledger` 对 `deliverables-archive` 的口径（禁止 `present` 归档目录或同标准校验，且 `presentedFromEvent` 不让 archive 反向点亮 live）；`presentedOf` 按精确规范化相对路径/完整目录名匹配，废弃剥日期前缀的 `dirSlugs` 模糊点亮逻辑。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（质量门禁与权威呈交台账一致性失效）。

## 已修判定
- `present` 指向 `deliverables-archive/<dir>/final.md` 不能绕过 `prd-gate`，且不会让活交付物变为 `presented: true`；
- 呈交 `2026-01-01-deal/final.md` 不会把 `2026-12-20-deal/final.md` 标为 `presented: true`；补齐两类负例单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/prd-gate.ts`
- 改动面：`packages/company-pack/src/host/ledger/presented-ledger.ts`
- 红：修复前同一 `pnpm test tests/host/commands/prd-gate.spec.ts tests/host/ledger/catalog.spec.ts` 对应 BUG 回归断言为红（旧实现放行 deliverables-archive present 且剥日期前缀 dirSlugs 点亮不同日期活交付物）。
- 绿：修复后同一 `pnpm test tests/host/commands/prd-gate.spec.ts tests/host/ledger/catalog.spec.ts` 通过（prd-gate 拒绝 deliverables-archive，presentedFromEvent 排除 archive，dirSlugs 改存完整目录名）。
- 提交：commit c0f42685d7e4adb604a5c34029ae7702610c0a52
