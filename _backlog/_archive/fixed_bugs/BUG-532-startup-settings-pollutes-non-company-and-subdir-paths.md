---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-532：`registerStartupSettings` 在任意非公司目录或工作区子目录下静默创建 `.dsh-company/startup-options.json`

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（startup 仅限真实未锁定安全公司根落盘，回归锁于 tests/host/startup/）

## 症状

当用户在不含 `.dsh-company` 的普通 Git 仓库或公司工作区子目录打开会话时，由于默认预设为 `ceo`（`cordis.patch.yml:56`），宿主立即在当前目录静默创建 `<cwd>/.dsh-company/startup-options.json`，污染非公司项目盘与子目录。

## 运行面

- `host`：
  - `packages/company-pack/src/host/startup/startup-prompt.ts:168-181`
  - `packages/company-pack/src/host/startup/startup-watch.ts:114-129`
  - `packages/company-pack/src/host/startup/startup-store.ts:88-90`
  - `packages/company-pack/cordis.patch.yml:53-56`

## 复现

```sh
source tools/dev/env.sh && npx tsx -e '
import { mkdtempSync, mkdirSync, existsSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Context } from "@deepseek-ai/cordis"
import { registerStartupSettings } from "./packages/company-pack/src/host/startup/startup-prompt.ts"
import { StartupOptionsWatch } from "./packages/company-pack/src/host/startup/startup-watch.ts"

const root = mkdtempSync(join(tmpdir(), "repro-sp-"))
try {
  const bootWs = join(root, "ws-company")
  const nonCompanyDir = join(root, "normal-git-repo")
  mkdirSync(join(bootWs, ".dsh-company", "kb"), { recursive: true })
  mkdirSync(nonCompanyDir, { recursive: true })

  const listeners: Record<string, Function[]> = {}
  const ctx = {
    get: (name: string) => {
      if (name === "agentPresets") return { composedPreset: () => "ceo" }
      if (name === "agents") return { list: () => [] }
      return undefined
    },
    on: (ev: string, fn: Function) => { (listeners[ev] ??= []).push(fn); return () => {} },
    effect: () => () => {},
  } as unknown as Context

  const watch = new StartupOptionsWatch({ contentDir: join(process.cwd(), "packages/company-pack/content") })
  registerStartupSettings(ctx, bootWs, { contentDir: join(process.cwd(), "packages/company-pack/content"), watch, writable: true })

  const agentCtx = {
    get: (name: string) => (name === "agentPresets" ? { composedPreset: () => "ceo" } : undefined),
    inject: (_deps: string[], cb: Function) => { cb({ get: () => undefined, systemPrompt: { section: () => {} } }); return { dispose: () => {} } },
  }
  for (const fn of listeners["agent/created"] ?? []) {
    fn({ agent: { ctx: agentCtx, session: { header: { cwd: nonCompanyDir } } } })
  }
  watch.dispose()
  console.log("createdStartupOptions:", existsSync(join(nonCompanyDir, ".dsh-company", "startup-options.json")))
} finally {
  rmSync(root, { recursive: true, force: true })
}
'
```

实测输出：`createdStartupOptions: true`。

## 根因与证据

`index.ts:261` 对次盘严格检查 `hasSafeCompanyRoot(cwd, true)` 并在子目录场景打警告，但 `startup-prompt.ts:172-177` 对任何 `isRoleId(preset)` 会话无条件把 `agent.session.header.cwd` 喂给 `options.watch?.sync(workspace)`，后者调用 `ensureCompanyRoot(D, { create: true })` 强行建出 `.dsh-company/`。

## 失败类与同类排查

- 失败类：**默认预设为公司角色导致非公司目录触发自动写盘创建 `.dsh-company/`**。
- 同类排查：与 `syncSecondaryCompanyWorkspace` 对齐，只有已有合法 `.dsh-company/kb` 根的工作区才允许同步写盘 `startup-options.json`。

## 修复方案与范围

- `startup-prompt.ts` / `StartupOptionsWatch.sync` 仅在目标目录已是合法公司工作区根（含安全 `.dsh-company/kb` 或已登记主盘）时执行 `sync` 写入，非公司目录与子目录直接跳过写盘。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现中 `existsSync(join(nonCompanyDir, ".dsh-company"))` 为 `false`。

## 修复证据

- 改动面：`packages/company-pack/src/host/startup/startup-store.ts`、`packages/company-pack/src/host/startup/startup-prompt.ts`、`packages/company-pack/src/host/startup/startup-watch.ts`
- 红：旧版在非公司普通目录或工作区子目录打开会话时静默建出 `.dsh-company/startup-options.json`；运行 `npx vitest run tests/host/startup/startup-prompt.spec.ts tests/host/startup/startup-watch.spec.ts -t BUG-532` 红
- 绿：通过 `hasSyncableCompanyRoot` 校验真实且可写公司根后再执行配置读写与监听同步；同一命令 `npx vitest run tests/host/startup/startup-prompt.spec.ts tests/host/startup/startup-watch.spec.ts -t BUG-532` 全绿
- 提交：commit 46bc57a1
