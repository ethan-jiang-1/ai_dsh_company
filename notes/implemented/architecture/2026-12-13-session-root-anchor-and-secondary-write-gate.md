# Agent Note: 宿主写入口统一锚定不可变会话盘根并接入次工作区 manifest 写闸

Status: implemented

> Owns: `packages/company-pack/src/host/run-bundle/bundle-manifest.ts#targetWorkspaceWriteBlockReason`
> Pin: `tests/host/commands/deliverables-command.spec.ts`
> Supersedes: 无

> （2026-12-13）

## 问题

此前宿主多工作区写入保护与会话根锚定存在三处同一类漂移（`BUG-676` / `BUG-677` / `BUG-680`）：

1. **可变 `workingDirectory` 覆盖不可变会话盘根**：`/cultivation`、`cultivation_propose` 与 `quality_loop_verdict_hash` 先读取 `workingDirectory` 再比对/解析工作区根；角色一旦合法 `cd` 进工作区子目录（如 `packages/api`），培养写入被误判为「子目录会话」而全部失败，且报错直接回显主机绝对路径；`quality_loop_verdict_hash` 也同步找不到 `.dsh-company/deliverables/.../quality-loop/verdict-*.md`；
2. **次工作区损坏或高版本 `bundle.json` 未接入写入口**：`runtime-guard` 只在启动期检查默认 `ws-a`，因此次工作区 `bundle.json` 为 `corrupt` 或更高版本 `unsupported`（`v99`）时，`/deliverables audit`、`/company-settings set/reset`、`quality_loop_verdict_hash(action='fix')`、`deliverables/presented` 与 `startup-prompt watch.sync` 仍继续落盘写入；
3. **`quality_loop_verdict_hash` 缺路径作用域约束**：`action === 'fix'` 未校验目标位于 `.dsh-company/deliverables/<slug>/quality-loop/*.md`，允许改写工作区内任意普通文档中的示例注释行。

## 决定

1. **单一目标盘写闸门（`bundle-manifest.ts#targetWorkspaceWriteBlockReason`）**：集中校验目标工作区的 `bundle.json` 状态——`ok`、`missing`（兼容未初始化测试盘）与 `legacy` 返回 `null`；`corrupt` 与 `unsupported` 返回不含主机绝对路径的双语停写原因对象（`zh`/`en`）。统一接入 `/cultivation`、`cultivation_propose`、`/deliverables audit`、`/company-settings set/reset`（含实时 `companyWriteBlockReason()` 校验，`show` 保持只读）、`quality_loop_verdict_hash(action='fix')`、宿主 `session/event('deliverables/presented')` 与 `startup-prompt watch.sync`，并由 `index.ts` `syncSecondaryCompanyWorkspace` 一并复用。
2. **不可变会话根锚定**：`cultivation.ts` 与 `verdict-hash-tool.ts` 显式区分不可变 `session.header.cwd` 定位的所属公司盘根（`anchorRoot`）与可变 `workingDirectory`——会话从合法主/次盘根启动并在工作区内 `cd` 时写入均锚回所属公司盘根，错误文案隐藏主机绝对路径；保留「初始会话即开在子目录」（`BUG-481`）与「切出盘外」拒绝契约，同时兼容空白会话切预设按合法工作目录落根（`BUG-480`）。
3. **Verdict `fix` 作用域锁**：`quality_loop_verdict_hash` `action === 'fix'` 仅允许写入 `.dsh-company/deliverables/<slug>/quality-loop/<name>.md`，普通文档与 `final.md`/`drafts/` 一律拒绝（`check`/`hash` 保持只读语义）。

## 备选方案

- **只在 `/deliverables` 与 `/company-settings` 各自调用 `readBundleManifestState`**：会复制状态映射与双语文案且遗漏 `verdict-hash`、`deliverables/presented` 和 `startup-prompt` 同族入口，容易再漂移，否。
- **在 `cultivation.ts` 中直接对 `liveCwd` 向上找 `.dsh-company` 放行**：会让「从子目录直接开启的会话」（`BUG-481`）静默穿透；必须对比不可变 `header.cwd` 与 `liveCwd` 是否同属一根。

## 后果

- **买到**：所有跨工作区命令与宿主后台写入口共享单一 manifest 停写口径；角色在 `cd` 进内部子目录后可连续完成培养提案、规则立定与质量环 verdict 哈希回填。
- **付出**：`bundle.json` 为 `corrupt` 或 `v99` 的次工作区中，`/deliverables`、`/company-settings set|reset`、`/cultivation` 与 `verdict fix` 在修复 manifest 前一律禁写（只读 `show` 与 `verdict check` 仍可用）。

## 验证

- 钉住它的检查：`tests/host/commands/deliverables-command.spec.ts` · `tests/host/commands/settings-command.spec.ts` · `tests/host/cultivation/cultivation-command.spec.ts` · `tests/host/delegation/compliance-guards.spec.ts` · `tests/host/index/host-loader-composition.spec.ts` · `tests/host/startup/startup-prompt.spec.ts`。
- 红形态：去掉 `targetWorkspaceWriteBlockReason` 或将锚点切回可变 `workingDirectory.get()`，上述 6 个 spec 中 `corrupt`/`v99` 次盘写入与 `cd` 后培养/verdict 用例即红；全仓 `pnpm verify` 含 `company-root-carriers` 守卫同步把关。
