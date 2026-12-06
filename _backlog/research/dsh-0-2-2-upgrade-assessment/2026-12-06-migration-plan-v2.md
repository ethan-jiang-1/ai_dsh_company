---
topic: dsh-0-2-2-upgrade-assessment
intent: 基于方式 A 实机切版红灯、live vendor/dsh（0.2.2-rc.5）三路源码深挖与迁移手册逐章核对，定稿 Owner 长远决策（D1–D5）、11 条 web-app 新增行货架过账、ADR 取代清单与 4 切片零盲区实施计划。
---

# 彻底迁移至 DSH `0.2.2-rc.5` 的定稿工程计划（V3 · 动工前全量源码深挖校准版）

> **编制基线**：2026-12-06 · 分支 `feat/dsh-0.2.2-upgrade`（`vendor/dsh` 已干净落位 `0.2.2-rc.5` @ `9c2670d3bc` 并 10/10 构建通过、0 字节改动；本机全局 `dsh` 已是 `0.2.2-rc.5`）。
> **目标**：将 `dsh-company-pack` 彻底、长远正确地迁移至 DSH `0.2.2` 原生架构——不仅消红灯，更借 `0.2.2` 消除 0.2.1 双轨委派撕裂、彻底封堵 `tool-agent-team` 全局层与 `skill-office` 泄漏、修复 `companySessionPulse` 静默失配、退役 479 行过渡补丁，并完成 11 条新出厂行货架过账与 `0.12.0` 发布闭环。

---

## 一、动工前全量源码深挖：挖出的 10 处高危暗坑（已全部吸收进 Slice 1–4）

继 [一轮全景评估](2026-12-06-global-and-vendor-upgrade-assessment.md)、[二轮源码审计](2026-12-06-deep-source-audit-and-decision-matrix.md) 与 [方式 A 实机红灯诊断](2026-12-06-live-red-light-diagnosis.md) 后，针对 `vendor/dsh`（`0.2.2-rc.5`）全量源码、官方 48 篇 `v0.2.2-*` 升级指南与外部迁移手册（`~/deepseek-harness/_misc/plugin-migration-0.2.1-to-0.2.2/`）做了三路并行逐行审计，补齐了以下 **10 处原本会在实施期爆雷或静默退化的暗坑**：

| # | 深挖发现的暗坑 | 实证位置（`vendor/dsh` / 本仓） | 处置与归属 |
|---|---|---|---|
| **1** | **`skill-office` 绕过 `includeDefaultRoots: false` 泄漏 4 条 Python Office 技能**：`skill-office` 注册独立 `dsh-office` 提供方，不受 `skill-filesystem` 隔离限制，会向无 `tool-bash`/无 `tool-office` 的 8 个公司 preset 注入不可用 Python 技能 | `vendor/dsh/packages/skill/skill-office/src/index.ts:111-140`、`vendor/dsh/packages/bundle/web-app/cordis.patch.yml:308-311` | **D5**：`cordis.patch.yml` 显式 `- id: skill-office` / `disabled: true`（Slice 2） |
| **2** | **`surface-purification.ts` 实际坏了 2 条而非 1 条**：除 #4（`session-id`）外，#3（`conversation.session.header.utilities/open-in-app`）也已迁入只增不删的 `ctx.contextMenus`（`MenuRegistry` 无 `priority` 且重名即抛错） | `vendor/dsh/packages/client/ui-open-in-app/src/client/session-open-with.ts:44-50`、`ui-context-menu/src/client/registry.ts:30-34` | **D3 升级**：同时移除 #3、#4 两条空转遮蔽，保留生效的 #1/#2 零 CSS 遮蔽（Slice 3） |
| **3** | **`deliverable-file-references` 是纯 Host `systemPrompt` 插件，非客户端 UI 卡**：此前误判为潜在尾部叠卡；实为 `inject=['systemPrompt']` 注入 `ui:deliverable-file-references` | `vendor/dsh/packages/deliverables/deliverable-file-references/src/index.ts:6-30` | **D5**：保留启用，Slice 4 重录 5 组 replay 时复核文案不与 CEO `present final.md` 冲突 |
| **4** | **`companySessionPulse` 存在严重静默 Bug（`activeDelegations` 永不归零）**：`0.2.2` `tool-subagent` 回执改为 `started subagent <name>`（名称，非 UUID），而 `subagent-settled` 仍传 `senderSessionId`（UUID）且把失败原因字段写进 `source.stopReason`（非 `source.outcome`） | `vendor/dsh/packages/subagent/tool-subagent/src/index.ts:266-270`、`vendor/dsh/packages/subagent/subagent/src/continuation-messages.ts:36-38`、`packages/company-pack/src/lib/presence/session-events.ts:130-139`（及 L200–208） | **Slice 2 必修**：利用先于 `tool/result` 落盘的 `subagent/catalog` v3 建 `name → childId` 映射；兼容 `source.stopReason` 与 `'external'` 模式 |
| **5** | **同根会话二次动议触发 `DUPLICATE_AGENT_NAME` 硬抛错**：`SiblingNameReservations` 读持久 `subagentCatalog`，CEO 首轮传 `name: 'vp-eng'` 后该名在整场根会话永久占用，二轮再传同名直接抛错 | `vendor/dsh/packages/subagent/subagent/src/names.ts:78-101`、`vendor/dsh/packages/subagent/subagent/src/manager.ts:532-534` | **D1 细化**：Skill 明确“同动议续聊用 `send_message({ agent })`；同会话新动议用 `<role>-<short-slug>`（如 `vp-eng-q3`）或先 `list_agents()`” |
| **6** | **`tool-agent-team` 全局层向 `worker-researcher`/`quality-loop-*` 泄漏 4 个任务板工具**：`tool-agent-team` 挂全局层且 `isEnabled(agent)` 查 `rootOf(agent)`，CEO 下任意 support 后代都会看到 `team_task_*` | `vendor/dsh/packages/bundle/base/cordis.patch.yml:366-372`、`vendor/dsh/packages/team/tool-agent-team/src/index.ts:102-234`、`vendor/dsh/packages/core/tools/src/index.ts:199-218` | **D2 深化**：利用 `0.2.2` 全局层红利，对 support preset 用 `ctx.tools.restrict({ deny: ['team_task_*'] })` 硬隐藏 + 保留缩窄版 `team-seat-guard.ts` 纵深兜底；`delegation-contracts.ts` 改动态 `text: ({ agent, scope, toolSet }) => ...` 防 `agent/created` 顺序竞态 |
| **7** | **Slice 1 编译断口与门禁联动**：① `TeamViewLike.members` 为必填导致 6 处 `useCompanyData` 报 `TS2345`；② 升 `engines.node >=24.9.0` 须同 diff 跑 `pnpm gen:catalog -- --write` 否则 `script-index` 红；③ `standard.patch.yml` 用 `modelSelection: true`（不加 `modelDiscovery` 免增模型商店噪声） | `packages/company-pack/src/lib/presence/presence.ts:91-98`、`checks/gates/script-index.mjs:59-67`、`vendor/dsh/packages/bundle/web-app/presets/standard.patch.yml:95-110` | **Slice 1 吸收**：`TeamViewLike.members?:` 可选化 + 补跑 `pnpm gen:catalog -- --write` + `setup.mjs` 委托官方 `pnpm run typecheck` / `build:artifacts` |
| **8** | **`motion-trajectory-oracle.mjs` 的 `two-artifact-shortcut` 判官会误杀所有合法 `0.2.2` 动议**：旧规则在无 `spawn_teammate` 时直接判 `vp_*` 违规 | `tools/lib/session/motion-trajectory-oracle.mjs:485-506` | **前移至 Slice 2**：随 D1 合流同切片更新判官与单测，不等 Slice 4 |
| **9** | **`delegation-control.ts` 退役牵连面与 `CONTENT_REFUSED` 核验**：`tests/contract/session-persistence-terminal.spec.ts:22` 导入 `readChildTurnState`；`static-audit-baselines.json` / `coverage-baseline.json` 有登记；`0.2.2-rc.3` 流式拒答改 `CONTENT_REFUSED` | `tests/contract/session-persistence-terminal.spec.ts:22`、`checks/lib/static-audit-baselines.json`、`vendor/dsh/docs/upgrade-guide/v0.2.2-rc.3/deepseek-refusal-code/` | **Slice 2 吸收**：清理全部引用与基线，保留持久化契约直测，并验证 `CONTENT_REFUSED` 归非重试 `refusal` |
| **10** | **Slice 4 漏列 4 处 `engines.dsh` / `pin-currency` 文件与 62 条 `peerDependencies`**：真正硬编码 `>=0.2.1-rc.2 <0.2.2` 的是 `tools/lib/release/install-manual.mjs`（L30/L55，非 `export-dist.mjs`），另漏 `packages/company-pack/README.md`（L8/L42/L43）、`tests/repo/pack/pack-engines.spec.ts:18`、`tests/checks/gates-negative.test.mjs:554` 及 `tools/lib/release/shipped-shape.mjs:486` | `tools/lib/release/install-manual.mjs`、`packages/company-pack/README.md`、`checks/gates/dist-manual.mjs:67`、`checks/gates/pin-currency.mjs` | **Slice 4 补全**：全部纳入变更清单，62 条 `peerDependencies` 同步对齐 `^0.2.2-rc.5` |

> 同步验证为**无破坏（已核实）**：`sidebar.workspaces.session.menu.item`（`SessionRowHqMenuItem`）与 `sidebar.right.tab.menu.item`（`tab-actions`）仍被上游 `SessionMenu.tsx` / `TabMenuContent.tsx` 正式支持；`preset-picker` 3 个 Slot、Hero 品牌 CSS、50/50 外部 CSS 变量、`ui-chat` / `locale` 配置、`browser-use-playwright-mcp`、`debug.overlay.yml`、`window.mjs` 启动横幅、`setup.mjs --check` 4 条产物路径、`replay-logic.mjs` 跨机正则均 100% 存活；`session.follow` 默认不再激活冷 Agent 利好只读面板。

---

## 二、Owner 最终架构裁决（D1–D5 · 长远正确口径，全部定案）

经用户授权由仓库 Owner 按“长远正确、不短视”原则一锤定音，Slice 2 与 Slice 3 不再停留在 `等人拍板`：

| ID | 决策项 | 最终定案 | 长期收益与护栏 |
|---|---|---|---|
| **D1** | CEO/VP 委派脊柱与 `delegation-control.ts` 退役 | **彻底合流**：CEO 补挂 `@deepseek-ai/dsh-tool-subagent-control`（显式 `interrupt: true`），5 职能 VP 显式 `interrupt: false`（对齐 `standard`）；统一走 5 个命名 VP 工具 + 共享 `team_task_*` + `tool-subagent-control`；Skill 明文落地 `DUPLICATE_AGENT_NAME` 防护与任务变更后显式 `send_message({ agent })`；`compliance-guards.ts` 把 `org.md` 编制守卫迁到 5 个命名 VP 工具 + VP-Eng `subagent`/`subagent_fork` `name`；整体退役 479 行 `delegation-control.ts` 并取代其 3 篇旧 Note | 消灭 0.2.1“迷你 CEO”身份撕裂与 479 行过渡债，且不损失编制/防代写守卫与持久化终态观测 |
| **D2** | Team 模式精准开启、Support 隔离与 `ui-agent-team` | **三层协同**：`agent-team` 保持 `defaultEnabled: false`；Host 在 `agent/created` 仅对 `source === 'startup' && origin !== 'subagent' && isRoleId(preset)` 且投影 `enabled === undefined` 调 `setEnabled(agent, true, signal)`；对 support preset 用 `ctx.tools.restrict({ deny: ['team_task_*'] })` 硬隐藏 + 缩窄版 `team-seat-guard.ts` 兜底；`cordis.patch.yml` 声明禁用 `ui-agent-team`（零下游 `inject`） | 6 高管开箱即享持久团队任务板；`worker*`/`quality-loop-*`/`standard` 零污染、零 token 浪费；董事长界面零技术开关噪声 |
| **D3** | `surface-purification.ts` 失效遮蔽处置 | **守住零 CSS 净化铁律**：删除已迁入 `ctx.contextMenus` 的 #3（`open-in-app`）与 #4（`session-id`）两条空转遮蔽，保留仍生效的 #1（`open-document`）与 #2（`developer-tools`）；保留 `ui-open-in-app`（保文档预览本机打开） | 零脆弱 CSS 补丁、零空转死代码，紧跟 `ui-context-menu` 原生方向 |
| **D4** | `fs-observation-policy` 与 `apply_patch` | **显式重开 `fs-observation-policy`（`disabled: false`），不挂 `apply_patch`**（6 角色 `tool-fs` 保持默认 `applyPatch: false`） | 守护无 Shell/无 Git 的 6 高管共享公司盘免受并发盲覆写，同时避免无谓工具膨胀 |
| **D5** | `skill-office` 与 `deliverable-file-references` | **声明禁用 `skill-office`（`- id: skill-office` / `disabled: true`），保留 `office-kit` 与 `deliverable-file-references`** | 堵住 4 条不可用 Python Office 技能对 8 个公司 preset 的全局污染；保留文档预览能力与纯 Host Markdown 引用提示 |

---

## 三、`0.2.2 web-app` 11 条新增出厂行货架最终过账

| # | 行 ID | 包名 | 实核性质 | 最终处置 | 落位切片 |
|---|---|---|---|---|---|
| 1 | `ui-context-menu` | `@deepseek-ai/dsh-client-ui-context-menu` | 右键与 `...` 共享菜单服务（硬依赖） | **保留（必开）** | Slice 1 / 3 |
| 2 | `ui-file-actions` | `@deepseek-ai/dsh-client-ui-file-actions` | Web 下载 / Desktop 另存为 | **保留（开启）** | Slice 3 |
| 3 | `ui-file-drag` | `@deepseek-ai/dsh-client-ui-file-drag` | 拖拽上传文件/图片 | **保留（开启）** | Slice 3 |
| 4 | `message-quotes` | `@deepseek-ai/dsh-message-quotes` | 消息引用回复（利好董事长批注） | **保留（开启）** | Slice 3 |
| 5 | `deliverable-file-references` | `@deepseek-ai/dsh-deliverable-file-references` | **纯 Host `systemPrompt` 插件**（无客户端槽位，无叠卡风险） | **保留（开启，D5）**；Slice 4 replay 复核 | Slice 4 |
| 6 | `office-kit` | `@deepseek-ai/dsh-office-kit` | 取代已删除 `office-to-pdf`（缺 LibreOffice 优雅降级） | **保留（开启）** | Slice 3 |
| 7 | `skill-office` | `@deepseek-ai/dsh-skill-office` | 独立 `dsh-office` 提供方，绕过 `includeDefaultRoots: false` 泄漏 4 条 Python 技能 | **显式禁用（D5）**：`- id: skill-office` / `disabled: true` | Slice 2 |
| 8 | `workspace-dependencies` | `@deepseek-ai/dsh-tool-workspace-dependencies` | Desktop Python 运行时工具（自带 Web 禁用表达式） | **保持上游条件禁用** | Slice 3 |
| 9 | `mcp-manager` | `@deepseek-ai/dsh-mcp-manager` | MCP 宿主管理器（支撑 playwright-mcp，无前端噪声） | **保留（开启）** | Slice 3 |
| 10 | `ui-account-notifications` | `@deepseek-ai/dsh-client-ui-account-notifications` | DeepSeek 账号余额/通知弹窗 | **保留（开启）** | Slice 3 |
| 11 | `ui-agent-team` | `@deepseek-ai/dsh-client-ui-agent-team` | 输入区模型菜单「启用智能体团队」开关 + 禁用弹窗 + `TeamBoard`（零下游 `inject`） | **显式禁用（D2）**：`- id: ui-agent-team` / `disabled: true` | Slice 3 |

---

## 四、4 切片垂直迁移路线与显性 Issue 映射（全部 `待落地` 就绪）

4 张 Issue 均已对照上述 10 项深挖发现与 D1–D5 终审校准，全部在 `feat/dsh-0.2.2-upgrade` 分支顺次落地、逐片 P5 独立盲审归档：

| 切片 | Issue 卡 | 状态 | 承接决策 | 核心交付物（终审校准版） | 硬验收地板 |
|---|---|---|---|---|---|
| **Slice 1** | [2026-12-06-dsh-022-slice1-toolchain-build-and-green-baseline.md](../../_archive/settled_issues/2026-12-06-dsh-022-slice1-toolchain-build-and-green-baseline.md) | `已结` | 纯底座对齐 | `setup.mjs` 委托 `vendor/dsh` 官方 `typecheck`/`build:artifacts`、`vitest.config.ts` `react-dom` alias、`zod ^4.6.6`、`engines.node >=24.9.0` + CI Node 24 + `pnpm gen:catalog -- --write`、`cordis.patch.yml` & `company.overlay.yml` 去碰撞与旧键、5 职能 preset 删 `/list-agents` 改 `modelSelection: true`、`TeamViewLike.members?:` 可选化 + 2 处 `src/client` 导入、`subagent-retry.ts` 铺平 + 2 处投影异步化、7 类测试底座清零 | `pnpm typecheck` 5 路 0 错 + `pnpm test` 330/330 全绿 + `pnpm verify` 71/72（仅 `vendor-pin`） |
| **Slice 2** | [2026-12-06-dsh-022-slice2-delegation-unification-and-host-semantics.md](../../_archive/settled_issues/2026-12-06-dsh-022-slice2-delegation-unification-and-host-semantics.md) | `已结` | **D1 · D2-Host · D4 · D5** | CEO 挂 `tool-subagent-control`（`interrupt: true`）+ 5 VP 显式 `interrupt: false`；Host 仅对 6 高管精准 `setEnabled(agent, true)` + support preset `tools.restrict(deny team_task_*)` + 缩窄 `team-seat-guard.ts`；`cordis.patch.yml` 禁 `skill-office`、开 `fs-observation-policy`；修 `company-session-pulse.ts`（`name→childId`、`source.stopReason`、`'external'`）；`delegation-contracts.ts` 改动态回调 + 退 `team-spawn`；`compliance-guards.ts` 编制守卫迁命名 VP 工具；退役 `delegation-control.ts` 及全部引用/基线/3 篇旧 Note；重写团队 Skill（`DUPLICATE_AGENT_NAME` + `send_message`）与 `tool-schedule`；更新 `motion-trajectory-oracle.mjs` `two-artifact-shortcut`；核验 `CONTENT_REFUSED` | `pnpm test` + `preset.entry` + `delegation.entry` + `pnpm verify` 71/72 + P5 盲审 |
| **Slice 3** | [2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui-shelf.md](../../_archive/settled_issues/2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui-shelf.md) | `已结` | **D2-UI · D3** | Client 数据面（`use-company-data`/`presence`/`board`/`delegation-tree`/`live-matter-desk`/`cultivation-context-data`/`contextual-actions`）从已删 `agentTeam.members` 迁至 `subagentCatalog` v3 + 子会话 `agentPreset`（保旧日志降级，`tsdown` 严守 type-only）；`TeamToolCard` / `company-turn-tail` / `ui-scene.entry` 适配 `args.agent`；`cordis.patch.yml` 禁 `ui-agent-team`；`surface-purification.ts` 清 #3/#4 死遮蔽保 #1/#2；真 Chromium 核对双语双主题、Header More 菜单、`SessionRowHqMenuItem`/`tab-actions` 与 `window-drag-regions` | Client 全量 spec + `client-load.entry` + `ui-scene.entry`（双语双主题）+ P5 盲审 |
| **Slice 4** | [2026-12-06-dsh-022-slice4-replay-pin-review-and-release-cutover.md](../../issues/2026-12-06-dsh-022-slice4-replay-pin-review-and-release-cutover.md) | `待落地`（依赖 S1–S3） | 发版人审 | `sdk-eval-*`/`session-diagnose`/`tool-usage-audit`/`replay.e2e`/`replay-logic` 迁新语义；重录审核 5 组 `snapshots/replay/`；4 项人审 JSON + 四处簿记 + 全量 10 处 `engines.dsh`（含 `tools/lib/release/install-manual.mjs`、`packages/company-pack/README.md`、`pack-engines.spec.ts`、`gates-negative.test.mjs`）+ 62 条 `peerDependencies`（`^0.2.2-rc.5`）+ `pnpm gen:catalog -- --write` + `run-ops.md` 网关搜索说明 + `0.12.0` 发布冒烟 + 真全局 `0.2.2-rc.5` `channel-matrix --channel all` + 观察窗真模型 1 场 CEO 组队 → `DSH_ALLOW_VENDOR_PIN_BUMP=1` 原子合流 `master` | 72/72 `pnpm verify` + `release:verify` + `channel-matrix` + 观察窗人工验收 + P5 盲审 |
