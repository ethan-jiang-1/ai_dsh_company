---
status: 已修
severity: P1
opened: 2026-12-18
---

# BUG-758：`pnpm e2e:clean --apply` 删除整个 runtime/e2e，运行中的 team-sim 会被一并删除

> 严重级别：P1（重要）｜发现：2026-12-18｜状态：已修｜授权：用户 2026-12-18（RFC 批准 S0 全批）｜审查：agent（独立盲审）— s0-blind-review：B1/B2 cleared；B3 旧 owner Note 更新并互链后无剩余 blocker（2026-12-18）
>
> **留痕**：commit ce36e4bb

## 症状

按 S1 设计，`pnpm dev:team` 的多节点运行态落 `runtime/e2e/team-sim/`。但现行 `pnpm e2e:clean --apply`：

1. 对 `runtime/e2e` 整树执行 `rmSync(..., { recursive: true })`，没有任何 `team-sim` 保护；
2. 活性检查只查 `runtime/e2e/home` 的持有进程，不查 `team-sim` 内的各节点 home。

结果是运行中的本机多节点开发态（节点 home/公司盘/日志）与其会话数据会被无提示删除；`--legacy` 分支不涉及本问题。

## 运行面

tooling：`tools/repo/e2e-clean.ts` 的 E2E 清理分支 + `tools/lib/core/e2e-runtime.ts` 的 e2e 根常量/规划面部。测试在 `tests/tools/e2e-runtime.spec.ts`（Vitest，纯规划）。

## 复现

```sh
pnpm test tests/tools/e2e-runtime.spec.ts
```

修复前实跑（Node 24.23.0）关键输出：

```text
× BUG-758：默认不删除有团队节点的 team-sim，只清理其余顶层项
  - "bytes": 31,
  + "bytes": 61,
    "deletePaths": [
      "/tmp/e2e/home",
      "/tmp/e2e/workspace",
  +   "/tmp/e2e/team-sim",
      "/tmp/e2e/README.md",
    ],
  - "keptTeamSim": true,
  + "keptTeamSim": false,
```

## 根因与证据

1. **清理面按整个 `runtime/e2e` 写死**：`e2e-clean.ts` 在 `if (e2eExists)` 分支直接 `rmSync(e2eRoot, { recursive: true, force: true })`，没有顶层项枚举或保护名单。
2. **活性判据只覆盖 E2E home**：`liveHoldersProblem(e2eHome, 'E2E home')` 只找持有 `runtime/e2e/home` 的进程；S1 `dev:team` 的节点各自持有 team-sim 下的独立 home，漏检。
3. **没有可测的规划缝**：清理决策和删除动作混在 CLI 中，且未建模 `team-sim` 顶层项；本卡先抽 `planE2eClean` 纯函数，让保护名单可由 CLI 真实消费。

红测确认：`planE2eClean` 当前把 `team-sim` 列入 `deletePaths`、`keptTeamSim=false`、bytes 把它算入；仅该项测试红（见复现）。

## 失败类与同类排查

- **失败类**：8（子进程/独立 home）＋ 12（工具行为与文档契约）。
- **同类排查**：`e2e-clean.ts` 的 `--legacy` 路径只删 dev home 的旧测试会话，不涉及 `runtime/e2e` 顶层项；`prune-runtime.ts` 清理的是 `runtime/tmp` / `harness-home` 的 TTL 子项，不覆盖 `runtime/e2e`。`runtime/e2e` 的其它顶层项（home/workspace/README）仍按清理口径删除。显式清理 team-sim 的开关与每节点 home 的活性扫描留给 S1 `dev:team` 目录约定落地，不在本卡伪装成默认放行。

## 修复方案与范围

- `tools/lib/core/e2e-runtime.ts` 增加 `E2E_TEAM_SIM_DIR` 与纯规划 `planE2eClean(entries)`：以顶层名 `team-sim` 保护，返回 `deletePaths`（不含 team-sim）、将释放 `bytes`、`keptTeamSim` 布尔。
- `tools/repo/e2e-clean.ts` 从 `readdirSync(e2eRoot)` 收集顶层项与大小，调用规划函数后逐项删除；保留 `runtime/e2e/team-sim`，在 dry-run/apply 都打印“保留”；其余现有清理与活进程阻塞语义不变。
- **不改面**：不删除 `team-sim`，不试图自动停其节点；不修改 `--legacy` 路径；不碰 `vendor/dsh`。
- **材料性判断**：P1 工具数据保护修复；用户 2026-12-18 已批准 RFC 的 S0 全批。
- **测试**：`planE2eClean` 顶层项多例（home/workspace/README/team-sim、仅 team-sim、空输入）；CLI 由同一函数驱动，真实 `--apply` 路径已手工复核（见修复证据）。

## 已修判定

同一命令下：`planE2eClean` 对含 team-sim 的输入返回 `keptTeamSim: true` 且 `deletePaths` 不含它、bytes 只计将删除的项；`e2e-clean.ts` 使用该计划逐项删除，不再整树 `rmSync`；`home`/`workspace` 等其它顶层项仍被清理。

## 修复证据

- 改动面：`tools/lib/core/e2e-runtime.ts`、`tools/repo/e2e-clean.ts` 与 `tests/tools/e2e-runtime.spec.ts`
- 红：修复前 `pnpm test tests/tools/e2e-runtime.spec.ts` → 1 failed / 7 passed（`team-sim` 被列入 deletePaths）
- 绿：接回规划保护与逐项删除后 `pnpm test tests/tools/e2e-runtime.spec.ts` → 1 file / 8 tests passed
- 提交：commit ce36e4bb

真实 CLI 复核（2026-12-18）：临时建 `runtime/e2e/home/sentinel.txt` 与 `runtime/e2e/team-sim/sentinel.txt`，运行 `pnpm e2e:clean --apply` 后 `home` 删除、`team-sim` 哨兵保留；测试夹具随后移除（全量 `pnpm test` 不生成仓根盘）。
