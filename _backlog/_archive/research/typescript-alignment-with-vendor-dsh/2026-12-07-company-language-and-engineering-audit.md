---
topic: typescript-alignment-with-vendor-dsh
intent: 基于 2026-12-07 一手实盘干跑全面审计 ai_dsh_company 语言分布、Oxlint 类型感知真实告警、jscpd 60/6 克隆、Client 151 跨域边与 3,374L styles.ts、251 份维护脚本与 19 份检查测试、10 处本仓独有重构暗坑及 Tier B 覆盖率账单
---

# `ai_dsh_company` 语言与工程纪律实盘审计（对照 `vendor/dsh` `dsh-v0.2.2-rc.5`）

> 适用范围：`ai_dsh_company` 本仓实证快照（2026-12-07，钉住 [`vendor/dsh`](../../../../vendor/dsh/AGENTS.md) `dsh-v0.2.2-rc.5` @ `9c2670d3bc`）。
> 上游参照源：兄弟仓 `ai_dsh_bsimulation/_backlog/research/2026-12-07-typescript-alignment-with-vendor-dsh/` 提炼的跨仓语言宪法（R1–R8）与四份发行版议题卡 `ts-01..ts-04`，本文以本仓一手工具干跑与 AST 扫描实测全部数字，**不引用外部表估算替代本仓现场**。

---

## 1. 消化根本目的：对齐 `vendor/dsh` 究竟在解决什么问题？

把 `.mjs` 改成 `.ts` 只是表面载体，本仓借鉴 `ai_dsh_bsimulation` 通用宪法与 `vendor/dsh` 真实做法的**真正目的**有 4 条：

1. **终结“各层双标准与随手偏离”，立全仓唯一默认宪法**：不再按“写脚本图省事 / lint 只开基础档 / 样式写进 JS 字符串快”在仓库里长出第二套习惯，而是将 [`vendor/dsh`](../../../../vendor/dsh/AGENTS.md) 贯通产品包、测试树、维护脚本的工程标准设为默认 100% 基准；仅允许 **3 类物理/生态硬约束**（Class A 安装前自举、Class B `.sh`/`.cjs` 等格式锁定、Class C 拷给外部目录的零构建模板）进唯一闭集例外表。
2. **用“Go 类型感知静态分析 + AST 棘轮”，前移秒杀 AI 协同编码高频缺陷**：单靠 `tsc` 或 [`oxlint`](../../../../.oxlintrc.json) `correctness` 挡不住遗漏 `await`（`no-floating-promises`）、`any` 渗透（`no-unsafe-*`）、重复死分支（`sonarjs` / `no-unnecessary-condition`）、字符串误拼对象（`no-base-to-string`）与隐式类型转换逃逸（`as unknown`）；上游用 [`oxlint`](../../../../vendor/dsh/.oxlintrc.json) + `oxlint-tsgolint`（全量 ~8 秒）+ [`.oxlintrc.staged.json`](../../../../vendor/dsh/.oxlintrc.staged.json)（`pre-commit` 秒级）兼顾极高严格度与开发吞吐。
3. **用「结构防膨胀组合拳」治本，不靠死板 `max-lines` 也不放任大泥球**：`vendor/dsh` 全仓零单文件行数硬上限（包源码 `p50 = 98L`），靠四道结构门禁控长——[`verify-client-domain-graph.ts`](../../../../vendor/dsh/scripts/verify-client-domain-graph.ts)（`contract/` ← `<domain>/` 零兄弟互调 ← `apply.ts/index.ts`）、[`verify-plugin-entry-exports.ts`](../../../../vendor/dsh/scripts/verify-plugin-entry-exports.ts)（入口极简）、`@stylistic/max-len: 140` + `*.module.css`（`lightningcss` + `data-plugin` 对接 DSH HMR `removeOwnedStyles`）、[`.jscpd.json`](../../../../vendor/dsh/.jscpd.json)（`60tok/6L` 克隆阻断）。
4. **Tier A（全套语言/工具链/结构宪法）与 Tier B（逐文件 100% 覆盖率）分层定价**：先用严格 TS 与类型感知规则（尤其 `no-unnecessary-condition`）消掉 JS 时代防御性死分支、同时当天立停血线，再增量清债，不搞大爆炸停产。

---

## 2. 全仓语言与文件体量实盘快照（2026-12-07）

排除 `node_modules/`、`vendor/`、`runtime/`、`_dist/`、`company-workspace/`、`.dsh-company/`、`packages/company-pack/lib/**`、`_backlog/`、`notes/`、`docs/` 后，盘上代码文件实测分布如下：

| 仓库区域 | `.ts` | `.tsx` | `.mjs` | `.js` | `.sh` / 无后缀 | 关键结构事实 |
|---|---:|---:|---:|---:|---:|---|
| [packages/company-pack](../../../../packages/company-pack/AGENTS.md) | 158 (36,980L) | 42 (15,276L) | 2 (155L) | 1 (478L) | 1 (LICENSE 22L) | 产品包主干已 ~99% TS/TSX；仅余 3 份非 TS（下表详拆） |
| `tests/` | 347 (80,796L) | 0 | 22 (5,304L) | 0 | 0 | 347 份 `.spec.ts` 跑 Vitest 4；余 **19** `tests/checks/*.test.mjs` 跑 `node:test` + 3 `tests/support/*.mjs` |
| `checks/` | 0 | 0 | 134 (20,909L) | 0 | 4 `.sh` (151L) + 5 无后缀 | 0% TS：根 2 (645L)、`audit/` 11 (2,277L)、`gates/` 73 (6,754L)、`lanes/` 24 (5,656L)、`lib/` 24 (5,577L) |
| `tools/` | 0 | 0 | 104 (20,641L) | 2 (570L) | 1 `.sh` (68L) | 0% TS：`archive/` 1 (223L)、`dev/` 9 (1,091L)、`drivers/` 9 (2,559L)、`lib/` 68 (14,612L)、`release/` 4 (799L)、`repo/` 13 (1,357L)；另 `dev-tab-diag/{index,client}.js` 2 (570L) |
| `probes/` | 0 | 0 | 11 (4,183L) | 0 | 0 | 0% TS：`analyze/` 5 (1,395L)、`browser-visual/` 1 ([cdp-probe.ts](../../../../probes/browser-visual/cdp-probe.ts) 1,873L)、`lib/` 5 (915L) |
| `.githooks/` & 根配置 | 1 ([vitest.config.ts](../../../../vitest.config.ts) 99L) | 0 | 0 | 0 | 2 (114L) + 5 无后缀 | [pre-commit](../../../../.githooks/pre-commit)（仅查 `vendor/dsh`）、[pre-push](../../../../.githooks/pre-push)（verify + 按面分派） |

### 2.1 产品包仅剩的 3 个非 TS 文件与 `src/` 最大文件分布

1. **包内 3 个非 TS 文件**：
   - [packages/company-pack/scripts/prepack-check.mjs](../../../../packages/company-pack/scripts/prepack-check.mjs)（43L）：`npm pack` / `npm publish` 生命周期 `prepack`/`prepublishOnly` 钩子，无 `tsx` 依赖保障 → **合法 Class A 永久例外**。
   - [packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs](../../../../packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs)（112L）：随 skill 分发进任意工作区，脱离仓库依赖与构建链由裸 `node` 执行 → **合法 Class C 永久例外**。
   - 原 [markdown-shape-core.ts](../../../../packages/company-pack/src/lib/docs/markdown-shape-core.ts)（478L，卡 1 已由 `.js` 转 `.ts`）：原仅因当年门禁为 `.mjs` 而保留 `.js`，迫使 [`tsconfig.host.json`](../../../../packages/company-pack/tsconfig.host.json) 与 [`tsconfig.client.json`](../../../../packages/company-pack/tsconfig.client.json) 留着 `"allowJs": true` → **卡 1 已转 `.ts` 并关闭 `allowJs`**。
2. **`packages/company-pack/src/` Top 10 体量文件**：
   `client/ui/styles.ts`（**3,374L**）· `client/ux/company-hq.tsx`（**2,032L**）· `client/locales.ts`（1,642L）· `client/ux/company-resources.tsx`（**1,509L**）· `host/cultivation/cultivation.ts`（1,248L）· `host/delegation/company-session-pulse.ts`（953L）· `client/index.ts`（936L）· `client/tabs/live-matter-desk.tsx`（835L）· `lib/docs/requirements-check.ts`（777L）· `client/ux/board-decision-card.tsx`（761L）。

### 2.2 本仓已对齐的高价值正资产（切勿推翻）

- **双编译面 + TSC-first + 产物不入库**：[`packages/company-pack/tsconfig.json`](../../../../packages/company-pack/tsconfig.json) 已拆 `tsconfig.host.json`（`paths: {}` + `types: ["node"]`）与 `tsconfig.client.json`（`paths: {}`），[`tsdown.config.ts`](../../../../packages/company-pack/tsdown.config.ts) 复刻了 ESM Host + CJS `window.__ModuleLoader__.load` Client 契约，`packages/company-pack/lib/**` 已在 `.gitignore` 且未入库。
- **插件入口极简（0 债务）**：[`src/index.ts`](../../../../packages/company-pack/src/index.ts) 仅导出 `{ inject, type HostConfig, apply }`；[`src/client/index.ts`](../../../../packages/company-pack/src/client/index.ts) 仅导出 `{ inject, apply }`，0 `export default`、0 多余值导出。
- **`NodeNext` 消费端 `.d.ts` 实测可用**：实测 `packages/company-pack/lib/**` 下的 201 份 `.d.ts` **0 处**缺扩展名相对引用；在隔离临时目录用 `module: NodeNext` / `moduleResolution: NodeNext`（`skipLibCheck: true`，对齐 [`verify-node-next-types.ts`](../../../../vendor/dsh/scripts/verify-node-next-types.ts)）消费 `dsh-company-pack` 与 `dsh-company-pack/client` 顺利通过且正确报出 `HostConfig` 类型的 `TS2322`。（注：`skipLibCheck: false` 时 `@types/node` 因未单独 symlink `undici-types` 报缺包，与上游一致需设 `skipLibCheck: true`。）
- **强领域静态审计与覆盖率棘轮**：[`company-static-audit.ts`](../../../../checks/lib/company-static-audit.ts)（`ts.Program` R1–R5：边界字段必用、UI 禁硬编码中文、逃逸计数、零静默 catch/Promise catch、Cordis scoped inject/singleton/静态 `t` 拦截）与 [`coverage-ratchet.mjs`](../../../../checks/audit/coverage-ratchet.ts)（支持 `--rename` / `--drop`）均比 `vendor/dsh` 的插件业务约束更细。

---

## 3. 核心缺口 1：Oxlint 全家桶干跑账单与 `tsconfig` 暗坑

现行 [`.oxlintrc.json`](../../../../.oxlintrc.json) 只开基础 `correctness`（+ 4 条 `src/` 规则），缺 `oxlint-tsgolint`、`eslint-plugin-sonarjs`、`@stylistic/eslint-plugin`、`@types/react-dom`、`.oxlintrc.staged.json` 与 `pre-commit` lint 钩子。使用 `vendor/dsh` 同款完整规则配置在只读模式下实跑 `packages/company-pack/src`（200 文件），抓出 **`2,644` 条真实诊断**：

| 桶别 | 条数 | 精确拆解与代表性证据 | 处置方式 |
|---|---:|---|---|
| **桶 1 · `@stylistic` 自动修复** | **1,925** | `indent` 1,753 · `member-delimiter-style` 108 · `arrow-parens` 53 · `no-trailing-spaces` 6 · `quotes` 5 | `oxlint --fix` 一次自动修完，**单独落 `style:` 提交进 `.git-blame-ignore-revs`** |
| **桶 2 · `@stylistic/max-len` (>140)** | **88** | 无自动修复的超宽代码行（URL/字符串/模板字面量已按上游规则豁免） | 人工/脚本拆行清零 |
| **桶 3 · `sonarjs` 真逻辑缺陷** | **3** | ① `sonarjs(no-all-duplicated-branches)` at `src/host/run-bundle/bootstrap.ts:139`（`isLast ? { safe: true, leaf: 'missing', full: current } : { safe: true, leaf: 'missing', full: current }` 双分支完全相同！）；<br>② `sonarjs(duplicates-in-character-class)` at `src/host/logging/host-observability.ts:111` & `src/lib/cultivation/cultivation-context.ts:355` | 立即真修（`tests/` 另有 5 处：`workspace-fence.spec.ts:202,254,302` 3 个 `no-identical-functions`、`tool-surface-consistency.spec.ts:317,319` 2 个 `duplicates-in-character-class`） |
| **桶 4a · 高危类型感知缺陷** | **31** | • **`9` 处 `typescript(no-floating-promises)`**（已直接触发归档 Note [2026-11-04-lint-and-dup-upstream.md](../../../../notes/archived/process/2026-11-04-lint-and-dup-upstream.md) 预留的「一次 floating-promise 即接入 type-aware」升级条件！）：`client/index.ts:421,427,473`、`ux/register-s1-ux.ts:219`、`ux/register-s2-ux.ts:142`、`ux/register-s4-ux.ts:39,45`、`ux/company-triggers-shortcuts.ts:59,168`；<br>• **`1` 处 `no-misused-promises`**：`src/index.ts:281`；<br>• **`1` 处 `await-thenable`**：`preset-picker/register-curated-preset-picker.ts:169`；<br>• **`2` 处 `return-await`**：`host/fs/workspace-fence.ts:134,164`；<br>• **`3` 处 `unbound-method`**：`src/index.ts:173`、`client/ui/Brand.tsx:23,24`；<br>• **`2` 处 `use-unknown-in-catch-callback-variable`**：`src/index.ts:349`、`wiring/error-ring.ts:325`；<br>• **`6` 处 `no-base-to-string`**：`cultivation-context.ts:164,169`、`workflow-runs.ts:66`、`attention-observers.ts:141`、`error-ring.ts:97,99`；<br>• **`4` 处 `no-misused-spread`**：`text.ts:40`、`cultivation-context.ts:102,111`、`company-panels.tsx:56`；<br>• `1` `prefer-const` + `2` `unused-disable`（加 1 `eslint-disable` 共 3 条未使用屏蔽注释） | 逐条按真实语义拆雷修复（该 `await` 的 `await`，确为 fire-and-forget 的显式 `void` + `.catch`，修复 `[object Object]` 风险与 `return-await` try/catch 漏捕） |
| **桶 4b · `no-unsafe-*` 与冗余条件** | **597** | `no-unsafe-*` **79**（member-access 36 / assignment 26 / call 11 / argument 4 / return 2，集中在 `lib/shared/text.ts` 14、`lib/delegation/delegation-tree.ts` 13、`client/wiring/attention-observers.ts` 10、`ux/board-decision-card.tsx` 9、`ux/company-resources.tsx` 8、`host/workspace/workspace-doors.ts` 6、`lib/presence/session-events.ts` 6）；<br>`no-unnecessary-condition` **311**；`no-non-null-assertion` **81**；`no-unnecessary-type-assertion` **56**；`no-confusing-void-expression` **19**；`no-unnecessary-type-conversion` **18**；`require-await` **10**；`no-unnecessary-boolean-literal-compare` **10**；`no-dynamic-delete` **5**；`no-useless-default-assignment` **4**；`unused-disable` **3** | 补类型收窄消除 79 处 `unsafe`；清理 `311` 处冗余死分支（同时顺手大幅减轻未来 Tier B 覆盖率负担！） |

**关键发现 — `tests/` 下 `tsgolint` 的根 `tsconfig.json` 假阳暗坑**：
- 实跑发现：即使用 `--tsconfig tsconfig.test-company.json`，直接对 `tests/` 全量跑 `oxlint` 时，[`tsconfig.json`](../../../../tsconfig.json) 设了 `"files": []` 且**没有 `"references"`**，导致 Go 侧 `tsgolint` 按目录向上就近找到根 `tsconfig.json`（空项目）后无法解析 `node:fs` / `node:path`，将 369 份测试文件里的标准导入全部判成 `error` type，爆出 **`18,537` 条假阳**（其中 `no-unsafe-*` 达 `16,774` 条）。
- 但分路以 `--tsconfig tsconfig.test-{client,company,harness,vendor-bridge}.json` 跑对应子集时（如 `tests/lib` 123 条诊断），类型完全正确，只剩下真债（主要集中在 `tests/client` 5 处 `no-floating-promises`、`tests/host` 10 处 `no-floating-promises` 与 `tests/repo` 等处的 `no-unsafe-*` / `no-unnecessary-type-assertion`）。
- **结论**：卡 1 必须先理顺根 `tsconfig.json`（或拆分测试专用的 `oxlint` 按面入口 + 校验根 Solution references 不破坏 `pnpm dsh` 源码映射），再启用全仓 CI `pnpm lint`。

---

## 4. 核心缺口 2：`jscpd 60/6`、`verify-no-unknown-casts` 与门禁 72 封顶约束

1. **`.jscpd.json` 阈值过松掩盖了一倍克隆**：现行 [`.jscpd.json`](../../../../.jscpd.json) 为 `minTokens: 100, minLines: 10`，只抓了 0 处；改用 `vendor/dsh` 标准（`minTokens: 60, minLines: 6, mode: "mild"`）实跑：
   - `packages/company-pack/src/` 实测 **`22` 处克隆**（`tsx` 11 处 / 93L / 0.61% + `typescript` 11 处 / 108L / 0.29%，不是外部表估计的 11 处！集中在 `cultivation-actions.ts`、`client/index.ts`、`StrategyButton`/`StrategyPanel`、`company-tabs`/`company-hub-tabs`、`board-decision-card`、`company-hq`/`inline-coaching-overlay`、`delivery-command`/`req-command`/`prd-command`、`cultivation.ts`）；
   - `checks/` + `tools/` + `probes/`（242 文件，45,907L）实测 **`30` 处克隆**（296L / 0.64%，仅耗时 34ms，集中在 `company-static-audit.mjs` 3 处、`delegation-model.mjs` 3 处、`ci-security-gates/` 2 处、`attention-e2e`/`human-loop-e2e`、`client-load`/`preset`、`dev-process`/`seed-session` 等）。
2. **`verify-no-unknown-casts` 精确 AST 盘点**：全仓共 **`275` 处 / `105` 文件**（`packages/company-pack/src/` 89 处、`tests/` 186 处；Top 5：`session-chrome.spec.ts` 18、`company-resources.spec.ts` 17、`company-hq.tsx` 10、`AttentionTab.tsx` 9、`error-ring.spec.ts` 9）。现有 `company-static-audit.mjs` R3 仅对 `as unknown as`（双断言）按文件整数计数，**漏掉了单 `as unknown`、`<unknown>` 与联合类型里的 `unknown`**，且缺少 AST 词法指纹防掉包。
3. **`MAX_GATES = 72` 硬封顶约束**：[`docs/policy.md §P2`](../../../../docs/policy.md) 与 [`checks/gates/gate-wiring.ts`](../../../../checks/gates/gate-wiring.ts) 明确锁死 `MAX_GATES = 72`（当前已 72/72 满额，另 [`asset-lanes.mjs`](../../../../tools/lib/core/asset-lanes.ts) 锁死 `MAX_SMOKES = 20` / `MAX_PROBES = 6`）。因此新引入的语言纪律、`as unknown` 指纹、`verify-plugin-entry-exports`、`verify-export-jsdoc`、`verify-client-domain-graph`、`verify-node-next-types` **绝不能新建散装 `checks/gates/*.mjs` 文件**，必须并入既有 owner 门禁/审计（`naming-contract.ts`、`company-static-audit.mjs`、`src-layering.ts`、`pack-shape.ts` + `release.entry.mjs`）。

---

## 5. 核心缺口 3：Client `styles.ts`（3,374L）与 `151` 条跨域边 / `10` 对双向环

这是**本仓比外部粗扫严重得多的一块真结构债**：

1. **`src/client/` 域分层实测红灯（精确按 `vendor/dsh` `verify-client-domain-graph` 口径）**：
   - `packages/company-pack/src/client/` 共 96 个 `.ts`/`.tsx` 文件，分布在 9 个域目录（`ux` 21、`wiring` 16、`tabs` 14、`cultivation` 12、`data` 9、`ui` 8、`preset-picker` 6、`startup` 6、`presence` 1）+ 顶层 3 文件（`index.ts`、`locales.ts`、`roles.ts`）。
   - 现行 [`checks/gates/src-layering.ts`](../../../../checks/gates/src-layering.ts) 只管 `host` / `lib` / `client` 粗层，完全不管 `client/` 内部。按上游门禁扫描实测：
     - **顶层非装配文件向域导入**：`0` 条（`locales.ts` / `roles.ts` 干净）；
     - **跨兄弟域导入语句**：高达 **`151` 条**（其中 **`50` 条纯 `import type`** + **`101` 条运行时值导入**）；
     - **直接双向环依赖**：高达 **`10` 对**（`cultivation <-> tabs`、`cultivation <-> data`、`cultivation <-> ux`、`data <-> wiring`、`data <-> ux`、`startup <-> ux`、`tabs <-> ui`、`tabs <-> ux`、`ui <-> ux`、`ux <-> wiring`）。
   - **高扇入跨引目标模块清单（Top 15）**：
     `data/workspace-text.ts`（17x，值边 17）· `cultivation/cultivation-data.ts`（14x，纯类型 10 / 值 4）· `ui/RoleBadge.tsx`（12x，值 12）· `ui/float-geometry.ts`（8x，纯类型 7 / 值 1）· `data/read-limits.ts`（7x，值 7）· `ux/workshop-sessions.ts`（6x，值 6）· `cultivation/cultivation-actions.ts`（6x，纯类型 1 / 值 5）· `wiring/company-slot-register.ts`（6x，纯类型 2 / 值 4）· `presence/attention-history.ts`（6x，纯类型 2 / 值 4）· `wiring/sidebar-right-guard.ts`（6x，值 6）· `ui/list-separator.ts`（5x，值 5）· `data/use-company-data.ts`（5x，纯类型 2 / 值 3）· `tabs/deliverables-focus-store.ts`（4x，纯类型 3 / 值 1）· `data/deliverables-index.ts`（4x，值 4）· `cultivation/cultivation-context-data.ts`（4x，全纯类型）。
2. **[`global.css`](../../../../packages/company-pack/src/client/ui/global.css)（原 `ui/styles.ts`，3,374L）单体巨石解剖**：
   - 包含 **`3,311` 行内联 CSS 模板字符串** + **`46` 行运行时 DOM 函数**（`syncConversationPaneRole`、`clearConversationPaneRoles`、`installStyles`）。
   - 根 `package.json` 早已装好 `lightningcss@^1.32.0`，但 [`packages/company-pack/tsdown.config.ts`](../../../../packages/company-pack/tsdown.config.ts) 仍未接入上游 [`tsdown.client.ts:866-926`](../../../../vendor/dsh/packages/client/tsdown.client.ts) 的 `dsh-css-modules-inline` / `dsh-css-global-inline` 与 `data-plugin` 注入管线。
   - **重要边界**：`styles.ts` 中有 **`41` 个全局 / 宿主 DOM / `@keyframes` 规则块**（如 `:root`、`[data-wk-role]`、`[data-slot='sidebar.brand.name']`、`span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand]) + span`、`[data-sidebar-right-guide]`、`@keyframes wk-*`、16 处 `@media (hover: hover)`、`@media (prefers-reduced-motion: reduce)`），它们匹配平台宿主节点而非组件私有类名，**不可强行放进 hashed `.module.css`**，必须拆入 `global.css`（走 `dsh-css-global-inline` + `data-plugin` 卸载），其余 20+ 组 `.wk-*` 组件样式（`.wk-hq` 80、`.wk-cultivation` 47、`.wk-delegation` 39、`.wk-role` 37、`.wk-strategy` 36、`.wk-decision` 35 等）按域迁为 `*.module.css`；并有 `style-lifecycle.spec.ts`、`styles-contrast.spec.ts`、`client-css.spec.ts`、`brand.spec.ts` 等 10+ 测试文件直接读取或导入 `styles.ts`，需一并切换。

---

## 6. 核心缺口 4：维护脚本 `.mjs`（251 份）、19 份检查测试与 Vitest 配置微差

1. **Vitest 配置与 19 份 `tests/checks/*.test.mjs`**：
   - [`vitest.config.ts`](../../../../vitest.config.ts) 当前使用 `pool: 'threads'`（上游因 Node 24 CJS lexer 并发崩溃全量切 `pool: 'forks'` + `--no-webstorage` + `standardDecoratorPlugin()`）、`include` 仅写 `['tests/**/*.spec.ts']` 漏掉 `.spec.tsx`。
   - 仅余的 **`19` 份 `tests/checks/*.test.mjs` + `3` 份 `tests/support/*.mjs`**（原 run-check-tests 跑器上，卡 1 已退役）：扫描证实 `17/19` 用标准 `node:assert/strict`、`0` 份用 `mock.*`、仅 `1` 份用 `t.test`，但 **`9/19` 份包含 `node:child_process`**。
   - **硬暗坑**：[`tests/repo/structure/layering.spec.ts`](../../../../tests/repo/structure/layering.spec.ts) 严格禁止 `tests/**/*.spec.ts` 出现 `node:child_process`（守护 `pnpm test` 秒级 keyless）。因此 `tests/checks/*.test.ts` **绝不能并入 `vitest.config.ts` 的 `include`**，而必须建立独立 `vitest.checks.config.ts` 承接 `pnpm test:checks`——既统一到 Vitest 4 + TS，又保持 0 秒污染 `pnpm test`！
2. **249 `.mjs` + 2 `.js` 维护脚本体量是 BizSim（109 份）的 2.3 倍**：
   - 分布：`checks/` 134 `.mjs`（20,909L）、`tools/` 104 `.mjs` + 2 `.js`（21,211L）、`probes/` 11 `.mjs`（4,183L）。
   - 多处门禁/核心库硬编码 `.mjs` 后缀：[`naming-contract.ts`](../../../../checks/gates/naming-contract.ts)、[`gate-wiring.ts`](../../../../checks/gates/gate-wiring.ts)、[`script-index.ts`](../../../../checks/gates/script-index.ts)、[`checks-index.mjs`](../../../../tools/lib/core/checks-index.ts)、[`asset-lanes.mjs`](../../../../tools/lib/core/asset-lanes.ts)、[`pack-source.mjs`](../../../../tools/lib/core/pack-source.ts)（`releasePipelineFiles`）、[`layering.spec.ts`](../../../../tests/repo/structure/layering.spec.ts)（`tools/lib/*.mjs`）。
   - [`tools/dev/hooks-install.mjs`](../../../../tools/dev/hooks-install.mjs)（`prepare` 钩子）当前导入了 [`tools/lib/core/repository-layout.ts`](../../../../tools/lib/core/repository-layout.ts)，迁 `tools/lib/` 为 `.ts` 前必须先让 `hooks-install.mjs` 彻底零内部依赖（自算根路径）。

---

## 7. 10 处本仓独有重构暗坑汇总（动工前必读）

1. **`tests/checks/*.test.ts` 不可并入主 `vitest.config.ts`**：9/19 含 `child_process`，会触发 `layering.spec.ts` 红灯，须用独立 `vitest.checks.config.ts`。
2. **根 [`tsconfig.json`](../../../../tsconfig.json) 必须保留 `extends: "./vendor/dsh/tsconfig.base.json"`**：`pnpm dsh` 依赖它通过 `tsx` 解析 `@deepseek-ai/*` 源码面；同时需理顺其与 4 份 `tsconfig.test-*.json` 的引用关系以治好 `tsgolint` 在 `tests/` 下的 18,537 假阳，且不破坏 [`typecheck-coverage-claim.spec.ts`](../../../../tests/repo/docs/typecheck-coverage-claim.spec.ts) 的四套配置并集断言。
3. **`MAX_GATES = 72`（已满 72/72）、`MAX_SMOKES = 20`、`MAX_PROBES = 6`**：所有新检查必须合入既有 owner，不可新增独立门禁文件。
4. **[`doc-budget.ts`](../../../../checks/gates/doc-budget.ts) 双向预算 + 350 字符单行墙**：改 `docs/`/`AGENTS.md`/`checks/README.md` 必须严守 headroom `>= 5%`、slack `<= 20%`、单行 `<= 350` 字符（且禁止回链 `_backlog/`）。
5. **[`tsdown.config.ts`](../../../../packages/company-pack/tsdown.config.ts) `sourcemap: false`（BUG-220）**：接 `lightningcss` 时切忌照抄上游 `sourcemap: true`，否则 tarball 尾部带指向缺失 `.map` 的注释。
6. **[`client-bundle.mjs`](../../../../tools/lib/core/client-bundle.ts) 指纹仅扫 `.ts/.tsx`**：卡 2 抽 `*.module.css` / `global.css` 时必须把 `.css` 纳入 `walkSources`，否则改 CSS 不触发重构建（BUG-296 复发）。
7. **[`pack-source.mjs`](../../../../tools/lib/core/pack-source.ts) `releasePipelineFiles` 硬编码 `.mjs`**：卡 3 迁 `tools/release/` & `tools/lib/release/` 时须同步切 `.ts`。
8. **[`hooks-install.mjs`](../../../../tools/dev/hooks-install.mjs) 跨边界导入 `tools/lib/`**：须在卡 3 迁 `tools/lib/` 前剥离成零依赖纯脚本（Class A `prepare`）。
9. **5 处门禁 + 索引器硬编码 `.mjs` 扩展名**：`naming-contract`、`gate-wiring`、`script-index`、`checks-index`、`asset-lanes` 须在卡 1 升级兼容 `.mjs`/`.ts` 双后缀。
10. **[`coverage-ratchet.mjs`](../../../../checks/audit/coverage-ratchet.ts) 纳管 `tools/lib`(66) / `checks/lib`(17) / `probes/lib`(5)**：任何 `.mjs → .ts` 改名必须带 `--rename old=new` 与 `vitest.config.ts` `coverage.include` 同步扩展，绝不允许借改名归零旧地板。

---

## 8. Tier B（逐文件 100% 覆盖率门槛）独立账单

基于 [`checks/lib/coverage-baseline.json`](../../../../checks/lib/coverage-baseline.json)（共 `287` 文件，豁免 `4` 条）：
- **全仓均分**：statements `93.6%`，branches `87.7%`；
- **达标 vs 缺口**：`62` 文件已达双 100/100，**`225` 文件未满 100/100**（`src/client` 74/96、`src/host` 51/63、`src/lib` 24/39、`src/index.ts` 1/1、`tools/lib` 56/66、`checks/lib` 14/17、`probes/lib` 5/5；其中 `<90%` 有 136 文件、`<80%` 有 60 文件、`0%` 有 4 文件）。
- **结论**：将 Tier A（语言/Oxlint/结构门禁/测试与脚本收敛）与 Tier B 严格分离——先在卡 1 借 311 处 `no-unnecessary-condition` 与卡 2 拆清 Client 后再核对 Tier B 剩余精确未覆盖行，避免在 JS/冗余死分支上浪费无效单测成本。
