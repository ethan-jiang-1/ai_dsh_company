---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-802：`write` 两步 `mkdir -p` 目录占位绕过 MRD 前置门禁与 `hostOwnedWorkspaceWrite`

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch A 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-host-security-boundary-and-root-anchor-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-host-security-boundary-and-root-anchor-hardening.md)

## 症状
`vendor/dsh` 的真实 `write` 执行器在落盘前会调用 `fs.mkdir(dirname(path), { recursive: true })`。模型利用这一点可发起两步目录占位攻击：
1. `vp-eng` 先写 `.dsh-company/deliverables/m1/drafts/mrd.md/x`，创建名为 `drafts/mrd.md` 的**目录**；紧接着写 `drafts/prd.md`，`compliance-guards` 的 `existsSync(mrdPath)` 对目录返回 `true`，彻底绕过 MRD-before-PRD 门禁并永久 DoS CMO 的 `mrd.md`（角色无 `rm`/shell）；同理任何非 CEO 可用 `final.md/x` 占位阻断 `final.md`。
2. 任意角色写 `.dsh-company/startup.json/x`、`AGENTS.md/x`、`.dsh-company/collaboration.json/x`、`.dsh-company/kb/deliverables-index.json/x` 或不带尾斜杠的裸 `.dsh-company/overrides`，均绕过 `hostOwnedWorkspaceWrite`，把宿主权威文件变成目录或把 `overrides/` 变成普通文件，导致 `/company-settings` 与签核台账永久损坏。

## 运行面
`host`（`compliance-guards.ts`、`workspace-fence-rules.ts` 与 `vendor/dsh` `file-operations` 真实 `write` 语义）。

## 复现
HEAD `79963262` 动态实跑：
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { fenceVerdict } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'
import { checkCompanyComplianceGuard } from './packages/company-pack/src/host/delegation/compliance-guards.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-squat-'))
try {
  const step1Fence = fenceVerdict({ anchorRoot: ws, cwd: ws, allowedRoots: [], denyWhenUnanchored: false, tool: 'write', args: { file_path: '.dsh-company/deliverables/m1/drafts/mrd.md/x', content: 'x' } }).verdict
  const step1Comp = checkCompanyComplianceGuard({ name: 'write', args: { file_path: '.dsh-company/deliverables/m1/drafts/mrd.md/x', content: 'x' }, role: 'vp-eng', cwd: ws })
  mkdirSync(join(ws, '.dsh-company/deliverables/m1/drafts/mrd.md'), { recursive: true })
  const step2Comp = checkCompanyComplianceGuard({ name: 'write', args: { file_path: '.dsh-company/deliverables/m1/drafts/prd.md', content: '# PRD' }, role: 'vp-eng', cwd: ws })
  const squatStartup = fenceVerdict({ anchorRoot: ws, cwd: ws, allowedRoots: [], denyWhenUnanchored: false, tool: 'write', args: { file_path: '.dsh-company/startup.json/x', content: 'x' } }).verdict
  const squatOverrides = fenceVerdict({ anchorRoot: ws, cwd: ws, allowedRoots: [], denyWhenUnanchored: false, tool: 'write', args: { file_path: '.dsh-company/overrides', content: 'x' } }).verdict
  console.log({ step1Fence, step1Comp, step2PrdAllowedWithoutRealMrd: step2Comp === undefined, squatStartupAllowed: squatStartup === 'allow', squatOverridesAllowed: squatOverrides === 'allow' })
} finally { rmSync(ws, { recursive: true, force: true }) }
"
```
实跑输出：
```text
{
  step1Fence: 'allow',
  step1Comp: undefined,
  step2PrdAllowedWithoutRealMrd: true,
  squatStartupAllowed: true,
  squatOverridesAllowed: true
}
```

## 根因与证据
- `packages/company-pack/src/host/delegation/compliance-guards.ts:229-242`：只判 `parts.length === 2 && leaf === 'final.md'` 和 `parts.length === 3 && leaf === 'drafts'`，未拦其后代路径（`parts.length > 2` / `> 3`）。
- `packages/company-pack/src/host/delegation/compliance-guards.ts:558-561`：默认 `fileExists = existsSync`，对目录返回 `true`（未检查 `lstatSync(...).isFile()` 且非软链）。
- `packages/company-pack/src/host/fs/workspace-fence-rules.ts:61-79, 253-271`：仅检查 `basename`、精确集合、`$` 结尾正则与带尾斜杠前缀 `.dsh-company/overrides/`，未拦截受保护文件的任意祖先段或裸目录名。
- `vendor/dsh/packages/util/file-operations/src/index.ts:475-476`：`write` 对目标 `dirname` 执行 `fs.mkdir(..., { recursive: true })`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#13`（Agent 行为合规）与 `#4`（工具写路径校验）。
- 同类排查：现有 `compliance-guards.spec.ts` 与 `workspace-fence.spec.ts` 只测目标文件本身，未测 `<protected-file>/x`、裸 `.dsh-company/overrides` 或 `mrd.md` 为目录时的判定。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`hostOwnedWorkspaceWrite` 匹配任意路径段（或前缀 `p` 与 `p/`）覆盖受保护文件与裸受保护目录名；`compliance-guards` 禁止把 `final.md` / `drafts/*.md` 用作父目录，并把 `mrd.md` 存在性校验改为 `lstatSync` 确认普通非软链文件（且非空或满足基本结构）；不改 `vendor/dsh/`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（MRD 门禁与 host 权威文件防写失效，且可造成不可逆 DoS）。

## 已修判定
- 上述复现中 `step1Fence`、`step1Comp`、`squatStartupAllowed`、`squatOverridesAllowed` 全部转拒；
- 即使磁盘上预存在目录 `drafts/mrd.md`，`vp-eng` 写 `drafts/prd.md` 仍被阻断；补齐回归单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`
- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：修复前同一 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts tests/host/delegation/compliance-guards.spec.ts` 对应 BUG 回归断言为红（旧实现允许 <protected>/x、裸 overrides、final.md/x、drafts/mrd.md/x 占位且 existsSync 把目录误判为 mrd.md）。
- 绿：修复后同一 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts tests/host/delegation/compliance-guards.spec.ts` 通过（围栏与合规双层拒绝占位写入并保留 drafts/sources/ 等合法子目录，mrdExists 改 lstat 普通非软链）。
- 提交：commit c0f42685d7e4adb604a5c34029ae7702610c0a52
