---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-677：次工作区 `bundle.json` 损坏或为更高版本（`v99`）时，`/deliverables audit` 与 `/company-settings set/reset` 绕过停写闸门直接落盘写入

> 严重级别：P1（重要）｜发现：2026-12-13｜状态：已修｜审查：agent（独立盲审）— 376da931 核验零 blocker 通过
>
> **留痕**：Note [2026-12-13-session-root-anchor-and-secondary-write-gate.md](../../../notes/implemented/architecture/2026-12-13-session-root-anchor-and-secondary-write-gate.md)

## 症状

当宿主在正常公司盘（`ws-a`）启动（因此启动期 `dataBlocked === false`），用户在同一个 DSH 实例里切换或打开另一个次工作区（`ws-b` / `ws-c`），且该次工作区的 `.dsh-company/bundle.json` 已损坏（`corrupt`）或为更高版本格式（`v: 99`，`unsupported`）时：
1. `/deliverables audit` 与 `/company-settings set` / `reset` **不检验目标工作区的 `bundle.json` 状态**，只看启动盘 `ws-a` 的 `dataBlocked`，直接成功返回并**静默覆盖/新建写入** `ws-b` / `ws-c` 盘上的 `.dsh-company/kb/deliverables-index.json`（及 presented ledger 落盘）和 `.dsh-company/startup.json`；
2. 对比 `/cultivation` 与 `cultivation_propose`（均调用 `readBundleManifestState` 对次工作区做检查），同样是公司写命令，唯独交付审计与启动设置对损坏/高版本次工作区完全不设防。

## 运行面

host 多工作区写闸门（`packages/company-pack/src/host/commands/deliverables-command.ts`、`packages/company-pack/src/host/commands/settings-command.ts` 与 `packages/company-pack/src/host/run-bundle/runtime-guard.ts`）。

## 复现

在真实 Cordis `Context` 上按生产 `src/index.ts` 口径装配 `registerCultivation`、`registerDeliverablesCommand`（含 `createPresentedLedgerOpener`）与 `registerSettingsCommand`，令启动工作区 `ws-a` 持有有效 v3 `bundle.json`（`dataBlocked: false`），并让会话 `agent.session.header.cwd` 指向 `bundle.json` 损坏的 `ws-b-corrupt` 或 `v: 99` 的 `ws-c-v99`：

`pnpm exec tsx runtime/tmp/exp-2026-12-13/wave6-host-bugs-b.ts`

实测输出：

```text
[corrupt-wsB]
  /cultivation enact (with v:99/corrupt): {"kind":"error",...}
  cultivation_propose (with v:99/corrupt): {"id":"","recorded":false,...}
  /deliverables audit: {"kind":"success","text":"已审计 .dsh-company/deliverables/2026-12-13-b/final.md = true（presented 账本存于工作区文件；索引已重生成）。"}
  /company-settings set: {"kind":"success","text":"Set productType = hardware-software; effective next turn."}
  deliverables-index.json exists: true
  startup.json exists: true

[v99-wsC]
  /cultivation enact (with v:99/corrupt): {"kind":"error",...}
  cultivation_propose (with v:99/corrupt): {"id":"","recorded":false,...}
  /deliverables audit: {"kind":"success","text":"已审计 .dsh-company/deliverables/2026-12-13-b/final.md = true（presented 账本存于工作区文件；索引已重生成）。"}
  /company-settings set: {"kind":"success","text":"Set productType = hardware-software; effective next turn."}
  deliverables-index.json exists: true
  startup.json exists: true
```

## 根因与证据

1. **`runtime-guard` 只在启动期检查默认 `ws-a`**：`packages/company-pack/src/host/run-bundle/runtime-guard.ts:176-193` 仅对启动解析的单一 `workspace` 调用 `readBundleManifestState(...)` 并设全局 `dataBlocked`（见 `src/index.ts:125,225,240`）。
2. **`/deliverables` 与 `/company-settings` 按会话 `cwd` 切向次工作区，却未按目标工作区复核 `bundle.json`**：
   - `packages/company-pack/src/host/commands/deliverables-command.ts:108-135` 只检 `options.dataBlocked || companyWriteBlockReason() !== null`，随后按 `targetWorkspace = commandWorkspace(options.workspace, agent)` 直接打开目标账本并 `audit` + `regenerate` 落盘 `deliverables-index.json`。
   - `packages/company-pack/src/host/commands/settings-command.ts:135-147`（及 `:195`、`:239`）只检 `options.dataBlocked`，随后按 `workspace = resolveStartupWorkspace(options.workspace, agent)` 直接 `writeStartupSettings(workspace, ...)` 与 `refresh(workspace)`。
   - 相比之下，`cultivation.ts:187-188` 对次工作区显式读取 `readBundleManifestState(cwd, ...)` 并拒绝 `corrupt`/`unsupported`。

## 失败类与同类排查

- **失败类**：#6 会话与运行时工作区契约（多工作区场景下启动期单盘安全门禁遗漏 per-workspace 复核）。
- **同类排查**：同步核对了其余宿主命令：`/prd check`、`/req check`、`/delivery check` 均为只读校验（不写盘，但若次工作区 `bundle.json` 损坏也不做一致性告警）；`/company-diagnostics`（`client-diagnostics.ts:150`）同样只读启动期 `options.workspace`。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/commands/deliverables-command.ts`、`packages/company-pack/src/host/commands/settings-command.ts`（抽取/复用 `readBundleManifestState` 目标工作区可写判定，如与启动工作区不同或统一按 `targetWorkspace` 复查 `corrupt`/`unsupported` 并返回中英文拒写错误）。
- **不改面**：`vendor/dsh/` 零字节；不影响只读 `/company-settings show` 查看或合法 `ws-a`/`ws-b` 正常写入。
- **材料性判断**：高危数据安全/多工作区停写闸门绕过（P1），修复需在 `tests/host/commands/{deliverables,settings}-command.spec.ts` 中加入损坏/`v99` 次工作区拒写负例（先红后绿）。

## 已修判定

- 启动盘 `ws-a` 健康、次工作区 `ws-b` 的 `.dsh-company/bundle.json` 为 `corrupt` 或 `v: 99`（`unsupported`）时，在 `ws-b` 会话下执行 `/deliverables audit ...` 与 `/company-settings set|reset ...` 均被确定性拒绝并返回可操作原因，磁盘上不新增/不改写 `deliverables-index.json`、presented ledger 或 `startup.json`。
- `ws-b` 为合法 v3 `bundle.json` 时，`/deliverables audit` 与 `/company-settings set|reset` 仍正常写入；新增单测修前红、修后绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/bundle-manifest.ts`、`packages/company-pack/src/host/commands/deliverables-command.ts`、`packages/company-pack/src/host/commands/settings-command.ts`、`packages/company-pack/src/host/startup/startup-prompt.ts`、`packages/company-pack/src/index.ts`
- 红：`pnpm test tests/host/cultivation/cultivation-command.spec.ts tests/host/commands/deliverables-command.spec.ts tests/host/commands/settings-command.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/host/index/host-loader-composition.spec.ts tests/host/startup/startup-prompt.spec.ts`（撤销 `targetWorkspaceWriteBlockReason` 与实时停写拦截时，次工作区 `bundle.json` 损坏或为 `v99` 仍允许 `/deliverables audit` 与 `/company-settings set/reset` 写入落盘触发断言红）
- 绿：`pnpm test tests/host/cultivation/cultivation-command.spec.ts tests/host/commands/deliverables-command.spec.ts tests/host/commands/settings-command.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/host/index/host-loader-composition.spec.ts tests/host/startup/startup-prompt.spec.ts`（同一命令；次盘 `corrupt`/`v99` 与主盘实时停写均拒写且零落盘，只读 `show` 与健康次盘正常）
- 提交：commit 376da931
