---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-689：`workspace-fence-rules` 遗漏 `present` 工具且子目录父级 `.dsh-company` 放宽锚点，允许越界呈递跨公司盘文件

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：Note [2026-12-14-session-company-root-resolution.md](../../../notes/implemented/architecture/2026-12-14-session-company-root-resolution.md)

## 症状

在开启工作区读写围栏（`registerWorkspaceFence`）的真实公司角色会话下：

1. **`present` 完全不受工作区围栏约束**：CEO 在工作区 `wsA` 中调用 `@deepseek-ai/dsh-tool-present` 的 `present` 工具并传入另一块公司工作区或系统任意盘外文件（例如 `<wsB>/.dsh-company/kb/company.md`），`workspace-fence` 返回 `{ kind: 'allow' }` 且 `tool-present` 直接完成存在性校验并把该外部文件写入会话 `deliverables/presented` 事件（既可借机探测盘外文件存在性，又会把跨公司盘机密路径带入本工作区呈现/账本面）；
2. **祖先 `.dsh-company` 盲目放宽锚点**：`packages/company-pack/src/host/fs/workspace-fence.ts:141` 使用 `findCompanyWorkspaceRoot(headerCwd, false)` 仅要求存在 `.dsh-company` 目录，当任意临时/普通项目嵌套在恰好存在空 `.dsh-company/` 的上层目录中时，`anchorRoot` 会从该子工作区向上放大到整个父目录，使同一父目录下的其他兄弟工作区全部落入可写范围。

## 运行面

host / fs fence（`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`packages/company-pack/src/host/fs/workspace-fence.ts` 与 `@deepseek-ai/dsh-tool-present`）。

## 复现

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
npx tsx -e "
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import * as ToolPresent from './vendor/dsh/packages/deliverables/tool-present/src/index.ts'
import { ToolCallId } from './vendor/dsh/packages/llm/llm/src/index.ts'
import { fenceVerdict } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'
import { findCompanyWorkspaceRoot } from './packages/company-pack/src/host/run-bundle/paths.ts'

const wsA = mkdtempSync(join(tmpdir(), 'exp-pf-a-'))
const wsB = mkdtempSync(join(tmpdir(), 'exp-pf-b-'))
try {
  mkdirSync(join(wsA, '.dsh-company', 'kb'), { recursive: true })
  mkdirSync(join(wsB, '.dsh-company', 'kb'), { recursive: true })
  const secret = join(wsB, '.dsh-company', 'kb', 'company.md')
  writeFileSync(secret, '# Other Company\n', 'utf8')
  console.log('fenceVerdict on present(wsB):', fenceVerdict({
    tool: 'present', args: { files: [{ path: secret }] }, cwd: wsA, anchorRoot: wsA, allowedRoots: [], isCompanySession: true,
  }))
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' }, workingDirectory: true })
  await ctx.plugin(ToolPresent as any)
  const session = await ctx.sessions.create(SessionId('c1'), { cwd: wsA, agentPreset: 'ceo' } as any)
  const ceo: any = { ctx: new Context(), session }
  ;(ctx.agents as any).turnBoundaryOf = () => ({ openTurnStartSeq: 1, lastTurn: 1 })
  console.log('present result:', await executeModelToolFixture(ctx, {
    callId: ToolCallId('p1'), name: 'present', agent: ceo, arguments: { files: [{ path: secret }] }, signal: new AbortController().signal,
  }))
  // 父目录存在 .dsh-company 时 findCompanyWorkspaceRoot 向上放宽锚点
  mkdirSync(join(wsA, 'child-plain'), { recursive: true })
  console.log('child-plain widened anchor:', findCompanyWorkspaceRoot(join(wsA, 'child-plain'), false))
} finally {
  rmSync(wsA, { recursive: true, force: true })
  rmSync(wsB, { recursive: true, force: true })
}
"
```

实测关键输出：

```text
1H-2 fenceVerdict on present(secretPath): { kind: 'allow' }
1H-2 real dsh-tool-present result: false [{"type":"text","text":"Presented /.../exp-r2-h2-b-.../.dsh-company/kb/company.md"}]
1G-G2 findCompanyWorkspaceRoot(childPlainWs, false): /.../exp-r2-g2-parent-...
```

## 根因与证据

1. `packages/company-pack/src/host/fs/workspace-fence-rules.ts:25-33` 的 `FENCED_TOOLS` 仅映射单路径字符串键工具（`read`、`read_image`、`write`、`edit`、`glob`、`grep`、`working_directory`）及 `apply_patch`，未覆盖同样收在 `cordis.patch.yml:164` 全局组内的 `@deepseek-ai/dsh-tool-present`（参数为 `files: Array<{ path: string }>`），因此 `fencedPathsOf`（`:170-182`）返回空数组并在 `:196` 直接放行 `{ kind: 'allow' }`。
2. `packages/company-pack/src/host/fs/workspace-fence.ts:141` 使用 `findCompanyWorkspaceRoot(headerCwd, false) ?? headerCwd`（`requireKb = false`），只要任意上层目录偶然含 `.dsh-company/` 就把普通子工作区的写锚点放大至父目录（注意在 `workspace-fence.ts:140` 同时受 `BUG-429`/`BUG-527` 影响，公司子目录应只锚回已初始化且确为当前盘的根，不应误放大）。

## 失败类与同类排查

- **失败类**：#10 / #6 跨工作区路径围栏缺口（同批 `BUG-678` 已补 `apply_patch`，唯独遗漏全局挂载的 `present` 工具）。
- **同类排查**：核对 `packages/company-pack/presets/ceo/agent.cordis.yml` 与 `packages/company-pack/cordis.patch.yml` 中注册的全部带文件/路径参数工具：`tool-fs`（`read`/`read_image`/`write`/`edit`/`apply_patch`）、`tool-fs-search`（`glob`/`grep`）、`tool-working-directory`、`tool-present`（漏）、`tool-skill`、`quality_loop_verdict_hash`（已有自研安全解析）。仅 `present` 漏在围栏清单之外。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`packages/company-pack/src/host/fs/workspace-fence.ts` 与 `tests/host/fs/workspace-fence-rules.spec.ts`、`tests/host/fs/workspace-fence.spec.ts`。
  - 在 `fencedPathsOf` 提取 `present` 的 `files[].path`，将 `present` 纳入不可越出 `anchor`（及允许呈递的当前盘范围）校验——不允许呈递跨公司工作区或工作区外部的任意本地文件；并收紧 `findCompanyWorkspaceRoot` 上溯条件（仅上溯到有效公司盘根，防止被无关空 `.dsh-company` 放大）。
- **不改面**：`vendor/dsh/` 零字节不碰。
- **材料性判断**：属于跨工作区读写边界与文件呈递隔离加固。

## 已修判定

- 在 `wsA` 的 CEO 会话中对 `<wsB>/.dsh-company/kb/company.md`（或盘外任意本地文件路径）调用 `present` 被工作区围栏明确拒绝，不再写入 `deliverables/presented`。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`packages/company-pack/src/host/fs/workspace-fence.ts`
- 红：把 present 从围栏清单摘掉或恢复任意祖先锚点 → 越界 present/空 .dsh-company 放大断言红 → `pnpm test tests/host/fs/workspace-fence.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/fs/workspace-fence.spec.ts` 全绿
- 提交：commit b42f133e
