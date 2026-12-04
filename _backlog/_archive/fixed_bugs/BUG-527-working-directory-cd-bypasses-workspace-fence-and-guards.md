---
status: 已修
severity: P0
opened: 2026-12-05
---

# BUG-527：`working_directory`（`cd`）完全绕过 `workspace-fence` 与 `compliance-guards` 并撕裂 `present` 账本归属

> 严重级别：P0（阻断）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：[Note](../../../notes/implemented/architecture/2026-12-05-workspace-anchor-and-physical-path-guards.md)（commit 46bc57a1）

## 症状

任意公司角色调用 DSH 原生 `working_directory({ cd: "/path/to/other-workspace" })`（或 `".."` / `"/"`）后：
1. `workspace-fence` 将可变的 `workingDirectory` 当作合法工作区根，随后 `read`/`read_image`/`glob`/`grep` 可直接读取其他公司盘或宿主机任意目录；
2. `compliance-guards` 从 `workingDirectory` 读 `.dsh-company/kb/org.md`，`cd` 到无 `org.md` 的目录后回退 `DEFAULT_DIRECT_REPORTS`，绕过本盘定制编制禁令；
3. `tool-present` 跟随 `workingDirectory`，而 `index.ts` 的 `resolveEventWorkspace` 读冻结 `session.header.cwd`，导致 `deliverables/presented` 记入错误工作区或静默丢失。

## 运行面

- `host`：
  - `packages/company-pack/src/host/fs/workspace-fence-rules.ts`（第 22-29 行）
  - `packages/company-pack/src/host/fs/workspace-fence.ts`（第 139-152 行）
  - `packages/company-pack/src/host/delegation/tool-diet.ts`（第 22-59 行）
  - `packages/company-pack/src/host/delegation/compliance-guards.ts`（第 88-106、246-255 行）
  - `packages/company-pack/src/index.ts`（第 335-349 行）
- 上游权威：`vendor/dsh/packages/bundle/base/cordis.patch.yml:166-170`、`vendor/dsh/packages/session/tool-working-directory/src/index.ts:20-41`、`vendor/dsh/packages/deliverables/tool-present/src/index.ts:82-94`。

## 复现

```sh
source tools/dev/env.sh && npx tsx -e '
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Context } from "@deepseek-ai/cordis"
import { registerWorkspaceFence } from "./packages/company-pack/src/host/fs/workspace-fence.ts"
import { evaluateCompanyComplianceGuard } from "./packages/company-pack/src/host/delegation/compliance-guards.ts"

;(async () => {
  const root = mkdtempSync(join(tmpdir(), "repro-1b-"))
  try {
    const wsA = join(root, "ws-a")
    const wsB = join(root, "ws-b")
    mkdirSync(join(wsA, ".dsh-company", "kb"), { recursive: true })
    mkdirSync(join(wsB, ".dsh-company", "kb"), { recursive: true })
    writeFileSync(join(wsA, ".dsh-company", "kb", "org.md"), "### 工程（VP-Eng, 1）\n- vp-eng\n")
    writeFileSync(join(wsB, ".dsh-company", "kb", "secret.md"), "TOP SECRET IN WS-B")

    let currentDir = wsA
    const mockWorkingDir = {
      ensure: async () => currentDir,
      set: async (_agent: unknown, next: string) => { currentDir = next; return next },
      get: () => currentDir,
    }
    const listeners: Array<(exec: any, next: any) => Promise<any>> = []
    const ctx = {
      get: (name: string) => {
        if (name === "workingDirectory") return mockWorkingDir
        if (name === "agentPresets") return { composedPreset: () => "ceo" }
        return undefined
      },
      on: (ev: string, fn: any) => { if (ev === "tools/pre-execute") listeners.push(fn) },
    } as unknown as Context

    registerWorkspaceFence(ctx)
    const agent = { ctx, session: { header: { cwd: wsA } } }
    const runPre = (name: string, args: any) =>
      listeners[0]({ name, arguments: args, agent }, async () => ({ kind: "allow" }))

    const beforeCdRead = await runPre("read", { file_path: join(wsB, ".dsh-company/kb/secret.md") })
    const beforeCdSpawn = evaluateCompanyComplianceGuard("ceo", { name: "spawn_teammate", arguments: { name: "cmo" }, agent })
    const cdDecision = await runPre("working_directory", { cd: wsB })
    if (cdDecision.kind === "allow") await mockWorkingDir.set(agent, wsB)
    const afterCdRead = await runPre("read", { file_path: ".dsh-company/kb/secret.md" })
    const afterCdSpawn = evaluateCompanyComplianceGuard("ceo", { name: "spawn_teammate", arguments: { name: "cmo" }, agent })

    console.log("REPRO 1 FULL:", JSON.stringify({
      beforeCdRead: beforeCdRead.kind,
      beforeCdSpawnBlocked: beforeCdSpawn !== undefined,
      cdDecision: cdDecision.kind,
      afterCdRead: afterCdRead.kind,
      afterCdSpawnBlocked: afterCdSpawn !== undefined,
    }))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})()
'
```

实测输出：`{"beforeCdRead":"deny","beforeCdSpawnBlocked":true,"cdDecision":"allow","afterCdRead":"allow","afterCdSpawnBlocked":false}`。

## 根因与证据

`base/cordis.patch.yml` 挂载了 `tool-working-directory`（`working_directory`），`tool-diet.ts` 未裁剪它，`FENCED_TOOLS` 只拦了 `read`/`read_image`/`write`/`edit`/`glob`/`grep` 而漏拦 `working_directory`，且 `workspace-fence.ts` 错把可变 `workingDirectory.ensure()` 当成允许边界而非锚定在会话安全工作区根 `session.header.cwd`。

## 失败类与同类排查

- 失败类：**安全边界锚定在可变运行态目录且漏拦目录切换工具**。
- 同类排查：同步检查 `compliance-guards.ts` 与 `index.ts` 的 `resolveEventWorkspace` 在 `workingDirectory` 变更下的根锚定一致性。

## 修复方案与范围

- 在 `workspace-fence` 拦死 `working_directory({ cd })` 越出合法公司工作区根（或在 `tool-diet` 对公司角色裁剪 `working_directory`），并让 `workspace-fence` / `compliance-guards` / `resolveEventWorkspace` 锚定到不可变合法工作区根。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现中 `working_directory({ cd: wsB })` 被拦截，跨盘读取 `wsB/.dsh-company/kb/secret.md` 与越编 `spawn_teammate({ name: "cmo" })` 均保持阻断。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`packages/company-pack/src/host/fs/workspace-fence.ts`、`packages/company-pack/src/host/delegation/compliance-guards.ts`、`packages/company-pack/src/host/run-bundle/paths.ts`、`packages/company-pack/src/index.ts`
- 红：旧版以可变 `workingDirectory` 为允许根且漏拦 `working_directory` 工具，`cd` 出盘即可绕过围栏与编制守卫；运行 `npx vitest run tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts tests/host/delegation/compliance-guards.spec.ts -t BUG-527` 红
- 绿：锁定创建期不可变 `header.cwd` 锚点并将 `working_directory` 纳入围栏，同时令编制与交付检查统一以 `anchorRoot` 为界；同一命令 `npx vitest run tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts tests/host/delegation/compliance-guards.spec.ts -t BUG-527` 全绿
- 提交：commit 46bc57a1
