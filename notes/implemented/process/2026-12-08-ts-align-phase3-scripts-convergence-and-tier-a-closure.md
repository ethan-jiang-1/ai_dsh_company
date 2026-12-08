# Agent Note: 248 份维护脚本全迁 TS + tsx、全仓脚本零克隆与 .mjs 过渡例外核销

Status: implemented

> Owns: `checks/gates/lib/js-mjs-allowlist.json`
> Pin: `naming-contract`
> Supersedes: 部分 notes/implemented/process/2026-12-08-ts-align-phase1-toolchain-lint-guards.md

> **部分取代**：[2026-12-08-ts-align-phase1-toolchain-lint-guards](2026-12-08-ts-align-phase1-toolchain-lint-guards.md) 第 1 项与第 3 项首条的过渡态（`checks/gates/lib/js-mjs-allowlist.json` 的 `transitional` 248 条存量 `.mjs` 已全部迁为 `.ts` 并清空，`.jscpd.json` 从 `tools/lib`+`tools/drivers` 扩到 `packages/company-pack/src`+`checks`+`tools`+`probes`；`tsconfig.scripts.json` 与 `.oxlintrc.json` 的「未迁过渡区」排除项同步归零）。

## 问题

产品包主干在阶段 1/2 后已 ~99% TS/TSX，但维护脚本层（`checks/` 134、`tools/` 103 份 `.mjs` + 2 份 `.js`、`probes/` 11 份 `.mjs`，合计约 46,000 行）仍 0% TS：游离于 `tsc -b` 与 type-aware `oxlint` 之外，隐式 `any` 与未绑定引用只在运行时暴露；`.mjs` 之间积压 29 处 `jscpd 60/6` 克隆（审计脚本各抄一份 `errorMessage`/`asRecord`/`parseJsonRecord`、lane 各抄一份启动/记录/收尾样板、gate 各抄一份 Markdown 遍历与 worktree 文本候选枚举）；阶段 1 立的零新增 `.mjs` 闭集守卫靠 248 条过渡白名单吊命。

## 决定

1. **分三锚迁移为严格可擦除 TS + `tsx`**（对齐 [`vendor/dsh/AGENTS.md`](../../../vendor/dsh/AGENTS.md) 的 `tsx` 免编译惯例；产品包仍走 `tsc -b` + `tsdown`）：Anchor 3A-1 `tools/lib/` 68 份 + `hooks-install.mjs` 剥离内部依赖改零依赖自举（`e428ee12`）；Anchor 3A-2 `checks/` 135 份 + `tsx` 控制面自举（`390c8e45`）；Anchor 3B-1 剩余 `tools/` 34 + `probes/` 11 + 配置/CI/hooks/测试/文档/生成索引同步（`8690d17b`）。纯类型 `import type`、显式 `.ts` 相对扩展名、保留头注（`script-triggers`/`script-status` 门禁）；`.mjs→.ts` 的 88 个覆盖率基线键全部经 `coverage-ratchet --rename` 延续，零降格。
2. **`.mjs/.js` 永久闭集收紧至 5 项**（`verdict-hash.mjs`、`prepack-check.mjs`、`hooks-install.mjs`、`dev-tab-diag/{index,client}.js`）：`transitional: []`，`naming-contract` 双向对账（新增红、已迁未摘红），负例单测钉 `transitional` 非空即红。
3. **`.jscpd.json` 扩至全仓维护脚本并清零 29 克隆**（`48b67f99`，`minTokens 60 / minLines 6 / mild`，排除 `packages/company-pack/lib/**`、`**/tests/**`、`tools/dev/dev-tab-diag/**`）：按面归属下沉共享实现，不新增门禁、不改退出码与判据文案：
   - `tools/lib/core/window-contract.ts` 增 `asRecord`/`parseJsonRecord`；`tools/lib/core/kb-seeds.ts` 导出 `yamlScalar`（四处 gate 各抄一份 → 一份）；
   - `tools/drivers/{cli-args,tsx-runner,report-outputs,note-archive-git}.ts`（driver 层，可 spawn）：`--help`/键值参数读取、`--import tsx/esm` 资产启动、`--json-out`/`--md-out` 落盘、HEAD 归档清单读取（operate 与 judge 两面原本各抄 12 行 spawn git，受 `face-boundaries` 约束不能互 import，改共用 driver）；
   - `checks/gates/lib/worktree-files.ts` 增 `walkFilesByExt`/`collectWorktreeTextCandidates`（gate-local）；`checks/lanes/lib/lane-harness.ts`（lane-local）收 `createLaneRecorder`/`startCompanyWeb`/`dismissOnboardingAndWaitComposer`/`stopWebAndBrowser`；
   - `checks/lib/ci-security-gates/lib.ts` 抽 `requireTargetDir`，同步 `MANIFEST.json` 四条 blob 指纹与 `frozen.divergence` ⑥ 登记；`company-static-audit.ts` 文件内抽 `reportMissingBoundaryProps`/`requireJsDocDescription`（规则与文案不变）。
4. **Tier B 不在本卡强制**：只输出逐文件 100% 缺口账单供 Owner 定夺（见下「Tier B 账单」）。

## 备选方案

- **把 `checks/`/`tools/` 编译成 `lib/` 再跑**：维护脚本无发布面，多一条构建链且与 `vendor/dsh/scripts/` 的 `tsx` 惯例相悖；`tsx` 已在 devDependencies，予以否决。
- **保留 `.mjs`，只靠 JSDoc + `checkJs`**：type-aware `oxlint` 与 `R3/R6` 审计对 `.mjs` 覆盖不全，隐式 `any` 仍会漏网，且 29 处克隆无法在类型护栏下安全消冗，予以否决。
- **把 5 项永久例外也强迁 `.ts`**：`hooks-install.mjs` 在 `pnpm install` 的 `prepare` 阶段运行，此时 `tsx` 尚未就绪；`dev-tab-diag/*.js` 是浏览器直载脚本无构建管线；`verdict-hash.mjs`/`prepack-check.mjs` 是随包分发的零依赖脚本。强迁即新增构建依赖，予以否决。
- **克隆用 `// jscpd-ignore` 压掉**：掩盖重复而非收口，予以否决。

## 后果

- **买到**：维护脚本层 100% 进 `tsconfig.scripts.json` + type-aware `oxlint` + `jscpd`；新建未登记 `.mjs/.js`、跨面 import（`tools/lib` → `checks`）、`checks/gates/lib` 被 `lanes` 消费均在提交前红；改一处 banner/参数解析/落盘逻辑只改一份。
- **付出**：新脚本须写严格 TS 并带 JSDoc（`R6b:export-jsdoc`）；跨 `operate`/`judge` 两面的共享实现须住 `tools/lib/`（纯逻辑）或 `tools/drivers/`（可 spawn），不能塞进任一面的 `lib/`；改 `checks/lib/ci-security-gates/` 任一字节须同步 `MANIFEST.json` 指纹。

## Tier B 账单（2026-12-08，`checks/lib/coverage-baseline.json`）

304 文件入棘轮、4 条豁免。**77 件已达 100/100**；**170 件语句未满、221 件分支未满**（227 件至少一项未满）。分布：`src/`（client+host+lib）共 220 件中 67 件满，缺口最大域 `ux` 16/20 未满、`delegation` 10/13、`commands` 12/14、`cultivation` 13/16、`startup` 7/12、`tabs` 8/12、`run-bundle` 9/11；`tools/lib` 56/69 未满；`checks/lib` 14/17 未满；`probes/lib` 5/5 未满（其中 `probe-window.ts`、`session-drive.ts` 为 0/0 纯支撑模块，无直接单测）。最低件：`session-log.ts` 64.86/61.36、`inline-coaching-overlay.tsx` 77.52/61.29、`delegation-model.ts` 74.74/69.86、`verdict-hash-tool.ts` 85.41/53.57、`src/index.ts` 76.61/72.41。是否立 Tier B 卡由 Owner 定夺；本卡只交账单。

## 验证

- **闭集与命名**：`checks/gates/naming-contract.ts`（`js-mjs-allowlist.json` 双向对账；负例 = 向 `checks/` 放未登记 `.mjs` 或让 `transitional` 非空 → 红）、`tests/checks/naming-contract.test.ts`。
- **克隆零**：`.jscpd.json` + `pnpm dup`（红形态 = 任一面重新出现 ≥6 行/60 token 重复）。
- **面归属与分层**：`tests/repo/structure/face-boundaries.spec.ts`、`tests/repo/structure/layering.spec.ts`（红形态 = `tools/lib` import `child_process`/`checks`，或 `lanes` 消费 `gates/lib`）。
- **安全闸指纹**：`checks/gates/security-scan.ts`（红形态 = `ci-security-gates/` 任一字节与 `MANIFEST.json` 不符）。
- **编译、静态、覆盖**：`pnpm typecheck`（`tsconfig.scripts.json` 覆盖全部脚本）、`pnpm lint`、`checks/audit/coverage-ratchet.ts`（`.mjs→.ts` 改名须带 `--rename`，漏传即红）。
- **控制面自举与真入口**：`pnpm verify`、`pnpm test:checks`、`pnpm smoke:fast`（全部由 `tsx` 跑 `.ts` 入口；`asset-lanes` 仍指旧 `.mjs` 即红）。
