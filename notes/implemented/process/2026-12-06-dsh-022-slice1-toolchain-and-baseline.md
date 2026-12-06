# Agent Note: DSH 0.2.2 Slice 1 — 构建委托上游、React 单例测试底座与全量单测绿灯恢复

Status: implemented

> Owns: tools/dev/setup.mjs#vendorRuntime
> Pin: tests/host/index/host-loader-composition.spec.ts
> Supersedes: 无

## 问题

在 `feat/dsh-0.2.2-upgrade` 分支将 `vendor/dsh` 同步至 `0.2.2-rc.5`（工作树 0 字节改动）后，机械兼容性阻断全部集中在构建与测试底座：① `tools/dev/setup.mjs` 手抄了 0.2.1 的 `tsc -b tsconfig.host.json → generate-typert` 顺序，在 0.2.2 因 6 个新增 `/remote` typert 产物前置依赖而直接编译失败；② `vendor/dsh` 内装独立 `react-dom` 导致 6 份 `SlotTestRuntime` 单测因双 React dispatcher 崩溃；③ `packages/company-pack` 的 `zod` 4.4.3 与 `vendor/dsh` `4.6.6` 冲突、`engines.node` 与 3 个 CI workflow 停在 Node 22；④ `cordis.patch.yml` / `company.overlay.yml` 仍 `- insert:` 已迁入 `base`/`web-app` 的 `experimental-agent-team*` 与 5 个启动即抛错旧键，5 职能 preset 仍引已删 `/list-agents` 与 `modelSelectionSettings`，`TeamViewLike.members` 为必填导致 6 处 `useCompanyData` `TS2345`；⑤ `subagent-retry.ts` 嵌套 `request`、`sessionProjections.register()` 异步句柄化与 5 份真 `ToolRuntime` 桥接单测（`NativeToolExecutor` + `ToolBatchInput` + `Agent.model`）全线红灯。

## 决定

1. **`tools/dev/setup.mjs` 全面委托 `vendor/dsh` 原生构建脚本**：`--types` / `--step types` 走 `pnpm run typecheck`（`--scope typecheck`），`build()` / `--step vendor-runtime` 走 `pnpm run build:artifacts`（自动按 `native → typert → host/client → web` 序执行并透传 `DSH_CLIENT_TITLE='DSH 梦之队'`），`--step native` 走 `pnpm run build:native-system`（自带 `--host-addon-only`），`--step web` 走 `pnpm run build:web`（`cwd: vendor`）。不再在本仓手抄上游内部构建顺序。
2. **`vitest.config.ts` 显式锚定根副本 `react`/`react-dom` 及新增源码 alias**：补齐 `react`/`react/jsx-runtime`/`react/jsx-dev-runtime`/`react-dom`/`react-dom/client`/`react-dom/server` 根副本 alias，并追加 `@deepseek-ai/dsh-session-projection` 与 `@deepseek-ai/dsh-tool-executor-native` 源码面解析。
3. **依赖与 CI 基线对齐**：`packages/company-pack` `zod` 升 `4.6.6`、根与包 `engines.node` 升 `>=24.9.0`、3 个 CI workflow 6 处 `node-version` 升 `24`，并同步执行 `pnpm gen:catalog -- --write`。
4. **启动阻断配置与编译断口先行收口**：移除 `cordis.patch.yml` / `company.overlay.yml` 与 `base`/`web-app` 碰撞的 3 条 `experimental-agent-team*` insert 行；5 职能 preset 删已删 `/list-agents` 行、将 `modelSelectionSettings: true` 改为 `modelSelection: true`；2 处客户端 type-only 导入切 `@deepseek-ai/dsh-agent-team/client` 并将 `TeamViewLike.members` 放宽为可选（为 Slice 3 完整 `subagentCatalog` v3 切轨留出干净编译缝）；`subagent-retry.ts` 铺平 `startActivation` 参数，`delegation-terminal.ts` 与 `company-session-pulse.ts` 改为 `async` 回调内 `await registry.register(...)`。
5. **底座单测与守卫对齐 0.2.2**：5 份真 `ToolRuntime`/Loader 桥接单测适配 `NativeToolExecutor`、`ToolBatchInput`/`ToolBatchResult`、`SessionProjectionRegistry` 与 `Agent.model`；`tool-surface-consistency.spec.ts` 改为按 `base → web-app → company-pack` 真实补丁栈折算全局工具；`delegation-composition.spec.ts` 与 `quality-loop.spec.ts` 禁行表从已删 `experimental-tool-agent-team` 升为真包名 `dsh-tool-agent-team`；同步刷新 `tests/BUG-COVERAGE.generated.md`。

## 备选方案

- **继续在 `setup.mjs` 里把 `generate-typert` 挪到 `tsc` 前面手抄顺序**：短期可跑通，但上游每次重排内部 build graph 都会再次断裂；直接委托 `vendor/dsh/package.json` 的官方脚本一劳永逸。
- **在 Slice 1 顺手做完 `subagentCatalog` v3 客户端全量数据迁移与 `delegation-control.ts` 退役**：会把底座编译噪音与业务语义变更混在同一个 diff 里，丧失 330/330 绿灯锚点的高信噪比回归保护。

## 后果

- 5 路 `tsc` 与全量 Vitest 单测恢复全绿，后续 Slice 2（委派合流与 Host 语义）和 Slice 3（Client 切轨与 UI 货架）每一笔改动都跑在真绿基线上。
- `vendor/dsh` 指针提交与 `pin.mjs`/`AGENTS.md`/`compat-tags.json` 簿记故意留到 Slice 4 补齐人审 JSON 与全量认证冒烟后原子收口，因此 Slice 1–3 期间 `pnpm verify` 预期除 `vendor-pin` 外其余门禁全绿。

## 验证

- 构建与类型：`node tools/dev/setup.mjs --types --skip-install && node tools/dev/setup.mjs --check`（恢复旧 `tsc -b tsconfig.host.json` 顺序则 Host Typert 前置缺产物立红）、`node tools/dev/build-client.mjs`、`pnpm typecheck`（`zod` 退回 4.4.3 或 `TeamViewLike.members` 改回必填则 `tsc` 立红）。
- 底座与组合：`pnpm test`（去掉 `vitest.config.ts` `react-dom` 根副本 alias 则 6 份 `SlotTestRuntime` 报 hooks dispatcher 为 null；去掉 `NativeToolExecutor` 或 `SessionProjectionRegistry` 则 `host-loader-composition.spec.ts` 与 `host-world-matrix.spec.ts` 立红）、`pnpm test:checks`、`pnpm lint`、`pnpm dup`。
- 门禁与 P0：`pnpm verify`（`script-index` / `preset-row-deps` / `notes-format` / `notes-supersession` / `vendor-clean`；其中 `vendor-pin` 按计划留 Slice 4 与人审 JSON 原子收口）。
