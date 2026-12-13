# issues/ · 还没结束的问题

一文件一张卡。先找已有问题，用户点名后再推敲；缺陷记在 [bugs](../bugs/README.md)。流程与关闭条件在 [backlog 入口](../README.md)。

## 活跃清单

| 问题卡 | 状态 | 类型 | 毕业 | 摘要 |
|---|---|---|---|---|
| [CI vendor 产物缓存因符号链接循环 ENAMETOOLONG 静默零命中，且 --check 漏检 native 与全量导出](2026-12-13-ci-vendor-cache-silent-miss-and-precheck.md) | 待落地 | Task | 做 | `gh cache list` 实测 `vendor-full`/`vendor-types` 数为 0：`.github/workflows/ci.yml` 与 `.github/workflows/fresh-clone.yml` 的 `**` glob 触发 `ENAMETOOLONG` 静默失存；`tools/dev/setup.ts --check` 缺 `native/system` 与全量 workspace 导出校验；`ci.yml` `docs_only` 漏掉 `.agents/skills/**` 等 52/300 次提交（含 `d1cf12c0`）；`.github/workflows/drift-eval.yml` 缺缓存 |
| [本地收尾链路提速与冻结区重扫治理（verify 16.5s / typecheck 18–81s / 72 门全串行与重复扫描）](2026-12-13-verify-archive-rescan-and-serial-closing-cost.md) | 待落地 | Task | 做 | `pnpm verify`（16.55s）中 `bare-path` 倾倒 2,319 行 / 313 KB 冻结观察项耗 2.57s，`backlog-liveness` 重扫 1,108 份冻结归档、`md-links` 双扫全仓 290 文件、`fix-evidence` 重拉全历史 `git log`、`guard-red-record` 循环 `readdirSync` 718 次、`surface-coverage` 重编译正则 ~24 万次；`pnpm typecheck` 6 路串行（冷 81.25s / 热 18.21s），`pnpm lint` 串行 21.10s |
| [生成式测试台账行号耦合导致 40.7% 提交被迫同步（BUG-COVERAGE / CENSUS 尾税治理）](2026-12-13-generated-test-ledger-line-churn.md) | 待落地 | Task | 做 | `tests/BUG-COVERAGE.generated.md` 因锁定精确 `:line` 行号致近 300 次提交改写 122 次（40.7%，58 次阻断 CI `docs_only`），`tests/CENSUS.generated.md` 改写 55 次（18.3%）；建议去行号/去易变计数或退役受控生成物并保留全部实质棘轮 |
| [coverage:ratchet 并行 ECONNREFUSED localhost:3000 偶发崩溃根治（消除 BUG-665 单 worker 兜底）](2026-12-13-coverage-ratchet-parallel-localhost-3000-flake.md) | 待落地 | Task | 做 | `checks/audit/coverage-ratchet.ts` 保留 `BUG-665` 单 worker 重试兜底以掩盖未定位的 happy-dom `localhost:3000` unhandled rejection 并发崩溃；S4 已定位 `ui-open-in-app` `/open-in-app/apps` 未 stub、加 `setupFiles` fail-loud 守卫并拆重试后连续两轮并行棘轮通过 |

（2026-12-13 门禁 repo-closed 等价化、浅克隆显性告警、CI 前导缓存治理与摘除 Ubuntu CI 收敛 macOS-only 4 张治理卡已全部结案归档：`d8fd4e6b`/`30733341`/`46f4475d`/`68515abb`/`ecdc96bc`/`8bd01905`/`df238fd1`/`fa3f3a52` 落地 `checks/gates/lib/repo-closed.ts` 收口 `bare-path`/`retired-path`/`md-links`/`layout-block`、`retired-path`/`fix-evidence` 浅克隆 `WARN` + fail-closed、`tests/support/single-react.ts` Node `registerHooks` 钉住根 ReactDOM、`tools/dev/setup.ts --check-types` 与脱敏 `cli-entry-smoke`、单一 `ci-macos` 作业 + `docs_only` 快速通道 + `vendor-full` 缓存、`fresh-clone.yml` 全线 `macos-latest` 与 `tracked-portability` 保留，以及 `tools/lib/core/asset-lanes.ts` 收窄 `.github/**`；远端 `ci.yml` Run `49073010480`（`ci-macos`）与 `fresh-clone.yml` Run `49074160545` `install-verify` 已全绿，独立只读盲审 `72542051-bb57-44e5-824f-755e677dd261` VERDICT: APPROVE（blocker=0）；去向 = [repo-closed 门禁与 CI 治理 Note](../../notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md)，卡片见[归档 1](../_archive/settled_issues/2026-12-13-gates-verdict-depends-on-local-gitignored-residue.md) · [归档 2](../_archive/settled_issues/2026-12-13-shallow-clone-silently-drops-gate-faces.md) · [归档 3](../_archive/settled_issues/2026-12-13-ci-preamble-cost-and-path-scope.md) · [归档 4](../_archive/settled_issues/2026-12-13-retire-ubuntu-ci-macos-only.md)。）

（2026-12-11 开发态实验插件隔离加固、实例账本防串用与发布边界收口卡已结归档，并随末张活消费者同步整目录归档研究题 [dev-experimental-isolation-borrowing](../_archive/research/dev-experimental-isolation-borrowing/README.md)：零改 `vendor/dsh/`、`MAX_GATES = 72` 零新增门禁、`playwright-mcp` 白名单 + `optional: true` 保留——S1 在 `dev-instance.ts` / `window.ts` / `company.ts` 落地 `launchConfig` 启动签名与 overlay mtime 复用判据并封死 `--debug`/`--no-diag`/`--patch`/`--link`/`--workspace`/`--port` 双向静默串用；S2 在 `checks/gates/lib/experimental-packages.ts` 动态扫描 `vendor/dsh/packages/experimental/*/package.json`（含 21 个无 `experimental` 前缀包）并合入 `preset-row-deps`、`pack-shape`、`src-layering` 四口守卫，清理 `packages/company-pack/package.json`、`package.json` 与 `pnpm-lock.yaml` 残留的 `@deepseek-ai/dsh-tool-session-query`；S3 对齐 `run-ops.md`（移 `/export` 补 `window --detach --debug` 与 `captureFetch` 提示）、`debug.overlay.yml`、`web-window-ops/SKILL.md`、`release.md`（6→4 角色）与 `dev-product-parity.md`；真机 `--debug` → 普通启动 → 热复用 → `--stop`、11/11 `preset.entry`、`dev-instance.spec.ts`（9/9）、`test:checks`（195/195）与两轮独立只读 P5 盲审 `1c4bb749-93da-43a5-b934-cea4312b80d4` 终判 APPROVE（0 Blocker）；去向 = [隔离加固 Note](../../notes/implemented/process/2026-12-11-dev-experimental-isolation-hardening.md)，卡片见[归档](../_archive/settled_issues/2026-12-11-dev-experimental-isolation-hardening.md)。）

（2026-12-09 培养区改「班子卡下钻专页」+ 事故现场气泡卡已结归档：S1 座位机制（工坊会话随所选角色、只读视角退役、host 零改）+ S2 下钻专页（卡墙 ↔ 培养专页、药丸退场、卡上规矩 / 待批计数）+ S3 事故现场入口（划选「培养 CMO」+ 消息下按钮共用浮层、现场引文走 `--work=`、「先记一笔」进待批）+ S4 收口（只读文案退役、规矩库同源断言）；四个 commit `1c988740`/`7184c753`/`f46bcc40`/`8614ddad` + 终审修复，tests/client 972/972、verify 72/72、vendor 双零字节；两轮独立盲审（首轮 2B/3M/3M + 复核 1B）逐条清零终判 APPROVE；去向 = [培养下钻专页与事故现场入口 Note](../../notes/implemented/feature/2026-12-09-cultivation-drilldown-and-scene-bubble.md)，卡片见[归档](../_archive/settled_issues/2026-12-09-cultivation-drilldown-and-scene-bubble.md)，研究题随末张活消费者整目录迁入[研究归档](../_archive/research/README.md)。）

（2026-12-09 质量门禁债务天花板与入口指纹加固卡已结归档：零新增门禁（72/72）、零改 `vendor/dsh/`、零上调既有基线——A1 新增债务天花板 spec（JSON 上限只降不升 + 覆盖率地板总和下限 + 双 oxlint 配置全键指纹 + 全形态抑制格式）；A2 补零语料 / 零 client 半 / 台账 0 行 / `it.todo` 四处 fail-closed 与跳过改道；A3 把「每门一条可复现红配方」并入既有 `gate-wiring` 并为 4 门补真配方；A4 守卫→事故反查表与窗口具名守卫率（仅做账）；两轮独立只读盲审 4B/4M → 2B/2M 全部修复并实跑反证；去向 = [Note](../../notes/implemented/process/2026-12-09-quality-gate-debt-ceiling-and-fingerprint.md)，卡片见[归档](../_archive/settled_issues/2026-12-09-quality-gate-debt-ceiling-and-fingerprint.md)，研究题随唯一消费者整目录迁入[研究归档](../_archive/research/README.md)。）

（2026-12-08 TypeScript 工程化对齐阶段 3 卡 `[3/3 · Phase 3]` 已结归档：零改 `vendor/dsh/`、`MAX_GATES = 72` 零新增门禁、覆盖率与静态审计基线零降格——四锚落地 `e428ee12`/`390c8e45`/`8690d17b`/`48b67f99`：248 份过渡 `.mjs` 维护脚本（`tools/lib` 68 + `checks/` 135 + 剩余 `tools/` 34 + `probes/` 11）全部迁为严格可擦除 `.ts` 并以 `tsx` 自举控制面，`hooks-install.mjs` 剥离内部依赖零依赖自举，90 个覆盖率基线键 `--rename` 延续；`js-mjs-allowlist.json` `transitional` 清零、永久闭集锁死 5 项并补负例单测；`.jscpd.json` 扩至 `packages/company-pack/src`+`checks`+`tools`+`probes`，29 处克隆按面归属下沉（`tools/drivers/{cli-args,tsx-runner,report-outputs,note-archive-git}.ts`、`checks/{gates,lanes}/lib/` 共享实现、ci-security-gates `requireTargetDir` + MANIFEST 指纹同步）清零；Tier B 判决 = 不立卡（304 文件 / 77 件 100/100 / 227 件未满，其中 126 件仅差分支兜底、2 件仅差语句；仅 `session-log.ts`、`delegation-model.ts` 两个高扇出件登记优先补测）；独立只读 P5 盲审 APPROVE（0 Blocker / 0 Major）；去向 = [TS对齐阶段 3 Note](../../notes/implemented/process/2026-12-08-ts-align-phase3-scripts-convergence-and-tier-a-closure.md)，卡片见[归档](../_archive/settled_issues/2026-12-07-ts-align-03-maintenance-scripts-to-ts.md)，研究题随末张活消费者整目录迁入[研究归档](../_archive/research/README.md)。）

（2026-12-08 TypeScript 工程化对齐阶段 2 卡 `[2/3 · Phase 2]` 已结归档：零改 `vendor/dsh/`、`MAX_GATES = 72` 零新增门禁——`tsdown.config.ts` 接入 `lightningcss`（`[hash]_[local]` + `sourcemap: false` + `data-plugin="dsh-company-pack"`）与 `client-bundle.mjs` `.css` 指纹纳管；建立 Layer 0 `src/client/contract/`（吸收原 `data/`、`presence/`、`read-limits.ts`、`team-tool-keys.ts`），7 个互斥业务域通过依赖倒置由 Layer 2 `src/client/index.ts` 装配并永久清零全部 151 条跨域边与 10 对双向环（删空 `client-domain-graph-baseline.json`）；拆解 3,374L `styles.ts` 为 `ui/global.css` + 29 份 `*.module.css`（保 16 处 `@media (hover: hover)`、4 组 `@keyframes` 与 `--dsw-*` token）并删 `company-static-audit.mjs` `styles.ts` 特判；迁移全量 UI/对比度/生命周期测试（含直调真实 `clientCssPlugins` + `removeOwnedStyles('dsh-company-pack')`、`role-badge`、`cultivation-view`、`deliverables-tab-states` 与 `browser-audit`）及 `client-load.entry` 活体 CSS 注入断言，完成 5 项实树造红→绿反证、338/338 单测、303 文件覆盖率棘轮、`release`/`client-load`/双语三路真 Chromium 全绿及两轮独立只读 P5 盲审 `0dd977e2-e1bd-4d69-97a7-a972355dbbf1` APPROVE（0 Blocker / 0 Major / 0 Minor）；去向 = [TS对齐阶段 2 Note](../../notes/implemented/architecture/2026-12-08-ts-align-phase2-client-css-modules-and-domain-graph.md)，卡片见[归档](../_archive/settled_issues/2026-12-07-ts-align-02-client-css-modules-and-domain-graph.md)。）

（2026-12-08 TypeScript 工程化对齐阶段 1 卡 `[1/3 · Phase 1]` 已结归档：零改 `vendor/dsh/`、`MAX_GATES = 72` 零新增门禁文件、不降覆盖与静态审计基线——升级 `.oxlintrc.json`（`typeAware: true` / `sonarjs` / `@stylistic` / `react-hooks`）+ `.oxlintrc.staged.json` + `.githooks/pre-commit`，缩紧 `.jscpd.json`（`60tok/6L`），理顺根 `tsconfig` + 新增 `tsconfig.scripts.json` + `markdown-shape-core.js` 转 `.ts` 并关闭包内 `allowJs`，清零 `src/` 与 `tests/` 全部 type-aware/`sonarjs`/`@stylistic`/`jscpd` 告警；升级 `vitest.config.ts`（`forks` + `--no-webstorage`）并新建 `vitest.checks.config.ts` 将 19 份 `tests/checks/*.test.mjs` 与 3 份 support 统一迁为 `.ts`；7 项防漂移守卫全部并入既有 `naming-contract`、`src-layering`、`pack-shape` 与 `company-static-audit` 并补齐 7 项实树造红→绿留证，覆盖棘轮 290/290 全绿；独立只读盲审两轮清零 Blocker 后 APPROVE（0 Blocker）；去向 = [TS对齐阶段 1 Note](../../notes/implemented/process/2026-12-08-ts-align-phase1-toolchain-lint-guards.md)，卡片见[归档](../_archive/settled_issues/2026-12-07-ts-align-01-toolchain-lint-guards-and-vitest.md)。）

（2026-12-07 DSH 0.2.2 二轮测试、探针、诊断与防逃逸底座深化卡已结归档，并随末张活消费者同步整目录归档研究题 [dsh-022-testing-harvest-round2](../_archive/research/dsh-022-testing-harvest-round2/README.md)：零改 `vendor/dsh/`、零新增门禁（72/72）、零突破探针/Smoke 上限（6/6、20/20）与零重型外部依赖——Wave 1 根治 `dev-tab-diag` × `BUG-612` `<title>` 双 `MutationObserver` ping-pong（配 20/200ms 熔断、`console.error`/JSON `{ error }`/`ws-close` 与 Cordis `FiberState` `loaderSummary`），`diagnose --live`、`window --debug`、`client-load.entry` 接入 `pluginInventory/list`、`scopeVisibilityHints` 与 `canvas[data-home-whale]=0`，Node 24 `zstd-frames.ts` 撤除全部 5 处外部 `zstd` CLI 依赖，`explore-evidence-probe.ts` 改 `pickSessionLog` 并把 `ui-scene --isolated --seeded`（zh/en）接入 CI；Wave 2 升级 `browser-audit.ts` / `explore-session.ts` / `seed-session.ts` / `ui-scene --seeded` 落地 `BUG-611` `.wk-resource-pane` 纵滚+内联负控、`1024x500`/`390x844` 裁剪、pinned clock、RPC 预算、亮/暗对比度、pointer hover 防粘与 WS `/api/remote.mux` 1012 自愈，`styles.ts` 全量 16 处 `:hover` 包入 `@media (hover: hover)` 配 4 项 CSS 不变量，`company-static-audit.ts` 增补 3 条 R5 AST 规则；Wave 3 升级 `TestClient.reload()`/`FULL_COMPANY_ROSTER` 装配、真实 `StaticRemoteAccess`/`contextMenuHook`、`mock.streams.fail('session/follow')`、严格释放后 `.binding`、四兄弟同源矩阵（先红后修 `huddle-ribbon.tsx` `isSubagentEntry`）、`signoff`/`strategy-panel`/`cultivation-actions` 对抗矩阵、`dsh-llm-mock-server` 多故障恢复与零依赖 `coverage-final.json` 可点击未覆盖定位；独立只读盲审 `5ce8ab26` APPROVE 0 Blocker、`pnpm verify` 72/72、`pnpm test` 335/335（3,514 用例）、`test:checks` 19/19、`preset`/`client-load`/`replay`(5/5)/`ui-scene` 三档、及二轮 9 份改动文件增量覆盖全部全绿；去向 = [DSH 0.2.2 二轮测试与探针收获 Note](../../notes/implemented/testing/2026-12-07-dsh-022-testing-harvest-round2.md)，卡片见[归档](../_archive/settled_issues/2026-12-07-dsh-022-testing-harvest-round2.md)。）

（2026-12-07 DSH 0.2.2 测试与探索探针顺滑度、满载世界覆盖与真实装配保真度提升卡已结归档：零改 `vendor/dsh/`、零新增门禁（72/72）、零重包依赖，拆出纯逻辑 `tools/lib/probe/browser-audit.ts`（配 `tests/tools/browser-audit.spec.ts` 4 用例）与瘦 Playwright 会话脚手架 `tools/drivers/explore-session.ts` 统一承接导航遮罩退场、控制台/HTTP 绊线及泛化对比度/溢出扫查；`cdp-probe.ts` 删去 140 行重复对比度代码改用 `buildContrastAuditScript` 泛化扫查可见 `.wk-*`/`[data-company-*]`；`seed-session.ts` 补齐 `completed`+`deliverables/presented` 后再遇阻、`continuable` v3 + `one-shot` v1 + depth-2 子代理高危场景并用 `ui-scene.entry.ts --seeded`（zh/en）验通，同时现场捕修 `HuddleRibbon` catalog-cold 子代理状态误判与 `TabTitle` 图标/文字色阶泄漏（2 个真实缺陷均配 TDD 单测）；`company-client-lifecycle-and-surface.spec.ts` 补齐按真实 `web-app/cordis.patch.yml` 挂载顺序预装 `ui-sidebar-right`/`ui-approval`/`ui-user-questions` 的 `$events` 瀑布与 `guide` 槽位两半 HMR 回归；独立只读盲审 `54203585` APPROVE 0 Blocker、`pnpm verify` 72/72、`pnpm test` 335/335（3,464 用例）、`test:checks` 19/19 与 Chromium 三路全绿；去向 = [DSH 0.2.2 测试与探针顺滑度与保真度增强 Note](../../notes/implemented/testing/2026-12-07-dsh-022-testing-and-probe-ergonomics.md)，卡片见[归档](../_archive/settled_issues/2026-12-07-dsh-022-testing-and-probe-ergonomics.md)。）

（2026-12-07 借鉴 DSH `0.2.2-rc.5` 原生测试、探针与观测能力补齐本仓防线缺口卡已结归档，并随末张活消费者同步整目录归档研究题 [dsh-022-testing-and-observability-harvest](../_archive/research/dsh-022-testing-and-observability-harvest/README.md)：零改 `vendor/dsh/`、零新门禁（72/72）、零重包依赖，新建 `tools/drivers/seed-session.ts`（真 `JsonlSessionPersistence`）替换手写 zstd/bucket 并升级 `ui-scene.entry.ts --seeded`（冷读 `page.reload()` + `ariaSnapshot` 稳态 + 右栏收起停表/展开顶栏 + `390px` 几何 + `standard` 隔离 + Day 0 旧版底牌，现场捕修 `reconcilePulseDelegations` 对异常父会话 `external` 席位残留计时器并保活正常 `completed` 交棒），`company-slot-runtime.ts` 补 `{ cold: true }` fail-loud 冷投影与 `contextMenuHook`/`StaticRemoteAccess`；接入 `@deepseek-ai/dsh-tool-testkit` + `test-proxy-env.ts` 与 `tool-pipeline-testkit.spec.ts`、`delegation-invariants.spec.ts`（320 轮含正例）；`preset.entry.ts` 补齐 `pluginInventory/list`（`broken`/非空 `rows`/零失败）与 `--dump-config-schema`（11 预设 + 诊断门控），`diagnose --live` 接 `startup-*.log`，`cdp-probe.ts` 绊线纳 `web boot: warning`；新建 Node 24 纯内置多帧 Zstd `zstd-frames.ts` 撤除外部 `zstd` CLI 依赖、`debug.overlay.yml` 挂 `client-ui-stats`、补 `sessionStats` 单轮/多步同源对拍与 5 贡献者跨步虚拟时钟 KV Cache 前缀守卫；两轮独立只读盲审 APPROVE 0 Blocker、`pnpm verify` 72/72、`pnpm test` 333/333（3,442 用例）、`test:checks` 19/19、`preset.entry` 与真 Chromium `--seeded`/`--audit-layout --slash-check`/`--lang en` 全绿；去向 = [DSH 0.2.2 原生测试与观测借鉴 Note](../../notes/implemented/testing/2026-12-07-dsh-022-native-testing-and-observability-harvest.md)，卡片见[归档](../_archive/settled_issues/2026-12-07-dsh-022-native-testing-and-observability-harvest.md)。）

（2026-12-06 DSH 0.2.2 迁移 Slice 4（Replay 快照重录、升 Pin 人审证据、0.12.0 发布验收与收口）已结归档，并随末张活消费者同步整目录归档研究题 [dsh-0-2-2-upgrade-assessment](../_archive/research/dsh-0-2-2-upgrade-assessment/README.md)：零改 `vendor/dsh/`，`sdk-eval-preset-bridge`/`sdk-eval-driver`/`behavior-eval-corpus`/`session-diagnose`/`tool-usage-audit`/`replay-logic` 迁 DSH 0.2.2 新语义，现场捕修 `session/page` 新超界错误 `session history cut N exceeds M`（`attention-history.ts` + 3 处读端），5 组 runnable replay 全量刷新与 sidecar 审验（0 `office-*` 泄漏、高管 `teamTasks=4`/support `0`、`interrupt_agent` 仅 CEO），生成封存 4 项升 Pin 人审 JSON（`notes/archived/process/2026-12-06-pin-review-dsh-v0.2.2-rc.5.json`）并四方对齐 `dsh-v0.2.2-rc.5`（`9c2670d3bc`），切口 `0.12.0` + `engines.dsh >=0.2.2-rc.5 <0.3.0` + 64 条 `peerDependencies ^0.2.2-rc.5` + 安装手册 Node `>=24.9.0` + Node 24 覆盖率基线重锚；两轮独立只读盲审 APPROVE 0 Blocker、`pnpm verify` 72/72 全绿、`pnpm test` 330/330（3,399 用例）全绿、`replay` 5/5、`behavior-eval --mock` `pass^3=1.0000`、`channel-matrix --channel all`（含本机真全局 `dsh 0.2.2-rc.5`）与 `release --verify`/`--check` 全绿；去向 = [DSH 0.2.2 升 Pin 毕业与 0.12.0 发布 Note](../../notes/implemented/process/2026-12-06-dsh-022-pin-graduation-and-release.md)，卡片见[归档](../_archive/settled_issues/2026-12-06-dsh-022-slice4-replay-pin-review-and-release-cutover.md)。）

（2026-12-06 DSH 0.2.2 迁移 Slice 3（Client 数据面切 `subagentCatalog` v3、工具卡适配与 UI 货架过账）已结归档：零改 `vendor/dsh/`，`presence.ts` 新增 `synthesizeTeamViewFromCatalog`（过滤 `external`/`one-shot`）与共享 `memberDisplayKey` 并补 `presenceStatusFromPhase('running')`，打通 `use-company-data`/`board`/`delegation-tree`/`live-matter-desk`/`TasksTableView`/`company-tabs`/`cultivation-context-data`/`contextual-actions` 零 `agentTeam.members` 依赖且屏蔽 `agent-1`（保旧日志降级与 `tsdown` 零新增 runtime 导入），`TeamToolCard` 优先读 `args.agent` 兼容 `target`，`cordis.patch.yml` 声明禁用 `ui-agent-team`（D2-UI），`surface-purification.ts` 撤除已迁入 `ctx.contextMenus` 的 #3/#4 死遮蔽保 #1/#2 零 CSS（D3）；两轮独立只读盲审 APPROVE 0 Blocker、`client-load.entry` 与双语双主题真 Chromium `ui-scene.entry` ALL PASS、`pnpm test` 330/330 全绿、`pnpm verify` 71/72 仅余暂缓 `vendor-pin`；去向 = [DSH 0.2.2 Slice 3 Note](../../notes/implemented/feature/2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui.md)，卡片见[归档](../_archive/settled_issues/2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui-shelf.md)。）

（2026-12-06 DSH 0.2.2 迁移 Slice 2（委派脊柱合流、Host 精准 Team 模式与安全/态势重构）已结归档：零改 `vendor/dsh/`，落地 `company-team-mode.ts`（6 高管根会话精准 `setEnabled` + host-only 非 wire 投影不覆盖显式关闭）、support `tools.restrict` 封堵全局 `team_task_*` 泄漏 + 缩窄 `team-seat-guard.ts`、`seat.ts`/`compliance-guards.ts` 移 `tryMembership` 并迁命名 VP 编制守卫、`delegation-contracts.ts` 动态回调并退 `team-spawn`、`companySessionPulse` v6（`catalogNames` 解析深度 1 与斜杠深层路径 + `'external'` + `CONTENT_REFUSED` 归一 `'refusal'`）、`delegation-terminal` v3 与 `subagent-retry` 拒答识别、CEO `tool-subagent-control` `interrupt: true` + 5 VP 显式 `interrupt: false`、`cordis.patch.yml` 禁 `skill-office` 开 `fs-observation-policy`、整体退役 `delegation-control.ts` 并归档封存 3 篇旧 Note、重写团队 Skill（`ROOT_AGENT_NAME='lead'` / `<role>-<short-slug>` 防重名 / 显式 `send_message` 唤醒）与 `motion-trajectory-oracle`；两轮独立只读盲审 APPROVE 0 Blocker、`preset.entry` 11/11 全绿、`pnpm test` 330/330 全绿、`pnpm verify` 71/72 仅余暂缓 `vendor-pin`；去向 = [DSH 0.2.2 Slice 2 Note](../../notes/implemented/architecture/2026-12-06-dsh-022-slice2-delegation-unification.md)，卡片见[归档](../_archive/settled_issues/2026-12-06-dsh-022-slice2-delegation-unification-and-host-semantics.md)。）

（2026-12-06 DSH 0.2.2 迁移 Slice 1（工具链委托上游、React 单例测试底座与 330/330 单测绿灯恢复）已结归档：零改 `vendor/dsh/`、`setup.mjs` 全步委托上游 `vendor/dsh` 构建脚本并同步 `bootstrap.md`、`vitest.config.ts` 锚定根 React/ReactDOM、`zod` 4.6.6 + `engines.node >=24.9.0` + CI Node 24 + `package-catalog.generated.md`、清除 `cordis.patch.yml`/`company.overlay.yml` 碰撞行与 5 职能 preset 已删 `/list-agents`/`modelSelectionSettings`、`TeamViewLike.members` 可选化、`subagent-retry` 铺平 + 投影注册异步化、全量测试底座与禁行守卫对齐；两轮独立只读盲审 APPROVE 0 Blocker、5 路 `typecheck` 0 错、`lint`/`dup` 0 错、330/330 文件 3,414/3,414 单测与 `test:checks` 19/19 全绿、`verify` 71/72 仅余预期暂缓 `vendor-pin`；去向 = [DSH 0.2.2 Slice 1 Note](../../notes/implemented/process/2026-12-06-dsh-022-slice1-toolchain-and-baseline.md)，卡片见[归档](../_archive/settled_issues/2026-12-06-dsh-022-slice1-toolchain-build-and-green-baseline.md)。）

（2026-12-06 V6.5 Slice 4（董事长早报总部 HQ、Day 0 底牌与真实红线口径及一句话立规矩）已结归档，并随末张活消费者同步整目录归档研究题 [chairman-native-company-ux](../_archive/research/chairman-native-company-ux/README.md)：零改 `vendor/dsh/`、零模型侧写权、零硬编码政策数字——Host 新增人侧 `/cultivation enact <role>`（含 `removeRecord` 失败原子回滚）与跨角色 `revoke`/`verify --role=<role>` 且 100% 保留原 `adopt` 与裸 `verify` 角色闸；客户端经 `shell.overlay` 落地 `InlineCoachingOverlay`（轻聊静默返回 `null`，原位单句立规矩 + Toast 一键撤回防连点/关闭 + `--work=` 透传）；总部 HQ 升级四正交经营空间（`briefing`/`outcomes`/`charter`/`bench`），按行上限活读 `company.md`/`policy-lines.md`（含 `sample: true` Day 0 软引导与 `eof: false` 截断提示）、`StrategyPanel` 中英文人话映射、`summarizeCrossWorkspacePending` 子代理父链防漏提醒及轻量 `useCultivationRecordSummaries`（零 6 路 journal RPC）驱动首页高管规矩数与规矩库单行验证/一键撤回；两轮独立只读盲审 APPROVE 0 Blocker、330 文件 3,408 单测、72/72 门禁、5/5 replay 与真 Chromium 双主题双语实测；去向 = [董事长总部与一句话立规矩 Note](../../notes/implemented/feature/2026-12-06-v65-slice4-chairman-hq-charter-and-inline-coaching.md)，卡片见[归档](../_archive/settled_issues/2026-12-06-v65-slice4-chairman-hq-charter-and-inline-coaching.md)。）

（2026-12-06 V6.5 Slice 3（董事会双闸决策桌、缺料与异常恢复及阅卷溯源改稿闭环）已结归档：零改 `vendor/dsh/`，零假 RPC——闸门 A 复用真 `ctx.userQuestions`/`PendingQuestion` 在 `conversation.composer` `priority: -1` 落地 `BoardDecisionCard`（支持 `detail`/`question` 双源解析与 `cleanQuestion` 剥离、最小化保草稿、关闭与 `rpc` 续行退场、`subscribe` 响应 `attachWaterfall` 倒计时，普通提问/`plan-review` 100% 透传）；闸门 B 向下兼容扩展 `request_signoff` 可选 `metric`/`stances`、升级 `SignoffComposerCard` 最小化与先落审计后聚焦预填；落地真实 `ASSIGN｜...｜status: pending-sources` 恢复卡与失败席位一键重派；升级 `MotionDossierTab` 置顶摘要/反引号引用溯源切稿高亮/复制去编号/修订预填/单一「交付前复核」/默认折叠技术元信息，撤除 `MotionCommandDock` `/req check ` 半截命令注入，收敛含交付 `CompanyTurnTailCard` 为单行胶囊；三轮独立只读盲审 APPROVE 0 Blocker、5/5 replay 零 diff、327 文件 3,399 单测与真 Chromium 双主题双语实测；去向 = [双闸决策桌与阅卷闭环 Note](../../notes/implemented/feature/2026-12-06-v65-slice3-dual-gate-decision-desk-resilience-and-dossier.md)，卡片见[归档](../_archive/settled_issues/2026-12-06-v65-slice3-dual-gate-decision-desk-resilience-and-dossier.md)。）

（2026-12-06 V6.5 Slice 2（空间正交重构、互斥 32px 会审丝带、一页式本案现场与今日案头）已结归档：零改 `vendor/dsh/`，Host `companySessionPulse` 升级至 `stateVersion: 5` 并在真 `tool/call → subagent/catalog → tool/result` 顺序下有界追踪 `seats`/`activeSince`/`catalogMeta`；中栏委派/团队卡默认收敛为 1 行胶囊；底部 `conversation.input.dock` 挂载与右栏显隐严格互斥的 32px 零轮询丝带；右栏空态经 `sidebar.right.tab.guide` 升级为「今日案头」（含 Day 0 `sample: true` 软提示、近期终稿 `eof`/`skipped` 守卫与低调原始文件链，`standard` 零泄漏）；`OpsHubTab` 取消 4 格横滚改为单一纵轴「本案现场」含边跑边读过程草稿、诚实区分 `continuable`/`one-shot` 原生 `subagentchat` 推门与 `@role` 转主会话；两轮独立只读盲审 APPROVE 0 Blocker 与真 Chromium 双主题双语实测；去向 = [空间正交与活态本案现场 Note](../../notes/implemented/feature/2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk.md)，卡片见[归档](../_archive/settled_issues/2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk.md)。）

（2026-12-06 V6.5 Slice 1（Layer 0 静默净化、V6.1 精选 6 高管设置解锁与 Hero 统筹/专项分组）已结归档：零改 `vendor/dsh/`、`cordis.patch.yml` 声明式关闭累计 21 行工程面（含 Host `permission` + Client 15 行）并设 `ui-chat` 紧凑缺省、全 11 预设工具瘦身、`/company-diagnostics` 切 dev-only、`surface-purification.ts` 4 处 `priority: -1` 零 CSS 遮蔽、撤除重复 `ComposerStatusPill`、解锁 `shadow-default-only` 6 高管设置页与 Hero 双语「统筹调度 / 专项直聊」分组；经两轮独立只读盲审 APPROVE 0 Blocker 与真 Chromium 中英双语实测；去向 = [Layer 0 静默净化与角色分组 Note](../../notes/implemented/feature/2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md)，卡片见[归档](../_archive/settled_issues/2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md)。）

（2026-12-06 零改 `vendor/dsh/` 精选公司角色选择器卡已结归档，并随末张活消费者同步整目录归档研究题 [preset-surface-and-visibility](../_archive/research/preset-surface-and-visibility/README.md)：落地 `packages/company-pack/src/client/preset-picker/`（`priority: -1` 原位遮蔽 `conversation.hero.agentPreset` 与 `conversation.session.header.actions` `id: 'agent-preset'`，allowlist-first 仅展示 6 位高管并对白名单外既有会话只读回退；因 `ui-settings-general:149` 读原始 `slots.entries` 默认配 `keep-upstream`，保留并测通 `shadow-default-only` 极简设置页），保持 `ui-agent-preset` 启用且 `vendor/dsh/` 零字节改动；补齐 `curated-preset-picker.spec.ts`、全client 装配/共存卸载测试、`cdp-probe.mjs` + `ui-scene` zh/en 真浏览器实测；独立只读盲审 APPROVE 0 Blocker；去向 = [精选角色选择器 Note](../../notes/implemented/feature/2026-12-06-curated-role-preset-picker.md)，卡片见[归档](../_archive/settled_issues/2026-12-06-curated-role-preset-picker.md)。）

（2026-12-05 开发态实时现场诊断与单实例防持锁冲突两卡已结归档：零改 `vendor/dsh/` 与 `packages/company-pack/`、遵守 `runtime/` 封闭七槽与 `probes/` 封顶，落地 `tools/lib/core/dev-instance.ts`、`tools/drivers/dev-process.ts`、dev-only 侧挂包 `tools/dev/dev-tab-diag/` + `tools/dev/overlays/dev-diag.overlay.yml`、`pnpm diagnose --live [--json]`、以及 `window.ts`/`company.ts` 的沙箱 `EPERM` 回退判活与同 Home `--fresh` / `--stop-home-holders` 清理；独立只读盲审 APPROVE 0 Blocker；去向 = [单实例与锁守卫 Note](../../notes/implemented/process/2026-12-05-dev-single-instance-and-lock-guard.md) · [live 现场诊断 Note](../../notes/implemented/process/2026-12-05-live-dev-tab-diagnostics.md)，卡片见[归档](../_archive/settled_issues/2026-12-05-live-dev-tab-incident-probe.md) · [归档](../_archive/settled_issues/2026-12-05-dev-single-instance-and-lock-contention.md)。）

（2026-12-05 防线重构 Wave 3 卡已结归档，并随末张活消费者同步整目录归档研究题 [post-ux-bug-leakage-anatomy](../_archive/research/post-ux-bug-leakage-anatomy/README.md)：零改 `vendor/dsh/`、零增门禁，落地 `tests/host/contract/host-world-matrix.spec.ts` 六维正交世界矩阵（D1–D6 真实 Cordis + DSH 服务双盘验证并现场抓修 `compliance-guards.ts` `isCompanyScopedPreset` D1 越界缺陷）与 `company-panel-contract-generator.spec.ts` 多维世界扩展；新建客户端单一作用域缝 `createScopedStore` 与 `registerCompanySlot`/`withCompanySessionGuard`/`InjectWithoutStaticT` 接入核心 store 与槽位并在 `client-ui.md` 登记平台红区外挂与退役条件；升级 `escape-ledger.ts`/`escape-rate-audit.ts` 输出去重后 `recurrenceHotspots` 与 `typeEscapeInventory` 并在 `close-out-definition`/`dev-loop.md`/`testing.md` 固化双引擎工程纪律；两轮独立只读盲审 APPROVE 0 Blocker；去向 = [Wave 3 实施 Note](../../notes/implemented/architecture/2026-12-05-defense-wave3-world-matrix-client-seams-and-dual-engine.md)，卡片见[归档](../_archive/settled_issues/2026-12-05-defense-wave3-six-dim-world-matrix-and-dual-engine-loop.md)。）

（2026-12-05 防线重构 Wave 2 卡已结归档：零改 `vendor/dsh/`、零增门禁，升级 `company-static-audit.ts` R3/R4/R5 适应度函数与 `static-audit-baselines.json`（锁零 Promise 静默 `.catch`、`src/`/`tests/` 按文件只降不升棘轮、槽位静态 `t` 拦截并现场根治 `StrategyButton`/`CommandScopeHint` 两处生产级 `BUG-483` 同类缺陷、`host` 裸 `node:fs` 与冻结头白名单），`client-css.spec.ts` 落 TSX AST `<Tag>/<Modal>/<HoverCard>` 特异性守卫；新建 `dsh-contract-fixtures.ts` + `dsh-client-contract-fixtures.ts` 与真 `SessionStore`/`SessionProjectionRegistry`/`foldUserQuestions` Producer-Consumer 回归；Top 6 热点 spec `as never + as unknown as` 压降 `199 → 37`（-81.41%）零丢 `BUG-nnn`；两轮独立只读盲审 APPROVE 0 Blocker；去向 = [Wave 2 实施 Note](../../notes/implemented/testing/2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md)，卡片见[归档](../_archive/settled_issues/2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md)。）

（2026-12-05 防线重构 Wave 1 卡已结归档：零改 `vendor/dsh/`、零增门禁，面板生成器迁入真实 `SlotRenderer` + `mountCounts===1` 真 `keepMounted` 往返重置，双主题全解色 WCAG AA 对比度 + `OpsHub→Attention` 心跳 + 隔离态 `ui-scene` 接入 `ci.yml`/`fresh-clone.yml` 并现场修毕 `styles.ts` 两处浅色对比度违规，落地 `doc-examples-contract.spec.ts` 与 shell 围栏自然语言已摘能力守卫；两轮独立只读盲审 APPROVE 0 Blocker；去向 = [Wave 1 实施 Note](../../notes/implemented/testing/2026-12-05-defense-wave1-true-renderer-browser-ci-doc-as-test.md)，卡片见[归档](../_archive/settled_issues/2026-12-05-defense-wave1-true-renderer-browser-ci-and-doc-as-test.md)。）

（2026-12-04 ADR 脉络、全仓统一找法与防漂移闭环卡已结归档：零改 `vendor/dsh/` 与 `notes/archived/`，落地仓根 `.rgignore` + `gitignore-shape` 守卫、首批 5 篇历史 `notes/rejected/` 示范护栏 + `notes-supersession` `rejectedOrphansDocs` 硬门禁、34 篇核心 Note 合同挂链 + 4 处活面漂移清零 + `adr-lookup-consistency.test.mjs`、`pnpm notes:for` 默认仅活跃/`Owns` 置顶/合同出链反查/`--archived` 开关、以及 `backlog-liveness` `去向=rejected` 前向解析 + `_backlog/methods/` 与 3 份核心技能闭环；原暂留的 6 域决策台账已于同日随 [退役 Note](../../notes/implemented/simplification/2026-12-04-retire-decision-ledger-one-home.md) 彻底退役；去向 = [ADR 原生 SSOT Note](../../notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md)，卡片见[归档](../_archive/settled_issues/2026-12-04-adr-lineage-dsh-native-ssot.md)。）

（2026-12-04 管理者友好对话体验与 DSH 原生减重卡已结归档：零改 `vendor/dsh/`，复用 `companySessionPulse` 增补单调 `delegationCount`（`stateVersion: 2`）+ 唯一 `deriveCompanySessionStage`，卸载 `HeroMotionOptions`、`CommandScopeHint`/`StrategyButton`/`MotionCommandDock` 按需显形、侧栏普通 CEO 留白且静默悬停并撤常驻培养菜单、HQ 总览待拍板与重点事项置顶并过滤碎聊、CEO persona 轻重自适应并经隔离真模型对照验证；两轮独立只读盲审 APPROVE（0 blocker）；去向 = [管理者友好 UX Note](../../notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md)，卡片见[归档](../_archive/settled_issues/2026-12-04-manager-friendly-session-ux.md)。）

（2026-12-03 零改 `vendor/dsh/` 定制空白新会话 Hero 标题卡已结归档：`DreamTeamHeroMark` Fragment + `styles.ts` `span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand]) + span { display: none }` 隐藏上游「探索未至之境 预览版」并同源消费 `companyIdentityStore` / `brand.name`；补齐 `brand.spec.ts`/`client-css.spec.ts`/`company-client-composition.spec.ts`/`company-client-lifecycle-and-surface.spec.ts`/`cdp-probe.mjs` 守卫与 `client-ui.md`/`src/README.md`；两轮独立只读盲审 APPROVE（0 blocker）；去向 = [Hero 标题定制 Note](../../notes/implemented/feature/2026-12-03-hero-headline-brand-customization.md)，卡片见[归档](../_archive/settled_issues/2026-12-03-hero-headline-brand-customization.md)。）

（2026-12-03 防绿转黄红三道前置护栏卡已结归档：`checks/gates/notes-supersession.ts` 合入 `orphansAnyDoc` 活区零入链门禁 + `tests/checks/notes-supersession.test.ts`、`tools/release/release.ts` `--bump`/`--prepare` 自动联动 `market-index.staged.json`/`gen-catalog.ts`/`writeClientBuildFingerprint`、`tests/repo/structure/layering.spec.ts` 扩扫 `tests/checks/*.test.ts` 并封堵读取仓库根 gitignored `_dist/` 温床产物，同步 `notes/README.md` 与 `tests/README.md`；两轮 P5 独立盲审 PASS（0 blocker）；去向 = [三道护栏 Note](../../notes/implemented/process/2026-12-03-preventive-drift-rails.md)，卡片见[归档](../_archive/settled_issues/2026-12-03-preventive-drift-rail-hardening.md)。）

（2026-12-03 12 维健康度全绿恢复与防漂移卡已结归档：`pnpm test` 并发退化/超时清零至 `32.64s`、96 篇 Note 验证收据清零并退 `FORMAT_ADOPTED` 收据豁免、`bugs/README.md` 流水归档、44 处 `silentCatch` 标净压零、`run-gates` 冷启动前置检查与 `dist-freshness` 指纹落后警示落地，三轮独立盲审 PASS；去向 = [防漂移 Note](../../notes/implemented/process/2026-12-03-twelve-dim-drift-prevention.md)，卡片见[归档](../_archive/settled_issues/2026-12-03-twelve-dim-green-recovery-and-drift-guard.md)。）

（2026-11-30 notes 体检三口径裁决卡已结归档：退三边日期切片 + 认锚点 slug + `## 验证` 指针节；31 篇占位 Pin 钉成真 Pin 24 / 真代价 7；三轮盲审后 PASS；去向 = implementation，卡见[归档](../_archive/settled_issues/2026-11-30-notes-steady-state.md)。）

（notes 治理四卡已于 2026-11-30 全部结项归档；Eval Wave 1–4 已结项并归档，见下摘要与[归档](../_archive/README.md)。）

（2026-11-30 notes 治理四卡：三边机制 / 存量处置 / issue→note 边界 / 提示词面契约，均已结归档。）

（2026-11-30 notes/ 全量对齐 DSH Agent Note 制度卡已结归档：去向 = [实现 Note](../../notes/implemented/process/2026-11-30-dsh-agent-note-alignment.md)，卡片见[归档](../_archive/settled_issues/2026-11-30-notes-dsh-agent-note-alignment.md)。）

（2026-11-30 DSH 插件五台阶 gap 收口卡已结归档：去向 = [实现 Note](../../notes/implemented/testing/2026-11-30-dsh-five-step-ladder-gap-closure.md)，卡片见[归档](../_archive/settled_issues/2026-11-30-dsh-five-step-ladder-gap-closure.md)。）

（2026-11-29 Eval Wave 4 卡「50+ 工具面保依赖瘦身、规则代谢与逃逸率闭环」已结归档：去向 = [实现 Note](../../notes/archived/testing/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md)，卡片见[归档](../_archive/settled_issues/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md)。）

（2026-11-29 Eval Wave 3 卡「DSH Feedback Trace 回流、真实失败行为集与 `quality-loop-verifier` 校准」已结归档：去向 = [实现 Note](../../notes/archived/testing/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md)，卡片见[归档](../_archive/settled_issues/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md)。）

（2026-11-29 Eval Wave 2 卡「基于 DSH-SDK 与只读快照的薄多跑行为评估底座（`Rc/Mb` + `pass^k` + 条件 NFR）」已结归档：去向 = [实现 Note](../../notes/implemented/testing/2026-11-29-eval-wave2-dsh-sdk-eval-harness.md)，卡片见[归档](../_archive/settled_issues/2026-11-29-eval-wave2-dsh-sdk-eval-harness.md)。）

（2026-11-29 Eval Wave 1 卡「坏 Eval 减法清零与 DSH 原生离线 Minefield 判分器」已结归档：去向 = [实现 Note](../../notes/implemented/testing/2026-11-29-eval-wave1-diet-and-minefield-oracle.md)，卡片见[归档](../_archive/settled_issues/2026-11-29-eval-wave1-diet-and-minefield-oracle.md)。）

（2026-11-29 测试资产整备 Wave 4 卡「基于 DSH `session-snapshot` / `llm-replay` 彻底关闭失败类 #5（模型可见文本）」已结归档：去向 = [实现 Note](../../notes/implemented/testing/2026-11-29-test-assets-wave4-dsh-replay-snapshot.md)，卡片见[归档](../_archive/settled_issues/2026-11-29-test-assets-wave4-dsh-replay-snapshot.md)。）

（2026-11-29 测试资产整备 Wave 3 卡「Host 接入 DSH 原生 Testkit 与重车道瘦身合并」已结归档：去向 = [实现 Note](../../notes/implemented/testing/2026-11-29-test-assets-wave3-host-testkit-and-lanes.md)，卡片见[归档](../_archive/settled_issues/2026-11-29-test-assets-wave3-host-testkit-and-lanes.md)。）

（2026-11-29 测试资产整备 Wave 2 卡「`tests/client/` 全面迁移 `SlotTestRuntime`、清零类名断言与补齐 HMR 守卫」已结归档：去向 = [实现 Note](../../notes/implemented/testing/2026-11-29-test-assets-wave2-client-slot-runtime.md)，卡片见[归档](../_archive/settled_issues/2026-11-29-test-assets-wave2-client-slot-runtime.md)。）

（2026-11-29 测试资产整备 Wave 1 卡「僵尸探针瘦身、`pnpm test` 提速与车道活 Bug 修复」已结归档：去向 = [实现 Note](../../notes/archived/testing/2026-11-29-test-assets-wave1-probe-diet-and-speedup.md)，卡片见[归档](../_archive/settled_issues/2026-11-29-test-assets-wave1-probe-diet-and-speedup.md)。）

（2026-11-28 运行态原生可观测与多角色诊断卡「运行态结构化留痕补齐与多角色动议诊断探针体系（DSH 原生优先）」已结归档：去向 = [实现 Note](../../notes/implemented/process/2026-11-28-native-runtime-observability-and-diagnostics.md)，卡片见[归档](../_archive/settled_issues/2026-11-28-runtime-logging-and-diagnostic-probes.md)。）

（2026-11-28 旗舰 UX/UI 原型差距收口精修卡「梦之队旗舰 UX/UI 原型差距收口精修（P1–P2）」已结归档：去向 = [实现 Note](../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)，卡片见[归档](../_archive/settled_issues/2026-11-28-ux-prototype-gap-closure.md)。）

（2026-11-28 旗舰 UX/UI 重塑与 DSH 标杆示范卡「梦之队旗舰 UX/UI 重塑与 DSH 客户端高阶能力标杆示范（W0–W5）」已结归档：去向 = [实现 Note](../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)，卡片见[归档](../_archive/settled_issues/2026-11-28-flagship-ux-ui-dsh-showcase.md)。）

（2026-11-27 Round 3 UX/UI 全面深化审计卡「梦之队 UX/UI Round 3 · 修复回归核验、隐藏深层缝隙、可访问性与真实交互闭环全扫计划」已结归档：已完成 28 单元走查与 Phase 0–3 三路实证，排伪 6 项后立案 `BUG-399..BUG-405` 共 7 张活跃 Bug 卡，0 产品代码改动；去向 = none，卡片见[归档](../_archive/settled_issues/2026-11-27-ux-ui-round3-deep-audit-and-e2e.md)。）

（2026-11-26 UX/UI 升级卡「利用 DSH 原生扩展能力升级梦之队 UX/UI 并清退脆弱 CSS/DOM 债（S1–S4）」已结归档：去向 = [实施Note](../../notes/implemented/architecture/2026-11-26-dsh-native-ux-upgrade.md)，卡片见[归档](../_archive/settled_issues/2026-11-26-dsh-native-ux-upgrade.md)。）

（2026-11-23 公司页 E2E 设计卡已消化归档：`BUG-293`–`BUG-332` 已全部清零迁入 [fixed_bugs](../_archive/fixed_bugs/README.md)，防线诉求已分别由两篇 2026-11-23 质量预防 Note 承接；卡片见[归档](../_archive/settled_issues/2026-11-21-company-e2e-test-design.md)。）

（2026-11-23 质量预防二期卡「六大解析器畸形 Fuzz、Bounded<T> 边界原语与 Live↔History 同源差分」已结归档：去向 = [实施Note](../../notes/implemented/architecture/2026-11-23-fuzz-bounded-differential-guards.md)，卡片见[归档](../_archive/settled_issues/2026-11-23-fuzz-bounded-differential-guards.md)。）

（2026-11-23 质量预防首批卡「客户端静态猎手、满态双语扫面与全 Slot 真挂载」已结归档：去向 = [实施Note](../../notes/implemented/testing/2026-11-23-client-static-guards-and-contract-sweep.md)，卡片见[归档](../_archive/settled_issues/2026-11-23-client-static-guards-and-contract-sweep.md)。）

**上一轮（2026-11-20）**：C12/C13/C14/C16 四张 exploratory 卡与 content 合同族预防试点卡均已于 2026-11-20 归档——50 张缺陷卡（BUG-202..211 / 213..222 / 223..232 / 243..262）全部已修并迁 [fixed_bugs](../_archive/fixed_bugs/)，去向 = 各批次 Note；卡片见[归档](../_archive/README.md)。

（2026-11-10 四张组织/产品类型卡已结归档：产品类型语义、动议级产品类型、SA/SQA 方法包、COO/CFO 通道；各卡去向 = Note，见[归档](../_archive/README.md)。）

（2026-11-10 内容宪章卡已结归档：宪章正本 + 归位 skill + 入口门 + 卡/Note 字段；用户授权「commit 后若无问题即归档」；去向 = [content-charter Note](../../notes/implemented/process/2026-11-10-content-charter.md)，卡片见[归档](../_archive/settled_issues/2026-11-10-content-charter.md)。）

（2026-11-10 docs/ 分层重整卡已结归档：用户“都提交”＝接受；去向 = 无（Note 2026-11-30 删除，收据；理由见[处置卡](../_archive/settled_issues/2026-11-30-notes-corpus-disposition.md)），卡片见[归档](../_archive/settled_issues/2026-11-10-docs-layer-restructure.md)。）

（2026-11-10 docs/ DSH 对齐卡已结归档：用户“都做完了”＝接受；去向 = [Note](../../notes/archived/process/2026-11-10-docs-dsh-alignment.md)，卡片见[归档](../_archive/settled_issues/2026-11-10-docs-dsh-alignment.md)。）

（2026-11-08 VP-Eng workflow 通道卡已结归档：去向 = [Note](../../notes/archived/feature/2026-11-08-vpeng-workflow-channel.md)；卡片见[归档](../_archive/settled_issues/2026-11-08-vpeng-workflow-channel.md)。）

（2026-11-08 README/手册使用者面向卡已结归档：去向 = [Note](../../notes/archived/process/2026-11-08-user-facing-readme-and-first-use.md)；卡片见[归档](../_archive/settled_issues/2026-11-08-user-facing-readme-and-first-use.md)。）

（2026-11-08 SA/SQA 能力组织卡已结归档：去向 = [capability-routing Note](../../notes/archived/feature/2026-11-08-sa-sqa-capability-routing.md)；
历史摘要只住[归档](../_archive/README.md)，本页不重复。）

（2026-11-07 需求识别/编号 + VP-Eng 组队的程序伞卡 + 11 张执行卡（A1–A8、B1/B2）已结归档：
去向 = [程序 Note](../../notes/archived/feature/2026-11-07-requirements-teaming-program.md)；卡片见[归档](../_archive/settled_issues/README.md)。）


2026-11-07 程序卡 12 张（伞卡 + A1–A8 + B1/B2）已结归档：编号合同/五层模板/checker//req check/角色产出/迁移/E2E/组队
按 W0–W5 落地，证据在程序 Note 与各卡 `## 交付证据`；残余（跨动议键、并发锁、真会话 /req check 回执）写在 Note 剩余风险。

2026-11-03 两张打扫卡（第五轮 / 第六轮）均已结归档：改善按五道门落地，证据在各 Note；
残余项（npm publish 等外部依赖）在卡的「结论/去向」与归档材料里写清。

v3、生命周期、dev/产品路径 parity、FAQ 26 发行版对齐与 Trajectory/New terminal 收回卡均已结归档。已结卡见[归档索引](../_archive/README.md)。新问题按 [backlog 入口](../README.md) 立卡，不从归档里自行开工。

## 近期归档

- Eval Wave 3（DSH Feedback Trace 回流、真实失败行为集与 `quality-loop-verifier` 校准）卡 2026-11-29 已结：新增 `tools/lib/eval/feedback-trace.ts` 与默认 `--dry-run` `feedback-trace-export.mjs`（按 `ownSessionId` 隔离分叉反馈、`!srcKind || srcKind === 'user'` 过滤 v4 注入上下文，并 fail-closed 脱敏 URL token/`Bearer`/`sk-`/JSON 引号键值/裸 `token=`/家目录/邮箱）；在 `snapshots/corpora/company-behavior-cases/` 落成 **18 题**不喂答案行为集与盘上 `before/`（13 Regression / 5 Capability / 4 组 1998 蜕变对）并接入 `behavior-eval.entry.mjs --preflight-only`/`--mock`（全 18 题 No-op FAIL / Gold PASS）；在 `snapshots/corpora/quality-loop-verifier-calibration/` 落成 **18 份**合成金标交付物（9 good + 9 bad 覆盖 5 类缺陷）、Audit 验证 `quality-loop-verifier` + 2 套方法 skill 零惩罚倍数词、在 `tools/lib/eval/verifier-calibration.ts` 与 `verifier-calibration-audit.mjs` 落 Agresti-Coull CI / `Youden J` / `ΔTPR·ΔTNR` 防反向抵消门禁并完成一轮 `--live` 实测 **18/18 命中（`PASS_QUALIFIED`，`TPR=1.0000`、`TNR=1.0000`、`YoudenJ=1.0000`）**；迁 `sdk-eval-{driver,preset-bridge}.mjs` 至 `tools/drivers/`，更新 `tests/failure-classes.md` 第 13 行为「有（已接 Wave 1–3）」；两轮独立盲审 0 blocker；去向 = [实现 Note](../../notes/archived/testing/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md)；卡在[归档](../_archive/settled_issues/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md)。

- Eval Wave 1（坏 Eval 减法清零与 DSH 原生离线 Minefield 判分器）卡 2026-11-29 已结：彻底移除 `probe.entry.mjs --full` 写死数字/空壳正则与静默重试（仅保留连通 `ping` 并补 `--concurrency` 等校验），退役 3 支游离资产收紧 `MAX_SMOKES=20`/`MAX_PROBES=6` 并补齐 `entry-probe`/`ask-latency-probe` 等 5 支消费链（`无消费者资产: 0`）；复用 `session-diagnose.mjs` 单遍抽出 `attempts`/`toolCallsByName`/`memberName`/类型化 `trajectory.actions` 并在 `motion-trajectory-oracle.mjs` 落成 6 红线一票清零 + 逐次消耗签核 + 并行 DAG + `firstAttempt` 穿透判分库且接入 `diagnose-probe.mjs --tree`；补全 keyless（含 sabotage 红→绿与 named subagent/同 `callId` 去重）及真 DSH v4 zstd / `registerPrdGate` / `dsh-llm-mock-server` 对账；两轮独立盲审 0 blocker；去向 = [实现 Note](../../notes/implemented/testing/2026-11-29-eval-wave1-diet-and-minefield-oracle.md)；卡在[归档](../_archive/settled_issues/2026-11-29-eval-wave1-diet-and-minefield-oracle.md)。

- 测试资产整备 Wave 2（`tests/client/` 全面迁移 `SlotTestRuntime`、清零类名断言与补齐 HMR 守卫）卡 2026-11-29 已结：新增 `tests/support/company-slot-runtime.ts` 与 `register-s2-ux.spec.ts`，全部 6 支假 `slots` 迁入真 `SlotTestRuntime` + HMR `dispose()`（清零假 `slots` 与 `company-client-composition` 全部 `90_000` 超时），合并退役 25 支碎片与 `i18n/` 影子 spec（`tests/client/` `91 → 67`，`i18n/` 仅留 3 支核心，6 支面板落点全接真 `LocaleRuntime`），清零组件行为 `.wk-*` 类名断言（精确正则 `92 → 0`），4 支升级 `TestRemote`/`RemoteError('gateway/internal', ...)`，清理 `register-s3-ux.ts` 死分支，全量验证与覆盖率棘轮全绿（3 文件覆盖提升）；两轮独立盲审 0 blocker；去向 = [实现 Note](../../notes/implemented/testing/2026-11-29-test-assets-wave2-client-slot-runtime.md)；卡在[归档](../_archive/settled_issues/2026-11-29-test-assets-wave2-client-slot-runtime.md)。

- 测试资产整备 Wave 1（僵尸探针瘦身、`pnpm test` 提速与车道活 Bug 修复）卡 2026-11-29 已结：退役 55 支历史真模型与过时视觉/过程探针 + 7 个零消费者 `probes/lib` + 6 份死探针自测（`probes/` `63 → 8`，`MAX_PROBES = 8`，零 `BUG-nnn` 守卫丢失），在 `cdp-probe.mjs --audit-layout` 活跃会话吸收 `sidebar-role-mark` G0–G3 守卫，`company-static-audit.spec.ts` 由 13.6s 提速至 ~0.7–1.9s 且覆盖率反升至 `93.53/88.54`，修复 `revoke-recovery` v3 路径与 `channel-matrix` 错标；三轮独立盲审 0 blocker；去向 = [实现 Note](../../notes/archived/testing/2026-11-29-test-assets-wave1-probe-diet-and-speedup.md)；卡在[归档](../_archive/settled_issues/2026-11-29-test-assets-wave1-probe-diet-and-speedup.md)。

- 运行态结构化留痕补齐与多角色动议诊断探针体系（DSH 原生优先）卡 2026-11-28 已结：零改 `vendor/dsh/` 下落地 Host 原生三层留痕（复用原生 `command/*`、`appendPluginRecord('plugin:company/...')` 接入 4 处控制面、唯一常驻 Cordis exporter `levels:{default:2}` 根治 `WARN` 丢失并双写 200 条内存环 + 256 KiB 脱敏轮转 `company-host.log`、掉锁停定时器 + `/company-diagnostics status` 实时输出）、dev-only `tools/dev/overlays/debug.overlay.yml` 与 `company.mjs --patch` 透传 + 三档排障文档、以及 `pnpm diagnose --tree` 同 bucket 多角色总账 + 4 类纯事后反模式体检 + 日志时间窗关联；三轮独立只读盲审 0 blocker；去向 = [实现 Note](../../notes/implemented/process/2026-11-28-native-runtime-observability-and-diagnostics.md)；卡在[归档](../_archive/settled_issues/2026-11-28-runtime-logging-and-diagnostic-probes.md)。

- 梦之队旗舰 UX/UI 原型差距收口精修（P1–P2）卡 2026-11-28 已结：零改 `vendor/dsh/` 下完成 `sidebar.brand.mark` 统一徽标、6 高管 WCAG AA 头像色系、100% 通宽搜索框、窄栏垂直堆叠看板、无框通栏按需旁路在场行、等宽紧凑启动策略、投影实时台账与紧凑成品、主对话紧凑芯片/委派色标/琥珀双签/悬停徽章、HQ 培养工坊受控 6 角色只读巡检 + 默认折叠 `journal` + 双区 `PathLabel`、以及动议卷宗草稿安全回退与角色页头/培养闭环；经 16 页实盘真浏览器重拍目视核验与独立只读子代理两轮盲审 0 blocker；去向 = [实现 Note](../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)；卡在[归档](../_archive/settled_issues/2026-11-28-ux-prototype-gap-closure.md)。

- 梦之队旗舰 UX/UI 重塑与 DSH 客户端高阶能力标杆示范（W0–W5）卡 2026-11-28 已结：4 幕渐进式原生高光示范全量落地（Hero 品牌与单菜单 / `userText` 6 角色色标芯片与 `REQ-###` 定位 / `TeamToolCard` 9 工具降噪分层 / 右栏 3→2 收敛回归原生 `GuideBody` / `company-motion://` 与 `company-role://` 自定义协议含 `/req`/`/prd`/`/delivery` 规范检核 / 作战室节点下钻 `subagentchat` / 左栏悬停组织脉搏 / R16 里程碑卡 / 960px 旗舰总部 6 高管墙 + 3 项 Day-0 样板动议 + 轻量培养工坊 / Host `companySessionPulse` 只读投影去轮询 / 中英双语 42 项多视口真实活跃会话几何防线 / 12 项开发者导览），独立只读子代理三轮盲审 0 blocker；去向 = [实现 Note](../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)；卡在[归档](../_archive/settled_issues/2026-11-28-flagship-ux-ui-dsh-showcase.md)。

- UX/UI Round 2 历史遗漏盲区与契约边界深扫卡 2026-11-27 已结：Phase 0–4 白盒 DOM 靶向复现（15/15）+ 双盘 Chromium 实测 + 真模型 `/prd`/`/delivery` 与 `request_signoff` 拒绝流 + HQ 培养工坊套娃与报错实拍，排伪 5 项后实证立出 `BUG-392..BUG-398`（7 张活跃 Bug 卡，只报不修，0 产品代码改动）；去向 = none；卡在[归档](../_archive/settled_issues/2026-11-27-ux-ui-round2-deep-audit-and-e2e.md)。

- UX/UI 全表面深度走查与端到端实测卡 2026-11-27 已结：Phase 0 全绿（`verify`/`typecheck`/`lint`/`test`/keyless 车道）+ Phase 1 14 探针（7 PASS / 6 过期 / 1 实证缺陷）+ Phase 2（zh/en × light/dark × 1440/1024/390 全 41 单元台账，`console=0`）+ Phase 3 真模型 E2E（`presence-e2e` 104s、`human-loop`、`request_signoff`→`批准双签`、`/req check`、子代理旁路查看）+ 独立 `research` 子代理盲审清零；共立 `BUG-384..BUG-391`（只报不修，0 产品源码改动）；去向 = none（只产实测台账与 BUG 卡）；卡在[归档](../_archive/settled_issues/2026-11-27-ux-ui-full-verification-and-e2e.md)。

- 决策台账跨仓对齐卡 2026-11-14 已结（原台账与门禁已于 2026-12-04 随 [退役 Note](../../notes/implemented/simplification/2026-12-04-retire-decision-ledger-one-home.md) 彻底退役）；去向 = [Note](../../notes/archived/process/2026-11-14-decision-ledger-unification.md)；卡在[归档](../_archive/settled_issues/2026-11-14-decision-ledger-unification.md)。

- notes/ 树形与载体执行面卡 2026-11-14 已结：`notes-tree` 门禁（目录闭集/深度/文件名/INDEX 禁令 + 状态行唯一与目录同轴）+ `notes/implemented/AGENTS.md` 与 `notes/archived/AGENTS.md` 两份注入载体；七组真树红证 + 19 项回归；去向 = [Note](../../notes/implemented/process/2026-11-14-notes-tree-and-carrier-gates.md)；卡在[归档](../_archive/settled_issues/2026-11-14-notes-tree-and-carrier-gates.md)。

- 测试资产命名契约与目标树卡 2026-11-13 已结：tests/harness 拆六面 + golden→expected + runner/probe/audit 正名 + naming-contract 门禁；去向 = [Note](../../notes/implemented/testing/2026-11-13-test-asset-naming.md)；卡在[归档](../_archive/settled_issues/2026-11-13-test-asset-naming-contract.md)。

- 测试资产自校正系统 B/C/A 卡 2026-11-13 已结：lane 注册表 + 按面 pre-push + 每周 keyless + 覆盖率棘轮 + 失败类表/账本 + census；去向 = [Note](../../notes/implemented/testing/2026-11-13-test-asset-loop.md)；卡在[归档](../_archive/settled_issues/2026-11-13-test-asset-loop.md)。

- 启动策略（界面批）+ wiki 知识地图（配置批）回归/探索卡 2026-11-12 已结：A1–A5 / B1–B8 + named child；10 张 BUG-080..089；未证 teammate/workflow 等；去向 = none（只产证据/BUG 卡）；卡在[归档](../_archive/settled_issues/2026-11-12-startup-strategy-wiki-regression-exploration.md)。

- Wiki 知识地图（M1）卡 2026-11-12 已结：`content/wiki-template/`（AK 三层 + OKF 最小 frontmatter）+ 六角色共享协议 skill + wiki 指针三档校验 + 注入按位置分档（内可写/外只读/失效警示）；去向 = implementation（[Note](../../notes/implemented/feature/2026-11-12-wiki-knowledge-map-landing.md)）；卡在[归档](../_archive/settled_issues/2026-11-12-wiki-knowledge-map-landing.md)。


- 启动设置落地卡 2026-11-12 已结：composer 入口 + 右栏「策略」页签（三字段、首项自动、选项从 content 枚举）+ workspace 级 `startup.json` + `company:startup-settings` 软注入；去向 = implementation（[Note](../../notes/implemented/feature/2026-11-12-startup-settings.md)）；卡在[归档](../_archive/settled_issues/2026-11-12-startup-settings-landing.md)。

- 内部全英文 canonical 卡 2026-11-12 已结：表达层双语 + 内部全英文单份（内容/persona/skills/注释/日志/领域值/picker）；去向 = [Note](../../notes/implemented/architecture/2026-11-12-internal-english-canonical.md)；卡在[归档](../_archive/settled_issues/2026-11-12-internal-english-canonical.md)。
- 插件中英文双语卡 2026-11-12 已结：默认中文 + typed `company` 字典 + host `CompanyLanguage` + 纪律三件套（合同/门禁/skill）方案；去向 = [Note](../../notes/implemented/feature/2026-11-12-bilingual-company.md)；卡在[归档](../_archive/settled_issues/2026-11-12-bilingual-company.md)。
- 两轴交付模式 v2 卡 2026-11-11 已结：`/delivery check`（独立命令，查 documents.file + requiredSections）+ 硬软能力前置 `capabilities.md`；productized 方法“以后做”、默认交付模式保留 `productized`；去向 = [Note](../../notes/implemented/feature/2026-11-11-delivery-check-v2.md)；卡在[归档](../_archive/settled_issues/2026-11-11-delivery-mode-v2.md)。
- 两轴交付模式卡 2026-11-11 已结：`project-services` + `managed-service` 落成 content 一等能力；meta 交付模式 / 经营方法 / workflow 分派 / awareness / sources 门禁 / 两轴测试矩阵；去向 = [Note](../../notes/implemented/architecture/2026-11-11-delivery-mode-axis.md)；卡在[归档](../_archive/settled_issues/2026-11-11-delivery-mode-axis.md)。
- workflow + subagent 探索测试 bug hunt 2026-11-08 已结：八轮探索 + 资产先行（A/B），BUG-045–060 全部修复归档；决策记忆 = [资产策略 Note](../../notes/archived/testing/2026-11-10-exploration-asset-strategy.md)；卡在[归档](../_archive/settled_issues/2026-11-08-workflow-subagent-exploratory-bug-hunt.md)。
- 问题与缺陷的留痕决定点卡 2026-11-10 已结：材料性 = 授权与留痕共用判据（章程一处定义）+ 缺陷轨 `留痕：` 裁决 + 归档卡去向落点解析门（self-link 红→绿）；2 卡 + 6 索引行落点修复；`verify` ALL PASS、167 files/1348 tests；去向 = [Note](../../notes/implemented/process/2026-11-10-materiality-and-trace-decision.md)；卡在[归档](../_archive/settled_issues/2026-11-10-materiality-and-trace-decision.md)。
- README/手册使用者面向卡 2026-11-08 已结：七问冷读 README 5.0→7.0/7、手册 5.0→7/7 + `readme-manual-commands` 门 + 2 张真实例截图；去向 = [Note](../../notes/archived/process/2026-11-08-user-facing-readme-and-first-use.md)；卡在[归档](../_archive/settled_issues/2026-11-08-user-facing-readme-and-first-use.md)。

- SA/SQA 子人格卡 2026-11-06 已结：两个委派子人格（system-architect / system-qa）+ 委托行 maxDepth 2 + SQA 否决直达 CEO；真模型 E2E 证独立会话/preset/depth=2；去向 = [Note](../../notes/archived/feature/2026-11-06-sa-sqa-subpersonas.md)；卡在[归档](../_archive/settled_issues/2026-11-06-system-architect-sqa.md)。
- 第六轮七维打扫卡 2026-11-03 已结：fresh agent 复评 A-…A- + 层次化（client/tests/harness）+ 腐化通道四条机械面；去向 = [context-rot-guards Note](../../notes/archived/process/2026-11-03-context-rot-guards.md) 与各批 Note；卡在[归档](../_archive/settled_issues/2026-11-03-repo-hygiene-round6.md)。
- 第五轮七维打扫卡 2026-11-03 已结（消化）：A–F 各批已落地或被第六轮承接；残余 = npm publish（外部）与零入链分诊（已定性不批量迁）；卡在[归档](../_archive/settled_issues/2026-11-03-repo-hygiene-round5.md)。

- Trajectory/New terminal 收回卡 2026-11-03 已结：pack 禁 `ui-trajectory` / `ui-sidebar-terminal` 两行，主区 = Chat + 培养、右栏无 New terminal，真页面 + 组合面双证据；去向 = [remove-trajectory-terminal-ui Note](../../notes/archived/simplification/2026-11-02-remove-trajectory-terminal-ui.md)；卡在 [归档](../_archive/settled_issues/2026-11-02-remove-trajectory-terminal-ui.md)。

- FAQ 26 发行版对齐卡 2026-11-02 已结：术语/发布证据链/current docs 清理；0.7.1；去向 = [distribution-alignment Note](../../notes/implemented/process/2026-11-02-distribution-alignment.md)；卡在 [归档](../_archive/settled_issues/2026-11-02-harness-release-alignment.md)。
- dev/产品路径 parity 卡 2026-11-02 已结：默认 tarball + `--link` 快速通道 + parity 指南/门禁 + 市场 staged；去向 = [parity Note](../../notes/implemented/process/2026-11-02-dev-product-path-parity.md)；卡在 [归档](../_archive/settled_issues/2026-11-02-dev-product-path-parity.md)。

- 生命周期发布卡 2026-11-02 已结：0.7.0 发布就绪 + 本地 registry 按名安装演练 + market index 校验；公有 publish/托管 = [handoff](../../docs/guides/publish-handoff.md)；卡在 [归档](../_archive/settled_issues/2026-11-01-plugin-lifecycle-publish.md)。
- v3 产品化卡 2026-11-02 已结：0.7.0 复核通过（入口/workspace/内容/账本；原生 picker、不自动迁移写实）；去向 = [v3 Note](../../notes/implemented/architecture/2026-11-01-plugin-as-product-v3-native-entry.md)；卡在 [归档](../_archive/settled_issues/2026-11-01-plugin-as-product-v3.md)。
- 发布与文档卡 2026-11-01 已结：`_dist` 手册/README/docs/CI 验收落地；去向 = [v2 manifest Note](../../notes/archived/architecture/2026-11-01-plugin-as-product-v2-manifest.md)；卡在 [归档](../_archive/settled_issues/2026-11-01-release-and-docs.md)。
- 培养工作优先单入口卡 2026-10-30 已结：work 字段 + 单表单 + 实时预览落地；实施 = [case-entry Note](../../notes/archived/feature/2026-10-30-cultivation-case-entry.md)；卡在 [归档](../_archive/settled_issues/2026-10-30-cultivation-case-entry.md)。
- 培养入口收口卡 2026-10-30 已结：目标角色显式选择、入口文案、自纠正状态、验证历史逐条、对话失败保留草稿；实施 = [entry-followup Note](../../notes/archived/feature/2026-10-30-cultivation-entry-followup.md)；卡在 [归档](../_archive/settled_issues/2026-10-30-cultivation-entry-followup.md)。
- 培养 UX 卡 2026-10-29 已结：结论 = 做；案例工坊 A 主线、来源/决定/验证历史落地；实施 = [traceability Note](../../notes/archived/feature/2026-10-30-cultivation-work-improvement-traceability.md)；卡在 [归档](../_archive/settled_issues/2026-10-29-cultivation-experience.md)。
- 二轮削洋葱卡 2026-10-28 已结：8 项残余 5 修 / 3 边界；0.4.1；实施 = [round2 Note](../../notes/archived/architecture/2026-10-28-data-design-round2.md)；卡在 [归档](../_archive/settled_issues/2026-10-28-data-design-round2.md)。
- 数据设计硬化卡 2026-10-28 已结：结论=做；实施 = [data-design-hardening](../../notes/archived/architecture/2026-10-28-data-design-hardening.md)；M1–M4 落地（0.4.0）；卡在 [归档](../_archive/settled_issues/2026-10-28-data-design-hardening.md)。
- run bundle 卡 2026-10-24 已结：按建议转 RFC 并实施，Note =
  [run-bundle-install-unit](../../notes/archived/architecture/2026-10-24-run-bundle-install-unit.md)；卡在
  [归档](../_archive/settled_issues/2026-10-24-run-bundle-clean-base.md)。
- 培养背景卡 2026-10-23 已交付归档：D1=A/D2=A；RFC 实施为
  [Note](../../notes/archived/feature/2026-10-23-cultivation-context.md)，卡在
  [归档](../_archive/settled_issues/2026-10-23-cultivation-context.md)。
- fresh-agent-repo-hygiene 卫生审计卡（2026-10-21）已毕业归档：两轮审计 + 全部发现修复
  （P0–P4 + notes 归档 + 手册重构），收口记录 =
  [归档卡](../_archive/settled_issues/2026-10-20-fresh-agent-repo-hygiene.md) 与
  [Phase B–F Note](../../notes/archived/process/2026-10-21-followup-sweep-phases-b-f.md)。
- 此前六张卡（issue 卡质量 / 公司面优先级 / 看板+依赖图 / 任务板 / 台账 / 成品台账）均已归档，见
  [归档](../_archive/README.md)（含 agent-cultivation、workspace-convergence 与 ceo-minimal-assembly）。

## 边界与尺寸

卡的单位是**一个能说明的结果或待判问题**，不是一个技术主题、一个文件或一串任务。头部必须能读出期望结果、当前情况、未决问题、下一步；范围与排除项在讨论前写清。

- **简单问题**：几段话足以说明问题、结论与依据就简写，不强填全部章节。
- **正常问题**：围绕一个结果，记录事实、选择、范围、关闭条件；决定做的补验收标准。
- **大问题**：先在同卡保留粗粒度目标、判断依赖、尚未规定与范围外，只细化本轮讨论的分支。一次聚焦一个需要人判断的分支，独立事实查证可以并行。
- **何时拆卡**：能独立决定、独立关闭，且有不同结果或触发条件时考虑拆开；来源相同不意味着必须同卡。拆出内容保留来源链接，避免两个当前 owner。

分步确有必要时，每步写交付结果、验收和真实前提，仍留当前卡。小问题不发明分解；候选步骤不成为执行队列或实施授权。长证据移到 [research](../research/README.md)，短判断留卡；方法见 [澄清需求](../methods/requirements-elicitation.md) 与 [整理结论](../methods/requirements-synthesis.md)。

## 写一张卡

文件名 `YYYY-MM-DD-<slug>.md`。新卡可写 `Feature`（可观察行为改变）、`Task`（交出代码、文档、配置或结论）、`未定`；旧卡不强制回填类型。

```markdown
---
status: 推敲中
opened: YYYY-MM-DD
---

# 推敲：<标题>

> 立卡：YYYY-MM-DD ｜ 状态：推敲中 ｜ 类型：未定 ｜ 毕业：未定 ｜ 可关闭：否
>
> **结论/去向**：（关闭时写：结论 + `去向` 封闭值 — 落点；状态行只做镜像）

**问题与期望结果：** 触发、期望结果、如何判断本轮推敲完成。
**当前情况：** 已确认的事实与出处。
**未决问题：** 尚缺的事实或人的选择。
**下一步：** 谁来做什么，或等什么具体条件。

## 范围与排除项

## 已知与未决

- 历史 ADR 与否决边界核对（所属域合同挂链 + `pnpm notes:for <path>` + `notes/rejected/` 目录树）：

## 方案与取舍

## 事实与读者

- 事实（新增/修改）：
- 唯一入口：
- 读载体 / 写载体：
- 环境坏法：根 / 叶 / 内容 / 生命周期 / 来源 里哪几条相关？

## 关闭条件

## 落地证据

（`去向=note|implementation` 必填；精确标题 `## 落地证据`）

- 改了哪些系统面（路径）：
- 实跑命令与结果：

## 抽象度

- 换公司要改吗？→ 会/不会 + 为什么
- 换产品类型要改吗？→ 会/不会 + 为什么
- 换做法要改吗？→ 会/不会 + 为什么
- 只有机制本身变才改吗？
- 第二消费者（或单例例外：复审日期 / 搬家成本 / 触发条件）：
- 搬家成本：高 ⇒ 第一天抽象；低成本内容先具体，放它该变的层
```

决定做的按 [验收设计](../methods/validation-design.md) 在同卡加 `## 验收标准`（至少三列：命令 | 断言 | 红形态；写不出可执行行 = 还没到 `待落地`），同时把 `status` 翻 `待落地`、卡顶写 `去向`（`rfc｜note｜implementation`）——这三样齐了才算过了定性门，缺一样门禁红。这描述下游做成什么算合格，不要求未来检查已执行；`关闭条件` 不复制实施验收。**新增或搬动内容**（角色/能力/方法/模板/政策）的卡另需 `## 抽象度`（四问 + 第二消费者 + 搬家成本；判据 = [内容宪章](../../docs/contracts/content-charter.md)），缺这节定性不算完成。

五道门与全部翻转规则唯一家 = [章程](../README.md)「五道门」「双轨状态生命周期」：门票 = **把问题说清 + 给出验收手段，由格式承载**（问题轨 = `待落地` 时 `## 验收标准`；缺陷轨 = `修复就绪` 时 `## 已修判定`）；`毕业：` 封闭头 `未定｜做｜以后做｜不做｜消化`；状态行镜像 frontmatter（门禁互查）。`待落地` **不是授权**——授权仍来自用户点名或已批 RFC。`去向=note|implementation` 的卡还必须写 `## 落地证据`（至少一个非 `_backlog/`/`notes/` 的路径 + 一条实跑命令）；`去向=rfc` 的卡在定性出口离场，不填这节。

## 关闭或叫停

按 [关闭条件](../README.md#关闭条件) 检查；翻转的守卫、谁翻、记录什么 = [章程](../README.md)「双轨状态生命周期」翻转表。需要后续处理的提交申请并记录去向；授权由用户裁决，RFC/Note 形态按 notes 规则。满足条件后写 `可关闭：是`，在卡顶补 `> **结论/去向**：<封闭值> — <落点>` 块、状态行补 `审查：`，并同次归档，不留活跃清单。

- 有结论：`git mv` 进 [settled_issues](../_archive/settled_issues/README.md)，frontmatter `status: 已结`，卡顶补 `结论/去向` 块、状态行补 `审查：agent｜用户｜跳过 — 理由`（状态行只做镜像）。若 `去向=rejected`（不做/消化/以后做/做均适用），必须用 Markdown 链接指向 `notes/rejected/<class>/YYYY-MM-DD-<slug>.md` 真实文件并同 diff 挂入所属活 `docs/` 合同页（`backlog-liveness` + `notes-supersession` 双门强制）。
- 用户叫停且无结论：进 [suspended_issues](../_archive/suspended_issues/README.md)，`status: 叫停`；重启需用户明确新决定。

搬迁保留文件名和讨论正文，修相对链接，更新两边清单。frontmatter 不复制正文长说明：`status` 活跃用 `推敲中`、`待落地` 或 `等人拍板`，`opened` 为立卡日；离开时只改 `status`。🔒 卡只由用户判定触发，agent 不自行删卡或实施。
