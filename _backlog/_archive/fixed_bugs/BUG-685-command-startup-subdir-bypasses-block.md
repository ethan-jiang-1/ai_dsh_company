---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-685：`command-workspace` 与 `startup-workspace` 未上溯公司盘根，子目录会话绕过 `v99`/损坏工作区停写保护并污染子目录

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：Note [2026-12-14-session-company-root-resolution.md](../../../notes/implemented/architecture/2026-12-14-session-company-root-resolution.md)

## 症状

当公司工作区下存在子目录（例如 `ws/team/subproject`），且会话打开在该子目录（`agent.session.header.cwd = <ws>/team/subproject`）时：

1. **绕过 `BUG-677` 只读停写保护**：当根工作区 `.dsh-company/bundle.json` 为 `schemaVersion: 99`（或 `corrupt`）时，在根目录执行 `/company-settings set productType business-software` 被正确拦截；但在子目录执行同一命令**返回成功**，并在该子目录下强行新建嵌套的 `<ws>/team/subproject/.dsh-company/startup.json` 与 `startup-options.json`；
2. **健康工作区策略分裂与只读命令失明**：在健康公司工作区 `wsHealthy` 下的子目录 `wsHealthy/app/src` 开启会话时：
   - `registerStartupSettings` 注入系统提示词完全丢失根工作区 `.dsh-company/startup.json` 配置（返回空串）；
   - `/company-settings set` 在子目录分裂出第二份 `.dsh-company/startup.json`；
   - `/req check <slug>`（以及同源消费 `commandWorkspace` 的 `/prd`、`/delivery`、`/deliverables`）读不到根工作区 `.dsh-company/deliverables/<slug>`，直接报缺文档。

3. **非公司盘（任意无关项目）同样被当成目标盘**：宿主从公司盘启动后，在**另一个无关项目**（`other-project`，无 `.dsh-company/bundle.json`）打开会话执行 `/company-settings set productType business-software` 或 `/deliverables audit …`，命令返回 success 并在该无关项目下新建 `.dsh-company/startup.json` / `deliverables-index.json`，而公司盘的对应文件不变（`runtime/tmp/e2e-2026-12-14/settings-outside-probe.ts`、`deliverables-outside-probe.ts`）。这同样源于 `commandWorkspace`/`resolveStartupWorkspace` 信任裸 `header.cwd`、`targetWorkspaceWriteBlockReason` 对 `missing` 返回 null。

## 运行面

host / commands + startup（`packages/company-pack/src/host/commands/command-workspace.ts`、`packages/company-pack/src/host/startup/startup-workspace.ts` 及其调用方 `settings-command.ts`、`deliverables-command.ts`、`req-command.ts`、`prd-command.ts`、`delivery-command.ts`、`startup-prompt.ts`）。

## 复现

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
npx tsx -e "
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { registerSettingsCommand } from './packages/company-pack/src/host/commands/settings-command.ts'

const wsV99 = mkdtempSync(join(tmpdir(), 'exp-ws99-'))
try {
  mkdirSync(join(wsV99, '.dsh-company', 'kb'), { recursive: true })
  writeFileSync(join(wsV99, '.dsh-company', 'bundle.json'), JSON.stringify({ schemaVersion: 99, companyHome: wsV99 }), 'utf8')
  const sub = join(wsV99, 'team', 'subproject')
  mkdirSync(sub, { recursive: true })
  const ctx = new Context()
  const cmds = new Map<string, any>()
  ctx.provide('commands', { register(d: any) { cmds.set(d.name, d); return () => {} } } as any)
  registerSettingsCommand(ctx, { workspace: '', dataBlocked: false, contentDir: join(process.cwd(), 'packages/company-pack/content'), text: (_z, e) => e })
  const setCmd = cmds.get('company-settings')
  console.log('root:', await setCmd.handler({ rawInput: 'set productType business-software', agent: { session: { id: 'r1', header: { cwd: wsV99 } } } }))
  console.log('subdir:', await setCmd.handler({ rawInput: 'set productType business-software', agent: { session: { id: 'r2', header: { cwd: sub } } } }))
  console.log('nested startup.json created:', existsSync(join(sub, '.dsh-company', 'startup.json')))
} finally {
  rmSync(wsV99, { recursive: true, force: true })
}
"
```

实测关键输出：

```text
1B v99 root set: {
  kind: 'error',
  text: 'Company data writes are paused (reason: target workspace .dsh-company/bundle.json is corrupt or unsafe; writes are paused to prevent clobbering); resolve it before changing settings. If a workspace is selected and writes are still paused, restart the host so the runtime preconditions are re-resolved.'
}
1B v99 SUBDIR set: {
  kind: 'success',
  text: 'Set productType = business-software; effective next turn.'
}
1B v99Subdir/.dsh-company/startup.json created: true
1B healthy SUBDIR /req check m1: { kind: 'error', text: '缺需求文档：.dsh-company/deliverables/m1/drafts（至少要有 mrd.md / strs.md / prd.md）' }
1B healthy SUBDIR startup-prompt sees productType=saas-b2b: false
```

## 根因与证据

1. `packages/company-pack/src/host/commands/command-workspace.ts:22-26` 的 `commandWorkspace` 仅校验 `!isDangerousRoot(cwd)` 后即直接返回原始 `agent.session.header.cwd`，未调用 `findCompanyWorkspaceRoot` 上溯所属公司盘根（包含 `.dsh-company` 的祖先目录）。
2. `packages/company-pack/src/host/startup/startup-workspace.ts:10-15` 的 `resolveStartupWorkspace` 存在完全相同的盲区，直接透传 `startupWorkspace` 返回的子目录路径。
3. 下游调用方（`settings-command.ts:146, 166`、`deliverables-command.ts:123-124`、`startup-prompt.ts:173, 188`、`req-command.ts`、`prd-command.ts`、`delivery-command.ts`）拿到子目录后：`targetWorkspaceWriteBlockReason(subdir)` 找不到子目录下的 `bundle.json` 返回 `null`，停写守卫失灵，写入/读取全部锚错目录。相比之下，同仓 `workspace-fence.ts`、`compliance-guards.ts` 与 `verdict-hash-tool.ts` 已上溯所属公司盘根。

## 失败类与同类排查

- **失败类**：#10 / #1 工作区根锚定不一致与写门禁绕过（`BUG-677` 同类写面遗漏）。
- **同类排查**：扫描 `packages/company-pack/src/host/` 对 `agent.session.header.cwd` 的全部消费点：`command-workspace.ts` 与 `startup-workspace.ts` 未上溯盘根；`cultivation.ts:228-233` 无启动盘分支持另建 BUG-686 追踪。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/commands/command-workspace.ts`、`packages/company-pack/src/host/startup/startup-workspace.ts` 及对应 `tests/host/commands/`、`tests/host/startup/startup-workspace.spec.ts`。
  - 先通过安全 `findCompanyWorkspaceRoot`（区分只读/写场景或 `.dsh-company` manifest 根与 `.dsh-company/kb` 根）把安全子目录收敛到所属公司盘根；注意当根工作区为 `v99`/`corrupt`（虽无 `.dsh-company/kb` 但有 `.dsh-company/bundle.json`）时也必须上溯命中该盘根，再交由 `targetWorkspaceWriteBlockReason` 拦截停写。
- **不改面**：`vendor/dsh/` 零字节不碰。
- **材料性判断**：修复高版本/损坏盘写保护绕过与多目录策略分裂，属停写安全/工作区隔离修复。

## 已修判定

- 在 `v99` 或 `corrupt` 工作区任意子目录执行 `/company-settings set`、`/deliverables audit` 均命中所属根工作区的停写拦截且不在子目录创建 `.dsh-company/`；在健康工作区子目录执行 `/req check`、`/company-settings` 与 `startup-prompt` 均正确读取并作用于根工作区。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/command-workspace.ts`、`packages/company-pack/src/host/startup/startup-workspace.ts`
- 红：把 commandWorkspace/resolveStartupWorkspace 退回裸 header.cwd → 子目录锚根/v99 拦截/盘外不建盘断言红 → `pnpm test tests/host/commands/settings-command.spec.ts tests/host/startup/startup-workspace.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/commands/settings-command.spec.ts tests/host/startup/startup-workspace.spec.ts` 全绿
- 提交：commit b42f133e
