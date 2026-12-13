---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-676：会话用 `working_directory` `cd` 进工作区子目录后，全部 `/cultivation` 与 `cultivation_propose` 失效

> 严重级别：P1（重要）｜发现：2026-12-13｜状态：已修｜审查：agent（独立盲审）— 376da931 核验零 blocker 通过
>
> **留痕**：Note [2026-12-13-session-root-anchor-and-secondary-write-gate.md](../../../notes/implemented/architecture/2026-12-13-session-root-anchor-and-secondary-write-gate.md)

## 症状

当公司角色（CEO 或 VP 等）从公司盘根开启会话（`session.header.cwd === companyHome`），并在工作过程中合法调用 DSH 原生 `working_directory({ cd: 'packages/api' })` 切换到工作区内部子目录后（该行为被 `workspace-fence.ts` 允许）：
1. 角色再调用 `cultivation_propose` 工具提交自我纠偏或跨角色建议时，**必失败**（`recorded: false`）；
2. 人工在当前会话使用界面一言立规矩、培养专页动作或 `/cultivation enact|correct|suggest|adopt|reject|verify|revoke` 时，**全部必失败**，误报「公司数据只写 bundle 的公司盘根……不要在子目录/盘外会话里培养」，同时将宿主机真实绝对路径暴露给对话/UI；用户必须重新开一条根会话才能恢复培养操作。

## 运行面

host 培养域作用域解析（`packages/company-pack/src/host/cultivation/cultivation.ts`）。

## 复现

使用真实 Cordis `Context` + `registerCultivation`，令 `session.header.cwd` 锚定在已初始化公司盘根 `ws-a` 且 `workingDirectory` 服务返回子目录 `ws-a/packages/api`：

`pnpm exec tsx runtime/tmp/exp-2026-12-13/wave6-host-bugs.ts`

实测输出：

```text
Before cd -> enact: {"kind":"success","text":"Enacted rule 20261213-211817-dfbw for CFO (method-20261213-211817-dfbw, undo: /cultivation revoke --role=cfo method-20261213-211817-dfbw)."}
Before cd -> propose: {"id":"20261213-211817-iu9e","recorded":true,"note":"已记录培养提案 20261213-211817-iu9e（纠正），待目标角色本人用 /cultivation adopt 采纳或 reject 拒绝。"}
After cd(packages/api) -> enact: {"kind":"error","text":"Company data writes are limited to the bundle company root (.../ws-a); this session cwd is .../ws-a/packages/api. Open a new session at the company root in the sidebar instead of cultivating in a subdirectory or outside the root."}
After cd(packages/api) -> propose: {"id":"","recorded":false,"note":"公司数据只写 bundle 的公司盘根（.../ws-a）；当前会话 cwd 是 .../ws-a/packages/api。请在侧栏以公司盘根开新会话，不要在子目录/盘外会话里培养。"}
```

## 根因与证据

1. **`resolveAgentCwd` 优先采用可变壳工作目录**：`packages/company-pack/src/host/cultivation/cultivation.ts:104-131` 先读取 `workingDirectory.ensure` / `get`，再回退 `agent.session.header.cwd`。因此会话一旦调用过 `working_directory` 进入工作区内任一子目录，`face.cwd` 即变为 `<companyHome>/packages/api`。
2. **`companyScopeOf` 将 `face.cwd` 与 `companyHome` 做字面相等校验**：`cultivation.ts:197-211`（及 `isInitializedSecondaryCompanyRoot` line 178-189）仅当 `canonicalPath(face.cwd) === canonicalPath(companyHome)`（或 `face.cwd` 位于 `companyHome` 外部且自身是已初始化公司盘）时放行；对 `companyHome` 内部子目录（`!rel.startsWith('..')`）直接返回错误并阻断写入。
3. **与同仓其他守卫判据不一致**：`compliance-guards.ts:276-278` 与 `workspace-fence-rules.ts:43,95` 已吸取 BUG-476/527 教训，用 `session.header.cwd` / `findCompanyWorkspaceRoot(..., true)` 锚定所属公司盘根，不因 `cd` 进子目录丢失公司身份；而培养域在 `working_directory` 移动后仍拿可变 cwd 当公司根身份比对，导致整套培养功能半途瘫痪（`tests/host/cultivation/cultivation-command.spec.ts:68-76` 仅测了 `header.cwd` 本身设在子目录，未测 `header.cwd === companyHome` 且 `workingDirectory` `cd` 进子目录的真实交互）。

## 失败类与同类排查

- **失败类**：#6 会话与运行时工作区锚点契约漂移（同类根因历史参考 BUG-476 / BUG-527）。
- **同类排查**：同步核对 `compliance-guards.ts:276` 与 `workspace-fence.ts` 已锚定 `session.header.cwd` / `findCompanyWorkspaceRoot`；`startup-workspace.ts` 经 `startupWorkspace` 取 `header.cwd`。后续修补时需并核 `cultivation-context-read.ts` 的路径基准是否仍依赖不变工作区根。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/cultivation/cultivation.ts`（及 `tests/host/cultivation/cultivation-command.spec.ts`）。区分「会话身份根（`session.header.cwd` 与沿父链查到的所属已初始化公司盘根）」与「可变 `workingDirectory`」：当不可变 `session.header.cwd` 本身就是公司盘根（或属于已初始化公司盘，且 `workingDirectory` 仍在同一公司工作区内部子目录中）时，`companyScopeOf` 应解析回所属公司盘根（同时保持「会话直接开在子目录且无公司根身份」原拦截契约不退化）。报错文案同步避免打印主机绝对路径。
- **不改面**：`vendor/dsh/` 零字节；保持「真正在子目录启动且未在公司盘根初始化的会话」被拒绝的 BUG-481 守卫。
- **材料性判断**：属于 P1 运行期功能断裂（任意角色在完成代码/文档 `cd` 后培养提案与 UI 立规矩全军覆没），需在 `tests/host/cultivation/cultivation-command.spec.ts` 补齐「`header.cwd === companyRoot` + `workingDirectory cd` 进子目录」红→绿用例。

## 已修判定

- 会话启动于公司盘根（`header.cwd === workspace`），在 `working_directory` 切换到工作区内任意子目录（如 `packages/api`）后，`/cultivation enact|correct|suggest|adopt` 与 `cultivation_propose` 均正常写入 `<workspace>/.dsh-company/cultivation/records` 并生效。
- 从非公司盘根（未初始化的子目录 `header.cwd === <workspace>/sub` 且无 `findCompanyWorkspaceRoot` 根身份、或仅在 `workingDirectory` 未关联合法公司盘）发起时，仍按原规则被拒绝；`tests/host/cultivation/cultivation-command.spec.ts` 新增回归用例修前红、修后绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：`pnpm test tests/host/cultivation/cultivation-command.spec.ts tests/host/commands/deliverables-command.spec.ts tests/host/commands/settings-command.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/host/index/host-loader-composition.spec.ts tests/host/startup/startup-prompt.spec.ts`（撤销 `headerCwd` 不可变根锚定改动时，会话于公司盘根启动并用 `working_directory` `cd` 进工作区子目录后调用 `/cultivation` 与 `cultivation_propose` 报错阻断触发断言红）
- 绿：`pnpm test tests/host/cultivation/cultivation-command.spec.ts tests/host/commands/deliverables-command.spec.ts tests/host/commands/settings-command.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/host/index/host-loader-composition.spec.ts tests/host/startup/startup-prompt.spec.ts`（同一命令；`headerCwd` 锚定后 `cd` 子目录与盘外均能解析或正确拦截且无宿主机路径泄漏）
- 提交：commit 376da931
