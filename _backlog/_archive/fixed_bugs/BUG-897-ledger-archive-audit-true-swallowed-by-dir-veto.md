---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-897：archive 审计 true 被遗留 dirVeto 永久吞掉——成功回执、presentedOf 仍 false，命令面无法翻案

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 3265bc97a6a934e7ce247ef87cbeb8a155c173c8

## 症状
先对 live 成品 `/deliverables audit … false`（写 `dirVeto[dirName]=false`）→ 归档 → 再对 archive 的 `final.md` 执行 `audit true`：`setPresentedAudit` 返回 `{ledger,path}`、无 warning，`/deliverables` 回执成功；但账本里 `paths[archive/…/final.md]=true` 与 `dirVeto[dirName]=false` 并存，`presentedOf(archive path)` 仍返回 false，重生成 catalog 的 `presented` 仍是 false。归档后 live 文件已不在，`audit <live path> true` 被 `auditTargetProblem` 以「审计目标不存在」拒绝——命令面无法翻案，只能手改账本。

## 运行面
`host`（`packages/company-pack/src/host/ledger/presented-ledger.ts:336`、`:197`；回执 `host/commands/deliverables-command.ts:307-327`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setPresentedAudit, presentedOf } from './packages/company-pack/src/host/ledger/presented-ledger.ts'
const ws = mkdtempSync(join(tmpdir(), 'ledger-veto-')); const dir = '2026-12-20-deal'
mkdirSync(join(ws, '.dsh-company/deliverables', dir), { recursive: true })
mkdirSync(join(ws, '.dsh-company/deliverables-archive', dir), { recursive: true })
writeFileSync(join(ws, '.dsh-company/deliverables', dir, 'meta.md'), 'slug: deal\n')
writeFileSync(join(ws, '.dsh-company/deliverables', dir, 'final.md'), '# live\n')
writeFileSync(join(ws, '.dsh-company/deliverables-archive', dir, 'meta.md'), 'slug: deal\n')
writeFileSync(join(ws, '.dsh-company/deliverables-archive', dir, 'final.md'), '# archive\n')
const live = `.dsh-company/deliverables/${dir}/final.md`
const arch = `.dsh-company/deliverables-archive/${dir}/final.md`
setPresentedAudit(ws, live, false)
const r2 = setPresentedAudit(ws, arch, true)
console.log('audit archive true -> warning?', r2.warning, 'path?', r2.path)
console.log('ledger paths:', JSON.stringify(r2.ledger?.paths), 'dirVeto:', JSON.stringify(r2.ledger?.dirVeto))
console.log('presentedOf(archive):', presentedOf(r2.ledger, arch, 'deal'))
rmSync(ws, { recursive: true, force: true })
EOF
```
实跑输出：
```text
audit archive true -> warning? undefined path? .dsh-company/deliverables-archive/2026-12-20-deal/final.md
ledger paths: {".dsh-company/deliverables/2026-12-20-deal/final.md":false,".dsh-company/deliverables-archive/2026-12-20-deal/final.md":true} dirVeto: {"2026-12-20-deal":false}
presentedOf(archive): false
```

## 根因与证据
- `packages/company-pack/src/host/ledger/presented-ledger.ts:336`：BUG-887 新增的 archive 早退 `if (rel.startsWith(`${RUN_BUNDLE_PATHS.archive}/`)) return next` 跳过了 BUG-478 的「presented=true 清 `dirVeto`」分支（`:349-354`）——archive 的 true 只落精确 `paths`，旧 `dirVeto[dirName]=false` 留在原地。
- `:197`：`presentedOf` 先看 `byPath === true`，但 `veto === false` 时直接返回 false —— 精确路径的 true 被目录级 veto 压掉。
- `:387-394` 的 `setPresentedAudit` 写盘成功即返回 `{ledger,path}` 不回 warning → `host/commands/deliverables-command.ts:307-327` 给 success 回执。
- `:337` 的 `rel.startsWith(archive) ? archive : deliverables` 在早退之后已成死分支，佐证这次收窄只做了「不写反向域」，没做「清旧否决」。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑 / 编解码 / 数据变换）与 `#6`（会话 / 持久化 / 迁移）。

- 同类排查：BUG-478（live audit true 清 `dirVeto`）只覆盖 live 支；BUG-887 的早退把 archive 支的同一动作一并删掉 → 本条。`mergePresented` `:111-116` 在 `paths[rel] === false` 时仍写 `dirSlugs[dirName]=true`，与 veto 清理语义交叉，建议一并核。查 `_backlog/_archive/fixed_bugs/` 无同根因卡。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：archive 的 `presented=true` 在只写精确 `paths` 的同时，清该 `dirName` 的 `dirVeto`（仍不得写 `dirSlugs`/`slugs`）；或把 veto 拆成 live/archive 分域键。补「live false → archive true → `presentedOf(archive)===true`」负例。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现的 `presentedOf(archive)` 返回 true；`audit live false → archive true` 可翻案；live 的 false 仍不会被 archive 的 true 反向点亮。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-ledger.ts`、`tests/host/ledger/catalog.spec.ts`
- 红：修复前 `pnpm test tests/host/ledger/catalog.spec.ts` 的 BUG-897 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/ledger/catalog.spec.ts` 通过（绿）。
- 提交：commit 3265bc97a6a934e7ce247ef87cbeb8a155c173c8
