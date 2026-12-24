---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1171：11 道门禁在「目录骨架 + 零 tracked 文件」的树上假绿（含 `tracked-secrets` / `tracked-token` 两道安全门）

> 严重级别：P1（违反「禁止空转假绿」铁律）｜发现：2026-12-24｜状态：已修（51bfd98449ef6e6368d1545f49b4c46284794e1f）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 51bfd984）— PASS（blocker 0；独立盲审后追加非阻断加固并通过测试）
>
> **留痕**：commit 51bfd98449ef6e6368d1545f49b4c46284794e1f
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
在只有目录骨架、零 tracked 文件的树上，11 道门禁返回 `ok`：安全门 `tracked-secrets ×0` / `tracked-token ×0`、证据门 `fix-evidence ×0` / `guard-red-record ×0`、以及 `bare-path ×0` / `md-links ×0 / 0 files` / `pack-content-paths ×0` / `proposals ×0` / `spec-duplicates ×0` / `src-layering ×0 文件` / `tests-literals（0 个 spec）`。这直接违反 `checks/AGENTS.md` §2.3「禁止空转假绿」与 `docs/testing.md` §3.6「凡断言某禁用子集为 0，前置必须断言被扫全集 > 0」。仓内已有这条元判据的测试（`tests/checks/meta-gate-fail-closed.test.ts`），但只硬编码 4 道门（md-utf8 / client-halves / company-root-carriers / security-scan）。

## 运行面
checks/gates（11 道）＋ tests/checks（meta-gate-fail-closed）

## 复现
```sh
node --import tsx/esm -e "
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const root = mkdtempSync(join(tmpdir(), 'r8-skel-'))
for (const d of ['packages/company-pack/src/host','packages/company-pack/src/client','packages/company-pack/src/lib','packages/company-pack/content','_backlog/_archive/fixed_bugs','notes/proposed','notes/implemented','tests','checks/gates','checks/lanes','checks/audit','probes','docs','tools','snapshots']) mkdirSync(join(root, d), { recursive: true })
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' })
git('init','-q'); git('-c','user.email=p@l','-c','user.name=p','commit','-qm','skeleton','--allow-empty')
for (const id of ['tracked-secrets','src-layering','fix-evidence','guard-red-record','bare-path','md-links','pack-content-paths','proposals','spec-duplicates','tests-literals','naming-contract']) {
  const mod = await import('./checks/gates/' + id + '.ts')
  const out = []
  mod.run({ root, ok: (m) => out.push('OK ' + String(m).slice(0, 40)), fail: (n) => out.push('FAIL ' + n), warn: () => {}, skip: (n) => out.push('SKIP ' + n) })
  console.log(id.padEnd(22), out.join(' | '))
}"
# 实测输出（11/11 全部 OK，无 FAIL）：
# tracked-secrets        OK tracked-secrets ×0（…） | OK tracked-token ×0（…）
# src-layering           OK src-layering ×0 文件 / 0 条相对引用（…）
# fix-evidence           OK fix-evidence ×0 张新已修卡（…）
# guard-red-record       OK guard-red-record ×0 条守卫声明（0 个 BUG 号…）
# bare-path              OK bare-path ×0（0 文件反引号裸路径存在性）…
# md-links               OK md-links (含 notes) ×0 / 0 files
# pack-content-paths     OK pack-content-paths ×0（…）
# proposals              OK proposal-scheduled ×0（…） | OK proposal-graduated（…）
# spec-duplicates        OK spec-duplicates ×0（…）
# tests-literals         OK tests-literals（0 个 spec；…）
# naming-contract        OK naming-contract（…）
```

## 根因与证据
`checks/gates/tracked-secrets.ts:45-46`、`:80`（`hits.length === 0` → `ok(×${scanned})`，无 `scanned > 0` 断言）；`checks/gates/src-layering.ts:88-90`（`files.length` 可为 0）；`checks/gates/fix-evidence.ts:511`、`checks/gates/md-links.ts`、`checks/gates/spec-duplicates.ts`、`checks/gates/pack-content-paths.ts:38`、`checks/gates/proposals.ts` 同型；`tests/checks/meta-gate-fail-closed.test.ts:165-187` 的空根用例硬编码 4 门，未从 `checks/gates/` 目录派生。

## 失败类与同类排查
空集真空假绿（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1119（replay-scene-liveness 缺目录）、BUG-1174（replay 场景目录为空）、BUG-1180（script-triggers 读错树）。同类排查：全部 58 道门禁的「扫描对象为 0」分支。

## 修复方案与范围

实际落地（commit 51bfd98449ef6e6368d1545f49b4c46284794e1f）：meta-gate-fail-closed 改为目录派生全部 58 门在裸空根禁纯 PASS；tracked-secrets/token、src-layering、guard-red-record、bare-path、md-links、pack-content-paths、spec-duplicates、tests-literals（加 F1 的 fix-evidence）补零扫描 fail；proposals 与 naming-contract 保留合同允许空队列；guard-red-record 缺 tests 目录优雅 fail（复核加固 d63fbba5）。


## 已修判定
零 tracked 文件的裸空根上全部 58 道门禁（目录派生）不得返回纯 PASS；空骨架树上零扫描门禁报 `fail`（`proposals` 空 `notes/proposed/` 与 `naming-contract` 零脚本按既有合同为合法空队列，且目录缺失时同样 fail-closed）。

## 修复证据

- 改动面：`checks/gates/tracked-secrets.ts`、`checks/gates/src-layering.ts`、`tests/checks/meta-gate-fail-closed.test.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1171 的回归测试）运行 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/meta-gate-fail-closed.test.ts` 实测非零退出（裸空根上有 4 门纯 PASS、骨架空树上 9 道零扫描门 ok(×0)）
- 绿：修复后运行同一条 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/meta-gate-fail-closed.test.ts` 实测通过（meta-gate-fail-closed.test.ts 29/29 passed（58 门目录派生全检））
- 提交：commit 51bfd98449ef6e6368d1545f49b4c46284794e1f
