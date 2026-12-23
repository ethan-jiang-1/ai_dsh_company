# Agent Note: L1 结构减熵以统一原语、白名单烧空、死兼容剥离与互斥状态机收口

Status: implemented

> Owns: `packages/company-pack/src/lib/shared/session-header.ts#sessionHeaderCwd`
> Pin: `tests/repo/budget/debt-ceiling.spec.ts`
> Supersedes: 无

## 问题

即便收紧了流程盲审与静态检查，`packages/company-pack/src/` 内的存量复杂度熵仍在持续制造同类漏洞：
- 手写 YAML/frontmatter/Markdown 解析分散在多个业务模块，`client/contract/deliverables-index.ts` 复制了第二份 `DeliverablesCatalog` 契约，裸 `.dsh-company` 字面量散落多处，外部字符串键查找字典直接使用普通对象存在原型链键碰撞隐患。
- `hostDirectFsAllowlist`、`frozenHeaderReadAllowlist`、`clientRawSlotRegisterAllowlist` 长期豁免大量业务文件；将直连 `node:fs` 改为 `safe-file.ts` 包装函数后，若 `company-root-carriers` 与 `R5:host-direct-fs` 不同步覆盖包装器、重导出、动态加载及 `src/index.ts`，反而会造成新的门禁盲区与影子白名单。
- 过期的一次性旧目录迁移与仍在用的兼容适配混杂在主逻辑中，容易误导后续改动照抄旧双轨写法。
- `cultivation.ts` 与 `company-hq.tsx`（及培养创作/决策卡表单）堆叠大量散落 `useState` 布尔标志与混合职责，导致在途态互踩、草稿被重置与跨作用域脏读。

## 决定

在不新增第 59 道 gate、不放宽任何既有债务天花板、不改动 `vendor/dsh/` 的前提下，按 4 个正交切片推进 L1 结构减熵：

1. **Slice 1 · 统一解析原语、唯一契约、路径常量与原型安全字典**：
   - 将 frontmatter 顶层标量解析收口至 `packages/company-pack/src/lib/docs/markdown-shape-core.ts` 的 `parseFrontmatterScalars`（严格锚定第 0 列顶层键、跳过缩进嵌套键与 block scalar 指示符、返回 `ReadonlyMap`），同步统一 `company-identity.ts`、`prd-check.ts`、`requirements-check.ts`、`bootstrap.ts` 与 `charter-docs.ts`（未闭合 frontmatter 统一拒收），并将 `org.md` 花名册解析（`compliance-guards.ts` 的 `parseOrgRosterDirectReports`）收口至 `scanDocumentDetailed` 与 `splitTableRow`；`company-root-carriers` 将裸 frontmatter 正则禁令扩至 `packages/company-pack/src/`。
   - 删除 `packages/company-pack/src/client/contract/deliverables-index.ts` 内重复的 `DeliverablesCatalog` 类型与解析器，统一复用 `packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`。
   - 将代码中的裸 `.dsh-company` 字面量（含 `path-sanitize.ts` 正则与替换串）收敛至 `packages/company-pack/src/lib/shared/run-bundle-paths.ts`（`RUN_BUNDLE_DIR` / `RUN_BUNDLE_DIR_RE`）与 `host/run-bundle/paths.ts`。
   - 将目标外部字符串键查找字典迁为 `ReadonlyMap` 或 null-prototype 安全对象，从数据结构层杜绝 `__proto__` / `constructor` 碰撞。
2. **Slice 2 · 烧空既有永久白名单并封死包装器/入口绕过**：
   - 新增单一冻结会话头读口 `packages/company-pack/src/lib/shared/session-header.ts` 与唯一槽位注册入口 `packages/company-pack/src/client/contract/company-slot-register.ts`，将 `frozenHeaderReadAllowlist` 与 `clientRawSlotRegisterAllowlist` 压至 `0`。
   - 将 `hostDirectFsAllowlist` 压至内核 `safe-file.ts`、`rotating-log.ts`、`startup-watch.ts`；将 `src/index.ts` 只读调用迁至 `safe-file.ts` 只读辅助，并在 `checks/lib/company-static-audit.ts` 把 `R5:host-direct-fs` 扩至 `src/index.ts`、重导出（`export ... from` / `export *`）与动态 `import()`/`require()`。
   - 用 `checks/lib/static-audit-baselines.json` 中的 `hostRawFsMutatorAllowlist`（同步纳入 `debt-ceiling.spec.ts` 与 `--strict-surplus`）取代硬编码影子白名单，将 `writeHostLocalText` 纳入受控写原语集合；同时在 `checks/gates/company-root-carriers.ts` 补齐 `safe-file.ts` 写入包装器识别并在 `carrier-registry.ts` 登记 `hub-docs.ts`。
   - 保持 `governance-export.ts` 的 `hasSymlinkDescendant` fail-soft 语义（使用 `lstatEntry(child)`），避免 `methodsSource` 子目录遇 `EACCES`/`ELOOP` 时连带中断 `ledger.json` 导出；强化 `writeHostAtomic` 清理失败回报（回调异常与不可扩展主错误均不掩盖主错，并支持 `ops` 参数注入以去掉测试层未白名单 `node:fs` mock）。
3. **Slice 3 · 删除过期迁移并隔离仍在用的兼容适配**：
   - 删除已过期的一次性 `<profile>/company-cultivation/` 方法层迁移代码与旧迁移测试，同步更新 `docs/contracts/cultivation.md` 与相关实现 Note；保留非复活守卫。
   - 将仍承担只读历史格式兼容的逻辑从主模块剥离至独立边界适配器：`host/ledger/presented-ledger-legacy.ts`、`lib/docs/prd-legacy-json-adapter.ts` 与统一父会话血缘读取口 `lib/shared/session-lineage.ts` 的 `parentSessionIdOf`。
4. **Slice 4 · 热区局部拆深与互斥联合类型状态机**：
   - 从 `host/cultivation/cultivation.ts` 拆出纯命令解析（`cultivation-command-parse.ts`）与 Hub 协作/接口卡派发（`cultivation-hub-dispatch.ts`，零 CJK 字面量），并将 `CultivationHubCollaboration` 类型收敛至 `company-node/provider.ts` 以保持包导出 `.d.ts` 闭包稳定。
   - 从 `client/ux/company-hq.tsx` 拆出纯状态机 `hq-state.ts`（`CharterLoadState`、`RulesActionState`、`CollaborationBucketActionState` 与 `clearCompletedBucketAction`）与工坊子组件 `hq-workshop.tsx`，并把 `CultivationCompose.tsx` 与 `board-decision-card.tsx` 的重叠布尔态重切为互斥联合类型；对 `duty-correct-toggle`、`suggestion-reject-toggle`、`request-signoff` 与 `rule-verify` 补齐在途禁用与精确完成重置，防止清掉在途 `busy` 态与新草稿。
   - **诚实边界**：Slice 4 完成了状态机互斥化与上述子模块抽离，但 `company-hq.tsx` 的其余内联空间（`overview`、`ledger`、`strategy` 与高管卡墙）及 `cultivation.ts` 剩余编排段仍保留在原文件内，不宣称已完成全部四空间彻底拆分，后续随需求增量推进。

## 备选方案

### 为什么用 `ReadonlyMap` 与烧空白名单，而不继续在 `company-static-audit.ts` 叠加复杂 AST 启发式

自定义通用对象/FS 启发式极易漏报或误报并反产防御门自身缺陷；改用编译期类型、唯一原语与烧空既有白名单是 L1 根治且净减熵。

### 为什么将 `safe-file.ts` 原生写原语白名单迁入 `static-audit-baselines.json` 而非留在审计代码常量里

硬编码常量绕过了 `debt-ceiling.spec.ts` 与 `--strict-surplus` 棘轮监督，等于在 `hostDirectFsAllowlist` 之外暗留影子豁免；纳入基线 JSON 后任何新增或冗余条目都会被机械拦截。

### 为什么对 3 处仍在用的旧格式兼容采取「边界隔离」而非强删

历史 `presented` 索引、`json-ledger` PRD 与 `parentSessionId` 字段仍可能出现在在用盘与测试夹具中；把它们隔离到独立叶模块既切断主逻辑里的旧双轨污染，又避免破坏既有读取契约。

## 后果

- **付出**：`src/host/**` 与 `src/index.ts` 不再允许随意导入/重导出/动态加载 `safe-file.ts` 原生写原语或直连 `node:fs`；新增/改动的 `src/lib` 与 `src/host` 解析逻辑必须复用统一原语；`company-root-carriers` 与 `static-audit` 对包装器与基线冗余执行更严的只降不升约束。
- **买到**：`frozenHeaderReadAllowlist` 与 `clientRawSlotRegisterAllowlist` 归零，`hostDirectFsAllowlist` 仅保留内核 I/O 模块，`hostRawFsMutatorAllowlist` 纳入公开棘轮监管；嵌套 YAML 键覆写、表格转义竖线误激活空缺席位、HQ 桶动作在途态被清零、`governance-export` 子目录 `EACCES` 连锁失败与原型链键碰撞均被根除。
- **已知残余**：`company-hq.tsx` 的四空间内联主体与 `cultivation.ts` 的其余编排逻辑尚未全量拆分；`hostRawFsMutatorAllowlist` 内现有存储内核模块后续可继续收窄至 `company-root.ts` / `safe-file.ts`；`company-support-isolation` 的既有 replay 基线差异（早于本轮、`BUG-825` 扩大 `SUPPORT_DENY` 所致）未属本次范围。

## 验证

- 静态原语、白名单与债务天花板：[debt-ceiling.spec.ts](../../../tests/repo/budget/debt-ceiling.spec.ts)、[company-static-audit.spec.ts](../../../tests/tools/company-static-audit.spec.ts)、[company-root-carriers.test.ts](../../../tests/checks/company-root-carriers.test.ts)、`checks/audit/company-static-audit.ts --strict --strict-surplus`、`pnpm verify`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`。若新开 `safe-file.ts` 写原语旁路（含 `writeHostLocalText`、重导出、动态加载或 `src/index.ts`）、保留冗余白名单条目或引入未登记包装器写入口，对应断言立即转红。
- 解析原语、原型安全与兼容隔离：[parser-printer-roundtrip.property.spec.ts](../../../tests/lib/docs/parser-printer-roundtrip.property.spec.ts)、[charter-docs.spec.ts](../../../tests/lib/company/charter-docs.spec.ts)、[compliance-guards.spec.ts](../../../tests/host/delegation/compliance-guards.spec.ts)、[prototype-lookup-safety.spec.ts](../../../tests/lib/shared/prototype-lookup-safety.spec.ts)、[path-sanitize.spec.ts](../../../tests/lib/shared/path-sanitize.spec.ts)、[cultivation-regressions.spec.ts](../../../tests/host/cultivation/cultivation-regressions.spec.ts)。若回退第 0 列锚定、恢复手写花名册切分或引入原型链键碰撞，对应负例转红。
- 存储内核、导出回退与互斥状态机：[governance-export.spec.ts](../../../tests/host/ledger/governance-export.spec.ts)、[safe-file-atomic-cleanup.spec.ts](../../../tests/host/fs/safe-file-atomic-cleanup.spec.ts)、[cultivation-actions-roundtrip.property.spec.ts](../../../tests/client/contract/cultivation-actions-roundtrip.property.spec.ts)、[hq-state-machine.spec.ts](../../../tests/client/ux/hq-state-machine.spec.ts)、[company-hq.spec.ts](../../../tests/client/ux/company-hq.spec.ts)。若恢复 `propagateErrors` 导致 `EACCES` 中断账本导出、允许清理回调掩盖主错或放开在途桶切换按钮，对应负例转红。
- 真实入口烟测：`checks/lanes/client-load.entry.ts` 与 `checks/lanes/ui-scene.entry.ts --isolated --expected`（双页签金样一致、零 `pageerror` 与错误环命中）。
