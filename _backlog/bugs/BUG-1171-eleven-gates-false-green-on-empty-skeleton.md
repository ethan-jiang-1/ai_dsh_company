---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1171：11 道门禁在「目录骨架 + 零 tracked 文件」的树上假绿（含 `tracked-secrets` / `tracked-token` 两道安全门）

> 严重级别：P1（违反「禁止空转假绿」铁律）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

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
空集真空假绿（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1119（replay-scene-liveness 缺目录）、BUG-1174（replay 场景目录为空）、BUG-1180（script-triggers 读错树）。同类排查：全部 58 道门禁的「扫描对象为 0」分支。

## 修复方案与范围
每道门禁在 `scanned === 0` / `files.length === 0` / `checked === 0` 时 fail-closed（或显式 `skip` 交 `EXPECTED_SKIPS`）；`meta-gate-fail-closed.test.ts` 改为遍历 `checks/gates/*.ts` 全部 58 门，断言空根必须 `fail` 或 `skip`。

## 已修判定
零 tracked 文件的骨架树上，上述 11 道门禁全部 `fail` 或 `skip`，不再有 `ok(×0)`。
