---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-529：`runtime-guard` 在 `bundle.json` 损坏/不安全工作区时未锁 `write-gate`，且 `quality_loop_verdict_hash` 绕过 `dataBlocked` 写盘

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（runtime-guard / verdict-hash 补齐进程级 write-gate 停写契约）

## 症状

当 `bundle.json` 损坏/高版本，或 `DSH_COMPANY_HOME === DSH_HOME` 等危险路径使 `prepareCompanyRuntime` 返回 `dataBlocked: true` 时：
1. `write-gate` 仍处于 `null`（未上锁）状态；
2. `quality_loop_verdict_hash({ action: 'fix', ... })` 仍返回 `ok: true` 并直接改写磁盘文件（甚至直接改写 `$DSH_HOME` 内文件）。

## 运行面

- `host`：
  - `packages/company-pack/src/host/run-bundle/runtime-guard.ts`（第 110、136-176 行）
  - `packages/company-pack/src/index.ts`（第 112-114 行）
  - `packages/company-pack/src/host/commands/verdict-hash-tool.ts`（第 48、115-121 行）

## 复现

```sh
source tools/dev/env.sh && npx tsx -e '
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Context } from "@deepseek-ai/cordis"
import { prepareCompanyRuntime } from "./packages/company-pack/src/host/run-bundle/runtime-guard.ts"
import { registerVerdictHashTool } from "./packages/company-pack/src/host/commands/verdict-hash-tool.ts"
import { companyWriteBlockReason } from "./packages/company-pack/src/host/run-bundle/write-gate.ts"

;(async () => {
  const root = mkdtempSync(join(tmpdir(), "repro-vh2-"))
  try {
    const fakeHome = join(root, "dsh-home")
    mkdirSync(fakeHome, { recursive: true })
    const wsCorrupt = join(root, "ws-corrupt")
    mkdirSync(join(wsCorrupt, ".dsh-company", "deliverables", "m1", "quality-loop"), { recursive: true })
    writeFileSync(join(wsCorrupt, ".dsh-company", "bundle.json"), "{broken json")
    const verdictFile = join(wsCorrupt, ".dsh-company", "deliverables", "m1", "quality-loop", "verdict-r1.md")
    writeFileSync(verdictFile, "<!-- quality-loop: round=1 verdict=pass body-sha256=0000 -->\n\n# Body\n")

    const registeredTools = new Map<string, any>()
    const ctx = {
      get: () => undefined,
      on: () => {},
      tools: { register: (def: any) => { registeredTools.set(def.name, def); return () => {} } },
    } as unknown as Context

    process.env.DSH_HOME = fakeHome
    process.env.DSH_COMPANY_HOME = wsCorrupt
    const cleanups: Array<() => void> = []
    const rtCtx = {
      effect: (fn: () => () => void) => { cleanups.push(fn()) },
      logger: { warn: () => {}, info: () => {} },
    } as unknown as Context
    const runtime = prepareCompanyRuntime(rtCtx)
    registerVerdictHashTool(ctx, { workspace: runtime.workspace })
    const vhRes = await registeredTools.get("quality_loop_verdict_hash").execute(
      { action: "fix", path: ".dsh-company/deliverables/m1/quality-loop/verdict-r1.md" },
      { agent: { session: { header: { cwd: wsCorrupt } } } },
    )
    const fileAfterFix = readFileSync(verdictFile, "utf8")
    for (const c of cleanups) c()
    console.log("REPRO:", JSON.stringify({
      runtimeDataBlocked: runtime.dataBlocked,
      writeGateAfterPrepare: companyWriteBlockReason(),
      vhRes,
      fileMutated: fileAfterFix !== "<!-- quality-loop: round=1 verdict=pass body-sha256=0000 -->\n\n# Body\n",
    }))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})()
'
```

实测输出：`runtimeDataBlocked: true, writeGateAfterPrepare: null, vhRes.ok: true, fileMutated: true`（若 `DSH_COMPANY_HOME === DSH_HOME` 走 `apply()` 亦同样直接改写 `$DSH_HOME` 下文件）。

## 根因与证据

1. `runtime-guard.ts:110` 拿到 lease 后先调用 `unblockCompanyWrites()`，后续遇到 `!check.ok`、`bundleState.status === 'corrupt' | 'unsupported'` 等只设了 `dataBlocked = true`，未调用 `blockCompanyWrites(...)`。
2. `index.ts:112` 调 `registerVerdictHashTool` 时未传 `dataBlocked`，且 `verdict-hash-tool.ts:115` 仅读 `companyWriteBlockReasonEn()`（若只设中文原因也会漏）。

## 失败类与同类排查

- 失败类：**全局写闸仅覆盖单分支（lease 冲突），新增工具漏接 `dataBlocked`**。
- 同类排查：其余写入口（`cultivation`、`deliverables`、`settings`）均显式接收 `dataBlocked`。

## 修复方案与范围

- `runtime-guard.ts` 在所有 `dataBlocked: true` 分支统一调用 `blockCompanyWrites(reason, reasonEn)`；`registerVerdictHashTool` 接入 `dataBlocked` 与双语 `blockedReason` 拦截 `action === 'fix'`。
- 零改 `vendor/dsh/`。

## 已修判定

- 损坏 `bundle.json` 与 `DSH_COMPANY_HOME === DSH_HOME` 下 `quality_loop_verdict_hash({ action: 'fix' })` 均返回 `ok: false` 且磁盘文件字节零改动。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/runtime-guard.ts`、`packages/company-pack/src/host/commands/verdict-hash-tool.ts`、`packages/company-pack/src/index.ts`
- 红：旧版 `prepareCompanyRuntime` 在 `bundle.json` 损坏/不安全工作区时未锁 `write-gate` 且 `verdict-hash-tool` 未接入停写检查；运行 `npx vitest run tests/host/run-bundle/runtime-guard.spec.ts -t BUG-529` 红
- 绿：在全部 `dataBlocked` 分支激活 `blockCompanyWrites()`（含 dispose 释放）并为 `verdict-hash-tool` 接入读写停写门禁；同一命令 `npx vitest run tests/host/run-bundle/runtime-guard.spec.ts -t BUG-529` 全绿
- 提交：commit 46bc57a1
