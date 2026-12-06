---
status: 已结
opened: 2026-12-06
---

# 推敲：零改 `vendor/dsh/` 通过 `ui-slots priority: -1` 遮蔽实现公司精选角色选择器

> 立卡：2026-12-06 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（`c47a5c28-9e51-48c9-8ef7-7d2dc0a033aa` 独立只读盲审 APPROVE，0 blocker）
>
> **结论/去向**：note — [精选角色选择器 Note](../../../notes/implemented/feature/2026-12-06-curated-role-preset-picker.md)

**问题与期望结果：** 新会话起手处官方 `ui-agent-preset` 把 6 位公司高管 + 4 个出厂编码模式 + 5 个内部 Worker/质量环共 15 项混排平铺，对普通业务使用者造成严重认知过载；且上游 `vendor/dsh/` 绝对不允许修改。期望在**零改 `vendor/dsh/`**、**不破坏 Host `agent-preset-registry` 与子代理委派**的前提下，利用 DSH `ui-slots` 原生 `priority: -1` 遮蔽机制，在原位置（`conversation.hero.agentPreset`、`conversation.session.header.actions` `id: 'agent-preset'`，及按需 `settings.section` `id: 'agent-presets'`）落成数据驱动、可跨仓复用的公司精选角色选择器，只呈现面向用户的核心高管角色。

**当前情况：** 已完成 `vendor/dsh/`（`dsh-v0.2.1-rc.5`）源码实证与架构定性，完整调研见 [preset-surface-and-visibility](../research/preset-surface-and-visibility/README.md) 与 [技术分析正文](../research/preset-surface-and-visibility/2026-12-06-dsh-native-preset-surface-architecture.md)。

**未决问题（待用户拍板两项口径）：**
1. **下拉菜单候选项**：默认推荐仅展示 6 位公司高管（`CEO → VP-Eng → CMO → VP-Sales → COO → CFO`）；是否需要在底部分割线后保留一条「标准助手（`standard`）」退路？
2. **设置页「Agent 预设」处理**：默认推荐纯 `priority: -1` 原位替换为极简「默认对话角色」设置（不改 `cordis.patch.yml`、不 disable 原插件、跨仓即插即用）；还是在 `cordis.patch.yml` 加 `ui-agent-preset: disabled: true` 把该设置页签彻底移除？

**下一步：** 等用户确认上述两项口径并下达实施授权；获批后按 `## 验收标准` 以垂直切片落地代码、单测、真浏览器验证与独立盲审，随 Note 归档本卡。

---

## 范围与排除项

- **纳入范围**：
  - `packages/company-pack/src/client/` 下新增 `preset-picker/`（独立可复用薄选择器模块：配置类型 `CuratedPresetPickerConfig`、`stage→apply` 状态机、Hero 选择芯片、顶栏只读标签、极简设置页组件）；
  - `packages/company-pack/src/client/index.ts` 槽位接线、`packages/company-pack/src/client/locales.ts` 中英双语对称文案、`packages/company-pack/src/client/ui/styles.ts` 令牌合规样式；
  - 客户端单测（`SlotTestRuntime` + whole-client 装配 + HMR 卸载还原）与 `cdp-probe` / `ui-scene` 真页面验证；
  - 同步更新 `docs/contracts/client-ui.md`、`packages/company-pack/src/README.md` 与实施 Note。
- **明确排除项**：
  - **严禁改动 `vendor/dsh/` 任何字节**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
  - 不动 Host `agent-preset-registry` 与全部 11 个公司/支撑 preset 声明；不改 `tool-subagent` 委派链；
  - 不写 CSS `display: none` 隐藏原生选择器或 DOM Hack；不改 `tools/dev/window.mjs`（后台保活另见 `BUG-575`）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同：[client-ui.md](../../../docs/contracts/client-ui.md)、[presets.md](../../../docs/contracts/presets.md)；
  - `pnpm notes:for packages/company-pack/src/client/index.ts`：已核对 `2026-11-28-flagship-ux-ui-dsh-showcase.md`、`2026-11-26-dsh-native-ux-upgrade.md`、`2026-12-03-hero-headline-brand-customization.md`、`2026-11-23-client-static-guards-and-contract-sweep.md`、`2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md`；
  - `notes/rejected/` 全目录（5 篇）：无冲突禁区；
  - 调研依据：[preset-surface-and-visibility](../research/preset-surface-and-visibility/README.md)。

---

## 方案与取舍

- **采用 `ui-slots priority: -1` 遮蔽（C1）**：框架 `SlotRenderer` 按最低优先级独占渲染（原生 `ui-agent-preset` 注册在 `priority: 0`），因此 `priority: -1` 会让原生 `AgentPresetSeat` 根本不挂载、零 DOM、零冗余请求，且卸载后无缝回落原插件；优于 CSS `display: none`（原组件仍挂载且占住 `single` 槽位）和直接删除出厂/内部 preset（会破坏 `tool-subagent` 与回落路径）。
- **必须守住的 6 条原生交互不变量**（源自 `seat-store.ts`）：① 两段式 `stage → apply`；② 仅 `blank` 会话可切换，已开聊只读锁定；③ `loadGeneration` + `busy`/`pendingSelection` 防并发乱序；④ 过滤 `broken !== undefined`；⑤ `select` 拒绝时用官方 `Toast` 锚定 `[data-composer-card]` 提示并回滚；⑥ 无全局单例，全走 `ctx.effect` 清理（HMR 两半安全）。
- **配置策略**：Allowlist-first（fail-closed）避免后续新增内部 worker preset 泄漏进菜单；当既有/历史会话处于白名单外（如 `standard` 或 `worker`）时，仍按 Host 完整名册正常显示其只读名称。

---

## 事实与读者

- **事实（新增/修改）**：面向终端用户的角色选择白名单配置（`CuratedPresetPickerConfig`）与 `priority: -1` 槽位接管（Hero 芯片、顶栏只读标签、设置默认角色行）。
- **唯一入口**：`packages/company-pack/src/client/` 下 `preset-picker/` + `packages/company-pack/src/client/index.ts`。
- **读载体 / 写载体**：只读消费 `ctx.remote.agentPresets.list()`、`sessions.list` 的 `projectionValues.agentPreset`；写操作 100% 复用 DSH 原生 `ctx.remote.agentPresets.select(sessionId, id)` 与 `ctx.remote.settings.update('agent-preset-registry', { selectedDefault })`，零新增持久文件或自定义 RPC。
- **环境坏法**：生命周期（HMR/卸载 `dispose()` 后自动撤回 `priority: -1` 槽位，无缝恢复 DSH 原生 `ui-agent-preset`）；内容/来源（当前会话处于白名单外如 `standard`/`worker` 时按完整名册正常显示名称，不白屏不报错）；损坏 preset（`broken !== undefined` 不进候选列表）。

---

## 抽象度

- 换公司要改吗？→ 不会（6 角色由 `ROLE_IDS`/`ROLE_COPY` 单源驱动，公司名/业务与角色选择器正交）。
- 换产品类型要改吗？→ 不会（角色选择面独立于产品类型）。
- 换做法要改吗？→ 不会（工作方法住 `content/` 与技能层）。
- 只有机制本身变才改吗？→ 是（组件纯消费 `CuratedPresetPickerConfig` 配置对象，与具体公司角色零硬编码耦合）。
- 第二消费者：同一设计目标明确服务其他多角色 DSH 插件仓（见 [research](../research/preset-surface-and-visibility/README.md) §4.4；本仓先作为 `packages/company-pack/src/client/` 下独立子模块 `preset-picker/` 验收，跨仓复用时可直接抽包零改业务逻辑）。
- 搬家成本：低（`packages/company-pack/src/client/` 下独立子目录 `preset-picker/` + 纯数据配置接口，零跨模块反向依赖）。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `git diff --name-only vendor/dsh && git -C vendor/dsh status --porcelain` | 均为空，`vendor/dsh/` 零字节改动 | 任一输出非空或 `vendor-clean` 门禁红 |
| `pnpm test tests/client/preset-picker tests/client/company-client-composition.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/ui/client-css.spec.ts` | ① `priority: -1` 遮蔽原生 `AgentPresetSeat` 后原组件不挂载、下拉仅列白名单 6 高管（不含 `worker*`/`quality-loop*`/`ptc`/`minimal`/`cordis`）；② 覆盖 6 条交互不变量（冷启未建会话 `stage→apply`、空白会话 `select`、已开聊锁定只读、并发防乱序、`broken` 过滤、拒绝 `Toast` 回滚、白名单外会话只读显示）；③ `zh`/`en` 双语对称且 `en` 零 CJK；④ `dispose()` 后槽位清零且原生 `priority: 0` 邻居仍在；⑤ CSS 守卫无裸 hex / `<select>` / 越界 `z-index` | 任一状态机分支、白名单隔离、双语或 HMR 两半断言失败 |
| `node tools/dev/build-client.mjs && pnpm typecheck && pnpm lint && pnpm dup` | 客户端构建、全量 tsconfig、oxlint、static-audit（R1–R5 零新增豁免）、jscpd 全部 exit 0 | 构建/类型/静态审计报错 |
| `source tools/dev/env.sh && pnpm verify && pnpm test` | 72/72 结构门禁全绿、全量 keyless 测试全绿 | 任一门禁或既有单测回归 |
| `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs && node checks/lanes/client-load.entry.mjs` | Host `roster 11/11` 零 broken（内部 support preset 与 `standard` 全健在），浏览器端 client 加载零失败 | preset 丢失或 client 加载报红 |
| `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check && node checks/lanes/ui-scene.entry.mjs --isolated --lang en` | 真 Chromium 双主题多视口（1440/1024/390）下新选择器可见、下拉仅现精选高管、切换生效、零 console error、WCAG AA 达标、`en` 零中文残留 | 原 15 项菜单仍出现、切换失败、对比度/几何不达标或 console 报错 |

---

## 关闭条件

- 上述 `## 验收标准` 全部实跑通过、无历史上下文只读独立子代理盲审 0 blocker、`docs/contracts/client-ui.md` 与 `packages/company-pack/src/README.md` 同 diff 更新、决策 Note 落盘并挂链后，补齐 `## 落地证据` 并 `git mv` 归档至 `_backlog/_archive/settled_issues/`（若无其他活消费者，同步归档 `_backlog/research/preset-surface-and-visibility/`）。

## 落地证据

- **已按用户授权（「按默认开工」：6 高管白名单、无 `standard` 退路、不 disable 上游 `ui-agent-preset`）落地实现**：
  - [`packages/company-pack/src/client/preset-picker/`](../../../packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts)（`types.ts`、`picker-store.ts`、`CuratedPresetSeat.tsx`、`CuratedPresetHeaderLabel.tsx`、`CuratedPresetSettingsSection.tsx`、`register-curated-preset-picker.ts`），以及 [`packages/company-pack/src/client/index.ts`](../../../packages/company-pack/src/client/index.ts)、[`locales.ts`](../../../packages/company-pack/src/client/locales.ts)、[`ui/styles.ts`](../../../packages/company-pack/src/client/ui/styles.ts)、[`wiring/company-slot-register.ts`](../../../packages/company-pack/src/client/wiring/company-slot-register.ts)。
  - **实施期源码实证修正**：因 `dsh-v0.2.1-rc.5` [`ui-settings-general/src/client/index.ts`](../../../vendor/dsh/packages/client/ui-settings-general/src/client/index.ts#L149) 读原始 `ctx.slots.entries('settings.section')`，`COMPANY_PRESET_PICKER_CONFIG` 默认置 `settingsMode: 'keep-upstream'` 避免与启用态 `ui-agent-preset` 产生导航重复键，同时保留并测通 `settingsMode: 'shadow-default-only'`（`CuratedPresetSettingsSection`）供禁用上游包的消费仓按需启用。
  - **测试与验证资产**：[`tests/client/preset-picker/curated-preset-picker.spec.ts`](../../../tests/client/preset-picker/curated-preset-picker.spec.ts)、[`tests/client/company-client-composition.spec.ts`](../../../tests/client/company-client-composition.spec.ts)、[`tests/client/company-client-lifecycle-and-surface.spec.ts`](../../../tests/client/company-client-lifecycle-and-surface.spec.ts)、[`tests/client/ui/client-css.spec.ts`](../../../tests/client/ui/client-css.spec.ts)、[`probes/browser-visual/cdp-probe.mjs`](../../../probes/browser-visual/cdp-probe.mjs)。
  - **活文档与 Note**：[`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)、[`packages/company-pack/src/README.md`](../../../packages/company-pack/src/README.md)、[`notes/implemented/feature/2026-12-06-curated-role-preset-picker.md`](../../../notes/implemented/feature/2026-12-06-curated-role-preset-picker.md)。
- **实跑命令与结果**：
  - `git diff --name-only vendor/dsh && git -C vendor/dsh status --porcelain` → 均为空（`vendor/dsh/` 零改动）
  - `node tools/dev/build-client.mjs && pnpm typecheck && pnpm lint && pnpm dup` → exit 0（0 errors / 0 warnings / 0 violations / 0 clones）
  - `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs && node checks/lanes/client-load.entry.mjs` → `preset-smoke: ALL PASS`、`client-load-smoke: ALL PASS`
  - `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check && node checks/lanes/ui-scene.entry.mjs --isolated --lang en` → 真 Chromium 实测 `curated-preset-picker`（`seatPresent=true`、`inViewport=true`、`menuCount=6`、`leaked=[]`、`afterCloseMenuCount=0`）、双主题 WCAG AA 与英文零中文残留全绿
  - `pnpm verify && pnpm notes:audit --strict && pnpm test` → 全绿
  - 独立只读盲审（`c47a5c28-9e51-48c9-8ef7-7d2dc0a033aa`）：`VERDICT: APPROVE`（0 blocker）
