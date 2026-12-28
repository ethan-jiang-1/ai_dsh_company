---
name: test-asset-definition
description: Use when adding, refactoring, or harvesting test assets (unit/slot/whole-client/host specs, browser probes, or exploratory E2E scripts), or when a change touches a plugin surface (host/client apply, inject, host config key, cordis patch or preset line, any registry contribution) — to pick the lowest DSH-native test harness, run the five-step ladder (导出形态 → 行为 → 注册生命周期 → REAL composition → 组装转录) with two-face config proofs and two-half HMR-safety, prove-it-red, and retire superseded slow probes in the same diff.
---

# 新增与沉淀测试资产的完成定义

适用：在 `tests/`、`checks/lanes/`、`probes/` 新增/改写测试资产，探索性发掘回归资产，或改动触及**插件面**（host/client `apply`/`inject`/host config 键/`cordis.patch.yml`/preset 组合行/任意 registry 贡献）。
政策唯一家 = [docs/testing.md](../../../docs/testing.md)；失败类、武器梯队与**插件五台阶对表**唯一家 = [tests/failure-classes.md](../../../tests/failure-classes.md)（本 skill 只管执行次序，不复述细则）。

## 步骤

1. **选最低 DSH 原生底座。** 查 [tests/failure-classes.md](../../../tests/failure-classes.md) 归类失败类并按武器梯队自上而下选最低能看见它的真底座：能进静态门不写运行时，能用纯函数/原生进程内底座（Slot / Whole-Client / Host 真持久化）就不手写假壳、不留常驻慢 E2E。
2. **插件面改动过五台阶对表**（[failure-classes §插件五台阶对表](../../../tests/failure-classes.md#插件五台阶对表)）：
   - 新包入口 / `inject` → 阶 1（[pack-exports.spec](../../../tests/repo/pack/pack-exports.spec.ts)）；
   - 新 registry 贡献（`ctx.on`/`ctx.tools`/`ctx.effect`/slot）→ 阶 3 两半（`dispose()` 后贡献零残留 + 邻居 built-in 仍在）；
   - 新 host config 键 → 阶 4 level 1 真 Loader boot + 两脸（[host-loader-composition.spec](../../../tests/host/index/host-loader-composition.spec.ts)）；
   - 改 preset / bundle 组合行 → 阶 4 level 2 真 profile 子进程（[preset.entry](../../../checks/lanes/preset.entry.ts) / [replay.e2e](../../../checks/lanes/replay.e2e.ts)）；
   - 模型可见面变更（persona/skill/prompt/工具 schema）→ 阶 5：[snapshots/replay](../../../snapshots/replay/) 同 diff 刷新/新增并目检 diff（`workspace.expected/` 独立编写）。
3. **探索用完即删，E2E 数据隔离。** 一次性探索脚本放 `runtime/tmp/`，沉淀真问题后立即删除；持久 E2E 数据经 [e2e-runtime.ts](../../../tools/lib/core/e2e-runtime.ts) 落 `runtime/e2e/`（不写 dev home，清理走 `pnpm e2e:clean --apply`）。
4. **守红线**（细则住唯一家）：Client 测可见行为不锁类名/内部 hook；Vitest 走源码面、零未白名单 `vi.mock`（[docs/testing.md §3.2](../../../docs/testing.md)）；真浏览器车道守异常/SSE 绊线、就绪轮询与宿主权威态双证（[cdp-probe.md](../../../docs/guides/cdp-probe.md)）。
5. **Prove-it-red + 头注明边界。** 头注写清「证明什么 / 不证明什么」；先造真红再修绿；修 BUG（opened ≥ 2026-11-15）标题带 `BUG-nnn`，或在 `checks/lib/bug-graduation.json` 写通过校验的 graduation 记录 + 同文件 `// 负例留证 日期：…`（`guard-red-record` 强制）。
6. **同 diff 减法与索引。** 新快资产替代旧慢探针时同 diff 删除旧探针、更新 `tools/lib/core/asset-lanes.ts`、刷新 `checks/INDEX.generated.md`；直引 `vendor/dsh` 源码须过 `pnpm typecheck`。

## 完成判据

- [ ] 选用最低 DSH 原生真底座，无手写假壳或新增慢 E2E 债，`vendor/dsh/` 零改动。
- [ ] 插件面改动已逐阶核对五台阶与 `dispose()` 两半 HMR-safety；模型可见面变更有回放场景。
- [ ] 已实跑真红→真绿、无未白名单 `vi.mock`、头注自述边界，且 `pnpm verify && pnpm typecheck && pnpm lint && pnpm test` 全绿。

## 指针

[docs/testing.md](../../../docs/testing.md) · [tests/failure-classes.md](../../../tests/failure-classes.md) · [tests/README.md](../../../tests/README.md) · [close-out-definition](../close-out-definition/SKILL.md) · [agent-eval-definition](../agent-eval-definition/SKILL.md)。
