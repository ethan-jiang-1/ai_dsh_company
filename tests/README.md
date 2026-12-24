# tests/ · keyless 回归的领域分区与导航

> 什么时候读：选最窄检查、加 spec、判断某一层能证明什么时。
> 本文件管「改动面 → 检查」与「命令与预算」；政策与证明边界 = [testing.md](../docs/testing.md)，逐脚本触发/成本 = 头注 + [checks/README](../checks/README.md)。
> 各区各测什么、**不证明什么**、改动面 → 最窄检查怎么选——本文件做导航 + 改动面映射表（单家，2026-10-10 自 testing.md §2 迁入行级表）。分层与证据政策唯一家 =
> [docs/testing.md](../docs/testing.md)（十层证明边界 / 证据纪律 / 改动面→最小证据）；逐脚本触发/成本/状态
> 唯一源 = 脚本头注（[检查索引](../checks/README.md) 只索引，门禁强制自述）——本文件不复述，防漂移。
> 真模型 / 真浏览器**不进本树**（[repo/layering.spec](./repo/structure/layering.spec.ts) 机械守卫）。
> 行业三分 → 本仓层的对照：**单元 ≈ keyless 单测（本树）；集成 ≈ 装配/机制冒烟与 CLI 集成（[checks/lanes/](../checks/lanes/)）；
> 端到端 ≈ 重放 lane 与认证档（录制回放 / 真模型）**——逐层证明边界唯一家 = [testing.md §1](../docs/testing.md)。

## 分区

| 区 | 测什么 | 不证明什么 |
|---|---|---|
| [tests/host](./host/) | `src/host/` 的 keyless 逻辑与真文件集成；**目录名镜像 `src/host` 的组名**（同名对应；未对应的两侧目录在 [tests/repo/structure](./repo/structure/) 的镜像断言里带理由登记——目前跨 host/client 只剩三条：`contract/`、`index/`、`i18n/`） | Cordis 真装配、profile 挂载、会话级行为 |
| [tests/lib](./lib/) · [tests/content](./content/) | `src/lib/` 纯逻辑（**目录名镜像 `src/lib` 的九组**：presence、cultivation、docs、deliverables、delegation、startup、accounting、company、shared）+ `content/` 形状与合同（模板头、产品类型包、交付模式包、编号合同、两轴 scenario；[试点 Note](../notes/implemented/testing/2026-11-20-quality-prevention-contract-pilot.md)） | Host 注册/装配、运行时注入行为 |
| [tests/client](./client/) | client 面板视图模型 + 静态渲染 + CSS 守卫；Lead/follow 适配器与 tab 注册目录（真实 Cordis `Context`/`SlotRegistry`）；多实例探活 disposer 契约；whole-client 档（真 `bootClient` × web profile bundle roster）覆盖 `apply` 组合与 fiber 卸载/重载。**目录名镜像 `src/client` 的组名**（同名对应；根只留 whole-client 组合 spec）；另有 `i18n/` 快速回归（字典/页签壳/缺省 locale），属性区，不镜像源码组 | 真浏览器渲染交互（→ client-load-smoke；真页面页签/错误环 → ui-scene-smoke） |
| [tests/presets](./presets/) | persona / skills 声明内容；两轴 coverage（product-type 五件齐 + playbook + fixture / delivery-mode 经营侧方法 + workflow 分派 + awareness） | 组合装配与工具行实际生效（→ preset-smoke + 会话日志证据） |
| [tests/repo](./repo/) · [tests/contract](./contract/) · [tests/tools](./tools/) · [tests/session](./session/) · [tests/evidence](./evidence/) · [tests/ui](./ui/) | 仓库合同（**按 owner 分六个子目录**：structure、pack、release、docs、budget、security——钉的是 `docs/`、`package.json`、`checks/` 与生成物，**没有单一的源码对象，所以不按源码分**；清单 = 目录本身）· 引擎合同与真值表 · 维护面纯逻辑（`tools/lib` 为主，兼 `checks`/`probes` 的纯函数） · 会话日志/诊断/探针驱动 · 协作与证据判据 · 页签目录（金样 = expected） | 运行时或 CLI 端到端行为 |
| [tests/checks](./checks/) | 门禁自测（`*.test.ts`，Vitest 独立配置，`pnpm test:checks`）：每个 guard 的拒绝分支/负例；不是产品 spec | 产品行为（→ checks/lanes 或 probes） |
| [tests/support](./support/) · [tests/fixtures](./fixtures/) | 共享夹具/合成输入与 provenance（不是 spec；`fixture-provenance` spec 守卫，pnpm test） | 产品行为或运行时行为 |

spec 清单 = 各区**目录本身**（DSH no-index 教义——清单随仓库增长，写进文档必过期）；导航到区，不到件。
全集覆盖判据 = [guard-surfaces Note](../notes/implemented/process/2026-11-16-guard-surfaces-not-samples.md) 与 [live-pointers Note](../notes/implemented/process/2026-11-16-move-side-effects-and-live-pointers.md)；待办边界对象 = [attention Note](../notes/archived/bug-fix/2026-11-23-e2e-round6-one-boundary-object.md)。

## 改动面 → 最窄检查

| 改动面 | 最窄检查（先跑这个） | 受影响时升档 | 同 diff 义务（政策原则 = [testing.md §2](../docs/testing.md)） |
|---|---|---|---|
| persona / skill 文案（`packages/company-pack/presets/`） | `pnpm test tests/presets` | [preset-smoke](../checks/lanes/preset.entry.ts) | **行为判据面**改动（改变"模型被要求做什么/判据怎么落"）→ 场景同 diff 必带（DSH-SDK 不喂答案两件套 = [behavior-eval](../checks/lanes/behavior-eval.entry.ts)）；纯措辞润色 → 连通档兜 |
| 手册 / CHARTER / 模板（`packages/company-pack/content/`——**只读注入面**；host 注入，不落 workspace） | `pnpm verify`（handbook-budget + **replay-fixture-freshness**：runnable 场景的注入新鲜度静态比对） | [handbook.spec](./host/prompt/handbook.spec.ts)（keyless：content/override/section 注册）+ 受影响 replay 场景重跑（[replay-smoke](../checks/lanes/replay.e2e.ts)：4 角色矩阵与 `foundation-workspace`） | 注入内容变化 ⇒ 受影响 runnable 场景**同 diff 刷新/重录**（authored 场景用 `--refresh`）或声明降档（带日期理由）；规矩变化 ⇒ 行为判据面义务同上行 |
| bundle / preset 行 config（机制面） | `pnpm test tests/presets` | + [delegation-smoke](../checks/lanes/delegation.entry.ts)（工具行） | 同 diff 必带 |
| workflow/subagent 机制面（schema 语义 / 结果渲染 / 精准 Team 模式 / retry 深度与注册面） | `pnpm test tests/contract`（真引擎渲染与子集语义）+ `pnpm test tests/host/delegation/company-team-mode.spec.ts` + `pnpm test tests/presets/delegation-retry.spec.ts tests/host/delegation/subagent-retry.spec.ts` | `node --import tsx/esm checks/lanes/workflow-contract.e2e.ts`（keyless 机制档；改组合行或升 pin） | 原生统一具名控制面见 [Slice 2 Note](../notes/implemented/architecture/2026-12-06-dsh-022-slice2-delegation-unification.md) |
| client 面板（用户可见面：视图模型/组件/文案/CSS，`src/client/`） | `pnpm test tests/client`（按模块点名 spec，含 `client-face` / `style-lifecycle`） | [ui-scene-smoke](../checks/lanes/ui-scene.entry.ts) `--isolated --expected`（隔离空壳页签文本金样；`--steps` 复现交互）+ [client-load-smoke](../checks/lanes/client-load.entry.ts) + [cdp-probe](../probes/browser-visual/cdp-probe.ts)（活体全页签） | 用户可见改动 → 同 diff 刷金样（`--refresh-expected`）/ 对应 visual probe；新增/改文案先加载 `company-ui-change-definition` skill，zh+en 成对落 `company` 字典 |
| company 读模型逻辑（`src/lib/` 判据：deliverables / authorship / ledger） | `pnpm test tests/lib`（按模块点名 spec；content 面用 `tests/content`） | oracle 反证（真样本钉列）；**新增模块/影响导出面 → 加 `pnpm test tests/repo`（pack-exports 守卫）** | 改**用户可见文案/显示名**（如 `presence-status.ts` 的 `PRESET_DISPLAY_NAMES`）⇒ 同 diff 刷 UI 金样（`ui-scene-smoke --isolated --refresh-expected` 后 `--expected` 复核；BUG-048 教训） |
| host 逻辑（`src/host/`：bootstrap / workspace-resolution / handbook / catalog / catalog-state / presented-ledger / cultivation / lease / bundle-manifest / governance-export / revoke-journal） | `pnpm test tests/host`（按模块点名 spec；真文件集成）；**跨载体不变量 → `pnpm test tests/host/contract`** | `pnpm test tests/repo`（导出/布局）+ `pnpm typecheck`；新写入口不登记 → `pnpm verify` 红 | 新持久化路径 → 加 shape / 登记 `checks/lib/carrier-registry.ts`，同 diff；不要只加模块 spec |
| 启动入口 / workspace 解析 / 公司状态（`src/host/startup*`、`tools/dev/company.ts` dev-only） | `pnpm test tests/host`（bootstrap/manifest/presented-domain） | [company-entry-smoke](../checks/lanes/company-entry.entry.ts) + [release-smoke](../checks/lanes/release.entry.ts) + [client-load-smoke](../checks/lanes/client-load.entry.ts) | 新入口同 diff 进 checks/README；`pnpm verify` script-index/status |
| 类型面（改 `src/**` 的导出/导入签名） | `pnpm typecheck`（四套 `tsconfig.test-*` 并集全覆盖：直引 vendor 源的 spec 由 `tsconfig.test-vendor-bridge.json` 承接，清单以配置为准；fresh clone 需先按 [bootstrap](../docs/guides/bootstrap.md) 构建 vendor client 类型） | [release-smoke](../checks/lanes/release.entry.ts)（发布前）；`verify` 的 src-layering 只守方向不守类型 | — |
| pack 导出/注册面（Host / Client 注册改动） | `pnpm test tests/repo`（导出形态）+ `pnpm test tests/host`（Host 注册回调行为）+ `pnpm test tests/client`（Client 槽注册） | [release-smoke](../checks/lanes/release.entry.ts)（真实安装形状；含 researcher） | — |
| 发布 / 升 pin | `pnpm test tests/repo`（release-foundation 等） | [release-smoke](../checks/lanes/release.entry.ts) + 升 pin 程序（合同 = [release.md](../docs/contracts/release.md)；合成回放含 `company-handbook-smoke` 验 pack 装配与手册注入，多角色业务录制仍在部署仓） | — |
| 检查与工具入口（`checks/**`、`probes/**`、`tools/**`） | 消费它的 keyless spec + `pnpm verify`（头注/结构门禁） | 真实入口冒烟按脚本头注「何时跑」 | — |
| S4 Docker 部署面（`tools/deploy/`、`.dockerignore`） | `pnpm test tests/tools/deploy-assets.spec.ts tests/tools/docker-verify.spec.ts` + `pnpm test:checks` | `--quick`（compose/Caddy）；改构建链/入口/升 pin → [verify-docker](../tools/deploy/verify-docker.ts) | `pre-push` 命中容器面仅打印提醒，不阻断 |
| 文档 / 指针 | `pnpm verify`（md-links / bare-path / doc-budget） | [entry-probe-smoke](../checks/lanes/entry-probe.entry.ts)（入口链文档改动后） | — |

**按面触发（2026-11-13 起；2026-11-16 扩 coveredBy / fail-closed；2026-11-27 BUG-406/407 职责归位）**：pre-push 定位为免浏览器/免 `DSH_HOME` 的确定性安全网——无条件跑 `verify`，其余按出站改动面由 `planPrePush` 精准分派（docs-only 只跑 `verify`；代码/测试/探针跑受影响面检查 + 最多一次合并去重 vitest）。真入口面（`client-load`/`preset`/`replay`）解耦至开发收口 `source tools/dev/env.sh && pnpm smoke:surface` 与 `release:verify` 强制兜底；全量 `coverage:ratchet` 下沉至 `release:verify` / 每周 CI（`fresh-clone.yml` 另覆盖 `replay` 与 `channel-matrix`）/ 手动。**面成员与 `coveredBy` 唯一家 = [`tools/lib/core/asset-lanes.ts`](../tools/lib/core/asset-lanes.ts)，本文件不复述面表**。没有额外 lane 的面须用 `coveredBy` 申报由哪条无条件或按面步骤覆盖，且该步骤须真实加载/解析该面（`probes/**` = 按面 `test:spec` 跑入口图 spec）；未分类路径退出非零，另由 verify 的 `surface-coverage` 判红。`pnpm smoke:all` = 本地全量 keyless，每周 CI 跑 `--ci`；新增冒烟不登记 = `pnpm verify` 红。失败类→层决策表 = [failure-classes.md](failure-classes.md)；资产盘子 = [CENSUS.generated.md](CENSUS.generated.md)（生成物）。

换档原则与每层证明边界唯一家 = [testing.md §1](../docs/testing.md)；同 diff 义务列的政策（含「不替代组装转录」）= [testing.md §2](../docs/testing.md)；命令与预算速查 = 本文件「验证分层与预算」。

## 新 Agent 首跑验收（推荐，非强制）

- **有 `DEEPSEEK_API_KEY`**：`source tools/dev/env.sh && tsx checks/lanes/entry-probe.entry.ts`——真模型认证档，
  逐题验证入口链路由与证据（机器分 + 来源哈希；成本与触发见头注）；不进 `pnpm test`、**不作门禁**。
- **无 key**：`pnpm verify` + `pnpm test` + `tsx checks/lanes/client-load.entry.ts`——结构门禁 + keyless 回归 + client 真挂载三件套（前置：`pnpm run setup` 已跑完——pack 已装、client/前端 dist 已构建，否则末件报 client bundles not found；另需 chromium，`pnpm dlx playwright install chromium`，setup 不装）。

## 验证分层与预算（命令速查；2026-10-27 自开发环 §9.1 迁出）

**教训（R3）**：把"真浏览器 + 真模型 + 真 UI"的委派卡 e2e 当回归门禁——240s 都没等到（CEO persona 的
开工仪式先烧 5–6 步模型往返），且**依赖模型配合**：模型不调那个工具就永远绿不了。**这是层次放错，不是脚本写得不好。**

**分层（按"要不要模型"切，不按"重不重要"切）**：层定义与证明边界唯一见 [testing.md §1](../docs/testing.md)；本表只给命令与预算速查，每个脚本的触发条件与成本在它头注里（`script-triggers` 强制自述）——**别把逐个脚本的触发条件抄回本表**（2026-09-26 实测本表曾漏 6 个已存在脚本，而 AGENTS.md 又指回本表，成环）：

| 层 | 时间 | 跑什么（代表脚本；**它自己的触发条件在头注**） |
|---|---|---|
| **四层命令** | spec/checks 秒级；e2e/entry 按面或每周 | test:spec / test:e2e / test:entry / test:checks（后缀 = lane 见 [suffix-lane](../notes/implemented/testing/2026-11-13-suffix-lane-alignment.md)；快档围栏见 [asset-fence](../notes/implemented/testing/2026-11-13-test-asset-fence.md)） |
| 文档/结构 keyless | 秒级 | `pnpm verify`（含当前 Markdown 链接、UTF-8 字节预算、裸路径、分层方向与 pin 一致性门禁） |
| **类型面 keyless** | 秒级（增量） | `pnpm typecheck`（四套 `tsconfig.test-*` 并集全覆盖，清单以配置为准；改导出/导入签名或测试类型时跑——verify 与 test 都不做类型检查） |
| **单元/组件 keyless** | 秒级 | `pnpm test` 或相关 Vitest 文件——含 UI 组件的**纯函数视图模型 + 静态渲染**（`react-dom/server`，不需要浏览器）；便宜 smoke lane = `pnpm smoke:fast`（4 条，~2.2s；pre-push；只证明资产还活着） |
| 装配 keyless | ~25s | `client-load-smoke`（真页面零挂载失败；slot 名写错会在这里炸） |
| 机制/边界（1 条 prompt） | ~30s | `delegation-smoke`（模型可见工具目录 + shadow 边界） |
| **重放 lane（第三档，无 key）** | 现行 5 场景 ~14s | `replay-smoke`（默认跑全部 5 个 runnable 合成场景：`foundation-workspace` + `company-handbook-smoke` [CEO] + `company-vp-eng-prd-gate` + `company-cfo-signoff-surface` + `company-support-isolation`；三态活性门见 [replay-liveness](../notes/implemented/testing/2026-10-09-replay-scene-liveness.md)）——要起进程，不进 `pnpm test`。真页面车道 = `ui-scene-smoke`（自起实例，~40s） |
| CLI 集成（keyless，需子进程） | 秒级 | `tsx checks/lanes/snapshot-motion.e2e.ts`（真实 CLI + 临时 fixture；不进 `pnpm test`） |
| 发布与分发（无 key） | 分钟级 | `release-smoke`（构建→npm pack→干净 profile→plugin add→built 入口 boot 冒烟；合同 [release.md](../docs/contracts/release.md)） |
| 按面 CI（run_mount） | 分钟级 | `ci.yml` 追加 `export-dist` → `company-entry-smoke`：`_dist` tarball→干净 profile 的当天安装证据（[Note](../notes/implemented/process/2026-12-24-per-surface-tarball-clean-profile-ci.md)） |
| 容器交付（无 key，按需） | `--quick` ~2s；增量 ~20s；冷建分钟级 | `pnpm exec tsx tools/deploy/verify-docker.ts [--quick\|--no-cache]`（触发与边界见头注及 [deploy README](../tools/deploy/README.md)） |
| 认证档（真模型） | 分钟级 | 按面选择（**逐个脚本的触发条件与成本见其头注「何时跑」**；`script-triggers` 门禁强制） |
| 行为质量档（认证） | 分钟级 | `candidate-scan-eval` 已耗（语料移出本仓；产品 Agent 行为评估见 Eval 底座） |

**证明边界（每层只证明自己能观察的性质）的唯一家 = [testing.md §1](../docs/testing.md)**
（2026-10-04 立测试宪法时自开发环迁入——宪法还拥有：改动面→最小证据政策（行级映射表 = 本文件「改动面 → 最窄检查」）、证据纪律（条数以宪法 §3
实列为准，别在此复述数字）、资产
三分法、自测轮授权、已知未覆盖面、升级地图；本节只留命令与预算）。换档先问"这一层能证明我关心的
性质吗"，不为安心堆档。

**三条硬规矩**：

1. **真模型 / 真浏览器不进迭代环的秒级回归档**：keyless 单测与结构检查保持快速；认证档仅在受影响面或验收要求时运行，不按“轮末/每轮”机械触发。需要真入口 → 写 `checks/lanes/*.entry.ts` / `*.e2e.ts`，别塞进 `tests/`。**这条有机械门禁**：[`repo/layering.spec.ts`](repo/structure/layering.spec.ts) 扫 `tests/**` spec 文本，命中 `node:child_process` import / playwright / 密钥（`DEEPSEEK_API_KEY`|`credentials.yaml`）即红（已反证：塞一行 `import { spawn } from 'node:child_process'` 立刻变红）；`spawn(`/`fetch(` 调用点**不**机械扫（raw-text 会误伤夹具字符串），由 import ban + 下条驱动 import 禁 + 分层纪律守。**R5a 起另禁两条**（均双红证）：tests/
   不得 import `checks|probes|tools` 下的驱动/入口脚本（三处 `lib/` 纯逻辑库除外）；任何 vitest 配置不得把
   `checks|probes|tools` 编进测试发现——重放 lane 是第三档，只由 `checks/lanes/replay.e2e.ts` 驱动。同文件亦扫
   `tests/**/*.spec.ts(x)` 与 `tests/checks/*.test.ts`，禁读仓库根 gitignored `_dist/` 产物（仅豁免
   tracked `_dist/安装手册.md` 与 `mkdtempSync` 自建夹具）。
2. **能做成纯函数就做成纯函数**：UI 组件把"展示事实"抽成纯函数（范本 `delegationCardModel`），
   keyless 单测直接断言它——组件层就永远不需要模型与浏览器。
3. **认证档要能"重放"而不是"重跑"**：真模型跑一次 → 会话日志归档 → 后续用归档做回放断言
   （R5a replay harness）。**重跑只在升 pin 或行为确实要改时做**；R3 的委派卡端到端（模型→工具→卡片）
   就留给 R5a 的 replay harness（试过的慢 e2e 已否决，原因见 [delegation.md §6](../docs/contracts/delegation.md)）。

**回归层预算**：`pnpm test` 保持 keyless 纯进程内（真模型/浏览器进 `checks/lanes/`）；本地默认 `nice 10` 并按 `tools/lib/core/cpu-budget.ts` 限流退让（`VITEST_MAX_WORKERS` 覆盖 worker 数；`DSH_NO_NICE=1` 单独关闭降优先级）。改单模块跑最窄 spec，全量含 whole-client。禁在 `it()` 内动态 `import()` 阻塞 transform；超时先查重复引导，勿盲加超时。

## 新 spec 落点

keyless 单测唯一后缀 `*.spec.ts`（[testing.md §1.1](../docs/testing.md)）；按**区**归位，区内再看轴：**有源码组的区**跟组名同名（`tests/host/`、`tests/client/`、`tests/lib/` 下的同名目录，镜像对齐见 [dir-alignment](../notes/implemented/architecture/2026-11-15-src-tests-dir-alignment.md)，对抗性边界矩阵见 [adversarial-matrix](../notes/implemented/testing/2026-11-13-adversarial-shape-matrix.md)），**没有源码对象的区**按 owner 或消费者归（`tests/repo/` 的六个 owner 子目录、`tests/session/`、`tests/evidence/`、`tests/ui/`）。需要真进程 / 浏览器 / 模型的检查写 `checks/lanes/*.ts` 或 `probes/*.ts` 并在头注自述「何时跑 / 成本 / 状态」——不塞进 tests/（layering 守卫拦截）。
本文件骨架由 [repo/navigation-assets.spec](./repo/docs/navigation-assets.spec.ts) 钉进回归（2026-10-05 红→绿落地）。

> ⚠ 类型面 = `tsconfig.test-client.json`（tests/client）+ `tsconfig.test-company.json`（tests/host、tests/lib、tests/content、tests/presets）+ `tsconfig.test-harness.json`（tests/repo、tests/tools、tests/session、tests/evidence、tests/ui）+ `tsconfig.test-vendor-bridge.json`（tests/contract 及直引 vendor host 源的 spec），并集零遗漏（`typecheck-coverage-claim.spec` 机械守卫）。
