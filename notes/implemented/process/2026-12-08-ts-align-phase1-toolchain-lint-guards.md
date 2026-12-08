# Agent Note: TypeScript 工程化对齐第一阶段：type-aware oxlint、jscpd、7 项守卫与 tests/checks Vitest 收敛

Status: implemented

> Owns: `checks/audit/oxlint-check.ts`
> Pin: `naming-contract`
> Supersedes: 部分 notes/implemented/process/2026-11-27-prepush-fast-path-and-test-budget.md

> **被部分取代**：[2026-12-08-ts-align-phase3-scripts-convergence-and-tier-a-closure](2026-12-08-ts-align-phase3-scripts-convergence-and-tier-a-closure.md) 接手第 1 项与第 3 项首条的过渡态（`js-mjs-allowlist.json` 的 `transitional` 248 条存量 `.mjs` 已全部迁 `.ts` 并清空；`.jscpd.json` 扩到全仓维护脚本）。

> **部分取代**：[2026-11-27-prepush-fast-path-and-test-budget](2026-11-27-prepush-fast-path-and-test-budget.md) 第 4 项末端（`tests/checks/*.test.*` 从原 `.test.mjs` / 混合节点运行时全面迁入类型化 `tests/checks/*.test.ts` 与统一 `vitest.checks.config.ts`，并补齐 type-aware `oxlint` + `jscpd` 与 7 项结构/类型守卫）；[2026-11-13-suffix-lane-alignment](../testing/2026-11-13-suffix-lane-alignment.md) 第 1 项与第 4 项末端（`tests/checks/*.test.ts` 正式成为唯一门禁自测后缀，并纳入 `tsconfig.scripts.json` 与增量门禁预算）。

## 问题

`vendor/dsh/` 已形成 `oxlint --type-aware`（含禁用 `@typescript-eslint/no-explicit-any` 与未绑定方法检测）、`jscpd` 零克隆门、零新增 `.mjs` 闭集锁、`no-unknown-casts`、`client` 域无环与 `NodeNext` 导出类型守卫、`plugin-entry-exports` / `export-jsdoc` 及全 Vitest 测试栈；而本仓原存在 `oxlint` 非 type-aware 盲区、`as unknown` 与 test type-escape 累积、跨模块微复制、门禁测试 `.test.mjs` 游离于 TypeScript 编译面之外等工程漂移风险。需在不破坏 `vendor/dsh/` 只读红线与不突破 `MAX_GATES = 72` 封顶的前提下，将上述静态护栏与测试收口落地。

## 决定

1. **工具链与脚本边界扩展**：升级本地静态检查链，使 `.oxlintrc.json` 对齐 `vendor/dsh/.oxlintrc.json` 启用 `typeAware: true` 与严格插件/TypeScript 规则（由 `checks/audit/oxlint-check.ts` 执行，排除 `packages/company-pack/lib/**`、已关闭 `vendor/` 与未迁过渡区）；新增 `.jscpd.json` 零重复检测（`pnpm dup`）；新增 `tsconfig.scripts.json` 覆盖剩余 `.ts` 工具脚本与 `tests/checks/**/*.test.ts` 并加入 `pnpm typecheck`。
2. **门禁测试迁入 TypeScript + 统一 Vitest**：将 `tests/checks/*.test.mjs` 全部迁移为 `tests/checks/*.test.ts`（保留原有断言并补充回归用例），由 `vitest.checks.config.ts` 独立编排执行、`tsconfig.scripts.json` 纳入类型校验。
3. **7 项防漂移守卫共栖于既有门禁（零突破 `MAX_GATES = 72`）**：
   - 零新增 `.mjs/.js/.cjs` 闭集双向白名单（`checks/gates/lib/js-mjs-allowlist.json`，新增即红、已迁未删即红）并入 `checks/gates/naming-contract.ts`；
   - `client` 域强分层依赖图校验并入 `checks/gates/src-layering.ts` + `checks/lib/src-layering.ts`；
   - `NodeNext` 类型解析与包导出契约检查并入 `checks/gates/pack-shape.ts`（与 `checks/lanes/release.entry.ts` 外部 `NodeNext` 消费编译）；
   - `R3:no-unknown-casts`、`R6a:plugin-entry-exports`（函数式插件入口禁 `export default`）、`R6b:export-jsdoc`（公开导出须带 JSDoc）并入 `checks/lib/company-static-audit.ts`（保留既有 `R3:test-type-escape-ratchet` 与 `checks/lib/static-audit-baselines.json`）；
   - 以上校验统一纳入 `checks/pre-push-surfaces.ts` 按面调度，不放水既有 `checks/lib/coverage-baseline.json` 与 `checks/lib/static-audit-baselines.json`。
4. **清除违规与覆盖率棘轮收口**：按新 type-aware `oxlint`、`jscpd` 与 R3/R6 规则清除 `packages/company-pack/src/` 与 `tests/` 全部违规（`no-floating-promises`、`sonarjs`、`unbound-method`、`no-unsafe-*`、`@stylistic`、`no-unknown-casts`、插件入口签名/导出 JSDoc，并严守 `failOpenUndefined` 与 `testAsNever`/`testAsUnknownAs` 现有棘轮不增量）与覆盖率回退，使全仓覆盖棘轮零失败收口。

## 备选方案

- **另建独立门禁模块（新增 5–7 个 `checks/gates/*.mjs`）**：会直接撞破 `docs/policy.md §P2` 的 `MAX_GATES = 72` 只降不升棘轮，且分散「命名 / 分层 / 包形态 / 静态审计」单一事实 owner，予以否决。
- **直接放宽 `.oxlintrc.json` 或下调 `checks/lib/coverage-baseline.json`**：会把工程迁移成本掩盖为永久技术债，违背 `docs/testing.md` 反假绿铁律，予以否决。
- **保留 `tests/checks/*.test.mjs` 与独立跑器**：导致门禁自测长期处于 `tsc --noEmit` 盲区并维护两套测试设施，不符合第一阶段工具链收敛目标，予以否决。

## 后果

- **买到**：`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test:checks` 与 `pnpm verify` 构成与 `vendor/dsh/` 同口径的编译 + 静态 + 结构闭环；新建 `.mjs/.js` 文件、`client` 域环依赖、`export default` 插件入口及未受控 `as unknown` / 无 JSDoc 导出在进入提交前即被机械阻断；卡 2 与卡 3 获得安全的类型重构护栏。
- **付出与过渡成本**：维护者改动 `packages/company-pack/src/` 与 `tests/` 时必须严格遵守 type-aware 规则（不得新增 `as never` / `as unknown` 或未绑定方法引用）；零新增 `.mjs/.js` 闭集白名单 `checks/gates/lib/js-mjs-allowlist.json` 现只剩 5 项永久例外（`transitional` 已清空，见 Phase 3 Note）；`tsconfig.scripts.json` 显式排除 `vitest*.config.ts`（两者导入只读的 `vendor/dsh/vitest.shared.ts` 会在 `exactOptionalPropertyTypes: true` 下触发上游 `TS2375`）；Client 侧 CSS Modules 与域分层由 Phase 2 Note 接手。

## 验证

- **编译与类型覆盖**：`pnpm typecheck` 对齐 `packages/company-pack`、`tsconfig.test-{client,company,harness,vendor-bridge}.json` 与 `tsconfig.scripts.json`；任何类型错误或缺漏脚本即红。
- **静态 lint、重复与审计守卫**：`pnpm lint`（`checks/audit/oxlint-check.ts`）、`pnpm dup`（`.jscpd.json`）与 `tsx checks/audit/company-static-audit.ts --strict`；红形态分别为未绑定方法/类型规则报错、重复克隆、以及 `R3:no-unknown-casts` / `R3:test-type-escape-ratchet` / `R6a:plugin-entry-exports` / `R6b:export-jsdoc` 违规阻断。
- **门禁与结构契约**：`pnpm verify`、`pnpm test:checks`、`pnpm test`、`pnpm coverage:ratchet` 与 `pnpm notes:audit --strict`；红形态分别为 `naming-contract`（闭集白名单漂移）、`src-layering`（`client` 域环依赖）、`pack-shape`（`NodeNext` 类型解析失败）、门禁单测失败及覆盖率低于基线报错。
- **真入口与回归边界**：`tsx checks/lanes/generative.e2e.ts`、`tsx checks/lanes/release.entry.ts` 与 `pnpm smoke:fast`；对应端到端与发布形态回归时直接报错。

## 口径校准（2026-12-08 审计后）

> 清扫记录与证据 = [三卡落地后审计清扫](2026-12-08-ts-align-post-audit-hygiene-sweep.md)。卡面已归档冻结，下列以本 Note 为准。

- `R3:no-unknown-casts` 基线：卡文写「冻结当前 275 处 / 105 文件」，**实际交付冻结 240 处 / 97 文件**（现 235 / 95，棘轮只降）；275/105 是清理前的测量值。
- 「7 项守卫」按**落点**计 7（零新增 `.mjs` 闭集、`R3`、`R6a`、`R6b`、client 域图、`pack-shape` 的 NodeNext、`release.entry` 的外部 NodeNext 编译）；按**组**计只有 6 条。
- `tsconfig.scripts.json` 实际只纳 `.ts` 面（`allowJs: true` 是过渡余量），并**显式排除** `vitest*.config.ts`（上游 `vitest.shared.ts` 在 `exactOptionalPropertyTypes` 下报 `TS2375`）；卡文「纳管存量 `.mjs` 与 `vitest*.config.ts`」未随实现修正。
- 测试放宽组未落地卡文点名的 `react/globals`、`react/no-children-prop` 两条（当前 lint 全绿，无须放宽）；`lint:fix` / `lint:staged` 实际是 `checks/audit/oxlint-check.ts` wrapper（7 路 tsconfig + 两遍 fix），不是卡文的裸 `oxlint` 命令行。
- `docs/reference/package-catalog.generated.md` 在该提交无 diff（生成物本无变化，无法证明跑过生成命令）。

> **后续校准**：[2026-12-08-ts-align-post-audit-hygiene-sweep](2026-12-08-ts-align-post-audit-hygiene-sweep.md)（数字回写、后缀守卫补洞、CI 门禁顺序修正）。
