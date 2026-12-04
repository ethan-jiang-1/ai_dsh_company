---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-530：`/deliverables audit`（`auditRelPath`）在 macOS symlink 别名工作区路径下双向误拒合法交付物路径

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：[Note](../../../notes/implemented/architecture/2026-12-05-workspace-anchor-and-physical-path-guards.md)（commit 46bc57a1）

## 症状

在 macOS 上（`/tmp` → `/private/tmp`、`/var` → `/private/var`）：
1. 会话 `header.cwd` 为未规范 `/var/...` 路径时，粘贴 `present` 输出的规范 `/private/var/.../.dsh-company/deliverables/<dir>/final.md` 调 `/deliverables audit` 报错拒绝；
2. 反之 `workspace` 为规范 `/private/var/...` 而命令行传入 `/var/.../.dsh-company/deliverables/<dir>/final.md` 同样报错拒绝。

## 运行面

- `host`：
  - `packages/company-pack/src/host/ledger/presented-ledger.ts:237-252`（`auditRelPath`）
  - `packages/company-pack/src/host/commands/command-workspace.ts:22-26`
  - `packages/company-pack/src/host/commands/deliverables-command.ts:87-95`

## 复现

```sh
source tools/dev/env.sh && npx tsx -e '
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Context } from "@deepseek-ai/cordis"
import { registerDeliverablesCommand } from "./packages/company-pack/src/host/commands/deliverables-command.ts"
import { createPresentedLedgerOpener } from "./packages/company-pack/src/host/ledger/presented-domain.ts"
import { canonicalPath } from "./packages/company-pack/src/host/run-bundle/paths.ts"

;(async () => {
  const root = mkdtempSync(join(tmpdir(), "repro-4d-"))
  try {
    const fakeHome = join(root, "dsh-home")
    mkdirSync(fakeHome, { recursive: true })
    const nonCanonWs = join(root, "ws")
    mkdirSync(join(nonCanonWs, ".dsh-company", "deliverables", "m1"), { recursive: true })
    writeFileSync(join(nonCanonWs, ".dsh-company", "deliverables", "m1", "final.md"), "# Final\n")
    const canonWs = canonicalPath(nonCanonWs)

    const cmds = new Map<string, any>()
    const ctx = {
      get: () => undefined,
      commands: { register: (def: any) => { cmds.set(def.name, def); return () => {} } },
      logger: { warn: () => {}, info: () => {} },
    } as unknown as Context
    const opener = createPresentedLedgerOpener(ctx, fakeHome)
    registerDeliverablesCommand(ctx, { dataBlocked: false, workspace: canonWs, ledgerStoreFor: opener, exportNow: () => {} })
    const cmd = cmds.get("deliverables")
    const resA = await cmd.handler({ rawInput: `audit ${join(canonWs, ".dsh-company/deliverables/m1/final.md")} false`, agent: { session: { header: { cwd: nonCanonWs } } } })
    const resB = await cmd.handler({ rawInput: `audit ${join(nonCanonWs, ".dsh-company/deliverables/m1/final.md")} false`, agent: undefined })
    console.log("REPRO 4D:", JSON.stringify({ resA, resB }))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})()
'
```

实测输出：`resA` 与 `resB` 均返回 `{ kind: "error", text: "审计路径必须是 .dsh-company/deliverables/<dir>/final.md ..." }`。

## 根因与证据

`auditRelPath(companyHome, rawPath)` 仅用 `relative(resolve(companyHome), resolve(absolute))`，未对 `companyHome` 与目标父目录做 `canonicalPath` 归一化；当一侧含 `/var` 或 `/tmp` 符号链接前缀而另一侧已是 `/private/...` 时，`relative` 计算出 `..` 前缀导致路径拒收。

## 失败类与同类排查

- 失败类：**macOS `/tmp`/`/var` 符号链接路径未归一化导致的跨边界比对失效**。
- 同类排查：`presented-ledger.ts` 的 `canonicalPath` 需同步覆盖 `auditRelPath`。

## 修复方案与范围

- `auditRelPath` 对 `companyHome` 与存在祖先路径调用 `canonicalPath`（不穿透越界文件 symlink 本身）后再计算相对路径。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述 `resA` 与 `resB` 均返回 `{ kind: "info" }` 并正确写入审计状态，同时仍拒绝工作区外路径或越界文件 symlink。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-ledger.ts`、`packages/company-pack/src/host/run-bundle/paths.ts`
- 红：旧版 `auditRelPath` 对 `companyHome` 与工作区别名路径（`/tmp` vs `/private/tmp`）未按盘根物理规范路径对齐而双向误拒；运行 `npx vitest run tests/host/ledger/catalog.spec.ts -t BUG-530` 红
- 绿：通过 `resolvePhysicalPath` 对盘根前缀与目标路径做真实物理规范对齐并保留未落盘文件分支；同一命令 `npx vitest run tests/host/ledger/catalog.spec.ts -t BUG-530` 全绿
- 提交：commit 46bc57a1
