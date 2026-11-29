# 失败类 → 最低层 → 本仓载体（决策表）

> 用途：变更先归**失败类**，再选「最便宜、但确实能看见它的层」（DSH 05 的 12 行分类在本仓的投影）。
> 主键是失败类，不是目录：目录表答「改这里跑什么」= [README「改动面 → 最窄检查」](./README.md#改动面--最窄检查)；
> 本表答「这类失败哪层才看得见」。两张表并存，不是重复。
> **每行必须点名一个本仓真实载体**；只能写「无」的行 = 缺口，立卡补，不绕过。
> 规则来源与判据 = `_backlog/_archive/research/dsh-test-strategy/`（digest §4、gap-audit §3、roadmap §10）。

| # | 失败类 | 最低能看见的层 | 本仓载体 | 状态 |
|---|---|---|---|---|
| 1 | 纯逻辑 / 编解码 / 数据变换 | keyless unit | `tests/lib`、`tests/tools` | 有 |
| 2 | 服务 / 注册表 / 贡献生命周期（dispose 后残留） | unit + 生命周期 + 静态门 | `tests/host`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`R5:scoped-inject-escape` | 有（全量 HMR + 依赖重载 + 静态防逃逸） |
| 3 | 导出形态 / 包入口（Loader 丢弃 inject、default export） | 静态门 + 导出守卫 | `tests/repo/pack/pack-exports.spec.ts` + pack-shape / pack-source | 有 |
| 4 | 工具定义（schema / args / result 渲染） | unit（真 `tools.execute`）+ 组装 | `signoff-tool` 等行为 spec | 部分：无录制钉 schema |
| 5 | 模型可见文本（prompt / 工具描述 / 诊断） | **组装转录**（keyless 回放） | 现有只有真模型冒烟（抽样） | **缺**：待组装回放场景（研究 B6） |
| 6 | 会话 / 持久化 / 迁移 | unit + 真持久化世界断言 | `tests/host/ledger`、`tests/host/logging/host-observability-real-persistence.spec.ts`、`run-bundle`、`presented-*` | 有（含 DSH 真 v4 zstd 持久化↔诊断三方对账） |
| 7 | provider / adapter / 模型路由 | unit + with-key e2e | 本仓无 provider 插件 | 不适用 |
| 8 | 子进程 / 沙箱 / 并发写 | 真进程 + 独立 home | `company-root-process.e2e`、`two-homes`、`cross-process-fs-probe` | 有资产；**按面 pre-push 已接，进程级矩阵在 weekly** |
| 9 | client UI / 浏览器 / 布局 | DSH 原生 slot 装配/交互 + 薄真页面几何 | `tests/client/company-slot-interactions.spec.ts`、`tests/client/company-client-lifecycle-and-surface.spec.ts` + `ui-scene --audit-layout` | 有（交互/归档/切语下沉至秒级 DSH 装配；真几何含 390 窄屏与宿主日志校验） |
| 10 | 配置 / profile / 组合（`cordis.yml`） | 静态门 + 真 bundle roster + 真挂载 | `company-client-lifecycle-and-surface.spec.ts` + `preset-smoke` / `client-load-smoke` + manifest specs | 有；bundle 级禁用态已进秒级单测 |
| 11 | 性能敏感路径（时间 / 内存 / 吞吐） | benchmark + 预算 | 无 | **缺**：本仓无性能层（显式未覆盖） |
| 12 | 文档 / 生成物 / 指针 | 静态门 | `md-links` / `bare-path` / `doc-budget` / `dist-freshness` | 有（本仓最强的一类） |

## 怎么用（一句话）

改动落笔前问一句：**「这次最可能坏的是哪一类？」** 选中一行，按「最低能看见的层」挑检查；
一行都选不出来 = 要么这次没有行为变更（走文档/静态门），要么表缺一行——立卡改表，不许硬套。
同一变更常跨多行（例如改 preset 同时触碰模型可见文本与组合装配），每行各要一条证据。

## 复发棘轮（2026-11-14）

- 同一失败类连续两轮 exploratory 出现，且资产形状只有 `example` → 下一轮必须补生成器/模型/元测试；再补一条手写 spec 不算。
- 资产形状词表 = `example | generator | model | meta`；census 的 `shape` 列是账，`tools/lib/core/asset-lanes.mjs` 是唯一家。
- `## 未覆盖轴` 的每条必须带 `[covered|policy|environment-gap|unprovable]` 前缀且 `→` 右侧指向盘上真实文件锚点；机械门 = `notes-axes`（生效日 2026-11-14，扫 `implemented/` + `archived/`）。
- 具名守卫只升不降；新修 BUG（opened ≥ 2026-11-15）必须在 spec/test 标题里带 `BUG-nnn`；账 = `tests/BUG-COVERAGE.generated.md` + `tests/support/bug-coverage-baseline.json`。
- **端到端探索 → DSH 原生下沉漏斗（2026-11-29）**：端到端探索只作**发现雷达**（一次性探测放 `runtime/tmp/` 用完即删，不留新慢 E2E 债）；确认真问题后按「静态规则（`company-static-audit`）→ DSH 原生进程内快资产（`createClientTest`/`SlotRegistry`/`RemoteMock`/`SessionStore`+`JsonlSessionPersistence`）→ 薄真页面几何（`ui-scene --audit-layout`）」优先级向下沉淀，并同步标出被替代的旧慢探针（`replaceBy` / `状态：已耗`）。
