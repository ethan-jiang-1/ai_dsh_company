# Agent Note: 12 维健康度全绿收口（M1–M5 · 0.11.12）

Status: implemented
Archived: 2026-11-30

> （2026-11-30）

> 关联：接续 [13 维接手全绿 Note](2026-11-28-all-green-13d-readiness-closure.md) 与 [Eval Wave 4 Note](../testing/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md)，纳入 [D77](../../../docs/decisions.md#d77)。

## 决定

针对 12 维只读接手诊断基线（26/36 · 1 红 8 黄 · 开发评级 B · 发布有缺口），分 M1–M5 落地 6 项结构性决定并发布 `0.11.12`：

1. **冷启动与安装手册单源对齐（维 5 / 维 7）**：全仓改用 `pnpm run setup`（规避 pnpm v11 内建 `pnpm setup` 遮蔽），在既有门禁 [command-refs.mjs](../../../checks/gates/command-refs.mjs) 拦截被内建遮蔽的裸命令；在 [AGENTS.md](../../../AGENTS.md) / [bootstrap.md](../../../docs/guides/bootstrap.md) / [repo-handoff.md](../../../docs/guides/repo-handoff.md) 前置披露 verify-only 依赖与 macOS 认证边界；在 [release-ready.mjs](../../../checks/gates/release-ready.mjs) 锁定根 `README.md` `engines.dsh` 与 `package.json` 一致，并拦截 `ui-plugin-manager: disabled` 状态下旧 Plugins 页重启验装文案。
2. **发布 tarball 净化（维 2）**：[shipped-shape.mjs](../../../tools/lib/release/shipped-shape.mjs) 的 `sanitizePackage()` 在将 `README.shipped.md` 写入 `README.md` 后删除源模板，`checkShippedPackage()` 明确拒收 `package/README.shipped.md`（136 entries）。
3. **消除客户端与宿主模块级运行时单例 + 提升入口分支阈值（维 3 / 维 11）**：消除 `company-identity`、`deliverables-focus-store`、`compose-intent-store` 与培养语言模块全局（改用 `apply(ctx)` 实例仓与 `CultivationLanguageContext`），宿主 [runtime-guard.ts](../../../packages/company-pack/src/host/run-bundle/runtime-guard.ts) 统一经 `ctx.effect` 在 fiber 释放时复位 `write-gate`；在 [company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) 新增 `R5:no-client-module-singleton` 静态阻断；将 [vitest.config.ts](../../../vitest.config.ts) `packages/company-pack/src/client/index.ts` 下限从 `65/10` 提升至 `80/55`。
4. **常驻上下文瘦身与预算收紧（维 6）**：[AGENTS.md](../../../AGENTS.md) 从 `12,190B` 瘦身至 `8,164B`（上限 [doc-budget.mjs](../../../checks/gates/doc-budget.mjs) 收紧至 `8,192B`）；精简 `ceo`（`4,485B → 2,845B`）与 `vp-eng`（`4,061B → 2,195B`）persona 中与注入合同/技能重复的散文，[handbook-budget.mjs](../../../checks/gates/handbook-budget.mjs) 同步收紧 `PERSONA_MAX_BYTES = 3,328` 与 `ROLE_RESIDENT_MAX_BYTES = 21,248`（实测 `19,211B`），并无 key 刷新受影响的 2 条 replay sidecar。
5. **资产代谢与门禁总数封顶（维 8）**：退役长期无对象的 `replay-ui-freshness` 门禁（`pnpm verify` 降为 74 门 / 0 SKIP），在 [gate-wiring.mjs](../../../checks/gates/gate-wiring.mjs) 硬锁 `MAX_GATES = 74`（落实 [policy.md §P2](../../../docs/policy.md)）；将已耗脚本归档至 [tools/archive/candidate-scan-eval.mjs](../../../tools/archive/candidate-scan-eval.mjs)（`checks/` 下零已耗脚本）；将 2026-11-12 已交付的两篇双语 RFC 毕业至 `notes/implemented/`。
6. **可观测性阻断棘轮与预期裁减分诊（维 12）**：清理 `src/index.ts` 与 `src/host/run-bundle/**` 共 7 处空 `catch`（`silentCatch: 51 → 44`），在 [company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs) 将 R4 `silentCatch`（上限 44）与 `failOpenUndefined`（上限 52）由只读统计升级为全仓扫描阻断棘轮；[preset.entry.mjs](../../../checks/lanes/preset.entry.mjs) 改为直接读取 `cordis.patch.yml` 的 `disabled: true` 行，将 5 条预期裁减引起的上游非关键 inject 悬空按 `INFO` 呈现，与真正异常的 `WARN` 分离。

## 状态事实与载体

- **事实**：① 命令遮蔽与发布文档口径；② 发布包 136 条目净化清单；③ 客户端/宿主实例隔离边界与 `R5`/`R4` 静态不变量；④ 根入口与角色常驻字节预算；⑤ 74 门禁封顶与 0 SKIP 形态。
- **唯一入口**：[command-refs.mjs](../../../checks/gates/command-refs.mjs)、[release-ready.mjs](../../../checks/gates/release-ready.mjs)、[shipped-shape.mjs](../../../tools/lib/release/shipped-shape.mjs)、[company-static-audit.mjs](../../../checks/lib/company-static-audit.mjs)、[doc-budget.mjs](../../../checks/gates/doc-budget.mjs)、[handbook-budget.mjs](../../../checks/gates/handbook-budget.mjs)、[gate-wiring.mjs](../../../checks/gates/gate-wiring.mjs)。
- **读载体**：`pnpm verify`、`pnpm lint`、`pnpm test`、`pnpm test:checks`、`pnpm coverage:ratchet`、`pnpm release --verify`、`checks/lanes/preset.entry.mjs`。
- **写载体**：上述门禁/审计与 `packages/company-pack/src/**`、`packages/company-pack/presets/{ceo,vp-eng}/agent.cordis.yml`、`AGENTS.md`、`tools/lib/release/shipped-shape.mjs`。

## 备选方案

- **新增独立门禁文件承载 M1/M4 规则**：违背 [policy.md §P2](../../../docs/policy.md) 门禁只降不升约束；改将全部新规则并入既有 owner 门禁（`command-refs` / `release-ready` / `gate-wiring` / `company-static-audit`），同时退役无对象的 `replay-ui-freshness` 使门禁总数净降为 `74`。
- **为保留旧单测签名继续导出 `cultivation-copy` 模块全局状态**：会使多会话或 HMR 热重载下 `zh`/`en` 互相污染；改用 `CultivationLanguageContext` + 纯函数 `cultivationCopyFor(language)`，并用 `R5:no-client-module-singleton` 机械封死回退路径。
- **原地保留 `candidate-scan-eval.mjs` 在 `checks/audit/` 靠例外表豁免**：使活跃 judge 树长期滞留已耗资产；按 `tools/archive/` 既有归档惯例移入 `tools/archive/candidate-scan-eval.mjs` 既保留可复跑能力又清空 `checks/` 活跃面。
- **在 `preset.entry.mjs` 中硬编码被禁插件名列表**：构成第二事实源；改直接通过 `loadCordisYaml` 读取 `packages/company-pack/cordis.patch.yml` 的 `disabled: true` 行实现单源分诊。

## 后果

- `pnpm verify` 达到 **74/74 ALL PASS、0 SKIP**，任何新增门禁文件超过 74 或未接线均自动阻断。
- 客户端跨插件实例/HMR 不再共享可变模块状态，宿主 `prepareCompanyRuntime` 在 fiber 释放时必定复位 `write-gate`。
- 新人按 [AGENTS.md](../../../AGENTS.md) / [bootstrap.md](../../../docs/guides/bootstrap.md) 执行 `pnpm run setup` 不再被 pnpm v11 内建命令截胡；`0.11.12` tarball（136 entries）无 `README.shipped.md` 源模板残留。
- `vendor/dsh/` 保持零字节改动（钉 `dsh-v0.2.1-rc.5` @ `b830ec95`）。

## 验证

| 检查项 | 命令 | 层 / 失败类 / 负控（见过红） | 结果 |
|---|---|---|---|
| M1 门禁负控（裸 `pnpm setup` + README 口径） | `pnpm test:checks` | 结构 / 文档与指针 / 红已见（`gates-negative.test.mjs` 植入裸 `pnpm setup`、`<0.3.0` 与旧 Plugins 页验装文案均红） | **13 PASS / 0 FAIL** |
| M2 tarball 净化负控 | `pnpm release:shape` + `pnpm vitest run tests/repo/release/shipped-shape.spec.ts` | 打包契约 / 导出形态 / 红已见（旧 `0.11.11` tarball 触发 `shipped-shape FAIL README: 发布包不应携带源模板 README.shipped.md`） | **PASS**（`0.11.12` 136 entries，零 `README.shipped.md`） |
| M3 单例静态门 + 覆盖率棘轮 + 宿主释放 | `pnpm lint` + `pnpm typecheck` + `pnpm coverage:ratchet` | 静态 AST + client/host 单测 / 生命周期 / 红已见（`company-static-audit.spec.ts` 拦截顶层 `let`/`var`/`create*Store()`；M3 独立盲审抓出 5 处覆盖率基线回归并全数修绿） | **0 lint errors、0 violations、296/296 files (2968 tests)、253 文件覆盖率棘轮 PASS** |
| M4 上下文瘦身 + 门禁封顶 + R4 阻断棘轮 | `pnpm verify` + `pnpm test:checks` + `pnpm dup` + `pnpm notes:audit --strict` | 结构 + 静态 AST / 文档与指针 + 生命周期 / 红已见（`gate-wiring` 植入第 75 门红；`company-static-audit.spec.ts` R4 超上限红） | **74/74 ALL PASS（0 SKIP）、0 clones、0 孤岛/死路径** |
| M5 活体挂载 + 浏览器 + 5 场景回放 + 全量发布验收 | `source tools/dev/env.sh && pnpm release --verify` + `node checks/lanes/ui-scene.entry.mjs --isolated --expected` | 真挂载 + 真浏览器 + keyless 回放 / 配置组合 + client UI + 模型可见文本 / 红已见（瘦身 persona 后 `company-handbook-smoke` sidecar 先报红，经 `--refresh` 同步并保留 workspace oracle 零 diff） | **ALL PASS**（`verify`、`coverage:ratchet`、`release-smoke`、`company-entry-smoke`、`client-load-smoke`、`preset-smoke` 0 WARN、`replay-smoke` 5/5、`present-catalog-smoke`、`ui-scene` 2 页签金样一致） |

## 未覆盖轴

- [policy] 正式 `npm publish` 与托管 `market-index.json` 仍按人工交接闸门保留 `market-index.staged.json`（不自动推 npm） → `docs/guides/publish-handoff.md`
- [environment-gap] 非 macOS 平台（Linux/Windows）的 `vendor/dsh` 全量 native 构建未在当前 macOS 主机复测，已在冷启动文档前置披露 → `docs/guides/bootstrap.md`
- [policy] 客户端 `packages/company-pack/src/client/ux/workshop-sessions.ts` 保留瞬态 `SessionId`-keyed `Set` 登记簿（随组件卸载自动清理，不持有跨实例业务状态），不在本次 4 项业务单例改造范围内 → `packages/company-pack/src/client/ux/workshop-sessions.ts`
- [unprovable] 真实模型端到端自然语言行为漂移（需在线 `DEEPSEEK_API_KEY` 与多轮采样）不由 keyless 车道证明，归 opt-in 漂移评估底座 → `.github/workflows/drift-eval.yml`
