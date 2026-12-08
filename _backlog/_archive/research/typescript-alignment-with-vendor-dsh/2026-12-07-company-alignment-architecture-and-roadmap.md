---
topic: typescript-alignment-with-vendor-dsh
intent: 将跨仓 R1-R8 语言宪法填入 ai_dsh_company 的 5 个本地适配槽位，确立唯一闭集例外表、72 门封顶下的既有 owner 吸收映射、3 张有序重构卡的架构切分与风险控制，以及待 Owner 确认清单
---

# `ai_dsh_company` 对齐架构与三阶段重构路线图（填入 5 槽位、锁唯一例外表）

> 适用范围：`ai_dsh_company` 本仓落地架构。一手实盘审计与 10 处本仓暗坑见 [2026-12-07-company-language-and-engineering-audit.md](2026-12-07-company-language-and-engineering-audit.md)；跨仓语言宪法（R1–R8）来自兄弟仓 `ai_dsh_bsimulation/_backlog/research/2026-12-07-typescript-alignment-with-vendor-dsh/dsh-plugin-language-and-ts-architecture.md`。

---

## 1. 路线定调：三方案对比

| 维度 | 方案 A：维持现状（`oxlint correctness` + `styles.ts` 字符串 + 251 `.mjs` 脚本） | 方案 B：只接 `oxlint-tsgolint` 补工具链，放任 Client 151 跨域环与 251 `.mjs` 脚本 | **方案 C：Tier A 全栈对齐 `vendor/dsh` + 唯一闭集例外 + 分 3 张有序重构卡（推荐）** |
|---|---|---|---|
| **工程目标** | 停在基础 lint，继续漏 `no-floating-promises` 与 `styles.ts` 膨胀 | 解决产品类型安全，但 Client 域耦合与脚本双标准永久遗留 | **全仓按 Tier A 对齐 `vendor/dsh`（Oxlint 全家桶 + `*.module.css` + Client 域 0 环 + 6 项语义门禁 + Vitest 4 + `.ts`/`tsx` 运维脚本），Tier B 延后单评** |
| **本仓门槛守恒** | 无需改动 | 72 门不变，但 `src-layering` 仅粗层 | 严格守住 `MAX_GATES = 72`（新检查全部合入既有 owner）、`vendor/dsh/` 零改动、保留 R1–R5 与覆盖率棘轮 |
| **节奏与风险** | 零成本，债务持续复利 | 短平快，等价于仅做卡 1（不排卡 2/3） | **卡 1（2.5–3.5 天）先拿 ~80% 收益且全仓停血；卡 2（4–6 天）单拆 Client 样式与 151 跨域环；卡 3（6–10 天）分 3A/3B 收尾脚本** |
| **结论** | **否决** | **作为卡 1 阶段成果（不应作为终局）** | **唯一采用**：立齐三张有序卡，由用户按卡分批授权推进 |

---

## 2. 填入跨仓宪法的本仓 5 个本地适配槽位（Local Adaptation Slots）

| 本地槽位 | `ai_dsh_company` 现状与硬约束填值 | 落地动作（零改动 `vendor/dsh/`，守 [policy.md](../../../../docs/policy.md) 红线） |
|---|---|---|
| **Slot 1 · 包拓扑与外部入口契约** | 单分发包 [`packages/company-pack`](../../../../packages/company-pack/AGENTS.md)（零三方 runtime `dependencies`）；`src/index.ts` 与 `src/client/index.ts` 已极简（0 多余导出）；包内留 2 处历史/零构建脚本（`prepack-check.mjs`、`verdict-hash.mjs`）与 1 份过渡 `.js`（`markdown-shape-core.js`） | 将 `markdown-shape-core.js` 转 `.ts` 并关闭两份 leaf tsconfig 的 `allowJs`；在 `src/client/` 补建 Layer 0 `contract/` 目录并拆分 `styles.ts`（3,374L）为 `global.css` + `*.module.css`；接入 `verify-plugin-entry-exports` 与 `verify-export-jsdoc` 永久守住极简入口 |
| **Slot 2 · 构建产物与发包验包口径** | `packages/company-pack/lib/**` **已进 `.gitignore`** 且 [`pack-shape.ts`](../../../../checks/gates/pack-shape.ts) / `release.entry.mjs` 已按清单验收；[`tsdown.config.ts`](../../../../packages/company-pack/tsdown.config.ts) 设 `sourcemap: false`（BUG-220）但未接 `lightningcss`；[`client-bundle.mjs`](../../../../tools/lib/core/client-bundle.ts) 仅哈希 `.ts`/`.tsx`；[`pack-source.mjs`](../../../../tools/lib/core/pack-source.ts) 扫 `.mjs` | 卡 1 把 `verify-node-next-types` 并入 `pack-shape` 与 `release.entry`；卡 2 给 `tsdown.config.ts` 接入 `lightningcss`（保持 `sourcemap: false`）并让 `client-bundle.mjs` 纳管 `.css`；卡 3 同步 `pack-source.mjs` 至 `.ts` |
| **Slot 3 · 测试、覆盖率与变异基线** | `347 .spec.ts` 已跑 Vitest 4（含单 React alias），[`vitest.config.ts`](../../../../vitest.config.ts) 用 `pool: 'threads'`；仅剩 19 份 `tests/checks/*.test.mjs`（9 份含 `child_process`）；[`coverage-ratchet.mjs`](../../../../checks/audit/coverage-ratchet.ts) 锁 287 文件（含 `tools/lib`、`checks/lib`、`probes/lib`） | 卡 1 切 `pool: 'forks'` + `--no-webstorage` + `*.spec.tsx`，用独立 `vitest.checks.config.ts` 收编 19 份检查测试（守 `layering.spec.ts` 禁子进程红线），`coverage.include` 扩展 `.ts`/`.mjs`；卡 2/3 所有改名一律传 `--rename old=new` 延续覆盖率地板 |
| **Slot 4 · 存量脚本与例外登记台账** | `checks/` 134 `.mjs` + `tools/` 104 `.mjs` + `2 .js`（`dev-tab-diag`） + `probes/` 11 `.mjs` + 7 处 `.sh`/hook | 锁定下方 §3 唯一闭集例外表：**5 项永久 Class A/B/C + 2 项带退场条件过渡项**；卡 1 当天锁死全仓零新增 `.mjs` 并升级 5 门门禁兼容 `.mjs`/`.ts` |
| **Slot 5 · 仓级治理流程与热点协同** | 本仓通过 `_backlog/issues/` → 授权实施 → `notes/implemented/`（含 `Owns`/`Pin`/`Supersedes`）→ 独立只读子代理盲审流转；[`policy.md §P2`](../../../../docs/policy.md) 锁 `MAX_GATES = 72` | 严守 72 门封顶与 [`doc-budget.ts`](../../../../checks/gates/doc-budget.ts) 预算，新守卫全部并入既有 owner；卡 2 同步解开 `src/client/` 151 条跨域引用与 10 对双向环 + 3,374L `styles.ts` |

---

## 3. `ai_dsh_company` 全仓唯一闭集例外表

除下表显式登记的条目外，全仓一律按 `vendor/dsh` 标准使用 `.ts` / `.tsx` + `*.module.css` + Vitest 4 + `tsx`：

| 编号 | 偏离项 | 精确路径/范围 | 例外类别 | 硬约束证明（为何不能用 `vendor/dsh` 默认做法） | 替代护栏 | 退场触发条件 |
|---|---|---|---|---|---|---|
| **1** | 发包前守卫脚本 | [packages/company-pack/scripts/prepack-check.mjs](../../../../packages/company-pack/scripts/prepack-check.mjs)（43L） | **永久 · Class A**（无依赖自举） | 作为 `npm pack`/`npm publish` 生命周期钩子执行，包发布前或脱离工作区时无 `tsx` 可用 | 零三方依赖、保持 <60 行、只检 `lib/` 存在性与防脏 publish | 若未来发包完全由仓内 `tsx` 管线接管且取消 `prepack` 钩子 |
| **2** | Git Hooks 安装自举 | [tools/dev/hooks-install.mjs](../../../../tools/dev/hooks-install.mjs)（43L） | **永久 · Class A**（`pnpm install` `prepare`） | 在依赖安装早期执行，不能假定 `tsx` 已解析完毕 | 卡 3 前剥离 `tools/lib` 导入，保持零内部/三方依赖 <45 行 | 若改用无构建原生 TS 运行且不经 `prepare` |
| **3** | 随包分发独立校验器 | [packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs](../../../../packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs)（112L） | **永久 · Class C**（零构建分发脚本） | 随 skill 资产分发到用户工作区，脱离仓库 `node_modules` 由裸 `node` 调用 | 零依赖纯 Node 24；仓库内由 `quality-loop.spec.ts` 对拍单测 | 除非 `verdict-hash` 迁入编译后 `lib/` 命令行入口并更新所有 skill |
| **4** | Dev 黑匣子侧挂插件 | [tools/dev/dev-tab-diag/index.js](../../../../tools/dev/dev-tab-diag/index.js)（226L）& [client.js](../../../../tools/dev/dev-tab-diag/client.js)（344L） | **永久 · Class C**（dev-only 零构建插件） | 由 `tools/dev/overlays/dev-diag.overlay.yml` 直接路径加载进 dev 实例，未经过独立打包构建管线 | 仅限 dev，不进生产包；由 `dev-instance-and-probe` 测试覆盖 | 若为 `dev-tab-diag` 增建独立 `tsc`/`tsdown` 编译链 |
| **5** | POSIX Shell / Git Hooks | [tools/dev/env.sh](../../../../tools/dev/env.sh)、[pre-commit](../../../../.githooks/pre-commit)、[pre-push](../../../../.githooks/pre-push)、`checks/lib/ci-security-gates/**/*.sh` | **永久 · Class B**（Shell/Hook 硬锁定） | `env.sh` 需被 `source` 修改父 shell 环境变量；Git hooks 与 shell 安全夹具属 POSIX shell | 仅限环境注入/hook 入口/shell 夹具；重逻辑全部下沉 JS/TS | 无（OS/Git 接口约束） |
| **6** | 产品内核过渡 JS 与旧检查测试 | `src/lib/docs/markdown-shape-core`（已转 `.ts`）、`tests/checks/*.test`（迁 `.ts`）、`tests/support/` 3 `.mjs` | **临时 · 卡 1 当天清零** | 历史遗留后缀，卡 1 一次转 `.ts` 并统一至 `vitest.checks.config.ts` | **卡 1 合入即归零移除** | **卡 1 完成时从例外表永久核销** |
| **7** | 存量维护脚本 `.mjs` | 存量 `checks/`（134）+ `tools/`（103，不含 #2）+ `probes/`（11）= 248 份 `.mjs` | **临时 · 存量分期迁出** | 体量 45k+ 行且深度耦合门禁/发布/CI 入口，需先立基座、后分 Wave 3A/3B 迁 `tsx` | **卡 1 当天硬锁：全仓零新增 `.mjs`**；迁出路径须同步从清单删除 | **卡 3 Wave 3B 完结时永久核销** |

---

## 4. 严守 `MAX_GATES = 72`：7 项新机械检查的既有 Owner 吸收映射

严守 [`docs/policy.md §P2`](../../../../docs/policy.md) 与 [`gate-wiring.ts`](../../../../checks/gates/gate-wiring.ts) 的 `MAX_GATES = 72`（绝不新建第 73 个 gate 文件），全部新增机械检查按单职责并入以下既有 owner：

| 上游/新增守卫 | 精确落点（既有 Owner） | 机械判据与防假绿设计 | 归属卡 |
|---|---|---|---|
| **零新增 `.mjs` 语言纪律守卫** | [`checks/gates/naming-contract.ts`](../../../../checks/gates/naming-contract.ts) + 基线 JSON（`checks/gates/lib/`） | 扫描工作树 `.mjs`/`.js`：只允许 §3 永久闭集 + 过渡白名单；**新增 `.mjs` 红、已迁 `.ts` 但未从过渡白名单删除同样红**；同步让 `naming-contract`/`gate-wiring`/`script-index`/`checks-index` 兼容 `.ts`/`.mjs` | **卡 1**（卡 3 清空过渡名单） |
| **`verify-no-unknown-casts`** | [`checks/lib/company-static-audit.ts`](../../../../checks/lib/company-static-audit.ts) R3 升级 + `checks/lib/` 指纹基线 | 复刻 [`verify-no-unknown-casts.ts`](../../../../vendor/dsh/scripts/verify-no-unknown-casts.ts) AST 词法指纹棘轮，覆盖全部 `as unknown` / `<unknown>` / 联合 `unknown`（冻结存量 **275 处 / 105 文件**，支持 `--prune` 只删不加，无新文件豁免） | **卡 1** |
| **`verify-plugin-entry-exports`** | [`checks/lib/company-static-audit.ts`](../../../../checks/lib/company-static-audit.ts) R6a（复用已加载的双 `tsconfig` `ts.Program`） | 复刻 [`verify-plugin-entry-exports.ts`](../../../../vendor/dsh/scripts/verify-plugin-entry-exports.ts) 校验 `src/index.ts` 与 `src/client/index.ts`：函数插件入口禁 `export default`，仅许 `name`/`inject`/`Config`/`apply`/Service/Error（当前 **0 债务**直接锁死） | **卡 1** |
| **`verify-export-jsdoc`** | [`checks/lib/company-static-audit.ts`](../../../../checks/lib/company-static-audit.ts) R6b | 按 [`verify-export-jsdoc.ts`](../../../../vendor/dsh/scripts/verify-export-jsdoc.ts) `restrictedPackages` 语义：包 `exports` 未暴露 `./src/*` 时仅检公开导出（`apply`/`HostConfig` 等，豁免 `name`/`inject`/`Config`/`reusable` 协议槽），不强迫内部模块写 JSDoc | **卡 1** |
| **`verify-client-domain-graph`** | [`checks/gates/src-layering.ts`](../../../../checks/gates/src-layering.ts) 子检查 + 基线 JSON（`checks/gates/lib/`） | 复刻 [`verify-client-domain-graph.ts`](../../../../vendor/dsh/scripts/verify-client-domain-graph.ts)：`src/client/` 三层（`contract/` ← `<domain>/` ← `index.ts`/`apply.ts`）。卡 1 先冻结 **151 条**存量跨域边禁新增；**卡 2 清零后删基线永久 0 债** | **卡 1 止血 → 卡 2 清零** |
| **`verify-node-next-types`** | [`checks/gates/pack-shape.ts`](../../../../checks/gates/pack-shape.ts) + [`checks/lanes/release.entry.ts`](../../../../checks/lanes/release.entry.ts) | 构建产物存在时在 `pack-shape` 静态扫描 `lib/types/**/*.d.ts` 相对引用必须带扩展名；在 `release.entry` 隔离安装目录实跑外部 `NodeNext` 消费端 `tsc --noEmit`（`skipLibCheck: true`） | **卡 1** |
| **Oxlint 全家桶 + `jscpd 60/6`** | [`.oxlintrc.json`](../../../../.oxlintrc.json)、`.oxlintrc.staged.json`、[`.githooks/pre-commit`](../../../../.githooks/pre-commit)、[`.jscpd.json`](../../../../.jscpd.json) | 卡 1 接全量 type-aware + `sonarjs` + `@stylistic` + `react-hooks` + `jscpd 60/6` 扫 `src/`；卡 3 将 `checks`/`tools`/`probes` 纳管进 `.jscpd.json` 并清 30 克隆 | **卡 1 接产品 → 卡 3 接脚本** |

---

## 5. 为什么切分为 3 张有序重构卡 + 量化工作量账单

与 BizSim（产品包 141 个文件全为 `.mjs` 且发布 `client.js` 入库）不同，本仓产品主干已 TS 化，**不需要 4 张卡**；但也不应把「工具链止血」「Client 3,374L CSS + 151 跨域环重构」和「249 份维护脚本迁移」揉进同一张巨型卡（审查面、合并冲突与真浏览器验收爆炸）。最优切分为 **3 张自包含有序重构卡**：

```text
[卡 1: 工具链/Oxlint/Vitest统一/停血门禁 (2.5–3.5 天)]
          │
          ├──▶ [卡 2: Client CSS Modules + 151 跨域环清零 (4–6 天)]  (高架构风险隔离在此卡)
          │
          └──▶ [卡 3: 249 脚本迁 TS+tsx / Wave 3A->3B 核销例外 (6–10 天)]  (推荐在卡 2 后收口)
                    │
                    └──▶ [决策门: Tier B 逐文件 100% 覆盖率审计与立项评估]
```

| 卡号 | 核心范围与产物 | 预计人日 | 收益与独立可闭环理由 |
|---|---|---|---|
| **卡 1**（[ts-align-01 已结](../../settled_issues/2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md)） | 补 4 `devDeps`；升级 `.oxlintrc.json` + `.oxlintrc.staged.json` + `pre-commit`；理顺根 `tsconfig` references + `tsconfig.scripts.json`；`markdown-shape-core.js` 转 `.ts`；`style:` 清 1,925 处格式 + 清零 `src/` 9 处 `no-floating-promises`/3 `sonarjs`/79 `no-unsafe-*`/88 `max-len`/22 `jscpd 60/6` 克隆；`vitest` 切 `forks` + `vitest.checks.config.ts` 收编 19 份检查测试；7 项守卫并入既有 owner 彻底止血 | **2.5–3.5 天** | **单独落地即吃掉 ~75–80% 工程安全红利**，且全仓当天不再长新 `.mjs`、新 `as unknown`、新跨域边、新 floating-promise |
| **卡 2**（[ts-align-02 已结](../../settled_issues/2026-12-07-ts-align-02-client-css-modules-and-domain-graph.md)） | `tsdown.config.ts` 接 `lightningcss`（保持 `sourcemap: false`）+ `client-bundle.mjs` 纳 `.css`；建 `src/client/contract/`；依赖倒置解除全部 10 对双向环与 151 条跨域边；拆 3,374L `styles.ts` 为 `global.css` + 域级 `*.module.css`；迁移 10+ 样式/对比度/HMR 测试并跑通双语双主题 Chromium | **4–6 天** | 把最高结构风险的 Client 拓扑与样式剥离隔离为独立垂直切片，防止冲垮工具链评审 |
| **卡 3**（[ts-align-03 已结](../../settled_issues/2026-12-07-ts-align-03-maintenance-scripts-to-ts.md)） | Wave 3A：`hooks-install.mjs` 去内部依赖 + `tools/lib/`(68) + `checks/`(134) 迁 `.ts` & `tsx`；Wave 3B：剩余 `tools/`(35) + `probes/`(11) 迁 `.ts` + 扩展 `.jscpd.json` 清 30 处脚本克隆 + 核销临时 `.mjs` 例外锁死 5 项永久闭集 + 输出 Tier B 精准缺口报告 | **6–10 天** | 控制面（3A）先行自举后再推剩余脚本（3B），可跨窗口增量交接，永不留半成品双轨；收口时与本研究题整目录归档 |
| **Tier A 合计** | 全仓代码、测试与脚本彻底对齐 `vendor/dsh` 工程纪律 | **~12.5–19.5 天** | 相较从 `.mjs` 起步的兄弟仓节省大量产品包重写时间 |

---

## 6. 降本止损与待 Owner 确认清单（D1–D4）

### 四条降本止损硬纪律
1. **`oxlint --fix` 批量格式独立提交**：所有纯 `;`/缩进/引号改动单独落 `style:` 提交，并将 commit SHA 写入 `.git-blame-ignore-revs`，不污染行为 `git blame` 与语义审 diff。
2. **禁止写 `**/lib/**` 忽略规则**：重温本仓 [2026-11-04-lint-and-dup-upstream.md](../../../../notes/archived/process/2026-11-04-lint-and-dup-upstream.md) 走过的坑——必须精确写 `packages/company-pack/lib/**`，保证 `src/lib/`、`tools/lib/`、`checks/lib/`、`probes/lib/` 始终在扫描射程内。
3. **不搞 400L 人工切文件**：`company-hq.tsx`（2,032L）/ `company-resources.tsx`（1,509L）等大文件只按状态机/域边界重构，不为凑行数切出浅包装。
4. **`vendor/dsh/` 绝对零字节只读**：全全程通过 `pre-commit` 与 `vendor-pin`/`vendor-clean` 守死。

### 待用户确认点（开干前一次拍板）
- **D1（立项边界）**：确认先批 **卡 1** 落地止血与工具链升级，卡 2（Client CSS Modules + 151 跨域边）与卡 3（249 脚本）按序排期，还是连同卡 1–3 一并授权按序推进？
- **D2（例外边界）**：确认 [`tools/dev/dev-tab-diag/index.js`](../../../../tools/dev/dev-tab-diag/index.js) 与 [`client.js`](../../../../tools/dev/dev-tab-diag/client.js) 按 Class C 永久保留零构建 `.js`（仅改 overlay 加载不进生产包），还是在卡 3 为其单设编译输出？
- **D3（Client 全局 CSS 边界）**：确认卡 2 拆 [`global.css`](../../../../packages/company-pack/src/client/ui/global.css)（原 `ui/styles.ts`）与域级 `*.module.css` 时，将 41 处宿主 DOM / `:root` / `@keyframes` 规则收归 `global.css`（走 `dsh-css-global-inline` + `data-plugin` 卸载），仅将组件私有 `.wk-*` 类迁入 `*.module.css`？
- **D4（Tier B 时机）**：确认 Tier B（225 文件补到逐文件 100% 覆盖率）延后至卡 1 清理 311 处 `no-unnecessary-condition` 死分支后再行评估定价？
