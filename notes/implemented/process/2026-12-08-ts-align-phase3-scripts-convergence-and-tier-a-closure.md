# Agent Note: 248 份维护脚本全迁 TS + tsx、全仓脚本零克隆与 .mjs 过渡例外核销

Status: implemented

> Owns: `checks/gates/lib/js-mjs-allowlist.json`
> Pin: `naming-contract`
> Supersedes: 部分 notes/implemented/process/2026-12-08-ts-align-phase1-toolchain-lint-guards.md

> **部分取代**：[2026-12-08-ts-align-phase1-toolchain-lint-guards](2026-12-08-ts-align-phase1-toolchain-lint-guards.md) 第 1 项与第 3 项首条的过渡态（`checks/gates/lib/js-mjs-allowlist.json` 的 `transitional` 248 条存量 `.mjs` 已全部迁为 `.ts` 并清空，`.jscpd.json` 从 `tools/lib`+`tools/drivers` 扩到 `packages/company-pack/src`+`checks`+`tools`+`probes`；`tsconfig.scripts.json` 与 `.oxlintrc.json` 的「未迁过渡区」排除项同步归零）。

## 问题

产品包主干在阶段 1/2 后已 ~99% TS/TSX，但维护脚本层（`checks/` 134、`tools/` 103 份 `.mjs` + 2 份 `.js`、`probes/` 11 份 `.mjs`，合计约 46,000 行）仍 0% TS：游离于 `tsc -b` 与 type-aware `oxlint` 之外，隐式 `any` 与未绑定引用只在运行时暴露；`.mjs` 之间积压 29 处 `jscpd 60/6` 克隆（审计脚本各抄一份 `errorMessage`/`asRecord`/`parseJsonRecord`、lane 各抄一份启动/记录/收尾样板、gate 各抄一份 Markdown 遍历与 worktree 文本候选枚举）；阶段 1 立的零新增 `.mjs` 闭集守卫靠 248 条过渡白名单吊命。

## 决定

1. **分三锚迁移为严格可擦除 TS + `tsx`**（对齐 [`vendor/dsh/AGENTS.md`](../../../vendor/dsh/AGENTS.md) 的 `tsx` 免编译惯例；产品包仍走 `tsc -b` + `tsdown`）：Anchor 3A-1 `tools/lib/` 68 份 + `hooks-install.mjs` 剥离内部依赖改零依赖自举（`e428ee12`）；Anchor 3A-2 `checks/` 135 份 + `tsx` 控制面自举（`390c8e45`）；Anchor 3B-1 剩余 `tools/` 34 + `probes/` 11 + 配置/CI/hooks/测试/文档/生成索引同步（`8690d17b`）。纯类型 `import type`、显式 `.ts` 相对扩展名、保留头注（`script-triggers`/`script-status` 门禁）；`.mjs→.ts` 的 90 个覆盖率基线键全部经 `coverage-ratchet --rename` 延续，零降格（卡 1 结项时的 88 未随两个新增键回写，见本 Note 口径校准）。
2. **`.mjs/.js` 永久闭集收紧至 5 项**（`verdict-hash.mjs`、`prepack-check.mjs`、`hooks-install.mjs`、`dev-tab-diag/{index,client}.js`）：`transitional: []`，`naming-contract` 双向对账（新增红、已迁未摘红），负例单测钉 `transitional` 非空即红。
3. **`.jscpd.json` 扩至全仓维护脚本并清零 29 克隆**（`48b67f99`，`minTokens 60 / minLines 6 / mild`，排除 `packages/company-pack/lib/**`、`**/tests/**`、`tools/dev/dev-tab-diag/**`）：按面归属下沉共享实现，不新增门禁、不改退出码与判据文案：
   - `tools/lib/core/window-contract.ts` 增 `asRecord`/`parseJsonRecord`；`tools/lib/core/kb-seeds.ts` 导出 `yamlScalar`（四处 gate 各抄一份 → 一份）；
   - `tools/drivers/{cli-args,tsx-runner,report-outputs,note-archive-git}.ts`（driver 层，可 spawn）：`--help`/键值参数读取、`--import tsx/esm` 资产启动、`--json-out`/`--md-out` 落盘、HEAD 归档清单读取（operate 与 judge 两面原本各抄 12 行 spawn git，受 `face-boundaries` 约束不能互 import，改共用 driver）；
   - `checks/gates/lib/worktree-files.ts` 增 `walkFilesByExt`/`collectWorktreeTextCandidates`（gate-local）；`checks/lanes/lib/lane-harness.ts`（lane-local）收 `createLaneRecorder`/`startCompanyWeb`/`dismissOnboardingAndWaitComposer`/`stopWebAndBrowser`；
   - `checks/lib/ci-security-gates/lib.ts` 抽 `requireTargetDir`，同步 `MANIFEST.json` 四条 blob 指纹与 `frozen.divergence` ⑥ 登记；`company-static-audit.ts` 文件内抽 `reportMissingBoundaryProps`/`requireJsDocDescription`（规则与文案不变）。
4. **Tier B 判决为不立卡**：逐文件 100% 不作目标，只保留两个高扇出低覆盖件作优先补测对象（理由与分层账单见下「Tier B 账单与判决」）。

## 备选方案

- **把 `checks/`/`tools/` 编译成 `lib/` 再跑**：维护脚本无发布面，多一条构建链且与 `vendor/dsh/scripts/` 的 `tsx` 惯例相悖；`tsx` 已在 devDependencies，予以否决。
- **保留 `.mjs`，只靠 JSDoc + `checkJs`**：type-aware `oxlint` 与 `R3/R6` 审计对 `.mjs` 覆盖不全，隐式 `any` 仍会漏网，且 29 处克隆无法在类型护栏下安全消冗，予以否决。
- **把 5 项永久例外也强迁 `.ts`**：`hooks-install.mjs` 在 `pnpm install` 的 `prepare` 阶段运行，此时 `tsx` 尚未就绪；`dev-tab-diag/*.js` 是浏览器直载脚本无构建管线；`verdict-hash.mjs`/`prepack-check.mjs` 是随包分发的零依赖脚本。强迁即新增构建依赖，予以否决。
- **克隆用 `// jscpd-ignore` 压掉**：掩盖重复而非收口，予以否决。
- **另立 Tier B 卡把 227 件推到 100/100**：其中 126 件仅差分支兜底、2 件仅差语句，凑满是喂指标；约 3–5 人日买数字不买缺陷，予以否决。

## 后果

- **买到**：维护脚本层 100% 进 `tsconfig.scripts.json` + type-aware `oxlint` + `jscpd`；新建未登记 `.mjs/.js`、跨面 import（`tools/lib` → `checks`）、`checks/gates/lib` 被 `lanes` 消费均在提交前红；改一处 banner/参数解析/落盘逻辑只改一份。
- **付出**：新脚本须写严格 TS 并进 `tsconfig.scripts.json` + type-aware `oxlint`；⚠ `R6b:export-jsdoc` 只覆盖 `packages/company-pack/src` 的公开导出，**脚本面 JSDoc 不设门禁**（2026-12-08 审计校准：脚本面 611 个导出函数中 114 个无 JSDoc，`pnpm lint` 不会红）；跨 `operate`/`judge` 两面的共享实现须住 `tools/lib/`（纯逻辑）或 `tools/drivers/`（可 spawn），不能塞进任一面的 `lib/`；改 `checks/lib/ci-security-gates/` 任一字节须同步 `MANIFEST.json` 指纹。
- **迁移教训（批量改后缀的盲区）**：按后缀扫描的守卫会随迁移**静默空转**——`tests/repo/structure/runtime-layout.spec.ts` 只收 `.mjs`，迁 TS 后 tools、checks、probes 三面同时变空集而总数仍 >20，守卫名义在跑实为假绿；其 `rehearsal seam` 子项只读目录顶层，对 `probes/` 自立卡起就从未扫到。修法 = 每个面各自断言非空（不靠总数）+ 递归 + 后缀列表含 `.ts`，并造红证明（向 `tools/repo/snapshot-path.ts` 注入未登记 `runtime/` 字面量 → 红点名单）。以后任何批量改后缀的迁移，须同步 `rg "endsWith\('\.<旧后缀>'\)|\['\.<旧后缀>'\]" tests/`。同一盲区的第二面 = 配置/入口面（`.yml`/`.githooks`/`*.sh` 当时零门禁覆盖，迁移后静默留下三处死指针），修法见 [配置/入口面死指针守门](2026-12-08-config-face-dead-pointer-guard.md)。

## Tier B 账单与判决（2026-12-08，`checks/lib/coverage-baseline.json`）

304 文件入棘轮、4 条豁免。**77 件已达 100/100**；**227 件未满**（170 件语句未满、221 件分支未满）。按缺口性质分层：

| 层 | 件数 | 性质 | 处置 |
|---|---|---|---|
| 仅差分支（语句 ≥95%，分支未满） | 126 | V8 对三元/`?.`/`catch`/默认参数的粒度计数，多为 `undefined` 兜底 | 不追；凑分支 = 喂指标不防缺陷 |
| 仅差语句（分支 100%，语句 ≥95%） | 2 | `localized-command.ts` 96.96/100、`probe-web.ts` 97.72/100——分支已满、仅语句未满 | 现状棘轮守不退；bug 驱动补 |
| 中缺口（85–95%） | 81 | 有测试但未穷尽 | 现状棘轮守不退；bug 驱动补 |
| 大缺口（<85%） | 14 | 真正薄弱件 | 高扇出者优先（见下），其余 bug 驱动 |
| 零测支撑 | 4 | `probes/lib/probe-window.ts`、`session-drive.ts` 等 | 真入口 smoke 已覆盖；不单写 |

**判决：不立 Tier B 卡。** 「逐文件 100%」是兄弟仓宪法，不是本仓问题；本仓真实风险是回归网（棘轮 + 真入口 smoke + 门禁测试，已全绿），不是 `dag.ts` 的分支百分比。把 128 件（126 仅差分支 + 2 仅差语句）推到 100% 约 3–5 人日，换来数字不换来缺陷。Tier B 作北极星保留，不作目标；TS 对齐三卡到此结束。

**唯一例外（高扇出低覆盖，优先补测对象）**：`tools/lib/session/session-log.ts`（64.86/61.36）与 `tools/lib/company/delegation-model.ts`（74.74/69.86）是多个审计脚本与探针的共享地基，缺口是整条路径未测而非兜底分支——出错会让下游 journal/authorship/deliverables 审计一起静默判错。处置 = 下次动这两个文件时顺手补路径测试，`coverage-ratchet` 已守住其不退；不为此立流程。

## 验证

- **闭集与命名**：`checks/gates/naming-contract.ts`（`js-mjs-allowlist.json` 双向对账；负例 = 向 `checks/` 放未登记 `.mjs` 或让 `transitional` 非空 → 红）、`tests/checks/naming-contract.test.ts`。
- **克隆零**：`.jscpd.json` + `pnpm dup`（红形态 = 任一面重新出现 ≥6 行/60 token 重复）。
- **面归属与分层**：`tests/repo/structure/face-boundaries.spec.ts`、`tests/repo/structure/layering.spec.ts`（红形态 = `tools/lib` import `child_process`/`checks`，或 `lanes` 消费 `gates/lib`）。
- **安全闸指纹**：`checks/gates/security-scan.ts`（红形态 = `ci-security-gates/` 任一字节与 `MANIFEST.json` 不符）。
- **编译、静态、覆盖**：`pnpm typecheck`（`tsconfig.scripts.json` 覆盖全部脚本）、`pnpm lint`、`checks/audit/coverage-ratchet.ts`（`.mjs→.ts` 改名须带 `--rename`，漏传即红）。
- **控制面自举与真入口**：`pnpm verify`、`pnpm test:checks`、`pnpm smoke:fast`（全部由 `tsx` 跑 `.ts` 入口；`asset-lanes` 仍指旧 `.mjs` 即红）。

## 口径校准（2026-12-08 审计后）

> 清扫范围、红队反证与验证协议 = [三卡落地后审计清扫](2026-12-08-ts-align-post-audit-hygiene-sweep.md)。归档卡冻结，卡面与本 Note 不一致处以此为准。

- 数字族：迁移 **248** 份（标题 249 = 248 + 永久例外 `hooks-install.mjs`）；`checks/` **135**、`tools/` 实迁 **102**（103 减 hooks-install）；脚本克隆 **29**（研究题 30 为迁移前 `.mjs` 实测）；用例 **3552**（卡内 3551 为中途值）；覆盖率 rename 键 **90**（88 是卡 1 结项值，卡 3 起点新增 `browser-audit`、`zstd-frames` 两键）。
- **验收表 `release:check` 行校准**：该命令受 tracked 的 `market-index.staged.json` 预发布哨兵阻断（`tools/release/release.ts` 默认拒绝 READY），归档时既未实跑、0.12.0 发布前也不可能为绿。发布就绪判据 = `pnpm release --verify`（8 项检查）或 `pnpm release --check --allow-pre-publish-index`；归档时的真问题是 scripts 改名后 `pipelineFingerprint` 变化（已由 `7b005f79` 同版重打 0.12.0 修复），不是产物坏。
- Tier B 表补「仅差语句（分支 100%、语句 ≥95%）2 件」层后合计 227（原表 126+81+14+4=225，漏 `localized-command.ts` 与 `tools/lib/probe/probe-web.ts`）。
- 「全仓 0 克隆」射程 = `packages/company-pack/src`、`checks`、`tools`、`probes` 四根（jscpd 排除 `**/tests/**`、`packages/company-pack/lib/**`、`tools/dev/dev-tab-diag/**`）；「永久闭集 5」是扫描面内 5 项，字面 tracked 另有 19 份 `_backlog/_archive/research/**` 冻结研究脚本（按设计排除）。
