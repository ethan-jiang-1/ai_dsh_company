---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-834：`cultivation/records`、`records-archive` 与 `signoffs` 目录未入写围栏，模型可伪造纠偏与签核

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
宿主权威写保护名单（`HOST_OWNED_WRITE_FILES` / `HOST_OWNED_WRITE_DIRS`）遗漏了以下两类只能由宿主工具/命令写入的审计目录：
1. `.dsh-company/cultivation/records/` 与 `.dsh-company/cultivation/records-archive/`：任意角色（甚至被 `tool-diet.ts` 剥夺 `cultivation_propose` 的 `worker`/`quality-loop-*`）均可用 `write`/`edit`/`apply_patch` 伪造 `proposerKind: human` 记录、篡改待采纳的人工纠偏，或写入 `status: adopted` + `publicTitle: true` 经 `syncRoleInterfaceCard` 污染 `.dsh-company/kb/<role>/interface.md` 并通过 Hub 扩散到全节点。
2. `.dsh-company/signoffs/<role>.md` 与 `.dsh-company/deliverables/<slug>/signoffs/<role>.md`：委派子代理、受限 `worker` 或跨角色（如 `vp-sales` 伪造 `cfo.md`）均能直接写入 `- decision: allowed-once`；一旦落盘，`signoff-tool.ts:297` 在后续真实人工拒绝时还会拒绝覆写该伪造批准，且 `hub-docs.ts` 会将伪造签核同步到全节点。

## 运行面
`host` + `preset`（`workspace-fence-rules.ts`、`compliance-guards.ts`、`signoff-tool.ts`、`shared-doc-paths.ts`、`tool-diet.ts`）。

## 复现
动态调用 `fenceVerdict` 与 `evaluateCompanyComplianceGuard`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { fenceVerdict } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'
import { evaluateCompanyComplianceGuard } from './packages/company-pack/src/host/delegation/compliance-guards.ts'
const base = { anchorRoot: '/ws', cwd: '/ws', allowedRoots: [], denyWhenUnanchored: true }
console.log({
  cultivationWrite: fenceVerdict({ ...base, tool: 'write', args: { file_path: '.dsh-company/cultivation/records/2026-12-20-forged.md', content: 'x' } }),
  signoffFence: fenceVerdict({ ...base, tool: 'write', args: { file_path: '.dsh-company/deliverables/deal-1/signoffs/cfo.md', content: '- decision: allowed-once\n' } }),
  signoffCompliance: evaluateCompanyComplianceGuard('vp-sales', { name: 'write', args: { file_path: '.dsh-company/deliverables/deal-1/signoffs/cfo.md', content: 'x' } }, { cwd: '/ws', bootWorkspace: '/ws' }),
})
EOF
```
实跑结果：`cultivation/records/2026-12-20-forged.md` 写围栏返回 `{ kind: 'allow' }`；`vp-sales` 写 `.dsh-company/deliverables/deal-1/signoffs/cfo.md` 返回 `{ fence: { kind: 'allow' }, compliance: undefined }`。

## 根因与证据
- `packages/company-pack/src/host/fs/workspace-fence-rules.ts`（L103-127,309-341）：`HOST_OWNED_WRITE_FILES` 仅收入 `.dsh-company/cultivation/.pending-revoke.json`，`HOST_OWNED_WRITE_DIRS` 仅收入 `.dsh-company/overrides`，均未涵盖 `cultivation/records/`、`cultivation/records-archive/`、`.dsh-company/signoffs/` 及 `.dsh-company/deliverables/<slug>/signoffs/`。
- `packages/company-pack/src/host/delegation/tool-diet.ts:43-61`：`SUPPORT_DENY` 显式移除了 `worker*` 与 `quality-loop-*` 的 `cultivation_propose` 与 `request_signoff`，但写文件工具直写上述目录绕过该裁剪。
- `packages/company-pack/src/host/delegation/compliance-guards.ts`（L253-270,593-618）：仅校验 `leaf === 'final.md'` 与 `leaf === 'drafts'`，`leaf === 'signoffs'` 落得 `isFinal: false, draftFile: undefined` → 对任意角色/子代理放行。
- `packages/company-pack/src/host/commands/signoff-tool.ts:295-301`：`existing.includes('- decision: allowed-once')` 遇到伪造批准时拒绝覆写后续真实拒绝。
- `packages/company-pack/src/lib/company/shared-doc-paths.ts`（L22,34）：两处 `signoffs/<role>.md` 均为 Hub 跨节点同步投影路径。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#4`（工具围栏 / 拦截面）与 `#13`（Agent 行为合规 / HITL 签核完整性）。
- 同类排查：`BUG-799` 仅封锁 `.pending-revoke.json` 与若干根文件，`BUG-800` 仅加固 `cultivation-storage.ts` 软链与归档校验，`BUG-817` 未将签核记录路径入围栏，三者共同遗漏直接文件写入面。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：将 `.dsh-company/cultivation/records/`、`.dsh-company/cultivation/records-archive/`、`.dsh-company/signoffs/` 与 `.dsh-company/deliverables/*/signoffs/`（含大小写归一化与 `apply_patch` / MCP 路径解析）统一纳入 `hostOwnedWorkspaceWrite` 写围栏，确保仅宿主工具 `cultivation_propose` / `request_signoff` 及斜杠命令可经原子写入口落盘。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（突破 `tool-diet`、伪造人类纠偏与 HITL 签核批准并经 Hub 扩散）。

## 已修判定
- 任意角色（含 `ceo`、`vp-sales`、`worker`、子代理）通过 `write`/`edit`/`apply_patch` 写 `cultivation/records/`、`cultivation/records-archive/`、`signoffs/<role>.md` 或 `deliverables/<slug>/signoffs/<role>.md` 一律被围栏拒绝；
- 经 `cultivation_propose` 与 `request_signoff` 的正常宿主写入链路保持可用。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
