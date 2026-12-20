---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-792：升级/迁移即已采纳的规矩不会生成 `interface.md`——没有启动或迁移回填，席位墙公开计数缺失

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`kb/<role>/interface.md` 只在 `commandEnact`/`commandAdopt`/`commandRevoke`/`commandShare` 四个命令成功后被 `syncRoleInterfaceCard` 写一次（`cultivation.ts:986,1143,1188,1307`）。**启动、迁移（`migrate-team` 复制 records）或升级到 Part 2 时已有的 adopted 记录不会生成它**；没有“读无此文件则无名片”的兜底。`company-hq.tsx` 的席位墙只在 `interfaceCards[roleId] !== undefined` 时渲染（`2525-2535`），因此旧公司升级后所有角色的“公开计数 + 勾选标题”都不显示，直到有人偶然执行一次 cultivation 变更。实测：写入并 update 为 adopted 的记录 + `registerCultivation` 启动 → `kb/cfo/interface.md` 不存在。

## 运行面
`host`（`packages/company-pack/src/host/cultivation/cultivation.ts` 的 `registerCultivation` 无启动同步）＋ `client`（`company-hq.tsx`）。
隐含契约见 `notes/implemented/architecture/2026-12-19-part2-multi-node-ux-and-collaboration-polish.md` 2B-1 与 `docs/contracts/cultivation.md`。

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { registerCultivation } from './packages/company-pack/src/host/cultivation/cultivation.ts'
import { nodeCultivationStorage } from './packages/company-pack/src/host/cultivation/cultivation-storage.ts'
const base = mkdtempSync(join(tmpdir(), 'r1-interface-backfill-')); const ws = join(base, 'ws'); const methods = join(base, 'methods')
mkdirSync(join(ws, '.dsh-company'), { recursive: true }); mkdirSync(methods, { recursive: true })
const recordsDir = join(ws, '.dsh-company/cultivation/records')
const id = nodeCultivationStorage.writeRecord(recordsDir, { kind: 'correction', targetRole: 'cfo', proposerRole: 'cfo', proposerKind: 'human', source: 'legacy', expectation: 'Legacy adopted rule', body: 'Body' })
const text = nodeCultivationStorage.readRecord(recordsDir, id).text
const ok = nodeCultivationStorage.updateRecord(recordsDir, id, { status: 'adopted', methodSlug: 'legacy-rule', decidedAt: '2026-01-01T00:00:00Z' }, text)
const ctx = new Context(); Object.assign(ctx, { tools: { register: () => () => {} }, commands: { register: () => () => {} } })
registerCultivation(ctx, { cultivationRoot: methods }, ws, false)
console.log({ adopted: ok, interfaceExists: existsSync(join(ws, '.dsh-company/kb/cfo/interface.md')) })
"
```
实跑输出：
```text
{ adopted: true, interfaceExists: false }
```

## 根因与证据
- `cultivation.ts:986,1143,1188,1307` 是 `syncRoleInterfaceCard` 的唯一 4 个调用点，全是命令成功路径；`registerCultivation` 没有启动回填。
- `company-hq.tsx:2525-2535` 的 `interfaceCards[roleId] !== undefined` 直接决定是否渲染名片；读不到文件（没生成过）就永远无卡片。
- 证据：`adopted:true` 已存在的记录 + 重新 register 后文件不存在。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（迁移/持久化初始化）＋ `#9`（UI 缺卡）。
- 同类排查：`migrate-team` 只复制 journal/records/methods，不触发 interface 写；`records-archive` 中的 adopted 记录同样依赖 `loadRecords(..., true)`。`share`/`revoke` 都会刷，但不是启动路径。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：在 host 启动/记录加载后（或首次读 interface 时）对所有目标角色幂等回填 `deriveRoleInterfaceCardFromRecords(...)`；迁移工具收尾也调用同一纯派生写文件。读取侧可把“缺失文件”按 0 条名片处理，而不是不显示。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（回填补齐修复型）。

## 已修判定
- 存在已 adopted 记录的 workspace 在 `registerCultivation` / 迁移完成后 `interface.md` 自动存在且计数正确；UI 显示公开计数。
- 新增“已有 adopted 记录但没有 interface.md → 启动后生成”的回归用例红→绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：修复前同一 `pnpm test tests/host/cultivation/interface-card-and-seat-gate.spec.ts` 中 BUG-792 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/cultivation/interface-card-and-seat-gate.spec.ts` 通过。
- 提交：commit baedfb339cf154f5379d3873c63ff7dcb5711ae7
