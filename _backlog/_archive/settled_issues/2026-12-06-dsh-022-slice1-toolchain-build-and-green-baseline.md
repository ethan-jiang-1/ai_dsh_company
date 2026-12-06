---
status: 已结
opened: 2026-12-06
closed: 2026-12-06
---

# 推敲：DSH 0.2.2 迁移 Slice 1 — 工具链、底座编译与 330/330 单测基线恢复

> 立卡：2026-12-06 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — Round-1 (`105f1b7b`) 发现 3 Blocker 全修后，Round-2 (`8d8f72a4`) 独立只读盲审 APPROVE（0 Blocker，`vendor/dsh/` 零改动）
>
> **结论/去向**：note — [`notes/implemented/process/2026-12-06-dsh-022-slice1-toolchain-and-baseline.md`](../../../notes/implemented/process/2026-12-06-dsh-022-slice1-toolchain-and-baseline.md)

**问题与期望结果：** 在 `feat/dsh-0.2.2-upgrade` 分支将 `vendor/dsh` 同步至 `0.2.2-rc.5` 并完成方式 A 解阻塞后，实测存在 5 路 `tsc` 共 74 条机械类型错（集中在 2 行改名包导入、`zod` 4.4.3 vs 4.6.6、`ToolBatchInput` 签名与 `isFloating`）、20 份 Vitest 单测失败（7 类底座与夹具兼容根因）以及 [tools/dev/setup.mjs](../../../tools/dev/setup.mjs) 旧构建顺序失效。期望先在不改变业务委派语义的前提下，一次性清零所有机械编译、构建工具链与测试底座红灯，为 Slice 2–4 建立 `pnpm typecheck` 5 路 0 错 + `pnpm test` 330/330 全绿的干净锚点。
**当前情况：** 已于 2026-12-06 全部实施落地并通过两轮独立只读盲审（Round-2 `8d8f72a4` APPROVE 0 Blocker），`vendor/dsh` 工作树保持 0 字节改动；5 路 `pnpm typecheck` 0 错、`pnpm lint` 0 错、`pnpm dup` 0 克隆、`pnpm test` 330/330 文件（3,414/3,414 用例）全绿、`pnpm test:checks` 19/19 全绿、`pnpm verify` 71/72（仅预期暂缓 `vendor-pin`）。
**未决问题：** 无。
**下一步：** 已归档收口，转入 Slice 2。

---

## 范围与排除项

### 纳入本卡（Slice 1 · 机械底座与编译/单测清零）

1. **构建与依赖底座修复**：
   - [tools/dev/setup.mjs](../../../tools/dev/setup.mjs)：`--types` 委托 `vendor/dsh` 官方 `pnpm run typecheck`（`tsx scripts/build.ts --scope typecheck`），完整构建委托官方 `pnpm run build:artifacts`（`--scope artifacts`，自动执行 `Host Typert → Host tsc → bundles → web` 并透传 `DSH_CLIENT_TITLE='DSH 梦之队'`，继续保持 `--check` 4 条既有产物路径不变与 `vendor/dsh` 工作树 0 字节脏改动）；
   - [packages/company-pack/package.json](../../../packages/company-pack/package.json) 与 [package.json](../../../package.json)：同步 `zod` `devDependencies` 至 `^4.6.6`（修复 `presented-domain.ts:58` `TS2379`），`engines.node` 升至 `>=24.9.0`；同步 `.github/workflows/ci.yml`、`.github/workflows/fresh-clone.yml`、`.github/workflows/drift-eval.yml` 共 6 处 `node-version: 22` → `24`；同 diff 运行 `pnpm gen:catalog -- --write` 刷新 `docs/reference/package-catalog.generated.md`（满足 `script-index` 门禁）；
   - [vitest.config.ts](../../../vitest.config.ts)：为 `react` / `react-dom` / `react-dom/client` / `react-dom/server` 增加根副本显式 alias，消除 `vendor/dsh` 双份 `react-dom` 实例（一次修复 6 份 `SlotTestRuntime` 单测）。
2. **启动阻断级配置、编译断口与导入机械清理**：
   - [packages/company-pack/cordis.patch.yml](../../../packages/company-pack/cordis.patch.yml) 与 [tools/dev/overlays/company.overlay.yml](../../../tools/dev/overlays/company.overlay.yml)：移除已与官方 `base`/`web-app` 碰撞的 `agent-team` / `tool-agent-team` / `ui-agent-team` `- insert:` 行与 5 个启动即抛错的旧键（`maxMembers`/`maxMessageBytes`/`disposalTimeoutMs`/`freshProvider`/`forkProvider`），修复 5 份 `bundleRoster` 客户端套件与 5 条 `verify` 依赖镜像红灯（`packages/company-pack/package.json` 保留 `@deepseek-ai/dsh-agent-team` 的 `peerDependencies` + `devDependencies` 以满足 `src-dep-mirror`）；
   - 5 个职能 preset（`vp-eng`/`vp-sales`/`cmo`/`coo`/`cfo` 的 `agent.cordis.yml`）：移除已删子出口 `@deepseek-ai/dsh-tool-subagent-control/list-agents` 行；将 `tool-subagent` 已删键 `modelSelectionSettings: true` 替换为 `modelSelection: true`（不加 `modelDiscovery`，避免多暴露模型商店工具）；
   - [packages/company-pack/src/client/index.ts](../../../packages/company-pack/src/client/index.ts)、[packages/company-pack/src/client/data/use-company-data.ts](../../../packages/company-pack/src/client/data/use-company-data.ts) 与 [packages/company-pack/src/lib/presence/presence.ts](../../../packages/company-pack/src/lib/presence/presence.ts)：2 处 type-only 导入改 `@deepseek-ai/dsh-agent-team/client`，并把 `TeamViewLike.members` 放宽为可选字段 `readonly members?: ...`（解决 6 处 `useCompanyData` 的 `TS2345` 编译断口；同步 `tests/client/data/company-data-lifecycle.spec.ts:178`）。
3. **两处小面 Host API 硬破坏对齐**：
   - [packages/company-pack/src/host/delegation/subagent-retry.ts](../../../packages/company-pack/src/host/delegation/subagent-retry.ts)：`ctx.subagents.startActivation(...)` 移除嵌套 `request` 对象，铺平 `prompt`/`parent`/`agentPreset`/`maxDepth` 至顶层（同步其 spec）；
   - [packages/company-pack/src/host/delegation/delegation-terminal.ts](../../../packages/company-pack/src/host/delegation/delegation-terminal.ts) 与 [packages/company-pack/src/host/delegation/company-session-pulse.ts](../../../packages/company-pack/src/host/delegation/company-session-pulse.ts)：`sessionProjections.register()` 改为 `async` + `await` 句柄模式与返回类型对齐。
4. **7 类测试底座红灯清零**：
   - 4 份真 `ToolRuntime` 桥接单测（`host-world-matrix.spec.ts`、`compliance-guards.spec.ts`、`host-loader-and-testkit.spec.ts`、`motion-trajectory-vendor-bridge.spec.ts`）：挂载 `@deepseek-ai/dsh-tool-executor-native` 并适配 `ToolBatchInput`/`ToolBatchResult`；
   - `host-loader-composition.spec.ts`：白名单补挂 `@deepseek-ai/dsh-session-projection`，补齐 `LoaderTestAgent` 的 `Agent` 接口成员；
   - `fs-record-sandbox.spec.ts`：`sessionProjections.register` mock 返回合规 `ProjectionHandle`；
   - `host-observability.spec.ts`：适配 Cordis `0.2.2` logger buffer 不再吞 `warn` 的新断言；
   - `company-ui-journeys.spec.ts` 补 `isFloating: false`、`attention-history.spec.ts` 收窄 `number | undefined`；
   - `team-tool-card.spec.ts` 与 `delegation-channel-parity.spec.ts`：将读盘路径从 `packages/experimental/tool-agent-team` 更新至 `packages/team/tool-agent-team`（注：9→4 工具业务模型迁移留给 Slice 2/3，本卡仅保证基线可编译、可跑通）。

### 明确排除项

- **严禁改动 `vendor/dsh/` 内部受控文件一字节**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
- **暂不更新 `pin.mjs` / `AGENTS.md` / `compat-tags.json` 与提交 `vendor/dsh` 指针**（留待 Slice 4 补齐人审 JSON 与全量冒烟后带 `DSH_ALLOW_VENDOR_PIN_BUMP=1` 原子提交）；
- 不在本卡重写 CEO/VP 委派模型、团队 Skill 文案、`delegation-control.ts` 退役、Client `subagentCatalog` v3 改轨、`ui-agent-team` / `surface-purification` 裁决、或 5 组 `snapshots/replay/` 重录（分属 Slice 2–4）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同：[release.md](../../../docs/contracts/release.md)、[testing.md](../../../docs/testing.md)、[bootstrap.md](../../../docs/guides/bootstrap.md)；
  - `pnpm notes:for packages/company-pack/cordis.patch.yml`：核心主 owner `notes/implemented/process/2026-11-17-ci-fresh-tree-vendor-install-and-heap.md`（`Owns: tools/dev/setup.mjs`）将在本卡同步更新/取代；
  - `notes/rejected/` 全目录（5 篇）：无冲突禁区；
  - 实机验证依据：[2026-12-06-live-red-light-diagnosis.md](../../research/dsh-0-2-2-upgrade-assessment/2026-12-06-live-red-light-diagnosis.md)。

---

## 方案与取舍

- **先恢复绿灯底座，再动业务语义**：方式 A 实测证明 98.9% 单测已绿、真正阻断编译与单测的只是 7 类底座兼容问题。先用 Slice 1 把 `typecheck` 5 路 + `test` 330 文件推回 100% 绿灯，可让 Slice 2/3 的每一笔业务重构都跑在**真红→真绿**的高信噪比反馈环上，避免把底座噪音和业务回归混在一起。
- **`setup.mjs` 委托上游原生 `scripts/build.ts`**：不再手抄上游内部的 `tsc` / `generate-typert` 顺序，从根源避免后续升级再撞构建序漂移。

---

## 事实与读者

- **事实（新增/修改）**：`setup.mjs` 构建入口、`vitest.config.ts` React 单例 alias、`package.json` `zod`/`engines.node` 与 3 个 CI workflow、`cordis.patch.yml` 与 5 个 preset 的 0.2.2 兼容声明、`subagent-retry.ts` 与两处投影异步注册、7 类测试夹具。
- **唯一入口**：`tools/dev/setup.mjs`、`vitest.config.ts`、`packages/company-pack/cordis.patch.yml`。
- **读载体 / 写载体**：开发机与 CI 均通过 `node tools/dev/setup.mjs` 构建、通过 `pnpm typecheck` / `pnpm test` 校验。
- **环境坏法**：`pnpm-workspace.yaml` 必须与 `vendor/dsh` 保持 `minimumReleaseAgeExclude` / `patchedDependencies` 同源；`vitest.config.ts` 必须阻断 `vendor/dsh` 第二份 `react-dom` 加载；`vendor/dsh` 工作树保持 0 字节改动。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `node tools/dev/setup.mjs --skip-install && node tools/dev/setup.mjs --check` | 退出码 0，输出 `产物齐全` 且 `git -C vendor/dsh status --porcelain` 为空 | 沿用旧 `tsc -b tsconfig.host.json` 顺序时 9 个 TS 错失败 |
| `pnpm typecheck` | 全部 5 路 `tsc`（`pack`/`test-client`/`test-company`/`test-harness`/`test-vendor-bridge`）退出码 0、0 error | 未升 `zod` 或未改 `ToolBatchInput` / `agent-team` 导入时 `tsc` 报 74 错 |
| `pnpm test` | 330/330 测试文件全绿、0 failed | 未加 `react-dom` alias 或未补 `sessionProjections` / `tool-executor-native` 时 20 文件红 |
| `pnpm verify` | 除预期暂缓的 `vendor-pin`（1 项，留 Slice 4 与人审 JSON 同提交）外，其余 71/72 门全绿（含 `script-index` 与 `preset-row-deps`） | 仍残留 `experimental-agent-team` 依赖镜像或漏跑 `pnpm gen:catalog -- --write` 时门禁红 |

---

## 关闭条件

Slice 1 全部验收标准达标、在 `feat/dsh-0.2.2-upgrade` 分支落盘提交（不暂存 `vendor/dsh` 指针）、经 Policy §P5 无历史上下文独立只读子代理盲审 0 Blocker 并落 `notes/implemented/process/` Note 后归档。

## 落地证据

- **实跑与交付证据（2026-12-06）**：
  - 改动系统面：`tools/dev/setup.mjs`、`docs/guides/bootstrap.md`、`vitest.config.ts`、`package.json`、`packages/company-pack/package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`.github/workflows/{ci,fresh-clone,drift-eval}.yml`、`docs/reference/package-catalog.generated.md`、`packages/company-pack/cordis.patch.yml`、`tools/dev/overlays/company.overlay.yml`、`packages/company-pack/presets/{cfo,cmo,coo,vp-eng,vp-sales}/agent.cordis.yml`、`packages/company-pack/src/client/{index.ts,data/use-company-data.ts}`、`packages/company-pack/src/lib/presence/presence.ts`、`packages/company-pack/src/host/delegation/{subagent-retry.ts,delegation-terminal.ts,company-session-pulse.ts}`、`packages/company-pack/src/host/logging/host-observability.ts`、18 份测试底座与守卫 spec、`tests/BUG-COVERAGE.generated.md`、`notes/implemented/process/2026-12-06-dsh-022-slice1-toolchain-and-baseline.md`。
  - 实跑结果：`node tools/dev/setup.mjs --types --skip-install && node tools/dev/setup.mjs --check`（5/5 passed, 产物齐全）、`node tools/dev/build-client.mjs`（构建成功）、`pnpm typecheck`（5/5 0 错）、`pnpm lint`（0 warning/0 error，static audit 0 违规）、`pnpm dup`（0 克隆）、`pnpm test`（330/330 文件、3,414/3,414 用例全绿）、`pnpm test:checks`（19/19 全绿）、`pnpm notes:audit --strict`（硬项为 0）、`pnpm verify`（71/72，仅预期暂缓 `vendor-pin`）、`git -C vendor/dsh status --porcelain`（空）。
