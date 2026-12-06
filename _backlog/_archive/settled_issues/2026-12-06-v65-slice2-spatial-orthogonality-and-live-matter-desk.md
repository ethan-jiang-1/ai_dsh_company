---
status: 已结
opened: 2026-12-06
settled: 2026-12-06
---

# 推敲：V6.5 Slice 2 — 空间正交重构、互斥 32px 会审丝带、一页式本案现场与原生右栏推门

> 立卡：2026-12-06 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent (独立只读盲审两轮：`cd1c21cf` 抓修 5 Blocker + 7 项打磨；`2e06e62a` Round-2 APPROVE 0 Blocker)
>
> **结论/去向**：note — [2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk.md](../../../notes/implemented/feature/2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk.md)

**问题与期望结果：** 在多高管并行推进（2–8 分钟）的真实场景中，现行界面存在三处体验断层：① 右栏 `OpsHubTab` 仍将信息拆为 `在场 · 待办 · 看板 · 依赖` 4 个横滚工程子页签，老板需要来回拼图才能看懂「谁干完了、谁卡住了、已经产出了什么草稿」；② 右栏空白态回归冰冷指南针或让 `工作区文件` 把 `.dsh-company/` 内部 JSON 怼在首屏；③ 对话流里的委派大卡片与右栏状态容易产生同屏信息复读，且打开高管子会话时缺少对 `continuable`（可直聊续话）与 `one-shot`（只读现场）的诚实区分。期望在**零改 `vendor/dsh/`** 与**严格遵守空间正交与零复读公理**的前提下，升级 `companySessionPulse` 投影至 v5，落地互斥 32px 会审丝带、一页式右栏「本案现场 / 今日案头」、边跑边读已交稿与原生右栏 DockKit `subagentchat` 推门。

**当前情况：** 已按全部验收标准落地并完成两轮 Policy §P5 独立只读盲审（Round-2 `2e06e62a` APPROVE 0 Blocker），`vendor/dsh/` 零字节改动；前置研究 [chairman-native-company-ux](../../research/chairman-native-company-ux/README.md)（[V6.5 架构研究](../../research/chairman-native-company-ux/2026-12-06-v65-chairman-native-company-ux-architecture.md) · [7 场景交互原型](../../research/chairman-native-company-ux/prototype-chairman-ui.html)）。

**未决问题：** 无。

**下一步：** 本卡已结归档；继续推进 V6.5 Slice 3 与 Slice 4。

---

## 范围与排除项

### 纳入本卡（Slice 2 · 空间正交与活态本案现场）

1. **Host 只读投影 `companySessionPulse` 升级至 `stateVersion: 5`（[`packages/company-pack/src/host/delegation/company-session-pulse.ts`](../../../packages/company-pack/src/host/delegation/company-session-pulse.ts)）**：
   - 严格只消费 `vendor/dsh` `KNOWN_SESSION_EVENT_TYPES` 中的真实事件（零影子事件名），在 wire `CompanySessionPulseView` 中新增精简只读结构：活跃/参与高管席位摘要 `seats[]`（角色 id、短态、子会话 id、`mode: 'continuable' | 'one-shot' | 'unknown'`）与协同起始锚点，供前端计算已用时长与高管实时态，零自造轮询。
2. **中栏叙事时间轴收敛（[`DelegationCard.tsx`](../../../packages/company-pack/src/client/ui/DelegationCard.tsx) · [`TeamToolCard.tsx`](../../../packages/company-pack/src/client/ui/TeamToolCard.tsx)）**：
   - 委派事件在默认收起态收敛为 **1 行克制事件胶囊**（12px 角色徽标 + 一句话任务标题 + 状态标签 + 耗时 + 「查看现场 ↗」），点击仍可展开完整 brief 与产出；消除中栏出现重型仪表盘并与右栏复读。
3. **底部 `conversation.input.dock` 互斥 32px 会审丝带（[`register-s1-ux.ts`](../../../packages/company-pack/src/client/ux/register-s1-ux.ts)）**：
   - 普通轻聊态 100% 返回 `null`；
   - 仅当会话处于多高管协同推进态 **且右栏未展开** 时，在 `conversation.input.dock` 呈现 1 条 **32px 素净单行丝带**（推进计数 + 已用时长 `tabular-nums` + 唯一预警提示 + 「展开本案现场 →」）；一旦右栏展开，丝带自动静音退让（杜绝同屏重复列出高管名）。
4. **右栏空态「今日案头」与协同态一页式「本案现场」**：
   - 升级 [`company-guide.tsx`](../../../packages/company-pack/src/client/ux/company-guide.tsx) 并经官方 `sidebar.right.tab.guide` chain 槽接管右栏空态：呈现当前待拍板快捷入口、近期已交付终稿、Day 0 底牌软提示（当 `company.md` `sample: true`）与底部低调次级链「浏览工作区原始文件」（替代冰冷指南针与把 `.dsh-company/` 内部文件怼在首屏）；
   - 重构 [`company-hub-tabs.tsx`](../../../packages/company-pack/src/client/tabs/company-hub-tabs.tsx) 中的 `OpsHubTab`：取消 4 格横滚 `SegmentedControl`（`在场/待办/看板/依赖`），收敛为**单一纵轴「本案现场」**——① 顶部当前关键状态与唯一卡点；② 参与高管实时席位列表（点任一高管调用既有 [`openSubagentAside`](../../../packages/company-pack/src/client/ux/company-triggers-shortcuts.ts) 在右栏打开原生 DockKit `dsh-resource://subagentchat/...` 页签）；③ **边跑边读**区块（展示本案已落盘的过程草稿供抢先预览）；④ 底部默认折叠 `<details>`「任务拆解与依赖详情」（按需展开既有 `BoardPanel`/`DagPanel`）。
5. **原生 `subagentchat` 推门诚实区分可续话与只读**：
   - 在高管席位入口与提示文案中按真实 `mode` 明确标明：`continuable`（团队成员/可续驶子代理 → 「推门直聊」）、`one-shot`（一次性命名委托 → 「查看只读现场」，并同步提供快捷操作将 `@<role> ` 转回主会话由 CEO 统一调度）。
6. **DSH 原生克制视觉对齐（[`styles.ts`](../../../packages/company-pack/src/client/ui/styles.ts) · [`locales.ts`](../../../packages/company-pack/src/client/locales.ts)）**：
   - 所有新增/改写样式 100% 使用 `--dsw-*` 平台令牌、统一 `0.5px` 边框、字重 `<= 500`、关键数字 `tabular-nums`、零 Emoji、中英双语对称。

### 明确排除项

- **严禁改动 `vendor/dsh/` 任何字节**；
- **严禁自建悬浮假抽屉遮盖中栏聊天区**（推门 100% 走原生 `sidebarRight.openResource('dsh-resource://subagentchat/...')`）；
- 本卡不改造双闸决策桌、`MotionDossierTab` 阅卷台与 HQ 总部（分属 Slice 3 与 Slice 4）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同：[client-ui.md](../../../docs/contracts/client-ui.md)、[delegation.md](../../../docs/contracts/delegation.md)；
  - `pnpm notes:for packages/company-pack/src/host/delegation/company-session-pulse.ts` 与 `company-hq.tsx`：已核对 [`2026-12-04-manager-friendly-session-ux.md`](../../../notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md)（已于实施 Note 显式登记部分 `Supersedes` 并反向挂链）；[`2026-11-28-flagship-ux-ui-dsh-showcase.md`](../../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)；[`2026-12-05-defense-wave3-world-matrix-client-seams-and-dual-engine.md`](../../../notes/implemented/architecture/2026-12-05-defense-wave3-world-matrix-client-seams-and-dual-engine.md)；
  - `notes/rejected/` 全目录（5 篇）：无冲突禁区。

---

## 方案与取舍

- **互斥 32px 丝带 vs 常驻多高管横栏**：如果中栏底部与右栏同时铺开 6 个高管芯片，会造成严重三重复读并挤压阅读高度。按 Q2 拍板实行严格互斥——右栏收起时用 32px 丝带给出安全感与一键展开入口；右栏打开后丝带退让，保持信息唯一主家。
- **单一纵轴本案现场 vs 4 格横滚 `SegmentedControl`**：320–364px 窄右栏放 4 个工程子页签存在认知跳跃与窄屏横滚问题；把高频信息（卡点 / 席位 / 已交稿）平铺于一页纵轴、低频技术 DAG 收入底部默认折叠区，兼顾老板 5 秒看懂与排障可下钻。

---

## 事实与读者

- **事实（新增/修改）**：`companySessionPulse` v5 只读席位投影、互斥 `conversation.input.dock` 丝带、`sidebar.right.tab.guide` 今日案头、单一纵轴 `OpsHubTab` 本案现场、1 行委派胶囊与 `mode=continuable|one-shot` 区分文案。
- **唯一入口**：`packages/company-pack/src/host/delegation/company-session-pulse.ts`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`、`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/register-s1-ux.ts`。
- **读载体 / 写载体**：投影经 DSH `sessions.list` 只读下发，过程草稿经既有 `remote.workspaceFiles` 只读加载；打开子会话走原生 `sidebarRight.openResource`。
- **环境坏法**：非公司 `standard` 会话或内嵌培养工坊必须静默返回 `null`（不泄漏公司丝带或今日案头）；`fork` 子会话继续跳过继承前缀事件（守住 `BUG-526`）；320px 窄右栏与 390px 移动视口不得横向溢出。

---

## 抽象度

- **换公司要改吗？** → 不会（席位、时长、卡点与过程草稿均从 DSH 会话事件与 `.dsh-company/` 通用路径派生）。
- **换产品类型要改吗？** → 不会（与产品类型解耦）。
- **换做法要改吗？** → 不会（只消费客观委派/草稿落盘事实）。
- **只有机制本身变才改吗？** → 是（仅当 DSH 投影事件、`input.dock` 或 `subagentchat` 协议变化时修改）。
- **第二消费者**：Host `companySessionPulse` v5 席位摘要同步服务右栏「本案现场」、底部互斥丝带与 Slice 4 HQ「今日早报 / 高管班子」。
- **搬家成本**：低（集中于 `host/delegation/company-session-pulse.ts` 与 `client/tabs/`、`client/ux/`）。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `git diff --name-only vendor/dsh && git -C vendor/dsh status --porcelain` | 均为空，`vendor/dsh/` 零字节改动 | 任一输出非空 |
| `pnpm vitest run tests/host/delegation/company-session-pulse.spec.ts` | ① `COMPANY_SESSION_PULSE_EVENTS` 与上游 `KNOWN_SESSION_EVENT_TYPES` 100% 对账（零影子事件）；② `stateVersion: 5` 准确追踪 `continuable`/`one-shot` 席位、`subagent-settled` 结算、`fork` 继承前缀跳过与 `turn/end` 清算；③ 上限裁剪防内存膨胀 | 出现影子事件名、席位泄漏或 `fork` 继承事件污染 |
| `pnpm vitest run tests/client/company-panel-contract-generator.spec.ts tests/client/ui/delegation-card.spec.ts tests/client/ui/team-tool-card.spec.ts tests/client/ui/client-css.spec.ts` | ① 轻聊与非公司会话丝带返回 `null`，推进态右栏收起显 32px 丝带、右栏展开自动退让；② `OpsHubTab` 无 4 格横滚子页签，展示卡点/席位/已交稿与折叠依赖；③ `company-guide` 空态正常渲染且切语实时生效；④ 委派胶囊默认 1 行可展开；⑤ HMR `dispose()` 幂等、0 裸 hex、字重 `<= 500` | 轻聊泄漏丝带、右栏展开仍复读、切语失灵、HMR 残留或 CSS 违规 |
| `node tools/dev/build-client.mjs && pnpm typecheck && pnpm lint && pnpm dup` | 构建、类型、oxlint、static-audit、jscpd 全部 exit 0 | 任一项失败 |
| `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout && node checks/lanes/ui-scene.entry.mjs --isolated --lang en` | 真 Chromium 双主题多视口（1440/1024/390）下本案现场、今日案头与推进丝带零溢出、WCAG AA 达标、`en` 零中文残留、`pageerror=0` | 窄屏溢出、对比度不达标或 `pageerror > 0` |
| `source tools/dev/env.sh && pnpm verify && pnpm test` | 72/72 门禁与全量 keyless 测试全绿 | 任一门禁或既有单测回归 |

---

## 落地证据

- **改了哪些系统面（路径）**：
  - Host & 共享协议：`packages/company-pack/src/lib/presence/session-events.ts`、`packages/company-pack/src/host/delegation/company-session-pulse.ts`（`stateVersion: 5`，有界 `seats`/`activeSince`/`catalogMeta`，适配真 DSH 事件序 `tool/call → subagent/catalog → tool/result` 及 `tool-workflow/agent-start`）；
  - Client 数据与界面：`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/data/company-identity.ts`（`sample: true`）、`packages/company-pack/src/client/ui/DelegationCard.tsx`、`packages/company-pack/src/client/ui/TeamToolCard.tsx`、`packages/company-pack/src/client/ux/huddle-ribbon.tsx`、`packages/company-pack/src/client/ux/register-s1-ux.ts`、`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/register-s2-ux.ts`、`packages/company-pack/src/client/tabs/live-matter-desk.tsx`、`packages/company-pack/src/client/tabs/company-hub-tabs.tsx`、`packages/company-pack/src/client/tabs/company-tab-registration.ts`、`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/ui/styles.ts`；
  - 测试、探针与文档：`tests/host/delegation/company-session-pulse.spec.ts`、`tests/client/ux/huddle-ribbon.spec.ts`、`tests/client/ux/company-hub-tabs.spec.ts`、`tests/client/ux/company-guide.spec.ts`、`tests/client/ui/{delegation-card,team-tool-card,brand}.spec.ts`、`tests/client/company-client-lifecycle-and-surface.spec.ts`、`tests/client/company-panel-contract-generator.spec.ts`、`tests/repo/structure/dev-entry-guards.spec.ts`、`probes/browser-visual/cdp-probe.mjs`、`checks/lanes/attention-e2e.entry.mjs`、`snapshots/visual/company-shell/ui.expected.json`、`docs/contracts/client-ui.md`、`packages/company-pack/src/README.md`、`notes/implemented/feature/2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk.md`。
- **实跑命令与结果**：
  - `git diff --name-only vendor/dsh && git -C vendor/dsh status --porcelain` → 均为空（`vendor/dsh/` 零字节改动）；
  - `node tools/dev/build-client.mjs && pnpm typecheck && pnpm lint && pnpm dup` → 全部 exit 0（`company-static-audit: scanned=203 violations=0`，`jscpd: 0 clones`）；
  - `source tools/dev/env.sh && pnpm verify && pnpm notes:audit --strict` → 72/72 门禁 ALL PASS，notes 体检通过；
  - `pnpm test` → 324/324 文件、3,386/3,386 单测全绿（含 Round-1 盲审抓出的 5 项 Blocker 修复实证：真 Cordis `readCatalog` 无 proxy 抛错、真 `WorkspaceDirectoryEntry.type` 含带点 slug、真 `tool/call → subagent/catalog → tool/result` 事件序、严格弱序/`eof: false` fail-closed/`skipped` 告警、双 `ArchiveHubTab` DOM ID 唯一性）；
  - `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout && node checks/lanes/ui-scene.entry.mjs --isolated --lang en` → 真 Chromium 双主题多视口全绿（`ops-live-desk` 单纵轴 0 子页签且右栏展开时丝带零泄漏、14 项 WCAG AA 对比度 0 违规、`en` 0 中文残留、`pageerror=0`）；
  - Policy §P5 独立只读盲审：Round-1（`cd1c21cf`）抓修 5 Blocker + 7 项打磨；Round-2（`2e06e62a`）复验 **APPROVE（0 Blockers）**。

---

## 关闭条件

- `## 验收标准` 全绿，经 Policy §P5 无历史上下文独立只读子代理盲审 0 Blocker；
- 同步更新 `docs/contracts/client-ui.md`、`packages/company-pack/src/README.md`，落盘实施 Note（含 `Owns`/`Pin` 及对 `2026-12-04-manager-friendly-session-ux.md` 的部分 `Supersedes`）；
- 回填 `## 落地证据`、填实卡顶 `结论/去向` 链接与 `审查：` 记录，翻 `status: 已结` 并 `git mv` 归档。
