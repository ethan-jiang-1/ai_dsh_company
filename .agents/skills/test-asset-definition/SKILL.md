---
name: test-asset-definition
description: Use when adding, refactoring, or harvesting test assets (unit/slot/whole-client/host specs, browser probes, or exploratory E2E scripts) — to pick the lowest DSH-native test harness instead of writing fake shells or permanent slow E2E suites, enforce visible-behavior and HMR-safety rules, prove-it-red, and retire superseded slow probes in the same diff.
---

# 新增与沉淀测试资产的完成定义

适用：在 `tests/`、`checks/lanes/` 或 `probes/` 新增/改写测试资产，或通过端到端探索性测试发掘回归资产时。
政策权威 = [docs/testing.md](../../../docs/testing.md)；失败类与 DSH 测试武器梯队唯一家 = [tests/failure-classes.md](../../../tests/failure-classes.md)（本 skill 只管执行次序与完成判据，不复述梯队表与红线细则）。

## 为什么这一步不能跳

**在端到端发现问题 ≠ 把测试留在端到端。** 慢 E2E 极易超时、抖动且难以维护；手写假壳则会制造与运行时脱节的影子契约。本仓优先复用 `vendor/dsh` 原生测试基础设施，把发现的问题压到**最快、最稳、仍能真实看见该失败类**的那一层。

## 步骤

1. **先归失败类，再按武器梯队选最低层。** 查 [tests/failure-classes.md](../../../tests/failure-classes.md)，先问「这次最可能坏哪一类」，再按该文档的「DSH 原生测试武器梯队」**自上而下选最低能看见它的真底座**——能进静态门不写运行时，能用纯函数不挂运行时，能用 DSH 原生进程内底座（Slot / Whole-Client / Host 真持久化）就不手写假壳、不无故新开慢视觉探针。
2. **探索脚本用完即删。** 一次性端到端探索放 `runtime/tmp/`（gitignored）当发现雷达；确认真问题后按步骤 1 向下沉淀，**删掉探索脚本，绝不留成常驻 E2E 债**。
3. **核对三条红线（细则见唯一家，不在此复述）。**
   - **可见行为与 HMR-safety**：按 [docs/testing.md §3.10](../../../docs/testing.md) 执行——Client 组件测用户可见行为而非类名/内部 hook，凡插件注册必证全量与局部依赖 `dispose()` 零残留；
   - **源码面与 mock 白名单**：按 [tests/failure-classes.md](../../../tests/failure-classes.md) 源码面约定与 [docs/testing.md §3.2](../../../docs/testing.md) 执行——Vitest 走源码面不加载构建产物，零未白名单 `vi.mock`；
   - **薄浏览器确定性**：涉及既有浏览器车道时，按 [docs/testing.md §3.11](../../../docs/testing.md) 与 [docs/guides/cdp-probe.md](../../../docs/guides/cdp-probe.md) 核验异常/SSE 绊线、就绪轮询与宿主权威态双证。
4. **Prove-it-red + 头注自述边界。**
   - 每个新资产在头注明写**「证明什么」与「不证明什么」**；
   - 必须先见**真红**（破坏真实现或真输入触发失败）再修复转绿；修 BUG（opened ≥ 2026-11-15）的标题带 `BUG-nnn` + `// 负例留证 日期：…`（`guard-red-record` 强制）。
5. **同 diff 做减法与登记。**
   - 若新快资产替代了某支过期慢探针，**同 diff 退役删除该旧探针**、退登记 `tools/lib/core/asset-lanes.mjs`、下调 `MAX_PROBES` 并刷新 `checks/INDEX.generated.md` 与 `tests/CENSUS.generated.md`；
   - 新增直引 `vendor/dsh` 源码的 spec 时，核对四套 `tsconfig.test-*.json` 并集覆盖（`pnpm typecheck` 零错）。

## 完成判据

- [ ] 已查 `tests/failure-classes.md` 选最低 DSH 原生真底座，未手写第二套假壳，未新增常驻慢 E2E 债。
- [ ] Client 组件断言针对用户可见行为；插件注册改动已验证 `dispose()` 与局部依赖重载零残留。
- [ ] 若涉真浏览器车道：已守住异常/SSE 绊线、可观察态等待与宿主权威态双证。
- [ ] 新资产头注明写证明边界，已实跑过真红→真绿，无未白名单 `vi.mock`，`vendor/dsh/` 零改动。
- [ ] 被替代的旧慢探针已同 diff 清理或明确登记替代条件；`pnpm verify` + `pnpm typecheck` + `pnpm lint` + `pnpm test` 全绿。

## 指针（别复述）

- 测试宪法与证据纪律 = [docs/testing.md](../../../docs/testing.md)
- 失败类决策表与 DSH 武器梯队 = [tests/failure-classes.md](../../../tests/failure-classes.md)
- 分区导航与「改动面 → 最窄检查」 = [tests/README.md](../../../tests/README.md)
- 收尾六行回执与收割三问 = [close-out-definition](../close-out-definition/SKILL.md)
- 产品 Agent 行为评估与演化治理 = [agent-eval-definition](../agent-eval-definition/SKILL.md)
