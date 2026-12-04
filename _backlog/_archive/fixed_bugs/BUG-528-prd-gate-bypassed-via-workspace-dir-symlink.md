---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-528：`prd-gate` 仅作词法路径匹配，可被工作区内目录 symlink 绕过并由 `tool-present` 正常记入账本

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：[Note](../../../notes/implemented/architecture/2026-12-05-workspace-anchor-and-physical-path-guards.md)（commit 46bc57a1）

## 症状

当工作区内存在指向 `.dsh-company/deliverables/<slug>` 的目录软链（如 `out -> .dsh-company/deliverables/bad-prd`）时，调用 `present({ files: [{ path: "out/final.md" }] })` 会被 `prd-gate` 判为非交付物直接放行，绕过 `/prd check` + `/req check` + `/delivery check`；同时 `tool-present` 经真实 `fs.resolve` 解引用后记入正式账本 `presented: true`。

## 运行面

- `host`：`packages/company-pack/src/host/commands/prd-gate.ts`（第 81-168、210-212 行）
- 上游权威：`vendor/dsh/packages/deliverables/tool-present/src/index.ts`（第 87-94 行）、`vendor/dsh/packages/fs/fs-local/src/fsio.ts`（第 161-166 行）。

## 复现

```sh
source tools/dev/env.sh && npx tsx -e '
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Context } from "@deepseek-ai/cordis"
import { gateToolCall } from "./packages/company-pack/src/host/commands/prd-gate.ts"
import { readCompanyFileAt, listCompanyDraftsAt } from "./packages/company-pack/src/host/run-bundle/company-root.ts"
import { validateProductDocs } from "./packages/company-pack/src/lib/docs/prd-check.ts"
import { checkRequirements } from "./packages/company-pack/src/lib/docs/requirements-check.ts"
import { LocalFileSystem } from "./vendor/dsh/packages/fs/fs-local/src/index.ts"
import { presentedFromEvent } from "./packages/company-pack/src/host/ledger/presented-ledger.ts"

;(async () => {
  const root = mkdtempSync(join(tmpdir(), "repro-2-"))
  try {
    const wsA = join(root, "ws-a")
    const delivDir = join(wsA, ".dsh-company", "deliverables", "bad-prd")
    mkdirSync(join(delivDir, "drafts"), { recursive: true })
    writeFileSync(join(delivDir, "meta.md"), "motion: bad-prd\nnumbering: identity\n")
    writeFileSync(join(delivDir, "drafts", "mrd.md"), "# MRD\n### MR-001: Need\n")
    writeFileSync(join(delivDir, "drafts", "prd.md"), "# PRD\n### REQ-001: Bad\nsource: MR-999\n")
    writeFileSync(join(delivDir, "final.md"), "# Final\n")
    symlinkSync(delivDir, join(wsA, "out"))

    const gateDirect = gateToolCall(
      { name: "present", arguments: { files: [{ path: ".dsh-company/deliverables/bad-prd/final.md" }] }, cwd: wsA },
      { check: validateProductDocs, readFile: readCompanyFileAt, checkReq: checkRequirements, listDrafts: listCompanyDraftsAt, contentDir: join(process.cwd(), "packages/company-pack/content") }
    )
    const gateViaSymlink = gateToolCall(
      { name: "present", arguments: { files: [{ path: "out/final.md" }] }, cwd: wsA },
      { check: validateProductDocs, readFile: readCompanyFileAt, checkReq: checkRequirements, listDrafts: listCompanyDraftsAt, contentDir: join(process.cwd(), "packages/company-pack/content") }
    )
    const realCtx = new Context()
    const fsLocal = new LocalFileSystem(realCtx, { cwd: wsA, diffBasisMaxBytes: 1024 * 1024 })
    const resolvedTarget = await fsLocal.resolve("out/final.md", { cwd: wsA })
    const presentedPath = fsLocal.processPath(resolvedTarget)
    const eventObs = presentedFromEvent({ type: "deliverables/presented", data: { files: [{ path: presentedPath }] } }, wsA)

    console.log("REPRO 2:", JSON.stringify({
      gateDirectKind: gateDirect?.kind,
      gateViaSymlink: gateViaSymlink ?? "allow(undefined)",
      recordedPaths: [...eventObs.paths],
    }))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})()
'
```

实测输出：`{"gateDirectKind":"deny","gateViaSymlink":"allow(undefined)","recordedPaths":[".dsh-company/deliverables/bad-prd/final.md"]}`。

## 根因与证据

`inspectDeliverablePath`（`prd-gate.ts:99`）按词法 `rawParts.findIndex(part => part.toLowerCase() === '.dsh-company')` 判别是否属于交付物，未对其工作区内目录软链执行 `realpathSync` 还原；而上游 `tool-present` 经 `LocalFileSystem.lstat`（穿目录软链）与 `resolve` 还原为真实交付物路径并落账。

## 失败类与同类排查

- 失败类：**安全闸门只做词法路径判定而真实执行引擎解引用 symlink**。
- 同类排查：与 `compliance-guards.ts`（见 `BUG-536`）同源，需统一解引用真实路径后再判定目标域。

## 修复方案与范围

- `inspectDeliverablePath` 在判定 `.dsh-company` 前逐段/通过 `realpathSync` 解析工作区内软链目标，同时保留对逃出工作区软链的拦截。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现中 `gateToolCall("out/final.md")` 返回 `deny`，不再跳过交付闸门。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/prd-gate.ts`、`packages/company-pack/src/host/run-bundle/paths.ts`
- 红：旧版 `inspectDeliverablePath` 仅作词法路径匹配，工作区内目录 symlink 指向 `.dsh-company/deliverables/...` 时被放行；运行 `npx vitest run tests/host/commands/prd-gate.spec.ts -t BUG-528` 红
- 绿：通过 `resolvePhysicalPath` 与 `findCompanyWorkspaceRoot` 基于物理路径识别交付物目录及公司根（含子目录）；同一命令 `npx vitest run tests/host/commands/prd-gate.spec.ts -t BUG-528` 全绿
- 提交：commit 46bc57a1
