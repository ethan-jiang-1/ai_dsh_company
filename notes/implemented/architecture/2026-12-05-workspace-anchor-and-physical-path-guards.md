# Agent Note: 以会话创建根为不可变工作区锚点并逐段物理解析拦截 cd 与软链逃逸

Status: implemented

> Owns: `packages/company-pack/src/host/fs/workspace-fence-rules.ts`
> Pin: tests/host/fs/workspace-fence-rules.spec.ts
> Supersedes: 部分 notes/implemented/architecture/2026-12-01-workspace-read-fence.md

> （2026-12-05）

> 2026-12-14：盘根解析已收家到 [`2026-12-14-session-company-root-resolution.md`](./2026-12-14-session-company-root-resolution.md)；
> 本 Note 的逐段物理解析与不可变锚点原则不变，锚点来源改为该解析器的结果。

> 2026-12-18：节点/值班盘启动前的独立根门禁见 [公司盘独立性门禁](./2026-12-18-company-disk-independence-gate.md)（不改本 Note 的解析语义）。

> 2026-12-20：逐段软链检查、最外层 `bundle.json` 根锚点、Playwright MCP / `schedule_*` 围栏与目录占位加固见 [宿主边界与根锚点收口](../bug-fix/2026-12-20-host-security-boundary-and-root-anchor-hardening.md)。

> 2026-12-23：`deliverables/` 判据已收口为全段对齐扫描原语 `collectDeliverableSegments`（防祖先与末尾诱饵双向遮蔽），`safe-file` 写删与展示路径对齐 `canonicalRealPath` / 双别名逐段软链检查，`listPlainTextFilesInside` 与 `governance-export` 子路径统一拒绝 symlink/非普通文件。

## 问题

此前工作区边界同时存在四处同源漏洞：
1. `working_directory`（`cd`）自身不受 `workspace-fence` 约束，且围栏与 `spawn_teammate` `org.md` 检查均以易变的 `workingDirectory` 作为工作区锚点；会话先 `cd /tmp/outside` 再读写任意系统文件或以外部伪造 `org.md` 绕过花名册拦截；
2. 围栏 `physicalOf` 与 `prd-gate`、`compliance-guards` 仅做词法 `resolve` 或仅在路径末尾存在时 `realpath`，无法拦截「不存在子路径穿过已存在目录 symlink」或工作区内文件软链指向 `final.md` / 外部 secret 的逃逸；
3. `presented-ledger.auditRelPath` 直接拿未经规范化的字面路径与 `canonicalPath(companyHome)` 做前缀比较，在 macOS `/tmp → /private/tmp` 或 `/var → /private/var` 别名工作区下误报越界。

## 决定

统一把安全物理路径与不可变锚点收口到 [`paths.ts`](../../../packages/company-pack/src/host/run-bundle/paths.ts) 与 [`workspace-fence-rules.ts`](../../../packages/company-pack/src/host/fs/workspace-fence-rules.ts)：

- **不可变会话工作区锚点**：`workspace-fence` 与 `spawn_teammate` 花名册校验均锚定会话创建期 `session.header.cwd` 向上定位的合法公司根 `anchorRoot`（仅当创建期完全无公司根时才回落 `liveCwd`）；`working_directory` 工具纳入围栏 `FENCED_TOOLS`，禁止 `cd` 离开 `anchorRoot`（合法工作区内子目录 `cd` 仍允许，且继续作为相对路径解析基准）。
- **逐段物理解析**：`resolvePhysicalPath(path, base)` 逐段对已有前缀执行 `realpathSync` 后再拼接下一段与 `..`，确保任何穿入 symlink（含目录 symlink 下不存在的新建文件路径）都在规则判据与 `prd-gate` / `compliance-guards` 前展开到真实物理落点；`auditRelPath` 先校验根前缀物理等价后仍维持 `.dsh-company/` 内层零 symlink 的防线。

## 备选方案

- **完全禁止公司角色使用 `working_directory` 工具**：会破坏产品既定工作区内切子目录查看或构建的正常流程（已有 specs 验证子目录 `cd`）；将 `cd` 接入 `FENCED_TOOLS` 围住 `anchorRoot` 兼容两种需求。
- **只在最终调用 `stat`/`write` 前做 `realpath` 校验**：对尚未创建的新文件（如 `out/new-prd.md`、`notes.md` 替身指向不存在目标）无法解出目录软链，仍须逐段遍历物理父目录。

## 后果

- **付出**：合法用户通过工作区内 symlink 引用外部目录时会被工作区边界视作越界并按既有规则拒绝（外置参考目录须走 `startup.json` `wiki` 白名单）；`working_directory` 不能再切出启动工作区。
- **买到**：彻底封堵 `cd` 脱钩与 symlink 跨盘/伪造编制绕过，同时兼容 macOS 系统软链根别名。

## 验证

- `pnpm vitest run tests/host/fs/workspace-fence.spec.ts tests/host/fs/workspace-fence-rules.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/host/commands/prd-gate.spec.ts tests/host/ledger/catalog.spec.ts`：覆盖 `cd` 逃逸、工作区 symlink 穿出及 `/tmp` 别名，移除 `anchorRoot` 或退回词法路径校验即红。
