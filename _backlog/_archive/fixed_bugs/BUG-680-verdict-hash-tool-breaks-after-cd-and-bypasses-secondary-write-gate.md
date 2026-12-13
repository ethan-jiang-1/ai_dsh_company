---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-680：`quality_loop_verdict_hash` 在 `working_directory` `cd` 后失效，且绕过次工作区停写闸门与文件名校验

> 严重级别：P1（重要）｜发现：2026-12-13｜状态：已修｜审查：agent（独立盲审）— 376da931 核验零 blocker 通过
>
> **留痕**：Note [2026-12-13-session-root-anchor-and-secondary-write-gate.md](../../../notes/implemented/architecture/2026-12-13-session-root-anchor-and-secondary-write-gate.md)

## 症状

在真实 Cordis `Context` + `ToolRuntime` + `registerVerdictHashTool` 组合下，宿主专供质量环的 `quality_loop_verdict_hash` 工具存在三处问题（以高危运行失效与闸门绕过为主）：
1. **会话 `cd` 进工作区子目录后完全失效**：当角色从公司盘根 `ws-a` 启动并用 `working_directory({ cd: 'packages/api' })` 进入子目录后（典型质量环先验代码再落 verdict 场景），传入标准相对路径 `.dsh-company/deliverables/<slug>/quality-loop/verdict-r1.md` 报错 `Invalid or unreadable verdict file (missing)`，改传工作区绝对路径 `<ws-a>/.dsh-company/.../verdict-r1.md` 则被 `plainFileProblem` 拒绝 `Forbidden: path resolves outside workspace`；
2. **绕过次工作区（`corrupt` / `v99`）停写闸门直接改盘**：宿主在健康盘 `ws-a` 启动后（`options.dataBlocked === false`），若当前会话处于 `bundle.json` 损坏或 `v: 99` 的次工作区 `ws-b` / `ws-c`，调用 `quality_loop_verdict_hash({ action: 'fix', ... })` 只看启动盘全局门禁，直接返回 `ok: true` 并改写磁盘文件；
3. **无目标路径约束，可改写工作区内任意文件**：`action: 'fix'` 不校验目标是否处于 `.dsh-company/deliverables/.../quality-loop/` 下，工作区内任意含有 `<!-- quality-loop: ... body-sha256=... -->` 示例片段的普通文档（如 "docs/note.md"）也会被原地改写。

## 运行面

host 质量环工具 `quality_loop_verdict_hash`（`packages/company-pack/src/host/commands/verdict-hash-tool.ts`）。

## 复现

在真实 Cordis `Context` + `ToolRuntime` + `registerVerdictHashTool` 下对 `cd` 后子目录场景与 `corrupt`/`v99` 次工作区执行复现脚本：

`pnpm exec tsx runtime/tmp/exp-2026-12-13/wave7-confirm.ts`

实测输出：

```text
=== Target 3: quality_loop_verdict_hash ===
before cd (check relative): {"ok":false,"actual":"to-fill","expected":"a68917...","note":"mismatch actual=to-fill expected=a68917..."}
RED after cd(packages/api) check relative: {"ok":false,"note":"Invalid or unreadable verdict file (missing): .dsh-company/deliverables/2026-12-13-m1/quality-loop/verdict-r1.md."}
RED after cd(packages/api) check absolute: {"ok":false,"note":"Forbidden: path resolves outside workspace (.../t3-ws-a/.dsh-company/deliverables/2026-12-13-m1/quality-loop/verdict-r1.md)."}
RED after cd(packages/api) fix relative: {"ok":false,"note":"Invalid or unreadable verdict file (missing): .dsh-company/deliverables/2026-12-13-m1/quality-loop/verdict-r1.md."}
RED corrupt wsB fix: {"ok":true,"hash":"a68917...","note":"body-sha256=a68917..."} fileHeaderAfter: <!-- quality-loop: round=1 verdict=pass body-sha256=a68917... -->
RED v99 wsC fix: {"ok":true,"hash":"a68917...","note":"body-sha256=a68917..."} fileHeaderAfter: <!-- quality-loop: round=1 verdict=pass body-sha256=a68917... -->
non-verdict docs/note.md fix: {"ok":true,"hash":"4ebf73...","note":"body-sha256=4ebf73..."} fileHeaderAfter: <!-- quality-loop: example body-sha256=4ebf73... -->
```

## 根因与证据

1. **`resolveWorkspaceRoot` 用可变 `workingDirectory.get()` 替代所属公司盘根**：`packages/company-pack/src/host/commands/verdict-hash-tool.ts:33-48` 无条件返回 `workingDirectory.get(agent.session)`（`ws-a/packages/api`），随后 `verdict-hash-tool.ts:106-107` 以此子目录为根拼接相对路径且以该子目录为 `plainFileProblem` 上界，导致既找不到 `<ws-a>/.dsh-company/...`，又将 `<ws-a>/.dsh-company/...` 的绝对路径判为越界（与 `BUG-676` 在 `cultivation.ts` 的根因同源）。
2. **`action === 'fix'` 未按目标工作区复核 `readBundleManifestState`**：`verdict-hash-tool.ts:118-128` 仅校验进程全局 `companyWriteBlockReason()` 与启动期 `options.dataBlocked`，未对解析到的次工作区复查 `.dsh-company/bundle.json` 状态（与 `BUG-677` 同源），且未校验目标文件确属 `.dsh-company/deliverables/<slug>/quality-loop/verdict-*.md` 范围。

## 失败类与同类排查

- **失败类**：#6 会话工作区锚点与多工作区停写闸门契约（与 `BUG-676`、`BUG-677` 同族）。
- **同类排查**：已排查 `/prd`、`/req`、`/delivery`、`cultivation`、`/deliverables`、`/company-settings` 与本工具。`/prd` 与 `/req` 为只读；`cultivation` 已登记 `BUG-676`；`/deliverables` 与 `/company-settings` 已登记 `BUG-677`；`verdict-hash-tool.ts` 同时踩中「`cd` 漂移」与「次工作区停写闸门绕过」两面。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/commands/verdict-hash-tool.ts`（及 `tests/host/commands/` 对应测试）。以 `findCompanyWorkspaceRoot(liveCwd ?? headerCwd)`（回退不可变 `header.cwd`）解析工作区根并按需支持相对 `liveCwd` 后落回所属工作区校验；`action === 'fix'` 按目标工作区调用 `readBundleManifestState` 拦截 `corrupt`/`unsupported` 并限制可写路径位于 `.dsh-company/deliverables/.../quality-loop/` 约定范围内。
- **不改面**：`vendor/dsh/` 零字节；不破坏 `action: 'hash'` 纯文本计算。
- **材料性判断**：导致 `vp-eng` / `ceo` 质量环在切目录后无法落判且存在损坏/`v99` 盘写泄漏（P1），修复需补双态回归单测。

## 已修判定

- 公司角色从 `ws-a` 启动并 `cd` 进 `ws-a/packages/api` 后，调用 `quality_loop_verdict_hash({ action: 'check'|'fix', path: '.dsh-company/deliverables/.../quality-loop/verdict-r1.md' })` 及其工作区绝对路径均可正确解析并通过 `plainFileProblem` 完成校验与写回。
- 启动盘 `ws-a` 健康、次工作区 `ws-b` `bundle.json` 为 `corrupt` 或 `v: 99` 时，`action: 'fix'` 确定性拒绝写盘且不修改目标文件。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/verdict-hash-tool.ts`、`packages/company-pack/src/host/run-bundle/bundle-manifest.ts`、`checks/lib/carrier-registry.ts`
- 红：`pnpm test tests/host/cultivation/cultivation-command.spec.ts tests/host/commands/deliverables-command.spec.ts tests/host/commands/settings-command.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/host/index/host-loader-composition.spec.ts tests/host/startup/startup-prompt.spec.ts`（撤销 `anchorRoot` 锚定、`.dsh-company/deliverables/<slug>/quality-loop/*.md` 限写与 `targetWorkspaceWriteBlockReason` 时，`cd` 后读写失败且非 verdict 文档与 `corrupt`/`v99` 次盘可被 `fix` 写盘触发断言红）
- 绿：`pnpm test tests/host/cultivation/cultivation-command.spec.ts tests/host/commands/deliverables-command.spec.ts tests/host/commands/settings-command.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/host/index/host-loader-composition.spec.ts tests/host/startup/startup-prompt.spec.ts`（同一命令；`cd` 子目录后正常核验写回、盘外仍拒、非 verdict 与损坏/`v99` 次盘确定性拒写）
- 提交：commit 376da931
