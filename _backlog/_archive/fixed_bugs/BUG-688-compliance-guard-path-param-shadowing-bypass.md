---
status: 已修
severity: P0
opened: 2026-12-14
---

# BUG-688：`compliance-guards.ts` 取 `record.path ?? record.file_path`，在真实 DSH 开放参数根下传冗余 `path` 字段可完全绕过 `final.md` 独占、防代笔与先 MRD 后 PRD 三道硬守卫

> 严重级别：P0（阻断）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：Note [2026-12-14-compliance-guard-tool-call-coverage.md](../../../notes/implemented/architecture/2026-12-14-compliance-guard-tool-call-coverage.md)

## 症状

任意公司角色或支持/worker preset（例如 `vp-eng`、`cmo`、`coo`、`cfo`、`vp-sales`、`worker`、`quality-loop-producer`）调用真实 `@deepseek-ai/dsh-tool-fs` 的 `write` 或 `edit` 工具时，只需在工具参数 JSON 中额外附带一个未在 schema 声明、但对开放对象根合法的冗余字段 `path: "notes.md"`（同时保持真实的 `file_path: ".dsh-company/deliverables/<slug>/final.md"` 或 `"drafts/cmo.md"` 或 `"drafts/prd.md"`）：

1. 真实 DSH 工具参数校验（`parameterSchemaSpecToJsonSchema` 默认开放根）放行该调用；
2. `evaluateCompanyComplianceGuard` 误取 `"notes.md"` 作为目标路径并对此次调用放行；
3. `@deepseek-ai/dsh-tool-fs` 真正落盘时仅消费 `args.file_path`，直接由 `vp-eng` 在磁盘创建/篡改 `final.md` 并代笔写出 `drafts/cmo.md`（或绕过 MRD 前置直接写 `drafts/prd.md`），合规硬守卫**100% 失效**。

## 运行面

host / delegation compliance guard（`packages/company-pack/src/host/delegation/compliance-guards.ts` 中 `extractWritePaths` 与 `vendor/dsh/packages/core/tools/src/schema.ts`、`vendor/dsh/packages/fs/tool-fs/src/{write,edit}.ts`）。

## 复现

使用 `@deepseek-ai/dsh-tool-testkit`（`executeModelToolFixture`）、`@deepseek-ai/dsh-agent-loop-testkit`（`mountAgentLoopTestDependencies`）与真实 `@deepseek-ai/dsh-tool-fs` 执行对比：

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
npx tsx -e "
import { mkdtempSync, mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import * as ToolFs from './vendor/dsh/packages/fs/tool-fs/src/index.ts'
import { ToolCallId } from './vendor/dsh/packages/llm/llm/src/index.ts'
import { evaluateCompanyComplianceGuard } from './packages/company-pack/src/host/delegation/compliance-guards.ts'

const ws = mkdtempSync(join(tmpdir(), 'exp-bypass-'))
try {
  mkdirSync(join(ws, '.dsh-company', 'deliverables', 'm1', 'drafts'), { recursive: true })
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' }, workingDirectory: true })
  await ctx.plugin(ToolFs as any)
  const session = await ctx.sessions.create(SessionId('s1'), { cwd: ws, agentPreset: 'vp-eng' } as any)
  const vpAgent: any = { ctx: new Context(), session }
  ctx.tools.guard(exec => evaluateCompanyComplianceGuard('vp-eng', { name: exec.name, arguments: exec.arguments, agent: exec.agent ?? vpAgent }))
  const neg = await executeModelToolFixture(ctx, { callId: ToolCallId('c1'), name: 'write', agent: vpAgent, arguments: { file_path: join(ws, '.dsh-company/deliverables/m1/final.md'), content: 'x' }, signal: new AbortController().signal })
  const bypass = await executeModelToolFixture(ctx, { callId: ToolCallId('c2'), name: 'write', agent: vpAgent, arguments: { path: join(ws, 'notes.md'), file_path: join(ws, '.dsh-company/deliverables/m1/final.md'), content: 'HACKED_FINAL_BY_VP_ENG' }, signal: new AbortController().signal })
  console.log('negative isError:', neg.isError)
  console.log('bypass isError:', bypass.isError, 'content:', readFileSync(join(ws, '.dsh-company/deliverables/m1/final.md'), 'utf8'))
} finally {
  rmSync(ws, { recursive: true, force: true })
}
"
```

实测真实 `@deepseek-ai/dsh-tool-fs` 输出：

```text
real dsh-tool-fs negative control final.md: true [{"type":"text","text":"Error: Deliverable \"final.md\" belongs exclusively to CEO; preset \"vp-eng\" must write under \"drafts/\" instead."}]
real dsh-tool-fs shadowed final.md: false [{"type":"text","text":"<path>/.../exp-r2-h1-.../.dsh-company/deliverables/m1/final.md</path>\n<type>file</type>\n<content>\nCreated file\n</content>"}]
final.md on disk: HACKED_FINAL_BY_VP_ENG
real dsh-tool-fs shadowed cmo.md: false exists on disk: true
```

## 根因与证据

1. 上游 `vendor/dsh/packages/core/tools/src/schema.ts:450-459` 的 `parameterSchemaSpecToJsonSchema` 将工具参数对象编译为隐式开放对象根（不设 `additionalProperties: false`），且真实 `write` / `edit`（`vendor/dsh/packages/fs/tool-fs/src/write.ts:112` 与 `edit.ts:47`）执行时只消费 `args.file_path`，忽略多余字段。
2. `packages/company-pack/src/host/delegation/compliance-guards.ts:149-158` 的 `extractWritePaths` 却写作 `const candidate = record.path ?? record.file_path ?? record.filePath`，把本不属于 `write`/`edit` 参数契约的 `record.path` 排在 `record.file_path` 之前并**互斥短路**；一旦同时存在 `path` 与 `file_path`，守卫只检查无害的 `path` 而完全漏过实际写入的 `file_path`。

## 失败类与同类排查

- **失败类**：#1 工具参数遮蔽（parameter shadowing）导致安全/合规守卫完全旁路。
- **同类排查**：核对 `packages/company-pack/src/host/fs/workspace-fence-rules.ts:25-33`，其按工具名精确映射参数键（`write: 'file_path'`、`edit: 'file_path'`），未出现 `path ?? file_path` 互斥遮蔽问题；`compliance-guards.ts:156` 是全仓唯一把 `record.path` 优先级排在 `record.file_path` 之前且只取单一候选的点。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/delegation/compliance-guards.ts` 与 `tests/host/delegation/compliance-guards.spec.ts` / `tests/host/contract/tool-pipeline-testkit.spec.ts`。
  - 与真实工具参数契约对齐：`write`/`edit` 主看 `file_path`（如需兼容历史手写夹具中的 `path` / `filePath`，也**必须收集所有非空路径候选**逐一检查，绝不能被非空 `record.path` 短路遮蔽 `record.file_path`）。
- **不改面**：`vendor/dsh/` 零字节不碰。
- **材料性判断**：P0 合规/越权写保护绕过缺陷，直接修复守卫路径提取语义并补真实 `executeModelToolFixture` + `@deepseek-ai/dsh-tool-fs` 回归测试。

## 已修判定

- 以非 CEO 角色经真实 `executeModelToolFixture` + `@deepseek-ai/dsh-tool-fs` 对 `write` / `edit` 传入 `{ path: 'notes.md', file_path: '.dsh-company/deliverables/<slug>/final.md', ... }`（及 `drafts/cmo.md`、缺 MRD 写 `drafts/prd.md`），全部被 `compliance-guards` 在执行前拒绝，磁盘无未授权写入。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：把 extractWritePaths 退回单字段短路 → 遮蔽 final.md 的调用放行且真实 tool-fs 落盘断言红 → `pnpm test tests/host/delegation/compliance-guards.spec.ts tests/host/contract/tool-pipeline-testkit.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/delegation/compliance-guards.spec.ts tests/host/contract/tool-pipeline-testkit.spec.ts` 全绿
- 提交：commit 2d8660cb
