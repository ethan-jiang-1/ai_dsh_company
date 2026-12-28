# 失败类 → 最低层 → 本仓载体（决策表）

> 用途：变更先归**失败类**，再选「最便宜、但确实能看见它的层」（DSH 05 的 12 行分类在本仓的投影）。
> 主键是失败类，不是目录：目录表答「改这里跑什么」= [README「改动面 → 最窄检查」](./README.md#改动面--最窄检查)；
> 本表答「这类失败哪层才看得见」。两张表并存，不是重复。
> **每行必须点名一个本仓真实载体**；只能写「无」的行 = 缺口，立卡补，不绕过。
> 规则来源与判据 = `_backlog/_archive/research/dsh-test-strategy/`（digest §4、gap-audit §3、roadmap §10）；五台阶对表决策 Note = [dsh-five-step-ladder-gap-closure](../notes/implemented/testing/2026-11-30-dsh-five-step-ladder-gap-closure.md)。

| # | 失败类 | 最低能看见的层 | 本仓载体 | 状态 |
|---|---|---|---|---|
| 1 | 纯逻辑 / 编解码 / 数据变换 | keyless unit + 增量变异抽检 | `tests/lib`、`tests/tools` + [src-lib-mutation](checks/src-lib-mutation.test.ts)（`deliverables-catalog`/`signoff`/`doors` 7 组 BUG 变异进 `generative.e2e`） | 有 |
| 2 | 服务 / 注册表 / 贡献生命周期（dispose 后残留） | unit + 生命周期 + 静态门 | `tests/host`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`R5:scoped-inject-escape` | 有（全量 HMR + 依赖重载 + 静态防逃逸） |
| 3 | 导出形态 / 包入口（Loader 丢弃 inject、default export） | 静态门 + 导出守卫 | `tests/repo/pack/pack-exports.spec.ts` + pack-shape / pack-source | 有 |
| 4 | 工具定义（schema / args / result 渲染） | unit（真 `tools.execute`）+ `tool-schemas.expected.json` sidecar + [tool-diet](../packages/company-pack/src/host/delegation/tool-diet.ts) | `signoff-tool` / `compliance-guards` 行为 spec + 4 角色回放矩阵 `tool-schemas.expected.json`（保依赖静态瘦身后：CEO 52 工具 / VP-Eng 49 工具含 `present`+`quality_loop` / CFO 39 工具含 `request_signoff` / `worker-researcher` 18 个受限工具 schema，无 `write`/`edit`/`subagent`/`bash`/`workflow`） | 有（录制 sidecar 钉死 + `tool-schemas` 零 diff + [tool-usage-audit](../checks/audit/tool-usage-audit.ts)） |
| 5 | 模型可见文本（prompt / 工具描述 / 诊断） | **组装转录**（keyless 回放） | [replay.e2e.ts](../checks/lanes/replay.e2e.ts) 5 场景 keyless 矩阵（`foundation-workspace` + `company-handbook-smoke` [CEO] + `company-vp-eng-prd-gate` [VP-Eng + 真 `prd-gate` deny + 独立 `workspace.expected/`] + `company-cfo-signoff-surface` [CFO] + `company-support-isolation` [worker-researcher 零手册/只读]）+ `replay-fixture-freshness` / `replay-scene-liveness` 双门禁 | **有**（Wave 4 补齐 4 角色原型 + 工具调用/门禁 + support 隔离 keyless 回放，≤ 15s） |
| 6 | 会话 / 持久化 / 迁移 / 事件契约 | unit + 真持久化与 Producer-Consumer 世界断言 | `tests/host/ledger`、`tests/host/logging/host-observability-real-persistence.spec.ts`、`tests/host/contract/dsh-producer-consumer-contract.spec.ts`（真 `SessionStore` + `SessionProjectionRegistry` + `fork` 驱动 `pendingQuestions`/`companySessionPulse`/`session-events`）、`tests/support/dsh-contract-fixtures.ts` | 有（含 DSH 真 v4 zstd 持久化↔诊断与真事件流 Producer↔Consumer 三向对账） |
| 7 | provider / adapter / 模型路由 | unit + with-key e2e | 本仓无 provider 插件 | 不适用 |
| 8 | 子进程 / 沙箱 / 并发写 | 真进程 + 独立 home | `company-root-process.e2e`、`two-homes` | 有资产；**按面 pre-push 已接，进程级矩阵在 weekly** |
| 9 | client UI / 浏览器 / 布局 | DSH 原生 slot/whole-client 装配 + 真 `SlotRenderer` 面板契约 generator + 薄真页面几何（CI 热路径） | `SlotTestRuntime` + 真 `SlotRenderer`、`tests/client/company-panel-contract-generator.spec.ts`（动态遍历全量公司面板/子区 + `t` 响应性 + `keepMounted` 切会话重置）、`tests/client/company-slot-interactions.spec.ts`、`tests/client/company-client-lifecycle-and-surface.spec.ts` + `ui-scene --isolated --audit-layout --slash-check` / `--lang en`（接入 `ci.yml` + `fresh-clone.yml`） | 有（全量面板经真 `SlotRenderer` 验切语/切会话重置/竞态/空态归档/HMR；CI 实跑双主题 WCAG AA 对比度、390 窄屏、斜杠、选择器心跳、`en` 零中文与 SSE/宿主日志校验） |
| 10 | 配置 / profile / 组合（`cordis.yml`） | 静态门 + 真 bundle roster + 真挂载 | `company-client-lifecycle-and-surface.spec.ts` + `preset-smoke` / `client-load-smoke` + manifest specs | 有；bundle 级禁用态已进秒级单测 |
| 11 | 性能敏感路径（时间 / 内存 / 吞吐） | 合成规模基线 + 预算常量自测 + 有界扫描守卫 | [scale-budget.spec](repo/budget/scale-budget.spec.ts)（1,000 条台账/成品目录/培养记录/会话事件 + 300 篇 notes 交叉审计预算 + 探针有界扫描上限） | 有（合成规模与有界扫描基线已落毫秒级；真实多 GB 盘 I/O 与浏览器渲染 FPS 仍属显式未覆盖） |
| 12 | 文档 / 生成物 / 指针 / 示例契约 | 静态门 + Doc-as-Test 真解析器单测 | `md-links` / `bare-path` / `doc-budget` / `dist-freshness` + `tests/content/doc-examples-contract.spec.ts`（`AGENTS.md`/模板/围栏 JSON/meta 直通真解析器）+ `tool-surface-consistency.spec.ts`（反引号与自然语言已摘能力） | 有（静态指针 + 文档示例与真实解析器闭环） |
| 13 | 产品 Agent 行为决策与副作用合规（路由 / 组队 / 签核 / 旁文件 `Mb` / Judge 校准） | 离线 Minefield 判分 + `ctx.tools.guard()` 硬拦截 + DSH-SDK 多跑评估 + Verifier 校准 | [compliance-guards](../packages/company-pack/src/host/delegation/compliance-guards.ts) + [behavior-eval.ts](../tools/lib/eval/behavior-eval.ts) + [behavior-eval-corpus.ts](../tools/lib/eval/behavior-eval-corpus.ts) + [verifier-calibration.ts](../tools/lib/eval/verifier-calibration.ts) + [behavior-eval.entry.ts](../checks/lanes/behavior-eval.entry.ts) + [verifier-calibration-audit.ts](../checks/audit/verifier-calibration-audit.ts) | **有（已接 Wave 1–4）**（跨角色代笔/缺 MRD 写 PRD/越编拉人已下沉确定性 `tools.guard()`；离线 6 红线+DSH-SDK 隔离多跑+24 题行为集，支持 `finalText` `replyCheck`、目标内容断言与 `--concurrency`；Verifier 18 份金标集完成基线对齐与定性分界修复，live `--order-swap` 实测从 J=0.0000 升至 J=0.8889（TPR=1.00 / TNR=0.89，1 件残余位置翻转在 maxFlipRate=0 下诚实 fail-closed），见 [校准与评估升级 Note](../notes/implemented/testing/2026-12-28-verifier-calibration-rehabilitation-and-eval-upgrades.md)；有密钥漂移模板 = `.github/workflows/drift-eval.yml` opt-in） |

## 怎么用（一句话）

改动落笔前问一句：**「这次最可能坏的是哪一类？」** 选中一行，按「最低能看见的层」挑检查；
一行都选不出来 = 要么这次没有行为变更（走文档/静态门），要么表缺一行——立卡改表，不许硬套。
同一变更常跨多行（例如改 preset 同时触碰模型可见文本与组合装配），每行各要一条证据。

## 插件五台阶对表

> 本仓本身是 DSH 插件，DSH 给插件作者的**五级台阶**（导出形态 → 行为 spec → 注册生命周期 → REAL composition → 组装转录；`_digested/test-strategy/plugin-testing/13–15`，登记 = [external.md](../docs/reference/external.md)）是比上表更贴身的尺子。
> 与上表分工：上表答「这类失败哪层看得见」；本表答「**这个插件面的五阶齐了吗**」。改动触及 host/client `apply`、`inject`、host config 键、`cordis.patch.yml` / preset 组合行、任何 registry 贡献时逐行过；执行次序 = [test-asset-definition](../.agents/skills/test-asset-definition/SKILL.md) 步骤 2。
> 状态列只写 有 / 部分 / 缺；「缺 / 部分」= 已登记缺口，补齐时同 diff 翻「有」。「最小形态」列是 DSH 原样，缩写它就失去了判据。

| 阶 | 抓什么 | 最小形态（DSH 原样） | 本仓载体 | 状态（2026-11-30 实测） |
|---|---|---|---|---|
| 1 导出形态 | Loader 丢弃命名空间 / default export 混入 / `inject` 丢失 | `expect('default' in mod).toBe(false)` + `unwrapExports` round-trip + `name`/`inject` 穿过仍在 | [pack-exports.spec](repo/pack/pack-exports.spec.ts)（host + client 两半） | 有 |
| 2 行为 spec | 逻辑 / 边界 / 错误路径 / 事件顺序 | 挂真依赖服务，只 stand-in 最外层（模型 adapter / 网络 / 时钟）；从注册后的入口调 | `tests/host`、`tests/client`（Slot / whole-client 真运行时）、[host-loader-and-testkit.spec](host/index/host-loader-and-testkit.spec.ts)（testkit + mock-server + 真 zstd 持久化） | 有 |
| 3 注册生命周期 | dispose 后贡献残留，**或邻居 built-in 被误删** | 注册 → 断言在 → `await fiber.dispose()` → 断言贡献消失**且服务 built-in 仍在**（两半） | client 面两半齐（[company-client-composition](client/company-client-composition.spec.ts) / [lifecycle-and-surface](client/company-client-lifecycle-and-surface.spec.ts)）；host 面 12 个 dispose 用例中两半已证 = 原 5 + 本轮 5（[for-each-agent](host/run-bundle/for-each-agent.spec.ts) section / [compliance-guards](host/delegation/compliance-guards.spec.ts) restrict+guard / [apply-lifecycle](host/index/apply-lifecycle.spec.ts) ×2）；余 2 例（apply-lifecycle:88、host-composition:135）dispose 根 ctx，邻居同归零属预期 | 有 |
| 4 REAL composition | 手搭 `ctx.plugin()` 过了，真 Loader 下不工作 | **两级**：① 进程内真 Loader boot test-only `cordis.yml`（`ctx.plugin(Loader)` + `loader.internal.import` 白名单 + `loader.create` + `await`）→ 断言内部状态与 **Config 两脸**；② 子进程 smoke 断言发布形态拓扑 | ① [host-loader-composition](host/index/host-loader-composition.spec.ts)（真 Loader boot + 逐 entry ACTIVE + shipped `cordis.patch.yml` 入口键 + `handbookSkipPresets` 两脸；insert / `!!js` / `disabled` 归 level 2）；② [preset.entry](../checks/lanes/preset.entry.ts) / [client-load.entry](../checks/lanes/client-load.entry.ts) / [replay.e2e](../checks/lanes/replay.e2e.ts) | 有 |
| 5 组装转录 | 模型可见 schema / prompt / 工具结果漂移 | 同 PR 加/刷录制场景或等价金样；diff 人工过目；`workspace.expected/` 独立编写，refresh 不改写 | [snapshots/replay/](../snapshots/replay/) 5 场景 / 4 角色原型（CEO / VP-Eng+prd-gate+独立 oracle / CFO / support 隔离） | 有 |

- **Config 两脸**：进入模型可见面的 host config 键至少一条用例经真 Loader boot 证明**模型可见面**（prompt / 工具 description）与**行为面**同随（当前 = `handbookSkipPresets`）；`DEFAULT_*` 常量或单测直调 `apply` 不构成可配置性证据。单面键（如 `cultivationRoot` 只影响文件系统）免两脸，但须真 boot 接受其值。
- **采用等级**：本仓公开发布 + 有 built 入口 = **L2** → 五阶全必选 + built smoke（[release.entry](../checks/lanes/release.entry.ts)）+ with-key e2e 独立 workflow（[drift-eval.yml](../.github/workflows/drift-eval.yml)，opt-in）。
- **7 preset 不建场景的张力**（policy）：4 原型按**代码分支**覆盖全部注入 / 门禁 / 隔离路径；但 CMO 等 persona 文案改动仍是模型可见面变更，今天只有 `tests/presets` 的声明级检查、无 keyless 转录 pin——此类回归一旦出现即扩场景，不在事前建。

## 复发棘轮（2026-11-14）

- 同一失败类连续两轮 exploratory 出现，且资产形状只有 `example` → 下一轮必须补生成器/模型/元测试；再补一条手写 spec 不算。
- 资产形状词表 = `example | generator | model | meta`；census 的 `shape` 列是账，`tools/lib/core/asset-lanes.ts` 是唯一家。
- Note 的未覆盖缺口写在 `## 后果` 里并点名落盘锚点（2026-11-30 起 `## 未覆盖轴` 不再必填；`notes-axes` 已退役，格式面由 `notes-format` 守）。
- 具名守卫只升不降；新修 BUG（opened ≥ 2026-11-15）必须在 spec/test 标题里带 `BUG-nnn`，或在 `checks/lib/bug-graduation.json` 有通过校验的 graduation 记录；账 = `tests/BUG-COVERAGE.generated.md` + `tests/support/bug-coverage-baseline.json`。
- **端到端探索 → DSH 原生下沉漏斗（2026-11-29）**：端到端探索只作**发现雷达**（一次性探测放 `runtime/tmp/` 用完即删，不留新慢 E2E 债）；确认真问题后按下表优先级向下沉淀，并同步退役被替代的旧慢探针（退登记 `asset-lanes.mjs` + 下调 `MAX_PROBES`）。

## 可靠性与性能

- **归因阶梯**（flake 出现时按序问；加超时 / 重试 / sleep 是 [testing.md §3.5](../docs/testing.md) 的掩盖黑名单，不是台阶）：① 单跑绿、并跑红 = **spec 自身缺陷**，先查自己持有的进程级资源（fake timers / `process.env` / 端口 / 临时目录）是否在 `afterEach` 恢复到原状；② 再查每个获取的资源是否有明确 owner 负责到静默（teardown 等到子进程退出、端口释放，不是发出 kill 就算）；③ 一次绿的重跑不证明是基础设施问题，保留首次失败现场（日志 / 临时目录）再归因。依据 = DSH 08「共享执行环境 + 资源归属 + quiescence」。
- **性能与规模层**（上表 #11）：由 [scale-budget.spec](repo/budget/scale-budget.spec.ts) 提供 1,000 条合成记录预算基线（预算常量自身带单测）+ 探针有界扫描上限守卫，防止随使用时间增长路径出现 O(N²) 退化或全量解压 OOM；真实多 GB 盘/浏览器帧率压测仍按需手动跑，不进 required。

## DSH 原生测试武器梯队（选型优先级：从上到下，能低不升）

> 政策与红线唯一家 = [docs/testing.md §3](../docs/testing.md)；新增测试资产执行清单 = [test-asset-definition](../.agents/skills/test-asset-definition/SKILL.md)。本仓源码面铁律：Vitest 一律经 `vitest.config.ts` alias / `tsconfig` paths 指向 `vendor/dsh/packages/` 下对应源码 `src/`（绝不加载构建产物 `lib/`，防双份 React/Cordis 单例）。

| 优先级 | 底座 / 武器 | 速度 | 适合测什么 | 本仓接通状态 |
|---|---|---|---|---|
| 1 | 静态 AST 适应度门（`checks/lib/company-static-audit.ts` R1–R5 + `static-audit-baselines.json`） | ~1–4s | 边界字段必消费、禁硬编码 CJK、R3 `src`/`tests` 类型逃逸棘轮（新文件 0 容忍）、R4 同步+Promise 静默吞错压零、R5 静态 `t`/裸 `node:fs`/冻结头/Cordis `scoped` 护栏 | 已接 `pnpm lint` |
| 2 | 纯逻辑 / 视图模型单测（`tests/lib`、`tests/tools`） | 毫秒级 | 编解码、状态机、读模型、纯函数格式化与对抗性矩阵 | 已接 `pnpm test` |
| 3 | **Client Slot 级真运行时**（`@deepseek-ai/dsh-client-test-runtime`：`SlotTestRuntime.create()` + `TestRemote` / `RemoteError`） | ~10–100ms | 单插件/单槽位在生产 `SlotRegistry` + `SlotRenderer` + `LocaleRuntime` 下的可见行为、实时切语、`dispose()` HMR 清理 | 已接 `vitest.config.ts` & `tsconfig.test-client.json` |
| 4 | **Client Whole-Client 真装配**（`@deepseek-ai/dsh-client-test-runtime/assembly` + `@deepseek-ai/dsh-remote-mock`：`createClientTest` + `bundleRoster`） | ~1–2s | 真 `WEB_PROFILE_BUNDLES + cordis.patch.yml` 裁剪禁用态、跨插件组合、未 stub RPC fail-loud、全量 HMR 重载 | 已接 `vitest.config.ts` & `tsconfig.test-client.json` |
| 5 | **Host 真持久化与真组合台**（真 `SessionStore` + `JsonlSessionPersistence` + `scanZstdFrames`、`@deepseek-ai/dsh-agent-loop-testkit`、`@deepseek-ai/dsh-llm-mock-server`、`@deepseek-ai/dsh-loader-smoke`） | ~0.1–2s | 真 v4 zstd 持久化↔诊断三方一致、真实 tool/hook/seat-guard/agent-loop 组合（仅 mock LLM/Remote/Clock 边界） | 已接 `vitest.config.ts` & `tsconfig.test-vendor-bridge.json`（`host-loader-and-testkit.spec.ts` 实测 testkit / mock-server / loader-smoke+include / v4 zstd 对账，核心 Host spec 已全面迁至真 Cordis `Context`） |
| 6 | **Keyless 组装回放层**（`@deepseek-ai/dsh-session-snapshot` + `@deepseek-ai/dsh-llm-replay` → `replay.e2e.mjs`） | ~15s（5 场景） | 真 `dsh-company-pack` + `web`/`headless` 组装下的 `.v4.jsonl` 会话转录、`system-prompt.expected.md`、`tool-schemas.expected.json`、`prd-gate` deny 与独立 `workspace.expected/` 树零 diff | 已接手动/收口车道（`replay.e2e.mjs` + `replay-fixture-freshness` / `replay-scene-liveness` 静态门禁进 `pnpm verify`） |
| 7 | **薄真浏览器几何与 wire 车道**（`ui-scene --isolated --audit-layout --slash-check` / `--lang en` / `cdp-probe`） | ~35s | 真实 Chromium 双主题 WCAG AA 对比度、390 窄屏几何、21 步斜杠、选择器心跳、禁用 UI DOM 零泄漏、`en` 零中文、`pageerror` + SSE 绊线与宿主日志双证 | 已接 CI（`ci.yml` `run_mount` + 每周 `fresh-clone.yml`）与收口车道（不进 `pre-push` / `pnpm test`） |
| 8 | **DSH 原生 Agent 行为评估栈**（`dsh-sdk-client` + `sandbox-local` + `captureWorkspaceSnapshot` + `session-query` / `session-stats` / `session-telemetry` + `dsh-feedback` + `tools.restrict/guard`） | 分钟级（`k≥3` 独立多跑） | 产品角色在自然语言动议下的自主路由、附带损伤 `Mb=0`、过程 Minefield 一票清零、`first-attempt`/`pass^k`/条件 NFR、LLM Judge 元评测与合规确定性拦截 | **有（已接 Wave 1–4）**（20 题行为题集、`message-feedback` 脱敏导出、Verifier 18 份金标集 + Youden J 门禁、保依赖工具瘦身、`tools.guard()` 红线与 `escape-rate-audit` + opt-in `drift-eval.yml` 已落地；执行单 = [agent-eval-definition](../.agents/skills/agent-eval-definition/SKILL.md)） |
| 9 | **一次性探索脚本**（`runtime/tmp/`） | 分钟级 | 高风险发版前或盲区摸底的发现雷达；**跑完即删，禁入常驻回归** | 按需使用 |
