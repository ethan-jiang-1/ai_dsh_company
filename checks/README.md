# 检查与工具索引（judge · show · operate 三面）

> 面：judge（会拦人的判断）。规则与例外 = [surface-contract](../docs/policy.md)。

> 什么时候读：要跑/新增门禁、冒烟、探针或审计时。按要证明的对象选下面的入口。
本文件是**索引**（政策 = [测试宪法](../docs/testing.md)；改动面映射/验证分层/命令预算 = [tests/README](../tests/README.md)）；**触发条件、成本、状态与参数的唯一家 = 脚本头注**，这里只分类与链接（复述必漂）；开发环境 = [开发环](../docs/guides/dev-loop.md)。

## 快速选择

| 当前目标 | 入口 |
|---|---|
| 检查结构、引用与簿记 | `pnpm verify` → [run-gates](run-gates.ts) |
| pre-push 按面分派与收口真入口 | [pre-push-surfaces](pre-push-surfaces.ts)：push `--exec-plan` 跑免环境窄检查 + 单次 vitest（未分类 fail-closed）；收口 `pnpm smoke:surface`（`--lanes-only`）跑命中真入口 |
| 看运行态全景 / 场景 / 会话历史 | `pnpm orient` → [orient](../probes/analyze/orient-probe.ts) |
| 看最近会话的失败摘要（中断轮、非零 bash、待审批也算） | `pnpm diagnose [--strict]` → [diagnose](../probes/analyze/diagnose-probe.ts) |
| 检查密钥与凭据暴露面 | [security-scan](gates/security-scan.ts) · [tracked-secrets](gates/tracked-secrets.ts) |
| 检查局部逻辑或静态渲染 | `pnpm test` → [tests](../tests/)；分层守卫 = [layering.spec](../tests/repo/structure/layering.spec.ts) |
| 确认测试资产还活着 | `pnpm smoke:fast` → [fast](lanes/fast-lane.ts)（4 条，秒级；pre-push）；全量 = `pnpm smoke:all` → [keyless-lane](lanes/keyless-lane.ts)（每周 CI 跑 `--ci`；成员唯一家 = [lane 注册表](../tools/lib/core/asset-lanes.ts)） |
| 类型 / 导入签名改动 | `pnpm typecheck`（命令与预算 = [tests/README §验证分层与预算](../tests/README.md)） |
| 确认角色真的挂载 | [preset-smoke](lanes/preset.entry.ts) |
| 确认 client 真的装配 | [client-load-smoke](lanes/client-load.entry.ts) |
| **看真页面 / 复现 UI 症状 / 错误链落盘** | [ui-scene-smoke](lanes/ui-scene.entry.ts)：自起实例 → 全部公司页签 + 浏览器错误环 + 隔离档早/中段 `console.error → company-client-errors.log` → 证据（`--keep` 留实例；`--isolated --expected` = 隔离空壳金样档；`--steps` = 复现点击/输入） |
| 查看已运行页面 | [cdp-probe](../probes/browser-visual/cdp-probe.ts)；指南 = [CDP 指南](../docs/guides/cdp-probe.md) |
| **问「一句话会不会把用户卡在审批上」/ 探工具面与内容面诱导** | [explore-evidence-probe `--drive`](../probes/analyze/explore-evidence-probe.ts)：对真 web 实例发真人提问，采「调了哪些工具 / 有没有审批卡 / 收没收口 / 回复尾」，`--isolated` 起临时 home + 临时公司盘（不与在跑的窗口抢 writer lease），`--expect no-approvals|no-tool:<name>|turn-end` 直接判红绿 |
| 确认录制行为与工作区判据 | [replay-smoke](lanes/replay.e2e.ts)（默认跑全部 5 个 runnable 合成场景：4 角色矩阵与 `foundation-workspace`） |
| 确认 workflow 引擎机制（失败重试/fatal/null/回执拼接） | [workflow-contract-smoke](lanes/workflow-contract.e2e.ts)（keyless ~2s，fake provider + 真引擎） |
| 审计动议输出与角色留痕 | [deliverables-check](audit/deliverables-check.ts) · [authorship-audit](audit/authorship-audit.ts) · [journal-audit](audit/journal-audit.ts) · [tool-usage-audit](audit/tool-usage-audit.ts) · [escape-rate-audit](audit/escape-rate-audit.ts) · [verifier-calibration-audit](audit/verifier-calibration-audit.ts) |
| 核对发布链或导出交付包 | [release-smoke](lanes/release.entry.ts) · [channel-matrix-smoke](lanes/channel-matrix.entry.ts) · [export-dist](../tools/release/export-dist.ts) · [market-index](../tools/release/market-index.ts) |
| **dev 启动** | `pnpm company --no-open` → [company](../tools/dev/company.ts)：缺 profile 时初始化；默认构建 + `npm pack` + `plugin add file:<tgz>` → exec `dsh --profile company`；`--link` 快速通道 |
| 启动入口端到端（真 tarball 装 profile → `dsh --profile company` → workspace/公司状态） | [company-entry-smoke](lanes/company-entry.entry.ts)（keyless，~1-2 分钟） |

## 清单

分区 = 目录本身；逐脚本的触发条件、成本与状态 = **各自头注**（`script-triggers` 门禁强制）。

- **公开入口自动库存** = [INDEX.generated.md](INDEX.generated.md)（生成物，勿手改；
  `tsx tools/repo/checks-index.ts --write` 更新，`script-index` 门禁校验它与目录一致）。
- **结构门禁** = `checks/gates/` 目录（清单唯一源；装配 = [run-gates](run-gates.ts)，
  `gate-wiring` 强制接线一致；pin 常量 = [tools/lib/core/pin.ts](../tools/lib/core/pin.ts)）。

## 共享实现与目录选择

[lib](./lib/) 保存 judge-wide 判据（作者/交付物核对、覆盖基线、分层与面判据、回放与快照判据、密钥与 token 扫描）；[gates/lib](gates/lib/) / [lanes/lib](lanes/lib/) 是 gate-local / lane-local 支撑（只许各自子树 import）；跨面共享地基住 [tools/lib](../tools/lib/)（core/ 路径与会话、probe/ 探针骨架、注册表等）；真实驱动住 [tools/drivers](../tools/drivers/)。
驱动不进入 keyless spec，准入由 [分层守卫](../tests/repo/structure/layering.spec.ts) 检查。

目录取舍见 [driver-purpose-top-level](../notes/archived/process/2026-10-07-driver-purpose-top-level.md)；面契约与库分层依据 = [面声明](../notes/implemented/process/2026-11-16-maintenance-surface-declaration-and-migration.md) · [库归属](../notes/implemented/process/2026-11-17-lib-ownership-split.md) · [共享件清理](../notes/implemented/process/2026-11-17-surface-ownership-cleanup.md) · [门禁结构化解析](../notes/implemented/process/2026-12-23-gates-structured-parsing-and-evidence-hardening.md)；顶层导航 = [项目地图](../docs/README.md)。

## 待触发复查（触发条件 → 该做什么）

触发条件与依据留在各自 Note（一处事实一个家），本表只做指针：

| 触发条件 | 该做什么 |
|---|---|
| 真实盘**待处理 > 30 条**（或已采纳 > 5 个） | 折叠开始挡东西 ⇒ 先决定上**筛选**（优先于分页）。量法 `ls company-workspace/.dsh-company/cultivation/records \| wc -l`；依据 = [场景轮 Note](../notes/archived/bug-fix/2026-10-18-cultivation-scenario-audit.md) 追加十四 |
| 再攒 **~20 场真实收口仍 0 次自发提案** | 考虑在 persona/技能加一句引导（先查是不是被别的机制压住）。先跑 `pnpm diagnose --tree` 统计 `cultivation_propose` 工具频次；依据 = [cultivation-scenario-audit](../notes/archived/bug-fix/2026-10-18-cultivation-scenario-audit.md) 追加十六 |
| **判据该锚在哪** | [探索底座判据锚定](../notes/implemented/testing/2026-12-09-exploration-chain-anchoring.md) |
| **升 pin** 或动培养面（面板 / host / preset 工具行） | 复跑真入口：[ui-scene-smoke](lanes/ui-scene.entry.ts) `--isolated --audit-layout`（`--steps` 复现点击）；培养与交互/切语/归档由 `tests/client/cultivation/`、`tests/host/cultivation/` 与 [company-slot-interactions.spec](../tests/client/company-slot-interactions.spec.ts) 秒级兜底；动 preset 另跑 [preset-smoke](lanes/preset.entry.ts) |
| 想复核**问询窗口 120s** 还要不要改 | `tsx probes/analyze/ask-latency-probe.ts`（只读报数，不改配置）；依据 = [BUG-021 Note](../notes/archived/bug-fix/2026-10-18-bug021-timed-user-question.md) |
| 命令面行为 / 事件形状要变 | 先看 S12（故障注入恢复）与 `probes/lib/question-stop.ts` 的形状漂移判据——它们会先红；依据 = [BUG-022 Note](../notes/archived/bug-fix/2026-10-18-bug022-question-stop-guard.md) |
