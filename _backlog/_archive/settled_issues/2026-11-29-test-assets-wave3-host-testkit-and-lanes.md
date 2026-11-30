---
status: 已结
opened: 2026-11-29
---

# 推敲：测试资产整备 Wave 3 — Host 接入 DSH 原生 Testkit 与重车道瘦身合并

> 立卡：2026-11-29 ｜ 状态：已结（2026-11-29） ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立只读盲审 `ef2ce3a1-dbb2-41c7-b961-ee131cf82e8c` 首轮 1 Blocker 4 Suggestion 回修后，`4ada1607-c99f-4839-a13d-ec366fd9e0b6` 二轮复核 PASS 0 Blocker）
>
> **结论/去向**：note — [Wave 3 实施 Note](../../../notes/implemented/testing/2026-11-29-test-assets-wave3-host-testkit-and-lanes.md)

**问题与期望结果：** 2026-11-29 审计显示 Host 侧与车道侧存在两处高危失衡：① `tests/host/` 71 支中 **33 支（46.5%）手搓假 `ctx`**、**18 支手造假 `session`**，`tests/session/session-evidence.spec.ts` 与剩余事件判定单测 **零真实 DSH 事件流**，而 `vendor/dsh/packages/test-support/` 现成的 `dsh-agent-loop-testkit`、`dsh-loader-smoke`、`dsh-llm-mock-server` 在 `tests/` 使用率全为 **0%**；② `checks/lanes/` 中 **10 条重安装周跑车道全标 `ciSafe: false`（每周 CI 跳过 100%）**，本地跑一遍需 14–20 分钟且重复跑 9 次 `pnpm install`，另有 `client-error-chain`（40s）与 `multi-window-banner`（30s）重复起浏览器。期望把 Host 测试底座升级到 DSH 原生套件，消灭核心手写假 `ctx`/影子事件流，并把可下沉的 4 条 `ciSafe: false` 重车道下沉为 <200ms `ciSafe: true` 秒级 Vitest/`fast` 资产，其余重车道合并瘦身至 30→≤21 条。
**当前情况：** Wave 0（`12de1183`）已立好宪章与武器梯队表；`host-observability-real-persistence.spec.ts` 已跑通真 `SessionStore` + `JsonlSessionPersistence`（zstd v4）+ `scanZstdFrames`（60–164ms），为 Host 侧原生迁移验证了源码面路径可行性。建议在 Wave 1 之后执行本卡。
**未决问题：** `dsh-loader-smoke` 与 `dsh-llm-mock-server` 接入 `vitest.config.ts` 时需先用最小冒烟核对源码面解析与 `tsconfig.test-vendor-bridge.json` 兼容性（已纳入 Slice 3A 首步验证）。
**下一步：** 用户以 `/goal` 触发本卡后，按 Slice 3A → 3B → 3C 顺序落地并独立盲审归档。

## 范围与排除项

- **在范围内**：
  1. **Slice 3A（打通 Host 侧 DSH 原生底座 + 消灭 `session-evidence` 影子契约）**：
     - 在 `vitest.config.ts` 与 `tsconfig.test-vendor-bridge.json` 按源码面铁律接通 `@deepseek-ai/dsh-agent-loop-testkit`、`@deepseek-ai/dsh-loader-smoke`、`@deepseek-ai/dsh-llm-mock-server`（若其中某包因上游编译/导出限制不适合直接进 Vitest 源码面，实测证伪并记录真实原因与替代方案，绝不改 `vendor/dsh/`）；
     - 升级 `tests/support/cordis-agent-harness.ts` 与 `tests/support/cultivation-harness.ts`，优先复用真 Cordis `Context` + DSH 原生服务/testkit，淘汰手写假 `ctx` / 假 `tools` / 假 `session`；
     - 迁移高风险 Host 控制面测试：`tests/host/commands/prd-gate.spec.ts`（走真 `ToolRegistry` pre-execute 钩子）、`tests/host/index/signoff-tool.spec.ts`、`tests/host/delegation/{delegation-control,subagent-retry,team-seat-guard,workflow-runs}.spec.ts`（`subagent-retry` 若接通 `dsh-llm-mock-server` 则补真实断流/429 恢复用例）；
     - 为 `tools/lib/session/session-evidence.mjs` 补齐真实 `SessionStore` + `JsonlSessionPersistence`（v4 zstd）生产者↔消费者对账测试，堵死 `BUG-030` 同类影子契约复发；
     - 新增至少 1 支基于 `dsh-loader-smoke`（或真 Cordis Loader）的 `cordis.patch.yml` + preset 组合挂载单测。
  2. **Slice 3B（4 条重车道下沉为 <200ms `ciSafe: true` 快资产）**：
     - `multi-window-banner.entry.mjs`（30s 浏览器）→ 下沉至 `tests/client/wiring/instance-guard.spec.ts` 或 `company-slot-interactions.spec.ts`（`createClientTest` + `storage` 事件，<100ms，`ciSafe: true`）；
     - `revoke-recovery.entry.mjs`（1m 离线安装）→ 下沉至 `tests/host/cultivation/revoke-journal.spec.ts`（真 Cordis `Context` + `apply()` 启动期回滚/完成恢复，<200ms，`ciSafe: true`）；
     - `permissions-recovery.entry.mjs`（1.5m 离线安装）→ 下沉至 `tests/host/run-bundle/bootstrap.spec.ts`（真 `apply()` 面对只读目录/缺 `kb/ceo`/损坏索引恢复，<200ms，`ciSafe: true`）；
     - `concurrent-home.entry.mjs`（1m 离线安装）→ 合并进 `checks/lanes/company-root-process.e2e.mjs`（已在 `fast` lane，`ciSafe: true`，~5s）+ `tests/host/run-bundle/lease.spec.ts`。
  3. **Slice 3C（重叠浏览器/安装重车道合并瘦身）**：
     - `client-error-chain.entry.mjs`（40s）→ 合并为 `checks/lanes/ui-scene.entry.mjs --isolated` 内的错误链注入子检查（共享同一次隔离启动与 Chromium，增量 ~2s）；
     - `external-workspace.entry.mjs`（1m）→ 合并入 `checks/lanes/isolation-matrix.entry.mjs`（保留空格路径与 `agentPresets/list` 断言）；
     - `profile-row.entry.mjs`（1.5m）→ 合并入 `checks/lanes/multi-install.entry.mjs`（共享一次 tarball 预装模板）；
     - `interrupted-install.entry.mjs` + `upgrade-while-running.entry.mjs` → 合并为 1 条 `install-lifecycle.entry.mjs`（共享一次 tarball 预装，显著压降本地周跑时间）；
     - 同步更新 `tools/lib/core/asset-lanes.mjs`、`checks/README.md`、`checks/INDEX.generated.md`、`tests/CENSUS.generated.md` 与 `tests/repo/budget/test-census.spec.ts`（下调 `MAX_SMOKES` 棘轮）。
- **不在范围内**：
  - 严禁修改 `vendor/dsh/` 任何字节；
  - 保留 `tests/host/` 里 28 支纯 FS/store/contract 单元测试不动；
  - 保留 `release.entry.mjs`、`company-entry.entry.mjs`、`channel-matrix.entry.mjs` 与人工真模型认证档（`probe`/`delegation`/`entry-probe` 等）；
  - 不改 `snapshots/replay/` 与 `replay.e2e.mjs`（归 Wave 4）。

## 已知与未决

- **已确认事实（2026-11-29 审计）**：
  - `tests/host/` 71 支中：10 支真 `Context`、33 支假 `ctx`、28 支纯 FS/store；
  - `checks/lanes/` 30 项注册资产中，10 条重安装车道全 `ciSafe: false`，9 条重复跑 `dsh plugin add`；
  - `tests/repo/structure/layering.spec.ts` 禁止 `tests/**` 引入 `node:child_process`，故多进程写锁竞争必须留在 `checks/lanes/company-root-process.e2e.mjs`（`fast` lane）而非 `tests/host/`。

## 方案与取舍

- **先探路再批量迁移**：Slice 3A 第一步先用单支最小 spec 实测 `dsh-agent-loop-testkit` / `dsh-loader-smoke` / `dsh-llm-mock-server` 在 `vitest.config.ts` 的源码加载与 `tsc -p tsconfig.test-vendor-bridge.json` 类型通过性，再批量改造业务 spec，避免半路卡死。
- **保留真正需要 tarball / OS 安装形态的车道**：安装生命周期与多 profile 隔离确实需要真 tarball，只做「共享预装模板 + 合并重叠车道」，不盲目全删。

## /goal 执行防踩坑手册（流程顺畅保障）

1. **开工必读 Skill**：`.agents/skills/test-asset-definition/SKILL.md` 与 `.agents/skills/close-out-definition/SKILL.md`。
2. **四套 `tsconfig.test-*.json` 防冲突铁律**：
   - 任何直引 `vendor/dsh` Host 源码或 `@deepseek-ai/dsh-agent-loop-testkit` / `dsh-loader-smoke` / `dsh-llm-mock-server` 的 spec，**必须加入 `tsconfig.test-vendor-bridge.json` 并在 `tsconfig.test-company.json` 的 `exclude` 排除**（参考 `host-observability-real-persistence.spec.ts` 现成写法），并跑 `pnpm typecheck` 与 `tests/repo/docs/typecheck-coverage-claim.spec.ts` 验证四套并集零遗漏！
3. **防 `layering.spec.ts` 拦截**：
   - `tests/**` 严禁 `import ... from 'node:child_process'`、`playwright` 或引用 `checks/lanes/` 驱动脚本；多进程并发留在 `checks/lanes/company-root-process.e2e.mjs`。
4. **合并/退役车道后的空间完备六联同步**：
   - 每合并或退役一条 `checks/lanes/*.entry.mjs`，必须同步更新：① `tools/lib/core/asset-lanes.mjs`（`ASSETS`、`FAILURE_CLASS_BY_NAME`、`SURFACE_RULES`）；② `checks/README.md`；③ `docs/` 与 `notes/` 的旧路径引用（先 `rg` 全仓扫）；④ `node tools/repo/checks-index.mjs --write`；⑤ `node tools/repo/test-census.mjs --write`；⑥ 收紧 `tests/repo/budget/test-census.spec.ts` 中 `MAX_SMOKES` 上限，并跑 `tests/repo/budget/asset-lanes.spec.ts` + `tests/checks/pre-push-surfaces.test.mjs`！
5. **合并进 `ui-scene.entry.mjs` 后的真浏览器复跑**：
   - `client-error-chain` 并入 `ui-scene --isolated` 后，必须实跑 `source run/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout` 并验证人为注入错误能触发红证、正常态全绿！
6. **严禁中途自判完成**：独立只读 `research` 子代理盲审（0 Blocker）+ `set -o pipefail` 全量验证链后归档。

## 事实与读者

- 事实（新增/修改）：`vitest.config.ts` / `tsconfig.test-vendor-bridge.json` 的 Host testkit 接入、`tests/host/` 原生底座迁移、`checks/lanes/` 30→≤21 条合并瘦身与 `MAX_SMOKES` 棘轮。
- 唯一入口：`vitest.config.ts`、`tools/lib/core/asset-lanes.mjs`、`tests/repo/budget/test-census.spec.ts`。
- 读载体 / 写载体：`pnpm test`、`pnpm smoke:fast`、`pnpm test:checks`、`ui-scene.entry.mjs --isolated --audit-layout`。
- 环境坏法：未在 `tsconfig.test-company.json` 排除桥接 spec 导致 TS 双重类型报错；删车道漏改 `SURFACE_RULES` 导致 `surface-coverage` 或 `pre-push-surfaces.test.mjs` 报红。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm vitest run tests/host/ tests/session/` | `tests/host/` 中手搓假 `ctx` 文件从 33 降至 **≤ 12**（核心 `delegation/`、`prd-gate`、`signoff-tool`、`cultivation-harness`、`cordis-agent-harness` 全部走真 Cordis `Context` / DSH testkit）；`session-evidence.mjs` 具备真实 `SessionStore` + v4 zstd 生产者↔消费者对账测试；含真 Cordis Loader 组合挂载单测 | 仍保留核心手写假 `ctx` 或 `session-evidence` 仍无真持久化对账 |
| 核对 `tools/lib/core/asset-lanes.mjs` 与 `checks/lanes/` | 登记冒烟总数从 30 收敛至 **≤ 21**；`multi-window-banner`/`revoke-recovery`/`permissions-recovery`/`concurrent-home` 已下沉为 `ciSafe: true` 秒级测试；`client-error-chain` 已并入 `ui-scene --isolated`；`MAX_SMOKES` 棘轮同步下调 | 仍存在重复起栈的重车道或 `MAX_SMOKES` 未收紧 |
| `pnpm smoke:fast` + `source run/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout` | `smoke:fast`（含合并后的多进程租约检查）全绿；`ui-scene --isolated --audit-layout`（含合并后的 client 错误链核验）ALL PASS | 任一快速车道或隔离真浏览器车道失败 |
| `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit && pnpm test && pnpm coverage:ratchet` | 全链 exit 0，`asset-lanes.spec.ts`、`pre-push-surfaces.test.mjs`、`typecheck-coverage-claim.spec.ts` 全绿，`vendor/dsh/` 0 字节改动 | 任一门禁、覆盖率或表面映射失败 |
| 独立只读 `research` 子代理盲审（Policy §P5） | 0 Blocker（确认下沉后的快资产未丢失原重车道任一核心断言） | 存在断言缩水或未清零 Blocker |

## 落地证据

- **Wave 3 最终实施结果（2026-11-29）**：
  - `vitest.config.ts` & `tsconfig.test-vendor-bridge.json`（并在 `tsconfig.test-company.json` exclude）接通 `@deepseek-ai/dsh-agent-loop-testkit`、`@deepseek-ai/dsh-llm-mock-server`、`@deepseek-ai/dsh-loader-smoke`、`@deepseek-ai/cordis-plugin-include`、`@deepseek-ai/dsh-tools`；新增 `tests/host/index/host-loader-and-testkit.spec.ts`（含 `BUG-030` v4 zstd 生产者↔消费者对账，含负例实红→绿）；
  - `tests/host/` 72 支中真 `Context` 10 → **40**（34 全真 + 6 含防御隔离孤立子用例），主要/混合手写假 `ctx` 33 → **6**（≤ 12 目标）；`pnpm vitest run tests/host/ tests/session/` **83/83 文件、944/944 用例 PASS**；
  - 4 条 `ciSafe: false` 重车道（`multi-window-banner` / `revoke-recovery` / `permissions-recovery` / `concurrent-home`）下沉为 `ciSafe: true` 秒级资产；`client-error-chain`、`external-workspace`、`multi-install`+`profile-row`+`interrupted-install`+`upgrade-while-running` 合并收敛，注册冒烟总数 **30 → 21**（`MAX_SMOKES = 21`）；
  - `source run/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout`（含 `client-error-chain` 负控实红→全绿 + 42 项布局审计 + `company-host.log` 核验）**ALL PASS**；`vendor/dsh/` 0 字节改动；详细验证链与独立盲审结论见 [Wave 3 实施 Note](../../../notes/implemented/testing/2026-11-29-test-assets-wave3-host-testkit-and-lanes.md)。

## 关闭条件

- 完成 Slice 3A–3C 与上述 `## 验收标准` 全绿，独立盲审 0 Blocker；
- 在 `notes/implemented/` 产出 `2026-11-29-test-assets-wave3-host-testkit-and-lanes.md`（记录 Host 原生接入、4 条车道下沉对比、红→绿验证与盲审结论），同步更新 `tests/failure-classes.md` 武器梯队表接通状态；
- 填实卡顶 `结论/去向` 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档。
