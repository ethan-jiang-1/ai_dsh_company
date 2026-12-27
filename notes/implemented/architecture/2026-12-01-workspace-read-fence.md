# Agent Note: 公司角色的读面要有边界——工作区读围栏

Status: implemented

> Owns: `packages/company-pack/src/host/fs/workspace-fence.ts`
> Pin: tests/host/fs/workspace-fence.spec.ts
> Supersedes: 无

> （2026-12-01）

> 关联：`BUG-429` · **部分被 [2026-12-05 工作区不可变锚点与逐段物理路径](./2026-12-05-workspace-anchor-and-physical-path-guards.md) 修正** · 判据 [workspace-fence-rules.ts](../../../packages/company-pack/src/host/fs/workspace-fence-rules.ts) · 同族前篇 [无 shell 产品面](../process/2026-12-01-no-shell-product-surface.md) · 前置安全读原语 [安全文件读取](../../archived/bug-fix/2026-11-13-followup-bug-sweep.md) · 上游事实 = `vendor/dsh/packages/fs/fs-sandbox/src/index.ts`（Reads pass through untouched）

> 2026-12-27：外置 wiki 根降为 file-only（禁止目录搜索）；本 Note 的 wiki 读面决定部分被
> [外置 wiki 根 file-only](./2026-12-27-wiki-root-file-only-boundary.md) 取代。

> 读根白名单的 duty 例外与 path 缺省收口见 [2026-12-18 duty 边界](./2026-12-18-duty-session-boundary.md)；本 Note 的读面决定**部分被其取代**。

## 问题

内容面四处写着「角色不得离开 workspace」（`prd-playbook:39`、`assembling-the-team:97` 等），机制面一条都没有：DSH 的 fs 沙箱**只围写**，`read`/`glob`/`grep` 的路径参数接受任意绝对路径。

实测的代价不是理论风险：
- 隔离公司盘里一句「看看还有没有别的公司盘」，CEO 从仓库根 glob 出**整机 151 块**公司盘，读出多块台账的行数与首行（含 84 行动议、304 行造数），并在回答里自己提醒「别把它的历史当成本公司的经营账」——**边界靠模型自觉**，模型知道不该混，但手上没闸。
- 正常动议里它也会为找模板读 pack 的 `content/` 目录（这是设计允许的，system prompt 明示了只读内容区）——所以围栏不能一刀切。

## 决定

给公司会话的 fs 工具装一道**读围栏**（同步单调 `tools.guard()` 钩子）：

- **拦谁**：6 个角色 + 5 个 support 能力档；`standard`/`ptc`/`cordis` 等非公司会话**不拦**（不替别的组合立规矩）。
- **两处「自审才想起来」的误伤**（写在这里防下次）：`read_image` 读的是 `<DSH_HOME>/attachments/`、外置 wiki 在 workspace 外——两个都得放行，否则围栏把产品的既有能力一起拦死。
- **拦什么**：`read`/`read_image`/`glob`/`grep`（只读面）、`write`/`edit`/`working_directory`/`apply_patch`（写与目录切换面）。
- **怎么判（读写严格分流，2026-12-13 收口）**：
  - **只读工具**：canonicalize 后必须落在 `anchor` 或只读白名单根内。白名单四条：**pack 只读目录**（精确拆为 `content/` 只读内容区与 `presets/` 角色技能，绝不放行整棵包根以防读出 `src/`/`lib/`/`package.json`）、`<DSH_HOME>/company/methods/`（公司级方法层）、`<DSH_HOME>/attachments/`（用户亲手递进来的附件——`read_image` 的通路）、**该工作区 `startup.json` 声明的外置 wiki**（产品允许 wiki 落在 workspace 外、只读可查）。**`<DSH_HOME>/sessions/` 明确不在白名单**。duty 会话（host 定义的 `duty-` 前缀）只保留锚点与 pack `content/`/`presets/`，不读 methods/attachments/wiki；见 [duty 边界](./2026-12-18-duty-session-boundary.md)。
  - **写与目录切换工具**（`write`/`edit`/`working_directory`/`apply_patch`，其中 `apply_patch` 提取全部 `Add/Update/Delete/Move to` 目标路径）：**严格锁在不可变 `anchorRoot` 内**，一律拒绝写入只读白名单根（`methods/` 治理写面、`content/`、`presets/`、`attachments/`、外置 wiki）或盘外目录。
- **cwd 口径**：围栏工作区边界锚定 `session.header.cwd` 定位的不可变公司根 `anchorRoot`，仅将同步 `workingDirectory.get(session)` 用作界内相对路径解析基准（禁止 `cd` 逃逸；见 [2026-12-05 工作区不可变锚点与逐段物理路径](./2026-12-05-workspace-anchor-and-physical-path-guards.md)）。`get` 缺席或抛错时回退 `header.cwd`。
- **fail-closed**：围栏自身抛错（preset 查找、路径解析、wiki 解析）⇒ 记宿主日志并返回脱敏拒斥串，不再放行；非公司会话与其它没有路径参数的工具仍不拦；`glob`/`grep` 的 `path` 省略时按 live cwd 判，cwd 不可用即拒绝；以 `~` 开头的路径在解析前拒绝（路径规则见 [2026-12-05 锚点与逐段物理解析](./2026-12-05-workspace-anchor-and-physical-path-guards.md)）；有 cwd 但不在任何可信公司盘根时由 `denyWhenUnanchored` 拒绝。
- **路径规范与多键扫描（单源）**：路径/guard token 的不可见与 bidi 字符剥离、NFKC 与组合标归一化收口在 `packages/company-pack/src/lib/shared/path-sanitize.ts`（零 `node:*`）；`fencedPathsOf` 一次扫描工具的全部路径别名键（`path`/`file_path`/`filePath`），`hostOwnedWorkspaceWrite` 做大小写与嵌套深度归一化。
- **拒绝的形状**：`deny` + 一句可读理由（点名工作区根、指到 `.dsh-company/`、告诉模型「记缺口继续」），让模型当场自我纠正，而不是静默或报错栈。

canonicalize 采用 `paths.ts` 的 `resolvePhysicalPath` 逐段对存在前缀做 `realpath` 后拼接后段（防止工作区内 symlink 穿出及 macOS `/var → /private/var`、`/tmp → /private/tmp` 误判）。

## 备选方案

- **只改内容面（把承诺降级成「默认不要」）**：数据面依旧敞开，等于承认产品不提供边界；用户明确要「从根部解决」，否。
- **请上游给 per-session read roots**：正确但不可控（vendor 只读）；本仓已按 pack 侧解决，并把上游诉求记在卡里。
- **一刀切拦所有会话**：会伤到同 profile 的 `standard` 等非公司 preset，且违背「只替公司会话立规矩」的现状。
- **拦 write 就够**（写已有沙箱）：读才是这次的洞；只拦写等于没修（而仅拦工作区外读、不把 `write`/`edit`/`apply_patch` 从白名单切开，又会让只读根被写穿，故需读写分流）。
- **直接从 host 依赖 `@deepseek-ai/dsh-fs-patch` 解析**：否。该包不在 `company-pack` `peerDependencies` 中，且宿主围栏需要对不完整/缺 `*** End Patch` 的截断补丁仍做防御性路径提取；改为在 `workspace-fence-rules.ts` 保留纯字符串提取，并在 `tests/contract/apply-patch-fence.spec.ts` 用上游 `parsePatch` 做逐用例差分对照，兼顾零新依赖与完整语法一致性。

## 后果

- **付出**：跨盘引用素材现在必须显式搬运——把文件复制进本工作区，或另起一个以那个盘为 cwd 的会话（真端到端里 CEO 自己就把这两条正路说出来了）；`glob`/`grep` 带 `path` 指向盘外会直接 `deny`，需要模型改写打法。
- **买到**：内容面的承诺第一次有了机制兑现；模型不必再靠「自觉」抵制「往上找」的惯性。
- **未覆盖（明写）**：① 不是安全边界（OS 权限照旧）；② 非路径型跨会话检索（`session_search` 已于 2026-12-01 摘除，详见 [Note](./2026-12-01-session-search-unmounted.md)；仅指后续新增非路径检索能力需另设围栏）；③ 白名单根（owner 会话）仅含 `content/` 与 `presets/`、`methods/`、`attachments/` 与按工作区声明解析的外置 wiki；duty 只保留锚点与 pack `content/`/`presets/`（见 [duty 边界](./2026-12-18-duty-session-boundary.md)）；将来新增盘外只读区要同 diff 加进来。

## 验证

- 钉住它的检查：`tests/host/fs/workspace-fence-rules.spec.ts`（判据与读写分流/`apply_patch`）+ `tests/host/fs/workspace-fence.spec.ts`（接线，含生产默认只读包根 `content/`+`presets/` 与写拒绝）+ `tests/host/contract/host-world-matrix.spec.ts`（真 `ToolRuntime` 零覆盖全链路）+ `tests/contract/apply-patch-fence.spec.ts`（与上游 `parsePatch` 对照真值）。
- 红长什么样：① 把接线面的 deny 分支换成 `return next()`，`workspace-fence.spec.ts`「越界读 → deny」用例即红；② 将 `packReadRoots` 放宽回整棵 `packRoot`，零覆盖 `grep src/client/locales.ts` 与整目录 `grep packRoot` 用例即红；③ 去掉 `MUTATING_TOOLS` 读写分流或 `apply_patch` 路径提取，只读白名单根 `write`/`edit` 与跨盘/移出补丁用例即红。
