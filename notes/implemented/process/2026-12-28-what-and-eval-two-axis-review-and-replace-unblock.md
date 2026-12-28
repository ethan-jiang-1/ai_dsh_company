# Agent Note: 引入审查态规范/领域词表、并行双轴盲审并解除 Replace-Don't-Layer 工具阻塞

Status: implemented

> Owns: `checks/lib/coverage-baseline.ts#compareCoverage`
> Pin: `tests/tools/coverage-baseline.spec.ts`
> Supersedes: 无

## 问题

二轮 4 路一手源码深审（HEAD `bcc8b1be`）确认本仓在“过程 HOW 文档与叠层补丁测试”上投入过重，而在审查态基准、领域词表、并行双轴审查与 `Replace, don't layer` 机械支撑上存在明确缺口：

1. 仓内缺少仅审查态加载的 `CODING_STANDARDS.md` 与零实现细节的业务领域词表 `GLOSSARY.md`（现有 `docs/reference/glossary.md` 为 DSH 官方术语与源码路径查表，不可覆盖），`docs/policy.md §P5` 的盲审未拆分为独立的 `Standards` 与 `Spec + Interrogate` 双轴，导致结构坏味道与契约遗漏混在同一频道。
2. `_backlog/methods/bug-fix.md`（24 KB）与 `.agents/skills/close-out-definition/SKILL.md` 存在与全局 `diagnosing-bugs` / `code-review` 技能及 `docs/policy.md §P5` 的重复叙述和否定句堆砌。
3. 阻碍 `Replace, don't layer` 合并深化与删冗余补丁测试的真实工具缺陷有三处：① `checks/lib/coverage-baseline.ts` 的 `--drop` 同名检查把**已在基线中的无关同名文件**误判为改名绕过，导致 12 个合法文件无法 drop；② `checks/lib/company-static-audit.ts` 的 `--prune` 只清指纹基线而不清 `static-audit-baselines.json` 中已退役文件的 `unknownCastExemptionMeta`，迫使人工手改 JSON；③ `tests/repo/docs/live-pointer-paths.spec.ts` 正则仅匹配 `.spec.ts`，截断误报 `.spec.tsx` 活指针。

## 决定

在零新增 `checks/gates/` 文件、零改动 `vendor/dsh/` 与零改动 `packages/company-pack/` 生产代码的前提下完成 Wave 0A 底座换挡：

1. **落地根部 `CODING_STANDARDS.md` 与 `GLOSSARY.md` 并完成最小机械登记**：前者仅承载工具查不到的 6 条审查态判断准则并叠加全局 `code-review` 的 12 坏味道基线；后者保持零实现细节并指向 `docs/reference/glossary.md`；在 `tools/lib/core/asset-lanes.ts`（`SURFACE_RULES`）与 `tools/lib/release/docs-only.ts`（`DOCS_ONLY_PATTERNS`）各登记 1 行，同步补单测。
2. **原地升级 `docs/policy.md §P5` 并做文档/Skill 去重瘦身**：在 `doc-budget` 5% 留白约束内将语义审升级为并行双轴独立盲审（`Standards` + `Spec/Interrogate`，状态行记 `Standards+Spec` 且禁写 `|`/`｜` 以避开 `backlog-close.ts` 分隔符）；在 `AGENTS.md` 补极薄全局技能与根文件路由指针；将 `close-out-definition` 与 `_backlog/methods/bug-fix.md` 中通用步骤委托全局技能并删去重复勾选/否定句堆砌（严守 `vendor-pin` 与 `navigation-assets` 等字面锁）。
3. **修复 3 处 `Replace, don't layer` 工具缺陷（红→绿）**：
   - `checks/lib/coverage-baseline.ts` 的 `compareCoverage` 将 `sameName` 改名防绕过检查限定为 `!baseFiles[candidate]` 的**新增同名键**，放行无关存量同名文件的合法 `--drop`；
   - `checks/lib/company-static-audit.ts` 的 `checkUnknownCastRatchet` 仅在 `prune === true && added === 0` 且未传入内存态 `options.unknownCastExemptionMeta`/`options.baselines`（且 `programs === undefined` 或显式传 `options.baselinesPath`）时同步剔除 `baselinesPath` 中 `unknownCastExemptionMeta` 已退役键（写入成功后才同步内存视图，防掩盖），并继续校验存活文件元数据不过期；
   - `tests/repo/docs/live-pointer-paths.spec.ts` 正则升级为 `\.spec\.tsx?`。

## 备选方案

- **把 `CODING_STANDARDS.md` 与 `GLOSSARY.md` 放进 `docs/contracts/` 或 `docs/reference/`**：虽免改 `asset-lanes.ts` 与 `docs-only.ts` 两行白名单，但违背全局 `code-review`、`retro`、`domain-modeling`、`tdd`、`diagnosing-bugs` 对根部 `CODING_STANDARDS.md` / `GLOSSARY.md` 的自动发现约定，也会与现有代码映射表 `docs/reference/glossary.md` 混淆；改住仓根并补 2 行登记成本最低。
- **在 `checks/gates/backlog-liveness.ts` 强制拦截不含 `Standards`/`Spec` 字样的新卡审查行**：会触及格式耦合与历史豁免且无法证明两路子代理真的并行执行；按 `docs/policy.md §P2` 避免形式化门禁膨胀，由 `policy.md §P5` 与 `close-out-definition` 规约承载。
- **将 Matt Pocock 通用工程技能拷贝进 `.agents/skills/`**：会产生两份漂移规范与双份上下文税；改为仓内只留 DSH 专属完成定义，通用技能直调全局安装。
- **放宽 `coverage-baseline.ts` 的同名防绕过检查为直接删除**：会重新打开 `BUG-203` 盲审 S1 指出的 `git mv` + `--drop` 重置地板漏洞；改为精确限定 `!baseFiles[candidate]` 既修误伤又保住防绕过。

## 后果

- **买到**：审查态拥有独立判断基准与 Fowler 12 坏味道双轴隔离；领域词汇不再与 DSH 源码路径查表混居；`bug-fix.md` 与 `close-out-definition` 显著减重；合法 `--drop` 同名文件、删除 cast 测试后的 `--prune` 清理与 `.spec.tsx` 活指针均不再制造假阻断。
- **付出**：`tools/lib/core/asset-lanes.ts` 与 `tools/lib/release/docs-only.ts` 各新增两个根部 Markdown 条目；根部 `CODING_STANDARDS.md` / `GLOSSARY.md` 若后续引入仓库路径须自行保持准确（不受 `bare-path` 自动扫描）。
- **未覆盖边界（后续波次）**：`quality-loop-verifier` `Youden J=0` 夹具/分级修复与 Eval 4 处手术（Wave 0B）、`Bounded<T>` 旁路与 `C1`/`C3`/`H3`/`H1`/`presence.ts` 终态深化（Wave 1）以及按需 Skills 实证减重与冗余叠层 spec 归并（Wave 2）均不在本变更内。

## 验证

- `--drop` 存量同名放行与新键改名防绕过：`tests/tools/coverage-baseline.spec.ts`（`baseFiles` 内无关同名文件合法 `--drop` 零违规；新增同名键仍报 `invalid-drop` 提示 `--rename`）。
- `--prune` 同步清理 `unknownCastExemptionMeta`、有新增 cast 时拒绝清理及存活文件过期元数据仍红：`tests/tools/company-static-audit.spec.ts`。
- `.spec.tsx` 活指针识别：`tests/repo/docs/live-pointer-paths.spec.ts`。
- 根部新文件登记与 docs-only 分类：`tests/repo/budget/asset-lanes.spec.ts`、`tests/repo/release/docs-only.spec.ts`。
- 全仓门禁与字面锁：`pnpm typecheck`、`pnpm lint`、`pnpm test:checks`、`pnpm verify`、`tests/tools/window-contract.spec.ts`、`tests/session/entry-probe.spec.ts` 与 `tests/repo/docs/`。
