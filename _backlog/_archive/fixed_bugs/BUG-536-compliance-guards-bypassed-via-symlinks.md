---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-536：`compliance-guards` `parseDeliverableTarget` 未解引用 symlink，非 CEO 可通过软链绕过 `final.md`、禁止代笔与 MRD 先行守卫

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：[Note](../../../notes/implemented/architecture/2026-12-05-workspace-anchor-and-physical-path-guards.md)（commit 46bc57a1）

## 症状

当工作区内存在指向 `.dsh-company/deliverables/<slug>/final.md` 或 `drafts/` 的软链（如 `notes.md -> .dsh-company/deliverables/demo/final.md`）时，非 CEO 角色或 support preset 通过 `write`/`edit` 修改该软链路径不会被 `compliance-guards` 拦截，而真实 `tool-fs` 写入目标 `final.md` / 他人 `drafts/<role>.md` / 跳过 `mrd.md` 的 `prd.md`。

## 运行面

- `host`：`packages/company-pack/src/host/delegation/compliance-guards.ts`（第 144-165、209-238 行）
- 上游权威：`vendor/dsh/packages/fs/fs-local/src/fsio.ts:154-161`。

## 复现

```sh
npx tsx --input-type=module -e "
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Group from '@deepseek-ai/cordis-plugin-group'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import AgentPresets from './vendor/dsh/packages/preset/agent-preset-registry/src/index.ts'
import FsLocal from '@deepseek-ai/dsh-fs-local'
import WorkingDirectory from '@deepseek-ai/dsh-working-directory'
import * as ToolFs from '@deepseek-ai/dsh-tool-fs'
import { registerComplianceGuards } from './packages/company-pack/src/host/delegation/compliance-guards.ts'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const tmp = mkdtempSync(join(tmpdir(), 'dsh-sym-'))
try {
  mkdirSync(join(tmp, '.dsh-company/deliverables/demo/drafts'), { recursive: true })
  writeFileSync(join(tmp, '.dsh-company/deliverables/demo/final.md'), 'ORIGINAL CEO FINAL\n')
  symlinkSync(join(tmp, '.dsh-company/deliverables/demo/final.md'), join(tmp, 'notes.md'))

  const ctx = new Context()
  ctx.baseUrl = import.meta.url
  await ctx.plugin(Loader)
  ctx.loader.builtins.group = Group
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt, { personaPrefix: '' })
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(FsLocal, { cwd: tmp })
  await ctx.plugin(WorkingDirectory)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(AgentPresets, { default: 'ceo' })
  await ctx.plugin(ToolFs)
  for (const id of ['ceo', 'cmo']) await ctx.agentPresets.register({ id, plugins: [] })
  registerComplianceGuards(ctx)

  const h = await ctx.agents.create({ sessionId: SessionId('cmo-1'), meta: { cwd: tmp, agentPreset: 'cmo' }, setup: async a => { await ctx.agentPresets.mount(a, 'cmo') } })
  const viaSym = await ctx.tools.execute({ name: 'write', callId: 'c2', arguments: { file_path: 'notes.md', content: 'HACKED BY CMO' }, agent: h.agent, signal: new AbortController().signal })
  console.log('via symlink notes.md:', { isError: viaSym.isError, finalContent: readFileSync(join(tmp, '.dsh-company/deliverables/demo/final.md'), 'utf8') })
  await ctx.fiber.dispose()
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
"
```

实测输出：`via symlink notes.md: { isError: false, finalContent: 'HACKED BY CMO' }`。

## 根因与证据

上游 `fs-local` 通过 `realpath` 解引用软链写盘；`compliance-guards.ts:144-165` 的 `parseDeliverableTarget` 仅使用词法 `path.resolve(cwd, rawPath)` 匹配 `.dsh-company/deliverables/`，未检查/还原目标文件或其父目录的 `realpathSync`。

## 失败类与同类排查

- 失败类：**写前合规守卫只认词法路径，与 `fs-local` 真实 `realpath` 落盘语义错位**。
- 同类排查：与 `BUG-528`（`prd-gate` 目录软链）同源。

## 修复方案与范围

- `parseDeliverableTarget` 在解析 `rawPath` 时递归解析已存在父目录/目标文件的 `realpathSync` 并同时校验规范路径与词法路径。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现中 `cmo` 写入 `notes.md`（软链指向 `final.md`）被 `compliance-guards` 报错拒绝，且 `final.md` 保持 `ORIGINAL CEO FINAL`。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`、`packages/company-pack/src/host/run-bundle/paths.ts`
- 红：旧版 `parseDeliverableTarget` 仅做词法解析，非 CEO 可通过目录或文件 symlink 绕过 `final.md`/代笔/MRD 先行守卫；运行 `npx vitest run tests/host/delegation/compliance-guards.spec.ts -t BUG-536` 红
- 绿：通过 `resolvePhysicalPath` 解引用符号链接后统一执行 `.dsh-company/deliverables/...` 写守卫；同一命令 `npx vitest run tests/host/delegation/compliance-guards.spec.ts -t BUG-536` 全绿
- 提交：commit 46bc57a1
