---
status: 已结
opened: 2026-12-07
closed: 2026-12-08
---

# 推敲：[1/3 · Phase 1] 对齐 vendor/dsh 工程基座：Oxlint 全家桶、类型感知清债、既有门禁合入停血线与测试跑器统一

> 立卡：2026-12-07 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 审查：agent — `f7c56fb5-2599-4563-81b4-72906a3972df` APPROVE（0 Blocker） ｜ 可关闭：是
>
> **结论/去向**：note — [TS对齐阶段 1 Note](../../../notes/implemented/process/2026-12-08-ts-align-phase1-toolchain-lint-guards.md)

**问题与期望结果：** 当前 [package.json](../../../package.json) 缺失 `oxlint-tsgolint` / `eslint-plugin-sonarjs` / `@stylistic/eslint-plugin` / `@types/react-dom`；[.oxlintrc.json](../../../.oxlintrc.json) 仅开基础 `correctness` 且未接 [.githooks/pre-commit](../../../.githooks/pre-commit) 秒级 staged lint，导致实测产品包 `packages/company-pack/src` 积压 `2,644` 条真实诊断（含 `9` 处 `no-floating-promises`、`3` 处 `sonarjs` 真逻辑缺陷、`79` 处 `no-unsafe-*`、`311` 处 `no-unnecessary-condition`、`88` 处 `max-len` 与 `1,925` 处格式债）及 [.jscpd.json](../../../.jscpd.json) 宽松（`100tok/10L`）掩盖的 `22` 处克隆；同时根 [tsconfig.json](../../../tsconfig.json) 无 `references` 导致 `tsgolint` 扫 `tests/` 产生 `18,537` 条假阳，[vitest.config.ts](../../../vitest.config.ts) 仍用 `pool: 'threads'` 并与 `19` 份 `tests/checks/*.test.mjs` 双跑器割裂，且缺乏零新增 `.mjs` / AST 指纹 `as unknown` / 入口导出 / `NodeNext` `.d.ts` / Client 域分层停血守卫。期望在不改动 `vendor/dsh/` 一字节且严守 `MAX_GATES = 72`（绝不新建散门文件）的前提下，完成工具链对齐、清零 `src/`（与 `tests/`）真实告警及 `22` 处产品克隆、将 `19` 份检查测试收敛至隔离 Vitest 配置，并把 7 项停血/结构守卫全部并入既有 owner 门禁/审计。
**当前情况：** 已完成全部 Step 1–Step 8 落地与两轮独立只读 P5 盲审（首轮发现 2 项 Blocker 后全部修正，二轮实查 CONFIRM `BLOCKER: 0 / VERDICT: APPROVE`），并完成收口 Note 与本卡双归档。
**未决问题：** 无（卡 2 与卡 3 按序接棒）。
**下一步：** 已结归档；下一步推进 [2/3 Client CSS Modules 与域分层](../../issues/2026-12-07-ts-align-02-client-css-modules-and-domain-graph.md)。

---

## 范围与排除项

### 纳入本卡（Phase 1 · 工程基座、Oxlint 全家桶、测试统一与当天停血）
1. 根 `package.json` 补齐 4 项 `devDependencies`（`oxlint-tsgolint`、`eslint-plugin-sonarjs`、`@stylistic/eslint-plugin`、`@types/react-dom`）与 `lint:fix`/`lint:staged`；
2. 升级 `.oxlintrc.json`（精确镜像 [`vendor/dsh/.oxlintrc.json`](../../../vendor/dsh/.oxlintrc.json) + `react-hooks`），新建 `.oxlintrc.staged.json` 并接入 `.githooks/pre-commit`；
3. 理顺根 `tsconfig.json` 与四套 `tsconfig.test-*.json` 对 `tsgolint` 的项目发现、新建 `tsconfig.scripts.json`、`markdown-shape-core.js` 转 `.ts` 并关闭两份 leaf tsconfig 的 `"allowJs": true`；
4. 分三批清零 `packages/company-pack/src/` 全部 `2,644` 条 `oxlint` 诊断、`tests/` 真实类型感知/`sonarjs` 告警及 `src/` `22` 处 `jscpd 60/6` 克隆；
5. 升级 `vitest.config.ts`（`pool: 'forks'` + `--no-webstorage` + `standardDecoratorPlugin()` + `*.spec.tsx` + `coverage.include` 扩展），新建隔离的 `vitest.checks.config.ts` 收编全部 `19` 份 `tests/checks/*.test.mjs` 与 `3` 份 `tests/support/*.mjs`，退役原 `run-check-tests` 跑器；
6. 在 **72/72 门禁总数封顶**约束下，把 7 项新机械检查并入 `naming-contract.mjs`、`company-static-audit.mjs`、`src-layering.mjs`、`pack-shape.mjs` + `release.entry.mjs`，并升级 5 门既有门禁兼容 `.ts`/`.mjs`。

### 明确排除项
- **严禁改动 `vendor/dsh/` 受控文件一字节**（[policy.md §P0](../../../docs/policy.md)）；
- **严禁向 `packages/company-pack/package.json` 添加第三方运行时 `dependencies`**；
- 不在本卡改写 [`styles.ts`](../../../packages/company-pack/src/client/ui/styles.ts)（3,374L）或拆解 `src/client/` 151 条跨域引用（留给 [2/3 · Client 卡](../../issues/2026-12-07-ts-align-02-client-css-modules-and-domain-graph.md)，本卡只先用 `verify-client-domain-graph` 冻结 151 条止血）；
- 不在本卡批量改写 `249` `.mjs` + `2` `.js` 维护脚本（留给 [3/3 · 脚本卡](../../issues/2026-12-07-ts-align-03-maintenance-scripts-to-ts.md)，本卡只先冻结零新增 `.mjs`）；
- 不在本卡强制 Tier B 逐文件 100% 覆盖率门槛。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同与实现 Note：[docs/testing.md](../../../docs/testing.md)、[docs/policy.md](../../../docs/policy.md)、[2026-11-04-lint-and-dup-upstream.md](../../../notes/archived/process/2026-11-04-lint-and-dup-upstream.md)（其中明确记录：`/**`、`**/lib/**` 曾把 `src/lib` 与 `tools/lib` 整棵排掉的真坑，且明文预留触发条件——`type-aware 档触发 = 一次 floating-promise 类缺陷`，本次已在 `src/client/` 实测抓出 `9` 处 `no-floating-promises`！）、[2026-12-03-prepush-incremental-coverage-and-dev-discipline.md](../../../notes/implemented/process/2026-12-03-prepush-incremental-coverage-and-dev-discipline.md)；
  - `notes/rejected/` 全树（5 篇）：无冲突禁区；
  - 本仓实测与 10 处暗坑证据：[实盘审计](../../research/typescript-alignment-with-vendor-dsh/2026-12-07-company-language-and-engineering-audit.md)。

---

## 详细重构步骤与实施细则

> 严格按 Step 1 → Step 8 顺序推进，每步自证绿灯后进入下一步。

### Step 1 · 补齐根 `package.json` 4 项 `devDependencies` 与 Lint 脚本
1. 在根 [package.json](../../../package.json) `devDependencies` 按与 [`vendor/dsh/package.json`](../../../vendor/dsh/package.json) 对齐的版本加入：
   - `"oxlint-tsgolint": "7.0.2001"`
   - `"eslint-plugin-sonarjs": "^4.2.0"`
   - `"@stylistic/eslint-plugin": "^5.10.0"`
   - `"@types/react-dom": "~18.3.0"`
2. 在根 `package.json` `scripts` 新增：
   - `"lint:fix": "oxlint --config .oxlintrc.json --fix packages/company-pack/src && ..."`（覆盖 `src` 与各分路测试配置）
   - `"lint:staged": "oxlint --config .oxlintrc.staged.json --deny-warnings"`
   - 更新 `"test:checks": "vitest run --config vitest.checks.config.ts"`（待 Step 5 落地）
3. 执行 `pnpm install`（重定向缓存配置严守 [policy.md §P4](../../../docs/policy.md)），并核验 [packages/company-pack/package.json](../../../packages/company-pack/package.json) **保持零新增 runtime `dependencies`**。

### Step 2 · 升级 `.oxlintrc.json`、新增 `.oxlintrc.staged.json` 与接通 `.githooks/pre-commit`
1. 重写根 [`.oxlintrc.json`](../../../.oxlintrc.json)，**精确镜像 [`vendor/dsh/.oxlintrc.json`](../../../vendor/dsh/.oxlintrc.json)**（参照标准 JSON 注释规范写明理由）：
   - `"categories": { "correctness": "off" }`
   - `"options": { "reportUnusedDisableDirectives": "warn", "typeAware": true }`
   - **`"ignorePatterns"` 精确排除** `"vendor/**"`, `"packages/company-pack/lib/**"`, `"**/node_modules/**"`, `"runtime/**"`, `"**/*.js"`, `"**/*.mjs"`, `"**/*.config.ts"`, `"tools/dev/dev-tab-diag/**"`（**红线：严禁写 `**/lib/**`**，否则会静默放过 `src/lib/`、`tools/lib/`、`checks/lib/`、`probes/lib/`！）；
   - `overrides` 按本仓真实路径适配：
     - 共享严格规则组（`packages/company-pack/src/**/*.{ts,tsx}`, `tests/**/*.{ts,tsx}`）：接入上游 ~65 条 `typescript/*`（含 `no-floating-promises`、`no-misused-promises`、`no-unsafe-*`、`await-thenable`、`unbound-method`、`use-unknown-in-catch-callback-variable`、`no-base-to-string`、`no-misused-spread`、`return-await`）及 `no-var`/`prefer-const`/`no-unused-vars`（`_` 放行）/禁用 `crypto.randomUUID`；
     - 源码严格组（`packages/company-pack/src/**/*.{ts,tsx}`）：开启 `no-non-null-assertion`、`no-unnecessary-condition`（`allowConstantLoopConditions: true`）、`only-throw-error`、`require-await`、`restrict-template-expressions`、`switch-exhaustiveness-check`，叠加本仓 `no-empty: "error"` 与 `react-hooks/rules-of-hooks` + `react-hooks/exhaustive-deps`；
     - 测试放宽组（`tests/**/*.{ts,tsx}`）：按上游精确放宽 5 条（`no-non-null-assertion`、`no-unnecessary-condition`、`only-throw-error`、`require-await`、`restrict-template-expressions`），补回 `typescript/no-invalid-void-type: "error"`，并仅保留现有测试探针所需的 `react/globals: "off"` / `react/no-children-prop: "off"`；
     - `sonarjs` 组（8 条：`duplicates-in-character-class`、`no-all-duplicated-branches`、`no-duplicate-in-composite`、`no-duplicate-test-title`、`no-identical-conditions`、`no-identical-expressions`、`no-identical-functions`、`no-duplicated-branches`）；
     - `@stylistic` 组（10 条：2 空格 indent、无分号 `semi: "never"`、单引号、trailing comma、`eol-last`、`no-trailing-spaces`、`object-curly-spacing`、`arrow-parens`、`member-delimiter-style`、`max-len: 140` 忽略 URL/字符串/模板字面量）。
2. 新建根 `.oxlintrc.staged.json`（`extends: ["./.oxlintrc.json"]`，`options.typeAware: false`）。
3. 更新 [`.githooks/pre-commit`](../../../.githooks/pre-commit)：**原封不动保留第 1–3 节 P0 `vendor/dsh/` 零字节绝对拦截**，在末尾追加对本次暂存 `*.ts` / `*.tsx` 文件（排除 `vendor/`）执行 `oxlint --config .oxlintrc.staged.json --deny-warnings`（bounded 2-pass 或 fail-closed 提示运行 `pnpm lint:fix`），保证秒级放行。

### Step 3 · 理顺 `tsconfig` 拓扑、`tsconfig.scripts.json` 与清零 `src/` 唯一 `.js`
1. **解决 `tsgolint` 扫 `tests/` 18,537 条假阳暗坑**：
   - 保持根 [tsconfig.json](../../../tsconfig.json) `"extends": "./vendor/dsh/tsconfig.base.json"` 与 `"files": []`（确保 `pnpm dsh` 走 `tsx` 解析 `vendor/dsh` 源码面不受任何影响）；
   - 实测验证方案二选一最优解（以在 `tests/` 中不产生 `node:fs` `error` type 为准）：① 在根 `tsconfig.json` 增加 `"references"` 指向 `packages/company-pack` 及四套 `tsconfig.test-*.json`（注意校验 `pnpm dsh` 与 [`typecheck-coverage-claim.spec.ts`](../../../tests/repo/docs/typecheck-coverage-claim.spec.ts) 是否完全绿灯）；或 ② 若 `tsgolint` 按项目根匹配仍误命中根空 `tsconfig.json`，则 `pnpm lint` 按已配置的 tsconfig 分路执行（`oxlint --tsconfig tsconfig.test-client.json ...` 等）并在测试验证脚本确保 100% 覆盖 `tests/**`。
2. 新建根 `tsconfig.scripts.json`（`extends: "./vendor/dsh/tsconfig.base.json"`、`paths: {}`、`types: ["node"]`、`allowJs: true`、`checkJs: false`、`noEmit: true`），纳管 `checks/`、`tools/`、`probes/`（含存量 `.mjs` 及未来卡 3 迁入的 `.ts`）与 `vitest*.config.ts`，并接进根 `package.json` `typecheck` 脚本（确保 `typecheck-coverage-claim.spec.ts` 通过）。
3. 将原 `src/lib/docs/markdown-shape-core.js`（478L，已迁至 [markdown-shape-core.ts](../../../packages/company-pack/src/lib/docs/markdown-shape-core.ts)）重命名并补全类型为严格 `.ts`（保持可擦除语法与 100% 既有 JSDoc/状态机语义，使 `.mjs` 门禁在 Node 24 下仍可直接 `import` 到该 `.ts` 直到卡 3 迁移）：
   - 更新全仓引用处（含 `prd-check.ts`、`requirements-check.ts`、`checks/gates/handbook-budget.mjs`、`tests/`）；
   - 关闭 [`tsconfig.host.json`](../../../packages/company-pack/tsconfig.host.json) 与 [`tsconfig.client.json`](../../../packages/company-pack/tsconfig.client.json) 的 `"allowJs": true`；
   - 在 `tsconfig.client.json` 中显式按本仓路径覆盖 `typeRoots`（`../../vendor/dsh/scripts/types`、`../../node_modules/@types`）与 `types`（`["client-build-environment"]`）。

### Step 4 · 分三批干净清零 `src/`、`tests/` 真实 Lint 告警与 `src/` 22 处克隆
1. **批 4a（纯格式隔离，单独提交）**：运行 `pnpm lint:fix`（2 遍，因 `@stylistic` JS plugin 规则叠加可能需要第 2 遍收敛）自动修复 `src/` `1,925` 条与 `tests/` 对应 `@stylistic` 告警 → 单独落 `style: format ts/tsx to vendor/dsh oxlint rules` 提交，并将 SHA 写入仓根 `.git-blame-ignore-revs`。
2. **批 4b（高危缺陷与类型感知逐条拆雷）**：逐项修复不可自动 fix 的真问题并保留/补齐回归单测：
   - **9 处 `no-floating-promises`**：`client/index.ts:421,427,473`、`ux/register-s1-ux.ts:219`、`ux/register-s2-ux.ts:142`、`ux/register-s4-ux.ts:39,45`、`ux/company-triggers-shortcuts.ts:59,168`（区分需 `await`/返回 `Promise` 还是明确 fire-and-forget 加 `void` + `.catch`）；
   - **3 处 `sonarjs` 真缺陷**：重点修复 `src/host/run-bundle/bootstrap.ts:139`（`isLast ? ... : ...` 双分支完全相同），清理 `host-observability.ts:111` 与 `cultivation-context.ts:355` 重复字符类（同步清理 `tests/` 5 处 `sonarjs`）；
   - **其余 19 处高危**：`src/index.ts:281` `no-misused-promises`、`register-curated-preset-picker.ts:169` `await-thenable`、`workspace-fence.ts:134,164` `return-await`（try/catch 内必须 `return await` 否则异常逃逸 catch！）、3 处 `unbound-method`（`src/index.ts:173`、`Brand.tsx:23,24`）、2 处 `use-unknown-in-catch-callback-variable`、6 处 `no-base-to-string`、4 处 `no-misused-spread`、1 处 `prefer-const`；
   - **79 处 `no-unsafe-*` + 81 处 `no-non-null-assertion` + 311 处 `no-unnecessary-condition` + 88 处 `max-len` + 3 处 `unused-disable`**：通过类型收窄、显式卫语句与合理拆行清零；
   - 清零 `tests/` 真实类型感知问题（如 `tests/client` 5 处、`tests/host` 10 处 `no-floating-promises` 与 `no-unsafe-*`）。
3. **批 4c（`jscpd` 缩紧 `60tok/6L`）**：将 [`.jscpd.json`](../../../.jscpd.json) 收紧为 `minTokens: 60, minLines: 6, mode: "mild"`（`format: ["typescript", "tsx", "javascript"]`，`ignore: ["**/node_modules/**", "packages/company-pack/lib/**", "**/tests/**"]`；本卡先保持 `path` 覆盖 `packages/company-pack/src`、`tools/lib`、`tools/drivers`——注：若 `tools/lib` & `tools/drivers` 在 `60/6` 下存有少量脚本克隆而暂留卡 3 清，须在 `.jscpd.json` 或双步策略中显式锁定不新增，绝不在本卡越界重写大量 `.mjs`），并清零 `packages/company-pack/src/` 全部 **22 处**（11 `tsx` + 11 `ts`）克隆（与抽出的共享 helper 保持单一来源）。

### Step 5 · 升级 Vitest 4 底座并收编 `19` 份 `tests/checks/*.test.mjs`
1. **升级 [vitest.config.ts](../../../vitest.config.ts)**：
   - 保持现有单实例 React `resolve.alias` 与 `vite-tsconfig-paths`；
   - 引入 `standardDecoratorPlugin()`（来自 [`vendor/dsh/vitest.shared.ts`](../../../vendor/dsh/vitest.shared.ts)）与 `--no-webstorage` `execArgv`；
   - `pool: 'threads'` 切换为 `pool: 'forks'`（对齐上游规避 Node 24 CJS lexer 崩溃），保留 `maxWorkers: defaultMaxWorkers`（BUG-406）；
   - `test.include` 扩展为 `['tests/**/*.spec.{ts,tsx}']`（对应更新 [`tests/repo/structure/layering.spec.ts:87`](../../../tests/repo/structure/layering.spec.ts) 的断言字符串！）；
   - `test.coverage.include` 扩展为 `['packages/company-pack/src/**/*.{ts,tsx}', 'tools/lib/**/*.{ts,mjs}', 'checks/lib/*.{ts,mjs}', 'probes/lib/*.{ts,mjs}']`。
2. **新建隔离的 `vitest.checks.config.ts` 收编门禁自测**：
   - **核心红线**：`19` 份 `tests/checks/*.test.mjs` 中有 `9` 份使用 `node:child_process`，[`layering.spec.ts`](../../../tests/repo/structure/layering.spec.ts) 严禁 `node:child_process` 进 `pnpm test` (`vitest.config.ts`)！
   - 新建 `vitest.checks.config.ts`（`pool: 'forks'`、`execArgv: ['--no-webstorage']`、`include: ['tests/checks/**/*.test.ts']`、`maxWorkers` 沿用并发上限），由 `pnpm test:checks` 执行；
   - 在 `layering.spec.ts` 更新对 `vitest*.config.*` 的检查逻辑，明确允许 `vitest.checks.config.ts` 仅含 `tests/checks/**/*.test.ts` 且不得包含 `checks/`/`probes/`/`tools/` 驱动。
3. **迁移 19 份 `tests/checks/*.test.mjs` + 3 份 `tests/support/*.mjs` 为 `.ts`**：
   - 将 `tests/support/{content-worlds,keyless-imports,mutation}.mjs` 迁为 `.ts`（更新全仓消费方导入路径，如 `layering.spec.ts`、`face-boundaries.spec.ts` 等）；
   - 将 19 份 `tests/checks/*.test.mjs` 迁为 `.test.ts`（保留 `node:assert/strict` 零断言误改，将 `node:test` `describe`/`it`/`test` 替换为 `vitest` 导入，适配 `dev-instance-and-probe.test.mjs` 唯一 1 处 `t.test` 嵌套用例）；
   - 将 `vitest.checks.config.ts` 与 19 份 `.test.ts` 纳管进 `tsconfig.scripts.json` 与 `oxlint`；
   - 退役原 `run-check-tests` 跑器（同步清理 [`checks/gates/naming-contract.mjs`](../../../checks/gates/naming-contract.mjs) 对 `.test.mjs` 的硬编码，兼容 `.test.ts`，并刷新 `checks/INDEX.generated.md` 与 `checks/gates/retired-path.mjs`）。

### Step 6 · 严守 `MAX_GATES = 72`，将 7 项停血/结构守卫并入既有 Owner
> **铁律**：[`gate-wiring.mjs`](../../../checks/gates/gate-wiring.mjs) 锁死 `MAX_GATES = 72`，绝不新建第 73 个门禁文件！同时更新 `naming-contract.mjs`、`gate-wiring.mjs`、`script-index.mjs`、`checks-index.mjs`、`asset-lanes.mjs`、`script-port.mjs`、`script-triggers.mjs` 使其同时识别 `.mjs` 与 `.ts`（为卡 3 平滑铺路）。

1. **并入 [`checks/gates/naming-contract.mjs`](../../../checks/gates/naming-contract.mjs)（+ `checks/gates/lib/` 闭集基线 JSON）——「零新增 `.mjs` 语言纪律守卫」**：
   - 登记 §3 闭集的 **5 项永久例外**（`prepack-check.mjs`、`hooks-install.mjs`、`verdict-hash.mjs`、`dev-tab-diag/{index,client}.js`、`.sh`/hooks）与 **248 份存量过渡维护脚本 `.mjs` 清单**（注意：卡 1 已把 `markdown-shape-core.js`、19 份 `tests/checks/*.test.mjs`、3 份 `tests/support/*.mjs` 清零，**绝不进过渡白名单**）；
   - **双向严格检查**：发现工作树（`git ls-files --cached --others --exclude-standard`，排除 `vendor/`、`node_modules/`、`runtime/`、`_dist/`）内存在白名单外 `.mjs`/`.js` **立即判红**；存量白名单内某脚本已转 `.ts`/删除但未从基线删除 **同样判红**（防基线说谎）。
2. **并入 [`checks/lib/company-static-audit.mjs`](../../../checks/lib/company-static-audit.mjs)（+ `checks/lib/` 指纹基线 JSON）——3 项语义/AST 守卫**：
   - **R3 升级 `verify-no-unknown-casts`**：复用 `ts.createSourceFile` AST 词法 token SHA-256 指纹（精确对齐 [`verify-no-unknown-casts.ts`](../../../vendor/dsh/scripts/verify-no-unknown-casts.ts)），扫描全仓源与测试（排除 `vendor/`、`notes/archived/`、`packages/company-pack/lib/**`），覆盖 `as unknown` / `<unknown>` / 联合 `unknown`；冻结当前 `275` 处 / `105` 文件存量至 `checks/lib/` 基线 JSON，禁止任何新增并支持 `--prune` 只减不增；
   - **新增 R6a `verify-plugin-entry-exports`**：复用已加载的双 `tsconfig` `ts.Program` 与 `TypeChecker`，对齐 [`verify-plugin-entry-exports.ts`](../../../vendor/dsh/scripts/verify-plugin-entry-exports.ts) 验证 `packages/company-pack/src/index.ts` 与 `src/client/index.ts` 只导出 `{ name, inject, Config, apply }`、类型及继承 Cordis `Service`/`Error` 的类，零 `export default`（当前 **0 债务**直接锁死）；
   - **新增 R6b `verify-export-jsdoc`**：对齐 [`verify-export-jsdoc.ts`](../../../vendor/dsh/scripts/verify-export-jsdoc.ts) `restrictedPackages` 语义——因 [`packages/company-pack/package.json`](../../../packages/company-pack/package.json) 的 `exports` 未暴露 `./src/*`，仅检查对外公开导出入口（如 `HostConfig`/`apply` 等，豁免 `name`/`inject`/`Config`/`apply`/`reusable` 协议槽），不强迫内部模块写 JSDoc。
3. **并入 [`checks/gates/src-layering.mjs`](../../../checks/gates/src-layering.mjs)（+ `checks/gates/lib/` 跨域基线 JSON）——`verify-client-domain-graph` 止血线**：
   - 在现有 `host / lib / client` 粗分层检查之后，同文件追加 `src/client/` 内部三层拓扑校验（Layer 0 `contract/` ← Layer 1 `<domain>/` ← Layer 2 `index.ts`/`apply.ts`），冻结当前实测的 **151 条跨兄弟域导入边**（存量键精确到 `fromFile -> resolvedTarget`），**当天阻断任何第 152 条新跨域边或新顶层反向边**；当某条旧边在卡 2 修复消失却未从基线删掉时同样判红（棘轮只减不增）。
4. **并入 [`checks/gates/pack-shape.mjs`](../../../checks/gates/pack-shape.mjs) + [`checks/lanes/release.entry.mjs`](../../../checks/lanes/release.entry.mjs)——`verify-node-next-types`**：
   - 在 `pack-shape.mjs` 中：当 `packages/company-pack/lib/**` 已构建存在时，扫描其 `.d.ts` 中全部相对引用必须显式带扩展名（0 处缺失）；
   - 在 `release.entry.mjs` 隔离安装烟测中：增跑临时外部 `NodeNext` 项目（`module: 'NodeNext'`, `moduleResolution: 'NodeNext'`, `skipLibCheck: true`）`import` 并 `tsc --noEmit` 编译验证 `dsh-company-pack` 与 `dsh-company-pack/client`。

### Step 7 · 同步常驻文档（严守 `doc-budget.mjs` 与 `bare-path.mjs`）
1. 在 [`docs/testing.md`](../../../docs/testing.md)、[`docs/policy.md`](../../../docs/policy.md)、[`docs/guides/dev-loop.md`](../../../docs/guides/dev-loop.md)、[`packages/company-pack/AGENTS.md`](../../../packages/company-pack/AGENTS.md) 更新测试统一（Vitest + `vitest.checks.config.ts`）、`oxlint` type-aware / `pre-commit`、语言闭集例外与结构反膨胀规则指针；
2. 在 [`docs/reference/external.md`](../../../docs/reference/external.md) 登记本次借鉴来源（仅代码跨度或 URL，禁相对链接）；
3. 跑索引生成命令刷新 `checks/INDEX.generated.md` 与 `docs/reference/package-catalog.generated.md`，确认全部受预算文档满足 `doc-budget`（headroom >= 5%、slack <= 20%、单行 <= 350 字符）。

### Step 8 · 逐项先红后绿负例留证 + 全链回归 + P5 独立盲审
1. 为 7 项新/升级守卫全部补齐 `.spec.ts` / `.test.ts` 与真实红→绿负例留证（测试：临时注入新 `.mjs`、新 `as unknown`、新 `index.ts` 多余导出或 `export default`、新 `src/client/` 跨兄弟域引用、缺失扩展名 `.d.ts`、`no-floating-promises`、>140 字符代码行、`60tok/6L` 重复块均必红，清理即绿）；
2. 运行全链验收（见验收标准表）；
3. 拉起无历史上下文独立只读 `research` 子代理按 [policy.md §P5](../../../docs/policy.md) 四件套盲审，清零 Blocker 后落 Note 归档。

---

## 方案与取舍

- **为什么保留根 [`tsconfig.json`](../../../tsconfig.json) 而新建 `tsconfig.scripts.json`**：根 `tsconfig.json` 承担 `pnpm dsh` 走 `tsx` 解析 `vendor/dsh` 源码面的作用，不可清空其 `paths`；维护脚本需 `paths: {}` + `types: ["node"]` 消费构建/隔离类型，因此拆设 `tsconfig.scripts.json` 既保源码启动又不污染产品编译面。
- **为什么 `tests/checks/*.test.ts` 用独立 `vitest.checks.config.ts`**：9/19 门禁自测依赖 `node:child_process` 测真 CLI/git/hook 行为，[`layering.spec.ts`](../../../tests/repo/structure/layering.spec.ts) 禁止子进程进入 `pnpm test` keyless 层。独立 Vitest 配置同时兑现「100% 统一 Vitest 4 + TS」与「`pnpm test` 保持秒级无子进程」两条约束。
- **为什么在 `naming-contract`/`company-static-audit`/`src-layering`/`pack-shape` 内合入 7 项守卫**：严格遵守 [`policy.md §P2`](../../../docs/policy.md) `MAX_GATES = 72` 封顶，不让门禁文件数膨胀。

---

## 事实与读者

- **事实（新增/修改）**：`.oxlintrc.json`、`.oxlintrc.staged.json`、`.githooks/pre-commit`、`.jscpd.json`、`tsconfig.scripts.json`、`vitest.config.ts`、`vitest.checks.config.ts`、`src/lib/docs/markdown-shape-core.ts`（`packages/company-pack` 内）、347+19 份 TS 源码与测试清理、既有门禁/静态审计与基线 JSON、常驻文档与 Note。
- **唯一入口**：`.oxlintrc.json`（Lint 规则）、`vitest.config.ts` + `vitest.checks.config.ts`（测试跑器）、`checks/gates/naming-contract.mjs`（语言闭集）、`checks/lib/company-static-audit.mjs`（AST 静态审计）、`checks/gates/src-layering.mjs`（域分层）。
- **读载体 / 写载体**：开发者与 CI 经 `pnpm lint` / `pnpm dup` / `pnpm typecheck` / `pnpm test` / `pnpm test:checks` / `pnpm verify` / `.githooks/pre-commit` 读取与验证；存量棘轮只减不增。
- **环境坏法**：`.oxlintrc.json` 绝不可写 `**/lib/**`（否则漏掉 `src/lib` 与 `tools/lib`）；`tsgolint` 必须命中正确的 `tsconfig`（否则将 `node:fs` 误报成 18k+ `no-unsafe-*` 假阳）；`vendor/dsh/` 保持 0 字节改动。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm typecheck` | 包双编译面 + 四套 `tsconfig.test-*` + 新增 `tsconfig.scripts.json` 全路 0 错，`allowJs` 在 `tsconfig.{host,client}.json` 已关闭 | `markdown-shape-core` 导入错位或脚本类型断口导致 `tsc` 报错 |
| `pnpm lint && pnpm dup` | `oxlint`（`typeAware: true` + `sonarjs` + `@stylistic/max-len: 140` + `react-hooks`）在 `src/`（含 9 处 floating-promise、3 处 `sonarjs`、79 `no-unsafe-*`）与 `tests/` 全绿 0 warnings/0 errors；`jscpd`（`60tok/6L`）`packages/company-pack/src/` 0 克隆 | 人为留下未 `await` Promise、>140 字符单行或 6 行复制代码块时立即判红 |
| `pnpm test && pnpm test:checks` | `vitest.config.ts`（`pool: 'forks'`）跑全全部 `.spec.ts` 全绿；`vitest.checks.config.ts` 跑全 19 份 `tests/checks/*.test.ts` 全绿；`layering.spec.ts` 与 `typecheck-coverage-claim.spec.ts` 全绿 | 任一检查测试仍留在 `.mjs` 或 `tests/**/*.spec.ts` 混入 `child_process` 时红灯 |
| `pnpm verify` | `72/72` 全绿（不超 `MAX_GATES = 72`）；新并入的零新增 `.mjs`、275 处 `as unknown` AST 指纹、`verify-plugin-entry-exports`、`verify-export-jsdoc`、151 条冻结的 `verify-client-domain-graph` 与 `verify-node-next-types` 各自具备真实负例且均通过；`git -C vendor/dsh status --porcelain` 为空 | 新增未登记 `.mjs`、新增 `as unknown`、新增 `src/index.ts` 多余导出或新增 `src/client/` 跨域边时 `pnpm verify` 立即失败 |
| `pnpm coverage:ratchet` | 全仓覆盖率棘轮 PASS，无因 `markdown-shape-core.js -> .ts` 或 `tests/support` 改名引起的覆盖率回退 | 未用 `--rename` 或覆盖率低于基线时报错拦截 |

---

## 关闭条件

全部验收标准达标、7 项守卫实树造红→绿证伪留证齐备、经 [policy.md §P5](../../../docs/policy.md) 独立只读子代理盲审（`f7c56fb5-2599-4563-81b4-72906a3972df`）0 Blocker 并落成 `notes/implemented/process/` Note 后，同变更更新卡头并归档。

## 落地证据

- **关键改动面**：`package.json`、`pnpm-lock.yaml`、`.oxlintrc.json`、`.oxlintrc.staged.json`、`.jscpd.json`、`.githooks/pre-commit`、`tsconfig.json`、`tsconfig.scripts.json`、`vitest.config.ts`、`vitest.checks.config.ts`、`packages/company-pack/tsconfig.{host,client}.json`、`packages/company-pack/src/**`、`checks/{audit,gates,lib,lanes}/**`（零改 `MAX_GATES = 72`）、`tests/checks/*.test.ts`（19 份迁移 + `notes-archive-seal.test.ts` 全 10 例）、`tests/support/{content-worlds,keyless-imports,mutation}.ts`、`docs/{testing,policy}.md`、`docs/guides/dev-loop.md`、`docs/reference/external.md`、`packages/company-pack/AGENTS.md`、`notes/implemented/process/2026-12-08-ts-align-phase1-toolchain-lint-guards.md`（及双向回链 `2026-11-27` / `2026-11-13`）。
- **实树 prove-it-red（7 项守卫全部造红→还原→复绿）**：`naming-contract` 临时 `.mjs`、`company-static-audit --strict`（`R3:no-unknown-casts`、`R6a:plugin-entry-exports`、`R6b:export-jsdoc`）、`src-layering` `client` 跨兄弟域引用、`pack-shape` 无扩展名 `.d.ts` 引用、`pnpm lint` `any` 诊断与 `pnpm dup` 6 行重复块均精确命中对应红灯报错，还原清理后全绿。
- **全链验收与 P5 盲审**：`pnpm typecheck`（6 路零错）、`pnpm lint`（569 文件 0 warnings / 0 errors）、`pnpm dup`（264 文件 0 clones）、`node checks/audit/company-static-audit.mjs --strict`（208 文件 0 violations）、`pnpm test`（335/335 文件，3,535/3,535 用例）、`pnpm test:checks`（19/19 文件，176/176 用例 + 归档后全绿复验）、`pnpm verify`（72/72 全绿）、`pnpm notes:audit --strict`（死路径 0 / 孤儿 0 / 收据 0）、`pnpm coverage:ratchet`（290/290 PASS）、`node checks/lanes/generative.e2e.mjs`、`source tools/dev/env.sh && node checks/lanes/release.entry.mjs`（ALL PASS，含外部 `NodeNext` `tsc --noEmit`）、`pnpm smoke:fast`（4/4 PASS）；`git -C vendor/dsh status --porcelain` 与 `git diff --name-only vendor/dsh` 均为空；P5 盲审 `f7c56fb5-2599-4563-81b4-72906a3972df` 二轮确认 `BLOCKER: 0 / VERDICT: APPROVE`。
