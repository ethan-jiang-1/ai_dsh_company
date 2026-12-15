---
topic: dsh-030-migration-readiness
intent: 对照外部 0.2.2→0.3.0 插件迁移手册与上游 0.3.0-rc.2 一手源码，完整盘点 ai_dsh_company 升级时的 P0 硬阻塞、P1 静默风险、P2 适配面、零命中清单、待拍板决策与推荐迁移顺序
---

# DSH 0.2.2 → 0.3.0 升级迁移就绪度与全仓适配盘点

> **性质**：仅限调研评估与立项前盘点，**不是修改授权**。本轮未修改任何源码、配置或 `vendor/dsh/`。
> **基线与对照对象**：
> - **本仓钉版（历史快照）**：`dsh-v0.2.2-rc.5`（`9c2670d3bce5275e0d1610272958121af87787bb`，只读 submodule `vendor/dsh`），包版本 `dsh-company-pack@0.13.1`。
> - **目标对照版本**：上游 `0.3.0-rc.2`（`3c8592f5417a5cb74e52832ac656260f3a3b58ee`，实核于外部参考仓 `deepseek-harness` 目标 tag），以及该仓外部迁移全景手册 `_misc/plugin-migration-0.2.2-to-0.3.0/`。
> - **政策声明（[docs/policy.md §P0](../../../docs/policy.md)）**：严禁改动 `vendor/dsh/` 受控字节；未来若确定升级，必须由人类明确指令触发，且仅能通过官方上游同步流程完成。
> **陈述口径**：**【事实】** = 本仓源码/配置或上游 `0.3.0-rc.2` git tree 一手实核；**【推论】** = 由一手事实推导的兼容或风险判断；**【待拍板】** = 需用户决策的产品/工程取舍；**【未验证】** = 本轮未切树实跑。

---

## 0. 核心结论（一分钟省流）

- **【结论】本仓不能裸升 `0.3.0`：存在明确的 P0 启动/编译/门禁硬阻塞与高危 P1 静默失效，必须按切片先做定向适配再升 pin。**
- **【事实】问题体量总览**：
  - **5 类 P0（硬阻塞：不改则启动即崩、安装被拒、插件被预检禁用或编译/门禁必红）**：
    1. `@deepseek-ai/dsh-session` 拆包导致生产 Host 文件 [`host-observability.ts`](../../../packages/company-pack/src/host/logging/host-observability.ts) 运行时导入失败 + 9 支测试/车道文件破损；
    2. `engines.dsh`（`<0.3.0`）触发 0.3.0 启动预检直接禁用插件行，`engines.node` 抬高到 `^24.22.3 || >=26.13.1`，React 18 → 19 破除 `react-dom/test-utils` 与 `MutableRefObject`；
    3. 已删/改名包与行冲突：`tool-executor-*` → `tool-registry-*`、`ui-settings-plugins*` 删除、[`company.overlay.yml`](../../../tools/dev/overlays/company.overlay.yml) 的 `agent-preset-registry` 插入冲突；
    4. 根 [`pnpm-workspace.yaml`](../../../pnpm-workspace.yaml) 与 `0.3.0-rc.2` 失步（缺 `vendor/im/*`、`undici` overrides、`allowBuilds`、`patchedDependencies` 与新 `minimumReleaseAgeExclude`）；
    5. [`dom-anchors.ts`](../../../packages/company-pack/src/client/contract/dom-anchors.ts) 有 2 处上游文件锚点迁入 `src/client/` 致 `cordis-health` 门禁必红 + `ui-slots`/`ui-primitives`/`ui-dockkit` 变动态插件包（源码内 75 处 + 测试 3 处从包根导入）。
  - **5 类 P1（不崩溃但静默失效、行为翻转或界面契约漂移）**：
    1. [`surface-purification.ts`](../../../packages/company-pack/src/client/ux/surface-purification.ts) 的 `developer-tools` 遮蔽仍停在 `settings.general.item`（0.3.0 已迁至 `settings.general.group.display.item`），升级后静默失效、泄漏开发者开关；
    2. [`tool-diet.ts`](../../../packages/company-pack/src/host/delegation/tool-diet.ts) 与 [`no-progress-gate.ts`](../../../packages/company-pack/src/host/delegation/no-progress-gate.ts) 仍点名已合并的旧名 `cordis_inspect_list`/`cordis_inspect_query`（0.3.0 合并为 `cordis_inspect`）；
    3. `tool-fs.applyPatch` 默认值由 `false` 翻转为「跟随 `edit`」，本仓 9 个可写 preset 未显式设 `applyPatch: false`；
    4. 上游 `web-app` 0.3.0 新增 5 组内置 UI 行（`ui-session-panel`、`action-cards` + 推荐、`deepseek-chat-import`、`device-hub`/`ui-device-info`、`ui-connector-account`），直接冲击 V6.5 董事长零技术噪声工作台净化；
    5. Client DOM 包装变化（`list-item-roots` / `factory-content-roots` / `hoc-slot-children-outlet`）、`EmptyHero` 移除 `className: css.fish` 与 Slot 标准 props（`useTheme`/`responsive`/`document`）要求。
  - **3 类 P2（夹具、配置与升 pin 工具链适配）**：
    1. `snapshots/replay/` 5 组快照与 [`replay.e2e.ts`](../../../checks/lanes/replay.e2e.ts) 需跟进文本/工具表变化；
    2. [`vitest.config.ts`](../../../vitest.config.ts) 与 `tsconfig.test-*.json` 源码/类型路径清单补齐；
    3. [`sync-dsh.ts`](../../../tools/repo/sync-dsh.ts) 事务脚本在跨大版破坏性升级下不能一次性裸跑通过，需分切片合入。
- **【事实】存储单向兼容性硬提醒（不可逆风险）**：
  - 外部手册 `00-index.md` 与 `01-runtime-session-and-composition.md` §7 明确：`SESSION_FORMAT_VERSION` 仍为 `4`、SQLite `SCHEMA_VERSION` 仍为 `3`，**0.3.0 可读取 0.2.2 旧会话**；但 0.3.0 新增 16 份 persistence-change 事件（如 `action-card-decision-event`、`system-section-admissions`、`session-origin-rewind` 等），新写出的会话事件**会被 0.2.2 旧进程拒绝**（SQLite opt-in 存储升级后旧版本也打不开）。动手测试前必须先备份或隔离 `runtime/harness-home/`，禁止 0.2.2 与 0.3.0 进程混读写同一 Session 目录。

---

## 1. P0 · 启动即崩 / 安装被拒 / 编译与门禁必红（5 项）

### P0-1 · `@deepseek-ai/dsh-session` 拆包波及生产 Host 代码与 9 支测试

- **【事实】上游变化**（`0.3.0-rc.2` 源码：`@deepseek-ai/dsh-session` 的 `src/index.ts` 与 `@deepseek-ai/dsh-session-store` 的 `src/index.ts`）：
  - `@deepseek-ai/dsh-session` 变为纯库：根入口仅保留 `SessionId`、`SessionSeq`、类型导出与纯函数，**`Session` 与 `SessionStore` 变为 `export type` 接口，`appendPluginRecord` / `pluginRecordOf` / `foldSurface` / `SessionPreparation` 全部移除**。
  - 实体类 `Session`、`SessionStore` 及 `appendPluginRecord`、`pluginRecordOf` 迁入新包 **`@deepseek-ai/dsh-session-store`**；会话创建/打开/fork 服务迁入 **`@deepseek-ai/dsh-session-data`**（持久化插件 `@deepseek-ai/dsh-session-data-persisted`）；`PluginRecordMap` 接口扩展声明仍在 `@deepseek-ai/dsh-session/types`（实核 `packages/core/session/src/types.ts:537`）。
- **【事实】本仓生产面命中（必崩）**：
  - [`packages/company-pack/src/host/logging/host-observability.ts`](../../../packages/company-pack/src/host/logging/host-observability.ts) L16：
    `import { Session, appendPluginRecord, type PluginRecordMap, type SessionSeq } from '@deepseek-ai/dsh-session'`
    并在 L163–165 用于 `if (!(session instanceof Session)) return undefined` 与 `appendPluginRecord(session, type, data)`。
  - 升至 0.3.0 后 Node 运行时直接抛出 `does not provide an export named 'Session'` / `'appendPluginRecord'`，整个 `company-pack` Host 启动崩溃。
  - [`packages/company-pack/package.json`](../../../packages/company-pack/package.json) 当前 `peerDependencies`（L63–129）与 `devDependencies`（L138–176）均未声明 `@deepseek-ai/dsh-session-store` 与 `@deepseek-ai/dsh-session-data`。
  - 注：客户端与纯类型处从 `@deepseek-ai/dsh-session/types` 仅导入 `type SessionId`，以及仅值导入 `SessionId`/`SessionSeq` 的文件在 0.3.0-rc.2 实核仍兼容（`types.ts:30,42` 仍导出 `SessionId`/`SessionSeq` 函数）。
- **【事实】本仓测试与车道命中（9 个文件）**：
  - [`checks/lanes/workflow-contract.e2e.ts`](../../../checks/lanes/workflow-contract.e2e.ts) L33（值导入 `SessionStore`）
  - [`tests/host/logging/host-observability-real-persistence.spec.ts`](../../../tests/host/logging/host-observability-real-persistence.spec.ts) L27（值导入 `SessionStore`）
  - [`tests/host/logging/host-observability.spec.ts`](../../../tests/host/logging/host-observability.spec.ts) L2（值导入 `Session`、`SessionStore`、`pluginRecordOf`）
  - [`tests/host/index/host-loader-composition.spec.ts`](../../../tests/host/index/host-loader-composition.spec.ts) L52（值导入 `Session`）
  - [`tests/host/delegation/no-progress-gate.spec.ts`](../../../tests/host/delegation/no-progress-gate.spec.ts) L18（值导入 `pluginRecordOf`）
  - [`tests/host/delegation/compliance-guards.spec.ts`](../../../tests/host/delegation/compliance-guards.spec.ts) L20、L771（值导入 `SessionStore`、`pluginRecordOf` 并 `ctx.plugin(SessionStore)`）
  - [`tests/host/contract/host-world-matrix.spec.ts`](../../../tests/host/contract/host-world-matrix.spec.ts) L45（值导入 `SessionStore`）
  - [`tests/host/contract/guard-fail-closed-pipeline.spec.ts`](../../../tests/host/contract/guard-fail-closed-pipeline.spec.ts) L20（值导入 `pluginRecordOf`）
  - [`tests/host/contract/dsh-producer-consumer-contract.spec.ts`](../../../tests/host/contract/dsh-producer-consumer-contract.spec.ts) L30（值导入 `SessionStore`）
- **【事实】测试构造链路连带变更**：0.3.0 删除了 `SessionStore` 直接构造/fork 会话的重载（`session-construction-data` 指南）；未走 `mountAgentLoopTestDependencies`、而是手工 `ctx.plugin(SessionStore)` 的测试（如 `workflow-contract.e2e.ts`、`dsh-producer-consumer-contract.spec.ts`、`host-world-matrix.spec.ts`、`compliance-guards.spec.ts`、`host-observability-real-persistence.spec.ts`）需按需补挂 `@deepseek-ai/dsh-session-data-persisted` 或改用 0.3.0 `agent-loop-testkit` 新增的 `MemorySessionDataService` / `createLiveSession` / `prepareStoredSession`。
- **【推论】适配动作**：`host-observability.ts` 将 `Session`、`appendPluginRecord` 改从 `@deepseek-ai/dsh-session-store` 导入（`declare module '@deepseek-ai/dsh-session/types'` 保持不动）；`company-pack/package.json` 增补 `@deepseek-ai/dsh-session-store`（peer + dev）；上述 9 支测试同步搬迁导入与 `session-data-persisted` 依赖。

---

### P0-2 · `engines.dsh`、Node 基线与 React 18 → 19 硬拦

1. **`engines.dsh` 与兼容窗口（启动预检直接禁用插件）**：
   - **【事实】** [`packages/company-pack/package.json`](../../../packages/company-pack/package.json) L31 当前为 `"dsh": ">=0.2.2-rc.5 <0.3.0"`，全部 DSH `peerDependencies`（L65–127）为 `"^0.2.2-rc.5"`。0.3.0 的 `compatibility-preflight` 会在 Loader 前检查 `engines.dsh`（`includePrerelease: true`），不满足则静默将行标记 `disabled` 并打印 `dsh: disabling profile plugin row <id>: <range>`。
   - **【事实】** [`tools/lib/release/shipped-shape.ts`](../../../tools/lib/release/shipped-shape.ts) L569 在 `sanitizePackage` 内硬编码写入 `'@deepseek-ai/dsh-client-ui-primitives': '^0.2.2-rc.5'`；此外 [`README.md`](../../../README.md) L30、[`packages/company-pack/README.shipped.md`](../../../packages/company-pack/README.shipped.md) L29、[`tools/lib/release/install-manual.ts`](../../../tools/lib/release/install-manual.ts) L39,L64、[`docs/contracts/release.md`](../../../docs/contracts/release.md) L11 均有 `engines.dsh` 口径校验（被 `pack-shape` 与 `release-ready` 门禁互锁）；[`.github/workflows/fresh-clone.yml`](../../../.github/workflows/fresh-clone.yml) L133 硬编码 `npm install -g @deepseek-ai/dsh@0.2.2-rc.5`。
   - **【推论】适配动作**：随目标 tag 同步放宽 `engines.dsh`（例如 `>=0.3.0-rc.2 <0.4.0-0` 或决定是否兼容双线）并同步 `peerDependencies`、`shipped-shape.ts` 及文档/CI。

2. **Node.js 基线（`>=24.9.0` → `^24.22.3 || >=26.13.1`）**：
   - **【事实】** 本机当前 Node 为 `v24.23.0`（已满足）；但仓库多处仍声明或校验旧门槛 `>=24.9.0`：根 [`package.json`](../../../package.json) L7、[`packages/company-pack/package.json`](../../../packages/company-pack/package.json) L30、[`tools/dev/env.sh`](../../../tools/dev/env.sh) L8,L23,L25、[`tools/dev/setup.ts`](../../../tools/dev/setup.ts) L54、[`README.md`](../../../README.md) L30,L32、[`packages/company-pack/README.shipped.md`](../../../packages/company-pack/README.shipped.md) L31–32、[`tools/lib/release/install-manual.ts`](../../../tools/lib/release/install-manual.ts) L67。
   - **【推论】适配动作**：统一升为 `^24.22.3 || >=26.13.1`。

3. **React 18 → React 19 客户端运行时（打包/单测双面必改）**：
   - **【事实】** 根 [`package.json`](../../../package.json) L92,L100–101 仍钉 `"react": "^18.2.0"`、`"react-dom": "^18.2.0"`、`"@types/react-dom": "~18.3.0"`；[`packages/company-pack/package.json`](../../../packages/company-pack/package.json) L173–174 仍为 `"@types/react": "~18.3.1"`、`"react": "^18.2.0"`。在 0.3.0 浏览器下，下发的是 React 19.3 模块表，混用 React 18 会导致客户端元素不渲染或直接报错。
   - **【事实】React 19 静态扫雷实测结果**：
     - 全仓 `src/` 与 `tests/` 对 `ReactDOM.render`、`findDOMNode`、`unmountComponentAtNode`、`defaultProps`、`propTypes`、无参 `useRef<T>()`、全局 `JSX.Element`、`forwardRef` **全部零命中**；
     - **2 处必删 `react-dom/test-utils`**（React 19 已移除）：[`vitest.config.ts`](../../../vitest.config.ts) L33 与 [`tests/repo/structure/single-react.spec.ts`](../../../tests/repo/structure/single-react.spec.ts) L20；
     - **1 处类型弃用清理**：[`packages/company-pack/src/client/startup/StrategyPanel.tsx`](../../../packages/company-pack/src/client/startup/StrategyPanel.tsx) L10,L81 使用 `MutableRefObject<boolean>`（React 19 标记 deprecated，建议改 `RefObject<boolean>`）。
   - **【事实】客户端构建脚本对齐（`tsdown.config.ts`）**：
     - 对照 `0.3.0-rc.2` `packages/client/tsdown.client.ts`：新版 CSS 注入与 chunk loading 改用 `deps: [...]`、`styleMarker` 占位及 `@deepseek-ai/dsh-client-ui-react` 提供浏览器模块表（含 `react-dom`）。[`packages/company-pack/tsdown.config.ts`](../../../packages/company-pack/tsdown.config.ts) L168 目前外置 `['react', 'react/jsx-runtime', /^@deepseek-ai\/dsh-client-/, /^@deepseek-ai\/dsh-api-/]`，基本结构与 `window.__ModuleLoader__.load({ id, factory })` 仍与 0.3.0 单入口兼容，但升级时须按 [`tools/repo/sync-dsh.ts`](../../../tools/repo/sync-dsh.ts) L88 清单核对是否需要补外置 `react-dom` / `react-dom/client` 及对齐 CSS `data-plugin` 注入生命周期。

---

### P0-3 · 已删/改名包与 Cordis 组合行冲突

- **【事实】1. `dsh-tool-executor-*` → `dsh-tool-registry-*`**：
  - 0.3.0-rc.2 删除 `tool-executor-native` / `tool-executor-ptc`，改名并改义为 `@deepseek-ai/dsh-tool-registry-native` / `@deepseek-ai/dsh-tool-registry-ptc`（root tool registry）。
  - 本仓 4 处硬引用（另含门禁单测）必须同步更新：
    - [`vitest.config.ts`](../../../vitest.config.ts) L64（alias 指向 `vendor/dsh/packages/core/tool-registry-native/src/index.ts`；0.3.0 已删除旧 tool-executor-native）；
    - [`checks/gates/cordis-health.ts`](../../../checks/gates/cordis-health.ts) L27–28（`EXECUTOR_NAMES` 常量）及其单测 [`tests/checks/cordis-health.test.ts`](../../../tests/checks/cordis-health.test.ts)；
    - [`tests/host/index/host-loader-composition.spec.ts`](../../../tests/host/index/host-loader-composition.spec.ts) L42,L70,L115（import 与白名单与 `cordis.yml` 行）；
    - [`tests/host/delegation/compliance-guards.spec.ts`](../../../tests/host/delegation/compliance-guards.spec.ts) L27（相对路径导入 `tool-executor-native/src/index.ts`）。
  - 注：我们的 `tools.guard()` 与 `tools.restrict()` 注册在 `ctx.tools`（`@deepseek-ai/dsh-tools`），实核 `dsh-tools/src/index.ts` 未因 root registry 改名而废除 `guard`/`restrict`，但仍需跑实测确认在 `tool-registry-native` 下的步骤级行为。
- **【事实】2. `ui-settings-plugins` 与 `ui-settings-plugin-inventory` 已删除**：
  - [`packages/company-pack/cordis.patch.yml`](../../../packages/company-pack/cordis.patch.yml) L72–77 仍含 `- id: ui-settings-plugins` 与 `- id: ui-settings-plugin-inventory` 两条 `disabled: true` 替换行（在 `web-app` 0.3.0 已无对应行，会产生 not-found 丢弃警告，且 [`tests/ui/ui-surface.spec.ts`](../../../tests/ui/ui-surface.spec.ts) L55–56 的 `WEB_APP_PATCH` 正则断言**必红**）。
  - 需同步移除两条行与更新 [`tests/ui/ui-surface.spec.ts`](../../../tests/ui/ui-surface.spec.ts) L55–56、[`tests/client/company-client-lifecycle-and-surface.spec.ts`](../../../tests/client/company-client-lifecycle-and-surface.spec.ts) L82–83，并重跑 `pnpm gen:catalog` 刷新参考生成物。
- **【事实】3. `company.overlay.yml` 的 `agent-preset-registry` 行碰撞**：
  - `0.3.0-rc.2` 的 `packages/bundle/base/cordis.patch.yml` L56–58 新增了 `- id: agent-preset-registry`（`disabled: true`），`web-app` 随之从 `- insert:` 改为 `- id: agent-preset-registry` + `disabled: false`。
  - [`tools/dev/overlays/company.overlay.yml`](../../../tools/dev/overlays/company.overlay.yml) L4–10 仍用 `- insert:` 插入 `- id: agent-preset-registry`，在基于 `base` 的 headless/replay 组合中将触发重复行 id 冲突；须改为 `- id: agent-preset-registry` 替换语法并显式 `disabled: false`。
  - [`packages/company-pack/cordis.patch.yml`](../../../packages/company-pack/cordis.patch.yml) L138–141 建议同步显式加上 `disabled: false`，防止在无 `web-app` 的 `base` 组合下被 `base` 的 `disabled: true` 继承禁用。

---

### P0-4 · 根 `pnpm-workspace.yaml` 与 `tsconfig.test-vendor-bridge.json` 镜像失步

- **【事实】** 对照 `0.3.0-rc.2` 与 `0.2.2-rc.5` 的 `pnpm-workspace.yaml` diff，本仓根 [`pnpm-workspace.yaml`](../../../pnpm-workspace.yaml) 必须同步多项变更，否则 `pnpm install` 无法解析或直接被供应链策略/patch 应用失败拦截：
  1. `packages` 新增 `- vendor/dsh/vendor/im/*`（0.3.0 新增 `vendor/im/*` 目录下 `element` 等包，`dsh-im` 等 workspace 包依赖它们）；
  2. `overrides` 新增 `undici@^6: 6.29.1`、`undici@^7: 7.30.2`、`undici@^8: 8.12.4`；
  3. `allowBuilds` 新增 `'@larksuite/cli@1.0.100': false`、`'@tencentcloud/tmeet@1.1.3': false`；
  4. `minimumReleaseAgeExclude` 升级多批依赖 pin（`libreoffice-kit@0.2.5/0.2.4`、`@earendil-works/pi-*@1.9.0`、`node-addon-*@0.1.10` 等；注：`@deepseek-ai/libreoffice-kit-wasm@0.2.3` 已移出、新增 linux glibc 包）及核对 `patchedDependencies`。
- **【推论】** [`tsconfig.test-vendor-bridge.json`](../../../tsconfig.test-vendor-bridge.json) L41–69 的 `references` 目前仅列 9 个 `vendor/dsh/vendor/*`；若 `vendor-bridge` 测试触及新增的 `vendor/{element,fetch-file,http,im}` 间接类型，需按需补列 reference。

---

### P0-5 · `dom-anchors.ts` 2 个锚点失效（`cordis-health` 必红）+ 动态 UI 包 `/client` 入口迁移

- **【事实】`dom-anchors.ts` 实测**：在 `0.3.0-rc.2` 树上逐文件逐 token 检查 [`packages/company-pack/src/client/contract/dom-anchors.ts`](../../../packages/company-pack/src/client/contract/dom-anchors.ts) L108–248 的全部 22 条文件锚点：
  - 20 条文件与 token **全部健在**；
  - **2 条路径迁移**（`cordis-health` 的 `cordis-client-seams` 子门禁将立即报红）：
    1. ui-dockkit 的 TabPanel 锚点（L77）→ 0.3.0-rc.2 已迁入 `vendor/dsh/packages/client/ui-dockkit/src/client/components/TabPanel.tsx`（旧路径失效）；
    2. ui-primitives 的 input-modality 锚点（L84）→ 0.3.0-rc.2 已迁入 `vendor/dsh/packages/client/ui-primitives/src/client/input-modality.ts`（旧路径失效）。
- **【事实】`ui-slots` / `ui-primitives` / `ui-dockkit` 变为动态插件包**：
  - 0.3.0-rc.2 中这三个包在 Node 端根入口 `src/index.js` 变为空 Host 插件，client 源码移到 `src/client/index.ts`，`exports["."]` 的 `default` 指向 `./lib/index.js`（空 Host 入口）而非 client 运行时，仅 `exports["./client"]` 指向 `./lib/client.js`（同时 `vendor/dsh/tsconfig.base.json` 将根路径指 `src/`、`/client` 指 `src/client/index.ts`）。
  - 本仓扫描显示：[`packages/company-pack/src/client/`](../../../packages/company-pack/src/client) 内共有 **75 处**从 `@deepseek-ai/dsh-client-ui-{slots,primitives,dockkit}` 根路径导入（含 `Button`/`Modal`/`Input`/`Menu`/`Tag`/`Toast`/`Tooltip`/`ReferenceChip` 等**值导入**，也有纯类型导入），[`tests/`](../../../tests) 内另有 **3 处**（类型导入）。
  - 外部手册 `03-client-ui-slots-and-settings.md` §3 说明浏览器模块表有兼容映射（`require('<pkg>')` 仍可通），但 **Node/Vitest 源码面解析会撞上空 Host 入口**，且上游指南明确建议切到 `<pkg>/client`。
- **【推论】** `dsh.client.inject`（[`packages/company-pack/package.json`](../../../packages/company-pack/package.json) L195–214）所列 18 个包已全部核对存在，未包含已删包；`ui-slots`/`ui-primitives`/`ui-dockkit` 在 `web-app` 0.3.0 中均已列为动态组合行（`ui-slots`/`ui-primitives` 本就已在我们的 `dsh.client.inject` 含 `primitives`）。将 75 处导入统一改 `<pkg>/client`（或同步调整测试 alias）可彻底消除 Node/浏览器双面不一致。

---

## 2. P1 · 不报错但静默失效 / 行为翻转 / 界面契约漂移（5 项）

### P1-1 · `surface-purification.ts` 的 `developer-tools` 槽位迁组（静默失效）

- **【事实】** [`packages/company-pack/src/client/ux/surface-purification.ts`](../../../packages/company-pack/src/client/ux/surface-purification.ts) L32 登记的 Layer 0 `priority: -1` 遮蔽坐标为：
  `{ slot: 'settings.general.item', id: 'developer-tools', order: 15 }`。
- **【事实】** 在 `0.3.0-rc.2` `packages/client/ui-settings-general/src/client/index.ts:90` 实核：`developer-tools` 已从 `settings.general.item` 迁入 **`settings.general.group.display.item`**（`id: 'developer-tools'`, `order: 15`）。
- **【推论】后果**：不报错、编译绿，但运行时 `developer-tools`（「Show code work view / 开发者工具」）将在设置页「Display / 显示」分组重新漏出；[`tests/client/ux/surface-purification.spec.ts`](../../../tests/client/ux/surface-purification.spec.ts)、[`tests/client/company-client-lifecycle-and-surface.spec.ts`](../../../tests/client/company-client-lifecycle-and-surface.spec.ts) L183,L195,L643–663、[`tests/client/company-panel-contract-generator.spec.ts`](../../../tests/client/company-panel-contract-generator.spec.ts) L153、[`tests/client/company-client-composition.spec.ts`](../../../tests/client/company-client-composition.spec.ts) L193 需同步改槽名。

### P1-2 · `tool-diet.ts` 与 `no-progress-gate.ts` 裁剪旧名 `cordis_inspect_*`（静默失效）

- **【事实】** 0.3.0 将 `cordis_inspect_list` 与 `cordis_inspect_query` 合并为单一工具 **`cordis_inspect`**（上游 `0.2.2-rc.3` 升级指南 `cordis-inspect-tool`）。
- **【事实】** 本仓 [`packages/company-pack/src/host/delegation/tool-diet.ts`](../../../packages/company-pack/src/host/delegation/tool-diet.ts) L30–31、L40–41、L52–53 仍写旧工具名 `'cordis_inspect_list'`、`'cordis_inspect_query'`；[`packages/company-pack/src/host/delegation/no-progress-gate.ts`](../../../packages/company-pack/src/host/delegation/no-progress-gate.ts) L55–56 的只读豁免集合 `EXEMPT_READ_POLL_TOOLS` 亦写旧名；对应测试 [`tests/host/delegation/compliance-guards.spec.ts`](../../../tests/host/delegation/compliance-guards.spec.ts) L105,L265,L273,L337 与 [`tests/host/delegation/no-progress-gate.spec.ts`](../../../tests/host/delegation/no-progress-gate.spec.ts) L313 也用旧名。
- **【推论】后果**：若不改，非 eng 高管与 support preset 的工具瘦身会放行新工具 `cordis_inspect`，且连续只读探测会被 `no-progress-gate` 误算进失败连击。

### P1-3 · `tool-fs.applyPatch` 默认值翻转为跟随 `edit`

- **【事实】** 0.3.0 移除了 `base/cordis.patch.yml` 的 `tool-fs.config.applyPatch: false`，未设置时取 `edit` 解析值（`apply-patch-default-on`）。
- **【事实】** 逐一盘点 `packages/company-pack/presets/*/agent.cordis.yml` 全部 11 个 preset：
  - 9 个可写 preset（`ceo`、`cfo`、`cmo`、`coo`、`vp-eng`、`vp-sales`、`worker`、`worker-orchestrator`、`quality-loop-producer`）的 `tool-fs` 行均**未写 `config.applyPatch: false`**，升 0.3.0 后模型工具列表将自动多出 `apply_patch`；
  - 2 个只读 preset（`worker-researcher`、`quality-loop-verifier`）显式写了 `write: false` + `edit: false`，不受影响。
- **【事实】安全围栏复核**：[`compliance-guards.ts`](../../../packages/company-pack/src/host/delegation/compliance-guards.ts) L554 与 [`workspace-fence-rules.ts`](../../../packages/company-pack/src/host/fs/workspace-fence-rules.ts) L37,L206 **均已支持解析 `apply_patch` 的 `input` 补丁路径**，不会造成越界写或代笔逃逸。但多出一支工具会改写模型工具 schema，直接导致 5 组 `snapshots/replay/` `tool-schemas.expected.json` 失效，属于【待拍板】项（见 §4 决策 2）。

### P1-4 · 上游 `web-app` 0.3.0 新增 5 组内置 UI 行（V6.5 界面净化重评）

- **【事实】** 对照 `0.3.0-rc.2` `packages/bundle/web-app/cordis.patch.yml` diff 及各新包 `src/client/` 源码，以下新增行将默认随 `web-app` 进入 `company` profile：
  1. **`ui-session-panel`（`@deepseek-ai/dsh-client-ui-session-panel`）**：注册到 `conversation.session.header.utilities`（与我方 [`register-s1-ux.ts`](../../../packages/company-pack/src/client/ux/register-s1-ux.ts) 同槽）、`conversation.chat.aside`、并声明浮动面板及环境变量行。
  2. **`action-cards` + `creation-recommendations` + `plugin-recommendations`（共 6 行）**：`ui-action-cards` 注册到 `conversation.chat.turnTail`（与我方 [`company-turn-tail.tsx`](../../../packages/company-pack/src/client/ux/company-turn-tail.tsx) 里程碑卡同槽竞争！）、`conversation.chat.markdown.fence` 以及 `settings.general.group.display.item`（`id: 'action-cards', order: 13`）。
  3. **`deepseek-chat-import`（`@deepseek-ai/dsh-deepseek-chat-import`）**：内置上传路由与 Settings → General 入口行（可能违背「公司角色纯净化界面、非个人聊天导入」定位）。
  4. **`device-hub` + `ui-device-info` + `remote-connection`（3 行）**：新增设置页设备列表与远程连接配置面。
  5. **`ui-connector-account` + `mcp-account`（2 行）**：在 Plugins 页与 **`shell.overlay`**（`id: 'connector-account.notice'`，与我方 [`inline-coaching-overlay.tsx`](../../../packages/company-pack/src/client/ux/inline-coaching-overlay.tsx) 同层）注册连接器提示与账号面。
- **【事实】** 另外 `base/cordis.patch.yml` 新增 `upstream-skills`（L339），但本包只禁用了 `ui-skill` 而保留宿主 `skill` 服务，按手册判断不会触发「禁用 `skill` 行的 boot 警告」（待升 pin 实测复核）。
- **【待拍板】** 上述 5 组 UI 行是否需要在 [`cordis.patch.yml`](../../../packages/company-pack/cordis.patch.yml) 按 V6.5 Slice 1 口径增补 `disabled: true` 净化行（见 §4 决策 3）。

### P1-5 · Client DOM 包装变化、`EmptyHero` 去 `className` 与 Slot 标准 props

- **【事实】DOM 包装与选择器**：
  - 0.3.0-rc.2 为 Component Factory 增 `[data-slot-factory]` / `[data-slot-factory-children]`、为 list 槽每项增 `[data-slot-item]`、为 hoc 槽增 `[data-slot-children]`（均使用 `display: contents`）。
  - 复核 [`packages/company-pack/src/client/ui/global.css`](../../../packages/company-pack/src/client/ui/global.css)：
    - L27–36：`conversation.hero.brand.mark` 在 `EmptyHero.tsx` 中实核仍为 `single` 槽（非 list），`span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand]) + span { display: none }` 兄弟结构保留；但 `EmptyHero.tsx` L151 **移除了向该槽传递 `className: css.fish`**，需实机确认 Hero 图标居中/间距是否受影响。
    - L37–39：`[data-sidebar-right-guide] > :has([data-company-guide-entry-hidden])` 利用后代选择器 `:has(...)`（非直接子元素特征匹配 `[data-company-guide-entry-hidden]` 本身），理论上不受 `[data-slot-item]` 包一层影响，但仍需以真浏览器验证。
    - L79–85：红区外挂（`ContextMeter` 与 `ModelSelect` `_triggerEffort`）——`InputBar.tsx` / `ContextMeter.tsx` / `ModelSelect.tsx` 的 `data-composer-dock`、`aria-haspopup="dialog"`、`_triggerEffort` 均还在（`ModelSelect` 改用 `<Portal>` 组件），需经 `ui-scene --isolated --audit-layout` 实测确认无视觉回退。
- **【事实】Slot 标准 props（`useTheme`、`responsive`、`document`）与 `SlotTestRuntime`**：
  - 0.3.0 起 `GlobalStandardProps` 必含 `useTheme`、`responsive`、`document` hooks；测试运行时 `packages/test-support/client-runtime/src/index.ts` 已在 `SlotTestRuntime.create()` 内自动注入 `StaticUiResponsive`、`themeSnapshot` 与 `ui-session-status`（并删除了不再需要的 `EventSource` shim）。
  - [`tests/support/company-slot-runtime.ts`](../../../tests/support/company-slot-runtime.ts) 通过 `SlotTestRuntime.create()` 挂载，可自动获得新版标准 props；若个别测试手工构造 `GlobalStandardProps` 或读取主题明暗分支，需按 0.3.0 指南切至 `props.useTheme` / `themeHooks()` / `responsiveHooks()`。
- **【未验证】`sessionProjections` 运行时语义变化**：
  - 我方 [`company-session-pulse.ts`](../../../packages/company-pack/src/host/delegation/company-session-pulse.ts) 与 [`delegation-terminal.ts`](../../../packages/company-pack/src/host/delegation/delegation-terminal.ts) 的 unit definition 形状（`key`、`stateSchema`、`init`、`apply`、`wire`、`stateVersion`）与 0.3.0 `sessionProjections.register()` 仍兼容，但 0.3.0 将底层单元状态移入 `ctx.sessionData` 且改为「首次比较 view 即发射变更帧、unit `apply` 抛错则停在最后接受事件」。需通过 [`dsh-producer-consumer-contract.spec.ts`](../../../tests/host/contract/dsh-producer-consumer-contract.spec.ts) 与 [`host-world-matrix.spec.ts`](../../../tests/host/contract/host-world-matrix.spec.ts) 实跑验证。

---

## 3. P2 · 测试基建、回放快照与升 Pin 脚本适配（3 项）

- **P2-1 · `snapshots/replay/`（5 组场景）与 [`checks/lanes/replay.e2e.ts`](../../../checks/lanes/replay.e2e.ts)**：
  - **【事实】** 0.3.0-rc.2 中：时间上下文改为 `<system-reminder>` 包裹、`plan-mode` 文本微调（`keep the request shape stable` → `keep the tool catalog unchanged`）、新增 `working-directory-context` 行、且 `headless` 恢复历史会话要求记录 `agentPreset`。`dsh-session-snapshot` 与 `llm-replay`（`normalize.ts`、`suite.ts`）均有调整。
  - **【推论】** 升 pin 后须重跑 `replay.e2e.ts`，按真实 diff 核对 [`checks/lib/replay-logic.ts`](../../../checks/lib/replay-logic.ts) 的归一化逻辑（如 `normalizeReplayTimeContext`）并决定是否重新 `--refresh` 录制/刷新 `snapshots/replay/` 的 5 组期望输出。
- **P2-2 · [`vitest.config.ts`](../../../vitest.config.ts) 与 `tsconfig.test-*.json` 源码/类型别名对齐**：
  - **【事实】** 除了上述删除 `react-dom/test-utils` 与更新 `tool-executor-native` → `tool-registry-native` 外，还需为新增消费包补全源码 alias 与 `.d.ts` paths：
    - `@deepseek-ai/dsh-session-store`（指向目标树新增 `session-store` 包的 `src/index.ts`）；
    - `@deepseek-ai/dsh-session-data` / `@deepseek-ai/dsh-session-data-persisted`；
    - `@deepseek-ai/dsh-working-directory-context`；
    - `@deepseek-ai/dsh-client-ui-session-status/client` / `dsh-client-ui-responsive/client` / `dsh-client-ui-theme/client`；
    - 若迁用 `/client` 导入，需在 `tsconfig.test-client.json` 与 `vitest.config.ts` 确保 `dsh-client-ui-{slots,primitives,dockkit}/client` 解析无误。
- **P2-3 · [`tools/repo/sync-dsh.ts`](../../../tools/repo/sync-dsh.ts) 跨大版原子升 pin 流程限制**：
  - **【事实】** `sync-dsh.ts`（L130–152）在 `pinTransaction` 内按顺序直接运行：`git checkout newSha` → `pnpm install` → `vendor build` → `pnpm test` → `release.entry.ts` → `pnpm verify`；任一步失败即回滚 `vendor/dsh` HEAD 与受控文件。
  - **【推论】** 由于 `0.2.2 → 0.3.0` 存在上述 P0/P1 破坏性改动，旧代码在 `newSha` 上跑 `pnpm install` / `pnpm test` / `pnpm verify` 必红，**无法直接靠裸跑 `sync-dsh.ts --pin` 一步到位**。届时应沿用 `0.2.2` 升 pin 的分切片模式：在单独集成分支中先切 submodule 同步 `pnpm-workspace.yaml` 与 P0/P1 适配代码并通过全量测试与发布冒烟，再由 `sync-dsh.ts` / 人审证据 JSON（`notes/archived/process/<YYYY-MM-DD>-pin-review-<tag>.json`）收口 `pin.ts`、`AGENTS.md`、`compat-tags.json` 与 `pnpm-lock.yaml`。

---

## 4. 已验证安全（零命中 / 无需改动清单）

以下经外部手册列为 0.3.0 高发破坏点，但在本仓源码、配置与 `0.3.0-rc.2` 包清单中**已核实零受影响或仍保持兼容**，后续实施无需在这几项上浪费排查时间：

| 0.3.0 破坏项 | 本仓核查事实 | 结论 |
|---|---|---|
| `ctx.root` → `ctx[Context.root]` | 全仓源码/测试/门禁零 `ctx.root` 调用 | **安全** |
| `dsh-tool-office` → `dsh-tool-document` | 本仓未导入 `dsh-tool-office` 或 `office_*` 工具；[`cordis.patch.yml`](../../../packages/company-pack/cordis.patch.yml) L109 禁用的是 `@deepseek-ai/dsh-skill-office`，该包在 0.3.0-rc.2 仍存在 | **安全** |
| `dsh-tool-working-directory` 删除 | 本仓未在 preset/patch 中引用该包；[`workspace-fence-rules.ts`](../../../packages/company-pack/src/host/fs/workspace-fence-rules.ts) L33,L37 仅在 `MUTATING_TOOLS` 字符串集合中留作历史防守名（保留无害，亦可随清洗删去） | **安全** |
| Python PTC / 自定义 `bootstrapPath` | 全仓零引用 `ptc-runtime-python`、`bootstrapPath` 或自定义 persistent PTC provider | **安全** |
| `dsh-cua-bundle` / `experimental-cua-macos` | 仅 [`pack-shape.ts`](../../../checks/gates/pack-shape.ts) / [`preset-row-deps.ts`](../../../checks/gates/preset-row-deps.ts) / [`src-layering.ts`](../../../checks/gates/src-layering.ts) 门禁负例使用 `@deepseek-ai/dsh-cua` 字符串，生产包不挂 CUA | **安全** |
| `dsh-forge-*` API 变更 | 本仓零使用 Forge | **安全** |
| `settings.plugins.tab` / `conversation.session.panel.indicator` / `sessionActivities` / `PresentationInjected` | 本仓客户端全量 slot 扫描零使用以上 4 个已删/改名扩展面 | **安全** |
| `contextMenu.button` 禁 `className` | 本仓未向 `contextMenu.button` 传 `className` | **安全** |
| `list_agents` 返回对象而非数组 | 本仓源码未按裸数组解析 `list_agents` 工具输出 | **安全** |
| `dsh-client-hmr` `EVENTS_ENDPOINT` | 本仓无直接消费 `EVENTS_ENDPOINT` 或 `/plugins/events` | **安全** |
| `dsh-browser-use` / `dsh-experimental-browser-use-playwright-mcp` / `dsh-agent-team` | 已核 0.3.0-rc.2 包名与 Exports 仍在 | **安全** |
| `dsh-client-ui-sidebar-documentpreview` / `dsh-client-ui-workspace` / `dsh-client-ui-plan` / `dsh-client-ui-message-feedback` | 已核 0.3.0-rc.2 包名、Client 导出及 `cordis.patch.yml` 引用的 `web-app` 行均存在 | **安全** |

---

## 5. 动手前待用户拍板的 4 个决策

1. **【待拍板 1】目标版本与升级窗口**：
   现在直接对准当前可用候选 **`v0.3.0-rc.2`**（`sync-dsh.ts` 允许 `-rc.<n>` 渠道）推进适配并升 pin，还是等待上游正式 `0.3.0` tag 发布后再动手？（关联事实：已定性的 [`remote-agent-file-collaboration`](../remote-agent-file-collaboration/README.md) 也是挂钩「DSH 0.3.0 正式版落地后重评」。）
2. **【待拍板 2】`tool-fs.applyPatch` 姿态**：
   在 9 个可写 preset 的 `agent.cordis.yml` 里显式写 `config: { applyPatch: false }` 保持 0.2.2 工具集不动，还是顺势放开 `apply_patch`（我方 `compliance-guards` 与 `workspace-fence` 已支持该工具路径拦截，但需刷新 5 组 `snapshots/replay/` 工具 schema）？
3. **【待拍板 3】`web-app` 0.3.0 新增 5 组 UI 行的 V6.5 净化口径**：
   对以下 5 组新内置行逐一裁定「加入 `cordis.patch.yml` `disabled: true` 净化」还是「允许暴露在董事长工作台」：
   - `ui-session-panel`（会话浮动面板，占 `conversation.session.header.utilities` 与 `conversation.chat.aside`）
   - `action-cards` + `creation-recommendations` + `plugin-recommendations`（占 `conversation.chat.turnTail` 与设置页）
   - `deepseek-chat-import`（Settings → General 导入个人聊天记录入口）
   - `device-hub` / `ui-device-info` / `remote-connection`（设置页设备列表与远程连接）
   - `ui-connector-account` / `mcp-account`（Plugins 页与 `shell.overlay` 连接器提示）
4. **【待拍板 4】动态包 `/client` 导入迁移**：
   是否将 `packages/company-pack/src/client/`（75 处）与 `tests/`（3 处）从 `@deepseek-ai/dsh-client-ui-{slots,primitives,dockkit}` 根路径导入统一改为 `<pkg>/client`？（推荐：**改**——消除 Node/Vitest 空入口隐患并完全对齐 0.3.0 规范。）

---

## 6. 拍板后的建议分阶段实施蓝图（供立项参考）

参照本仓 `0.2.2` 升 pin（Slice 1–4）沉淀的经验，建议拆为 5 个可逐层验证的切片（具体执行前再经 Plan / Issue 卡定稿）：

- **Slice 0 · 前置与决策落账**：备份 `runtime/harness-home/`（防存储单向污染）；确认 §5 四项决策；起草人审证据 JSON（覆盖 [`docs/contracts/release.md`](../../../docs/contracts/release.md) 规定的 experimental 行重校、货架过账、合成回放/窗口同步、规则代谢 4 项核查）。
- **Slice 1 · 基座、Workspace 与构建/类型解阻**：暂切 `vendor/dsh` 至目标 tag；同步根 [`pnpm-workspace.yaml`](../../../pnpm-workspace.yaml)；升 Node 门槛、React 19、`engines.dsh`、peers 与 `shipped-shape.ts`；删 `react-dom/test-utils`、更新 [`vitest.config.ts`](../../../vitest.config.ts) 与 `tsconfig.test-*.json`；跑通 `pnpm install` + `pnpm run setup`（`tools/dev/setup.ts` 构建 vendor 与 company-pack）+ `pnpm typecheck`。
- **Slice 2 · Host、Presets 与门禁适配**：迁移 [`host-observability.ts`](../../../packages/company-pack/src/host/logging/host-observability.ts) 至 `@deepseek-ai/dsh-session-store`；更新 [`tool-diet.ts`](../../../packages/company-pack/src/host/delegation/tool-diet.ts) 与 [`no-progress-gate.ts`](../../../packages/company-pack/src/host/delegation/no-progress-gate.ts) 至 `cordis_inspect`；按决策处理 preset `applyPatch`；修 [`company.overlay.yml`](../../../tools/dev/overlays/company.overlay.yml) 与 [`cordis-health.ts`](../../../checks/gates/cordis-health.ts)（`tool-registry-*`）；迁移 9 支 Host 测试与 `workflow-contract.e2e.ts` 并跑通 `tests/host/**`、`tests/session/**`、`tests/presets/**`。
- **Slice 3 · Client UI、净化面与真浏览器几何验证**：修 [`surface-purification.ts`](../../../packages/company-pack/src/client/ux/surface-purification.ts) 至 `settings.general.group.display.item`；清理 [`cordis.patch.yml`](../../../packages/company-pack/cordis.patch.yml) 已删 2 行并按决策追加新增行裁剪；更新 [`dom-anchors.ts`](../../../packages/company-pack/src/client/contract/dom-anchors.ts) 2 个路径；按决策切 `/client` 导入并更新 [`StrategyPanel.tsx`](../../../packages/company-pack/src/client/startup/StrategyPanel.tsx) Ref 类型；跑通全量 `pnpm test` + `client-load.entry.ts` + `ui-scene.entry.ts --isolated --audit-layout --slash-check`。
- **Slice 4 · 回放、发布冒烟与簿记收口**：实跑 `replay.e2e.ts`、`preset.entry.ts`、`release.entry.ts`、`pnpm gen:catalog`、`pnpm verify`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm release --check`；补齐 [`pin.ts`](../../../tools/lib/core/pin.ts)、[`AGENTS.md`](../../../AGENTS.md)、[`compat-tags.json`](../../../tools/lib/core/compat-tags.json) 与相关合同/安装文档及毕业 Note，完成带 `DSH_ALLOW_VENDOR_PIN_BUMP=1` 的最终核验提交。
