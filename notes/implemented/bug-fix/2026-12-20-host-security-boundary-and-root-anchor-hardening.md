# Agent Note: 统一物理驻留、最外层根锚点、写闸与工具围栏，堵死宿主边界旁路

Status: implemented

> Owns: `packages/company-pack/src/host/fs/safe-file.ts#plainFileProblem`
> Pin: `tests/host/fs/workspace-fence.spec.ts`
> Supersedes: 无

> （2026-12-20）
> 关联：[workspace-read-fence](../architecture/2026-12-01-workspace-read-fence.md) · [workspace-anchor-and-physical-path-guards](../architecture/2026-12-05-workspace-anchor-and-physical-path-guards.md) · [session-company-root-resolution](../architecture/2026-12-14-session-company-root-resolution.md) · [deliverables-authority-and-present-gate](../architecture/2026-12-14-deliverables-authority-and-present-gate.md) · [BUG-797..803, 809, 825..827](../../../_backlog/bugs/README.md)

## 问题

第一轮全仓安全边界审计暴露出一组共享原语与拦截面失配：

- **物理驻留与根锚点多头实现**：`plainFileProblem`/`plainDirectoryProblem` 只检查叶子软链而不检查 `root` 自身（如 `.dsh-company` 根软链）及中间路径段；`cultivation-storage` 漏检 `records-archive` 软链且 `revoke-journal` 未校验单行 ISO；`exportGovernance` 沿 `.dsh-company/exports` 软链拷入外部文件；`resolveCompanySessionRoot` 在外层仅有 `bundle.json` 时倒置选中内层 `kb` 子目录；`cultivation`、`verdict-hash-tool`、`deliverables request-signoff` 与 `workspace-fence` 各自绕开最外层根锚点、停写闸或 `sandboxPolicy` 只读模式。
- **启动停写闸未覆盖网络与值班子系统**：`runtime.dataBlocked` 生效时启动链仍携带 `COMPANY_HUB_TOKEN` 外呼 `syncHubSeatSnapshot`，且仍启动 `registerDutyConsultHost`（发出 `POST /messages/recover` 并经无写闸校验的 `writeTextInside`/`removeTextInside` 改盘）。
- **工具拦截面漏新权威文件、新执行面与真实作用域**：Playwright MCP 带 `filename`/`paths`/`output` 的工具与宿主机级 `schedule_*` 工具未被围栏约束；`HOST_OWNED_WRITE_FILES` 漏掉多节点协作权威 JSON 与 `.pending-revoke.json`；两步 `mkdir -p`（`<protected>/x`、`drafts/mrd.md/x`、`final.md/x`、裸 `.dsh-company/overrides`）绕过写保护与 MRD 存在性检查；`prd-gate` 漏拦 `deliverables-archive` 且 `presented-ledger` 剥日期前缀互相污染；`compliance-guards` 漏检非 CEO 调用的具名派生工具；`tool-diet` 对 preset generation scope 查 `getAll(parentKey)` 导致 `AgentToolRegistry` 中的 `team_task_*` 漏藏。

## 决定

1. **逐段物理驻留与原子受闸写入（单一读/写原语）**：`plainFileProblem`/`plainDirectoryProblem` 统一校验 `root` 自身及 `root` 到目标的每一段已存在中间目录均非软链（macOS `/var` 与 `/private/var` 双向别名不一致时均按物理祖先展开相对段）；5 处多节点 `.dsh-company/*` 读取方（`company-seats`/`hub-seat-sync`/`collaboration-inbox-store`/`hub-notice-outbox`/`hub-pulse-sync`）以 `workspace` 为根传入，其余调用方亦由 `hasSymlinkBetween` 对 `root` 自身执行 `lstatSync`。`writeTextInside`/`removeTextInside` 接入全局 `companyWriteBlockReason()` 与逐目标 `bundle.json` 校验（抽取无环叶子 `bundle-manifest-check.ts`，由 `bundle-manifest.ts` 与 `safe-file.ts` 共用）并改用同目录临时文件 + `renameSync` 原子写。`records-archive` 与 `.dsh-company/exports` 复用 `plainDirectoryProblem` 拒跟软链；`applyRecordUpdates` 拒绝含 `\r`/`\n`/`\0` 的键值；`revoke-journal` 强制校验单行合法 ISO-8601 `revokedAt` 与安全记录 `id`。
2. **启动停写闸覆盖全部外呼与值班入口**：`src/index.ts` 在 `runtime.dataBlocked` 为真时跳过 `syncHubSeatSnapshot` 与 `registerDutyConsultHost`；`duty-host.ts` 入口防御性校验 `companyWriteBlockReason()` 与目标盘 `targetWorkspaceWriteBlockReason(ownerWorkspace)`。
3. **单一最外层根锚点与不可变写闸**：`resolveCompanySessionRoot` 向上取最外层 `bundle.json` 根并在与最外层已初始化祖先并存时以 `isInside` 选更外层者。`verdict-hash-tool` 与 `cultivation`（在保留空白会话从 `/tmp/stale` 切 preset 至启动盘根目录的既有用例边界下）统一收拢走 `resolveCompanySessionRoot` 与 `targetWorkspaceWriteBlockReason`，`verdict-hash-tool` 另查 `sandboxPolicy.resolve().mode === 'read-only'`；`deliverables-command` 将写闸检查前置到 `request-signoff` 之前并拒绝空根外发。`workspace-fence` 在缺 `header.cwd` 但存在可变 `cwd` 且无合法公司根时保持 fail-closed，并对 `wikiRootFor` 的 `realpath` 与缓存项同时复核多段、非 `.dsh-company` 与非工作区祖先。
4. **围栏与合规面收口到工具参数语义**：
   - `workspace-fence-rules` 通过 `isMutatingToolCall` 与 `fencedPathsOf` 覆盖 `mcp__playwright-mcp__*` 的 `filename`/`paths`/`output`/`path`/`file_path`/`filePath`（按原始非空 `length > 0` 计），并将省略 `filename` 仍写 `outputDir` 的工具（`browser_take_screenshot`/`browser_pdf_save`/`browser_storage_state`/`browser_start_tracing`/`browser_start_video`/`browser_stop_video`，与 `playwright-core@1.63.0` 对齐）列入写工具与未锚定拒斥；带落盘参数的调用同步过写围栏、`hostOwnedWorkspaceWrite` 与 `compliance-guards`。
   - `HOST_OWNED_WRITE_FILES` 从 `RUN_BUNDLE_PATHS` 派生并补入 `collaboration-notice-outbox.json` 与 `.pending-revoke.json`；`hostOwnedWorkspaceWrite` 匹配任意深度受保护文件、其子路径占位与裸受保护目录名；并由共享 `isDeliverableFileSquat` 在围栏与合规双层拒绝 `final.md/x` 与 `drafts/<file>.md/x`，同时不误伤 `drafts/sources/` 等合法子目录。
   - `compliance-guards` 把 `final.md` 与 `drafts/<file>.md` 扩展至祖先段占位，MRD 默认存在性检查升级为 `lstatSync` 普通非软链文件；具名高管派生工具不再限定 `ceo` 角色，`quality_loop_produce`/`quality_loop_verify` 纳入跨角色冒名校验。
   - `workspace-fence` 挂载异步 `pre-execute` 钩子（`prepend`）与同步 `tools.guard` 双层隔离 `schedule_*`：公司会话只允许 `target === 'this_session'`，禁止查看/编辑非本会话任务，若宿主机含他会话任务（或分页截断/`all`/`list` 缺失）则拒 `schedule_list`；同时对 `mcp__playwright-mcp__*` 写调用校验 `sandboxPolicy` `read-only` 模式，并由围栏与合规双层拒绝 `final.md/x`、`drafts/<file>.md/x` 目录占位。
   - `prd-gate` 拒绝直接 `present` `deliverables-archive/`（同时将 `deliverables-archive` 纳入 `mentionsDeliverables` 防止缺 `cwd`/`..` 退回 `non-deliverable`）；`presentedFromEvent` 不再收入 archive 路径；`dirSlugs` 改存完整目录名以延续同目录归档而不让不同日期诱饵串染（保留无 `dirSlugs` 旧账本的兼容回退）。
   - `tool-diet` 对 support preset 直接向 `tools.restrict({ deny })` 传递完整 `SUPPORT_DENY`（上游 `restrict({ deny })` 容忍未挂载名），不再用 `getAll(generation.key)` 误剔 `AgentToolRegistry` 提供的 `team_task_*`。

## 备选方案

- **逐工具名打补丁（只补 `browser_network_request`、只补 5 个文件字面量）**：被否——未来新增 MCP 工具或 `RUN_BUNDLE_PATHS` 权威文件会再次漏防；改由前缀/写参语义与单一路径常量派生收口。
- **在 `workspace-fence.ts` 同步 `tools.guard()` 里做 `schedule_*` 归属检查**：被否——`ctx.schedule.view`/`all` 为异步 API，无法在同步守卫内查询；改以异步 `pre-execute` 钩子（`prepend`）查归属，同步守卫只拦明显非 `this_session` 目标。
- **完全删除 `presented-ledger` 的 `dirSlugs` 回退**：被否——会破坏存量单测中无 `dirSlugs` 的旧账本归档延续语义；保留无 `dirSlugs` 时的旧回退，新写入改存完整目录名且拒收 archive 回写。

## 后果

- 买到：`.dsh-company`/`records-archive`/`exports` 软链逃逸、换行注入 `SKILL.md`、启动外泄凭据与双写脑裂、Playwright MCP 落盘与 `schedule_*` 跨会话注入、权威文件与 `mrd.md` 目录占位、归档绕过 `prd-gate`、非 CEO 具名派生越编与 support 漏藏 `team_task_*` 均在宿主机侧闭合；`vendor/dsh/` 保持零字节改动。
- 付出：`schedule_list` 在宿主机同时存在非本会话任务时对公司会话 fail-closed 拒绝（引导使用单任务 `schedule_view`）；`writeTextInside` 每次写增加一次临时文件创建、`bundle.json` 校验与 `renameSync`；新增护栏拒斥文案（含 `verdict-hash-tool` 与 `deliverables-command` 个别分支）因 `src/host` R2 CJK 棘轮暂用英语返回。
- 未覆盖：`verdict-hash-tool.ts` 通过 `sandboxPolicy.resolve().mode === 'read-only'` 拦截而非把原子写迁移至 `ctx.fs`；`presented-ledger` 保留无 `dirSlugs` 旧账本回退；`BUG-803`/`BUG-809` 当前由 `apply()` mock `fetch` 与 `company-seats`/`duty-host`/`safe-file` 单测锁定，尚未在真实双进程 Docker/双 home 场景实跑复测；`BUG-797`/`BUG-798` 未挂载真实 Playwright Chromium 与真实 `@deepseek-ai/dsh-tool-schedule` 进程级端到端验证。

## 验证

- `tests/host/fs/workspace-fence-rules.spec.ts`：覆盖 Playwright MCP 文件参数与默认写 `outputDir` 工具、`RUN_BUNDLE_PATHS` 全量权威文件、目录占位及合法 `drafts/sources/` 放行（还原对应分支即红）。
- `tests/host/fs/workspace-fence.spec.ts`：覆盖 `schedule_*` 跨会话隔离、Playwright MCP `read-only` 与软链越界上传、缺 `header.cwd` 但有可变 `cwd` 的 fail-closed、`wiki` 软链指工作区祖先拒绝。
- `tests/host/cultivation/revoke-journal.spec.ts` 与 `tests/host/cultivation/cultivation-command.spec.ts`：独立覆盖合法 `revokedAt` 下 `records-archive` 软链（`recoverPendingRevoke`/`readRecord`/`loadRecords`）、`revokedAt` 换行/控制字符注入与 `v:99` 子目录 `cultivation` 拒写。
- `tests/host/commands/prd-gate.spec.ts` 与 `tests/host/ledger/catalog.spec.ts`：覆盖 `deliverables-archive` 拒 `present`、不反向点亮 live 与同后缀不同日期目录不串染。
- `tests/host/workspace/company-seats.spec.ts`、`tests/host/index/apply-lifecycle.spec.ts`、`tests/host/workspace/session-company-root.spec.ts`、`tests/host/ledger/governance-export.spec.ts`、`tests/host/commands/deliverables-command.spec.ts`、`tests/host/company-node/duty-host.spec.ts`：覆盖 `.dsh-company` 根软链、`dataBlocked` 下 `apply()` 零外呼与跳过 duty 启动、逐目标 `v:99` `writeTextInside`/`removeTextInside` 拒写、外层 `bundle.json` 优先、`.dsh-company/exports` 软链与 `request-signoff` 写闸前置。
- `tests/host/delegation/compliance-guards.spec.ts`：钉住 `drafts/mrd.md/x`、`final.md/x` 目录占位与 `drafts/sources/` 放行、`vp-eng` 具名派生编制与冒名、真实 `AgentToolRegistry` 下全部 5 个 support preset 隐藏 `team_task_*`（`ceo` 保留），以及 `verdict-hash-tool` 危险根/`v:99` 子目录/`sandboxPolicy` 只读模式拦截。
- 收口检查：`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test:checks` 与 `pnpm notes:audit --strict`。
