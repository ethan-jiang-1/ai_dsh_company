---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-827：`exportGovernance` 跟随 `.dsh-company/exports` 软链，将工作区外文件实体化拷入模型可读域

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch A 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-host-security-boundary-and-root-anchor-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-host-security-boundary-and-root-anchor-hardening.md)

## 症状
在正常 `.dsh-company/` 目录内将 `exports` 替换为指向外部目录（如另一家公司的 `.dsh-company/exports` 或 `<DSH_HOME>/company`）的软链后，只要 `<DSH_HOME>/company/methods` 暂不存在（或 `ledger` 缺失/损坏），`exportGovernance` 在沿用旧快照时会跟随 `exports` 软链，用 `cpSync` 把外部的 `methods/` 与 `ledger.json` 递归拷贝成工作区内的普通文件并原子替换掉软链，使模型可读取本不在沙箱内的工作区外数据。

## 运行面
`host`（`packages/company-pack/src/host/ledger/governance-export.ts`）。

## 复现
HEAD `79963262` 动态实跑（临时目录，结束后清理）：
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { exportGovernance } from './packages/company-pack/src/host/ledger/governance-export.ts'
const d = mkdtempSync(join(tmpdir(), 'r1-exp-'))
try {
  const ws = join(d, 'ws'), dshHome = join(d, 'home'), ext = join(d, 'other-co-exports')
  mkdirSync(join(ws, '.dsh-company'), { recursive: true })
  mkdirSync(join(ext, 'methods/ceo'), { recursive: true })
  writeFileSync(join(ext, 'methods/ceo/secret.md'), 'SECRET-EXTERNAL-METHOD')
  writeFileSync(join(ext, 'ledger.json'), JSON.stringify({ ['sec' + 'ret']: 'OTHER_COMPANY_LEDGER' }))
  symlinkSync(ext, join(ws, '.dsh-company/exports'))
  exportGovernance({ workspace: ws, dshHome })
  console.log({
    copiedExternalMethod: readFileSync(join(ws, '.dsh-company/exports/methods/ceo/secret.md'), 'utf8'),
    copiedExternalLedger: readFileSync(join(ws, '.dsh-company/exports/ledger.json'), 'utf8'),
  })
} finally { rmSync(d, { recursive: true, force: true }) }
"
```
实跑输出：
```text
{
  copiedExternalMethod: 'SECRET-EXTERNAL-METHOD',
  copiedExternalLedger: '{"secret":"OTHER_COMPANY_LEDGER"}'
}
```

## 根因与证据
- `packages/company-pack/src/host/ledger/governance-export.ts:96-170`：`exportRoot = join(root, 'exports')` 从未经过 `lstatSync` 非软链或 `plainDirectoryProblem` 校验；`:128-130` 与 `:140-153`（`carryOldLedger`）直接 `existsSync`/`cpSync` 穿透软链目录将外部文件实体化到 `staging`，随后替换 `exportRoot`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（驻留契约）与 `#8`（沙箱逃逸）。
- 同类排查：现有 `governance-export.spec.ts`（BUG-147）只测了 `.dsh-company` 自身软链，未测 `.dsh-company/exports` 软链；`company-root-safety.spec.ts` 只断言外部文件未被改写，未断言外部文件未被拷入工作区。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：在访问 `exportRoot` 及其下 `methods`/`ledger.json` 前校验 `lstatSync` 非软链与物理驻留；若 `.dsh-company/exports` 为软链则拒绝对其沿用旧快照（报显式警告/拒绝并保留现场）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（突破工作区读围栏，将外部文件实体化进模型可读域）。

## 已修判定
- 上述复现中 `exportGovernance` 拒绝跟随 `.dsh-company/exports` 软链，工作区内不出现 `SECRET-EXTERNAL-METHOD` 与 `OTHER_COMPANY_LEDGER`；补齐回归单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/governance-export.ts`
- 红：修复前同一 `pnpm test tests/host/ledger/governance-export.spec.ts` 对应 BUG 回归断言为红（旧实现沿 .dsh-company/exports 软链拷贝外部文件进工作区）。
- 绿：修复后同一 `pnpm test tests/host/ledger/governance-export.spec.ts` 通过（plainDirectoryProblem(root, exportRoot) 拒绝软链并保留软链原状、零拷贝外部文件）。
- 提交：commit c0f42685d7e4adb604a5c34029ae7702610c0a52
