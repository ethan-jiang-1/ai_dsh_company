---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-683：`handbook.ts` 在插件启动期单次锁定 `overrides/AGENTS.md`，跨工作区切盘时泄漏启动盘覆盖手册并忽略当前会话工作区覆盖

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：Note [2026-12-14-session-company-root-resolution.md](../../../notes/implemented/architecture/2026-12-14-session-company-root-resolution.md)

## 症状

在插件宿主以工作区 `wsA` 启动（或无启动工作区启动）后，若用户或代理打开另一个已初始化工作区 `wsB` 的公司角色会话（`agent.session.header.cwd = wsB`）：

1. 当 `wsA` 配置了 `.dsh-company/overrides/AGENTS.md` 而 `wsB` 配置了自己的 `.dsh-company/overrides/AGENTS.md` 时，`wsB` 会话的系统提示词 `company:handbook` section 会被注入 `wsA` 的私有覆盖内容，而 `wsB` 自己的覆盖手册被完全忽略（跨工作区信息与规则泄漏）；
2. 当宿主在无项目目录（如主目录）启动后再切换打开 `wsB` 时，由于启动期 `workspace` 为空，`wsB` 的 `.dsh-company/overrides/AGENTS.md` 永远不会被加载。

## 运行面

host / prompt（`packages/company-pack/src/host/prompt/handbook.ts` 中 `registerHandbook` 与 `readHandbook`）。

## 复现

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
npx tsx -e "
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { registerHandbook } from './packages/company-pack/src/host/prompt/handbook.ts'

const wsA = mkdtempSync(join(tmpdir(), 'exp-wsA-'))
const wsB = mkdtempSync(join(tmpdir(), 'exp-wsB-'))
try {
  mkdirSync(join(wsA, '.dsh-company', 'overrides'), { recursive: true })
  mkdirSync(join(wsB, '.dsh-company', 'overrides'), { recursive: true })
  writeFileSync(join(wsA, '.dsh-company', 'overrides', 'AGENTS.md'), 'CONFIDENTIAL_WS_A_OVERRIDE_SECRET', 'utf8')
  writeFileSync(join(wsB, '.dsh-company', 'overrides', 'AGENTS.md'), 'EXPECTED_WS_B_OVERRIDE_POLICY', 'utf8')
  const ctx = new Context()
  const agents: any[] = []
  ctx.provide('agents', { list: () => agents } as any)
  registerHandbook(ctx, join(process.cwd(), 'packages/company-pack/content'), wsA)
  const agentCtx = new Context()
  agentCtx.provide('agentPresets', { composedPreset: () => 'ceo' } as any)
  let sec: any
  agentCtx.provide('systemPrompt', { section(d: any) { sec = d; return () => {} } } as any)
  const agent = { ctx: agentCtx, session: { id: 's1', header: { cwd: wsB } } }
  agents.push(agent)
  ;(ctx as any).emit('agent/created', { agent })
  const txt = sec.text()
  console.log('wsB has wsA secret:', txt.includes('CONFIDENTIAL_WS_A_OVERRIDE_SECRET'))
  console.log('wsB has wsB policy:', txt.includes('EXPECTED_WS_B_OVERRIDE_POLICY'))
} finally {
  rmSync(wsA, { recursive: true, force: true })
  rmSync(wsB, { recursive: true, force: true })
}
"
```

实测关键输出：

```text
1E wsB contains CONFIDENTIAL_WS_A_OVERRIDE_SECRET: true
1E wsB contains EXPECTED_WS_B_OVERRIDE_POLICY: false
1E no-boot-ws wsB contains EXPECTED_WS_B_OVERRIDE_POLICY: false
```

## 根因与证据

`packages/company-pack/src/host/prompt/handbook.ts:90` 在 `registerHandbook(ctx, contentDir, workspace)` 执行时按启动参数 `workspace` 预先调用一次 `const handbook = readHandbook(contentDir, workspace)` 并闭包捕获，随后 `scope.systemPrompt.section`（`:107`）对全宿主所有公司角色 Agent 一律返回 `() => handbook.text`。

相比之下，同目录相邻的启动策略注入 `packages/company-pack/src/host/startup/startup-prompt.ts:188` 会通过 `agent.session.header.cwd`（以及所属公司根）按 Agent 会话动态解析工作区；而 `handbook.ts` 从未按 `agent` 所属工作区解析 `.dsh-company/overrides/AGENTS.md`。

## 失败类与同类排查

- **失败类**：#10 跨工作区上下文泄漏与按启动目录假定单一工作区。
- **同类排查**：检视 `packages/company-pack/src/host/prompt/` 下其余注入模块：`startup-prompt.ts` 已按 `agent` 解析工作区，`language-policy.ts` 与 `delegation-contracts.ts` 无工作区文件路径绑定；`handbook.ts` 是 `prompt/` 中唯一仍使用启动期单一 `workspace` 缓存全局 `AGENTS.md` 覆盖的点位。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/prompt/handbook.ts` 与 `tests/host/prompt/handbook.spec.ts`。
  - 在注入 `company:handbook` 时按该 `agent` 的会话工作区根（安全校验后回落到 `bootWorkspace`）读取 `.dsh-company/overrides/AGENTS.md`，避免将 `wsA` 的覆盖内容注入 `wsB` 会话；保留单会话多轮间 KV 前缀稳定性（可对同一会话/同一解析后工作区根稳定读取，或按 `agent.session.header.cwd` 所属公司盘根解析一次）。
- **不改面**：`vendor/dsh/` 零字节不碰；非公司 preset 过滤逻辑保持不变。
- **材料性判断**：属于多工作区隔离语义缺陷，待分诊置入 `修复就绪`。

## 已修判定

- 以 `wsA`（或无工作区）启动宿主后新建位于 `wsB` 的 CEO 会话，`company:handbook` 只注入 `wsB` 自己的 `.dsh-company/overrides/AGENTS.md`（若无则回落默认 `content/AGENTS.md`），绝不包含 `wsA` 的覆盖内容。

## 修复证据

- 改动面：`packages/company-pack/src/host/prompt/handbook.ts`
- 红：把 handbook 的按 agent 盘根解析退回启动盘闭包 → 该 spec 的「wsA 覆盖不得进 wsB」断言红 → `pnpm test tests/host/prompt/handbook.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/prompt/handbook.spec.ts` 全绿
- 提交：commit b42f133e
