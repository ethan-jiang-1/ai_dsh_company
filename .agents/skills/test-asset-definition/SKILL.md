---
name: test-asset-definition
description: Use when adding, refactoring, or harvesting test assets (unit/slot/whole-client/host specs, browser probes, or exploratory E2E scripts), or when a change touches a plugin surface (host/client apply, inject, host config key, cordis patch or preset line, any registry contribution) — to pick the lowest DSH-native test harness, run the five-step ladder (导出形态 → 行为 → 注册生命周期 → REAL composition → 组装转录) with two-face config proofs and two-half HMR-safety, prove-it-red, and retire superseded slow probes in the same diff.
---

# 新增与沉淀测试资产的完成定义

适用：在 `tests/`、`checks/lanes/` 或 `probes/` 新增/改写测试资产；通过端到端探索性测试发掘回归资产；或改动触及**插件面**（host/client `apply` / `inject` / host config 键 / `cordis.patch.yml` / preset 组合行 / 任何 registry 贡献）。
政策权威 = [docs/testing.md](../../../docs/testing.md)；失败类、DSH 武器梯队、**插件五台阶对表**与归因阶梯唯一家 = [tests/failure-classes.md](../../../tests/failure-classes.md)（本 skill 只管执行次序与完成判据，不复述梯队表与红线细则）。

## 为什么这一步不能跳

**在端到端发现问题 ≠ 把测试留在端到端。** 慢 E2E 极易超时、抖动且难以维护；手写假壳则会制造与运行时脱节的影子契约。本仓优先复用 `vendor/dsh` 原生测试基础设施，把发现的问题压到**最快、最稳、仍能真实看见该失败类**的那一层。

**手搭 `ctx.plugin()` 过了 ≠ 真 Loader 下能工作。** 本仓是 DSH 插件；DSH 给插件作者的**五台阶**按「入口真实性」逐级抬高——patch 代数与 `unwrapExports` 只证明 YAML 能合并，dump 不证明运行激活，单测直调 `apply` 不证明 config 是真旋钮。每个插件面改动都要能指到五阶各自的载体，缺的那一阶就是这次的同 diff 义务。

## 步骤

1. **先归失败类，再按武器梯队选最低层。** 查 [tests/failure-classes.md](../../../tests/failure-classes.md)，先问「这次最可能坏哪一类」，再按该文档的「DSH 原生测试武器梯队」**自上而下选最低能看见它的真底座**——能进静态门不写运行时，能用纯函数不挂运行时，能用 DSH 原生进程内底座（Slot / Whole-Client / Host 真持久化）就不手写假壳、不无故新开慢视觉探针。
2. **插件面改动：逐阶过五台阶对表。** 查 [failure-classes §插件五台阶对表](../../../tests/failure-classes.md#插件五台阶对表)——对这次改动问「落在哪一阶、该阶的本仓载体有吗」，缺就同 diff 补到该阶的**最小形态**（形态定义只住对表，这里只给改动→阶的路由）：
   - 新包入口 / 改 `inject` → 阶 1（本仓入口 = [pack-exports.spec](../../../tests/repo/pack/pack-exports.spec.ts)）；
   - 新 registry 贡献（`ctx.on` / `ctx.tools` / `ctx.effect` / slot 注册）→ 阶 3 两半（贡献消失 + 邻居 built-in 仍在）；
   - 新 host config 键 → 阶 4 level 1 真 Loader boot + **两脸**（样板 = [host-loader-composition.spec](../../../tests/host/index/host-loader-composition.spec.ts)）；
   - 改 preset / bundle 组合行 → 阶 4 **level 2**（真 profile 子进程：[preset.entry](../../../checks/lanes/preset.entry.ts) / [replay.e2e](../../../checks/lanes/replay.e2e.ts)），进程内 boot 只到包入口；
   - 模型可见面变（persona / skill / prompt 注入 / 工具 schema / 描述）→ 阶 5：[snapshots/replay](../../../snapshots/replay/) 场景同 diff 刷新或新增并目检 diff（`workspace.expected/` 独立编写，refresh 不改写）。
   对表里标「缺 / 部分」的阶 = 已登记缺口；补齐时同 diff 把状态翻「有」。
3. **探索脚本用完即删。** 一次性端到端探索放 `runtime/tmp/`（gitignored）当发现雷达；确认真问题后按步骤 1 向下沉淀，**删掉探索脚本，绝不留成常驻 E2E 债**。
   - **持久 E2E 数据只落 `runtime/e2e/`**：会建会话/起真实页面的车道经 [e2e-runtime.ts](../../../tools/lib/core/e2e-runtime.ts) 的 `activateE2eRuntime` 同时切 `DSH_HOME`/`DSH_COMPANY_HOME`，不得写 dev home；失败现场保留，显式清理 `pnpm e2e:clean --apply`。
4. **核对三条红线（细则见唯一家，不在此复述）。**
   - **可见行为与两半 HMR-safety**：Client 组件测用户可见行为而非类名/内部 hook（见 [docs/testing.md](../../../docs/testing.md) §3 第 10 条）；凡插件注册必证 `dispose()` 后**贡献零残留且邻居 built-in 仍在**（两半判据唯一家 = [failure-classes §插件五台阶对表](../../../tests/failure-classes.md#插件五台阶对表) 第 3 行）；
   - **源码面与 mock 白名单**：按 [tests/failure-classes.md](../../../tests/failure-classes.md) 源码面约定与 [docs/testing.md §3.2](../../../docs/testing.md) 执行——Vitest 走源码面不加载构建产物，零未白名单 `vi.mock`；
   - **薄浏览器确定性**：涉及既有浏览器车道时，按 [docs/testing.md §3.11](../../../docs/testing.md) 与 [docs/guides/cdp-probe.md](../../../docs/guides/cdp-probe.md) 核验异常/SSE 绊线、就绪轮询与宿主权威态双证。
5. **Prove-it-red + 头注自述边界。**
   - 每个新资产在头注明写**「证明什么」与「不证明什么」**；
   - 必须先见**真红**（破坏真实现或真输入触发失败）再修复转绿；修 BUG（opened ≥ 2026-11-15）的标题带 `BUG-nnn` + `// 负例留证 日期：…`（`guard-red-record` 强制）。
6. **同 diff 做减法与登记。**
   - 若新快资产替代了某支过期慢探针，**同 diff 退役删除该旧探针**、退登记 `tools/lib/core/asset-lanes.ts`、下调 `MAX_PROBES` 并刷新 `checks/INDEX.generated.md` 与 `tests/CENSUS.generated.md`；
   - 新增直引 `vendor/dsh` 源码的 spec 时，核对四套 `tsconfig.test-*.json` 并集覆盖（`pnpm typecheck` 零错）。

## 完成判据

- [ ] 已查 `tests/failure-classes.md` 选最低 DSH 原生真底座，未手写第二套假壳，未新增常驻慢 E2E 债。
- [ ] **触及插件面**：五台阶逐行点名了本仓载体（缺口已登记进对表并翻状态）；新 config 键 / 组合行经真 Loader boot 证明两脸；模型可见面变更有同 diff 回放场景且 diff 已目检。
- [ ] Client 组件断言针对用户可见行为；插件注册改动已验证 `dispose()` 两半（贡献消失 + 邻居 built-in 仍在）与局部依赖重载零残留。
- [ ] 若涉真浏览器车道：已守住异常/SSE 绊线、可观察态等待与宿主权威态双证。
- [ ] 新资产头注明写证明边界，已实跑过真红→真绿，无未白名单 `vi.mock`，`vendor/dsh/` 零改动。
- [ ] 被替代的旧慢探针已同 diff 清理或明确登记替代条件；`pnpm verify` + `pnpm typecheck` + `pnpm lint` + `pnpm test` 全绿。

## 指针（别复述）

- 测试宪法与证据纪律 = [docs/testing.md](../../../docs/testing.md)
- 失败类决策表、DSH 武器梯队、**插件五台阶对表**、归因阶梯 = [tests/failure-classes.md](../../../tests/failure-classes.md)
- 分区导航与「改动面 → 最窄检查」 = [tests/README.md](../../../tests/README.md)
- 收尾六行回执与收割三问 = [close-out-definition](../close-out-definition/SKILL.md)
- 产品 Agent 行为评估与演化治理 = [agent-eval-definition](../agent-eval-definition/SKILL.md)
