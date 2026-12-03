---
status: 已结
opened: 2026-12-04
---

# 推敲：管理者友好对话体验与 DSH 原生减重（零选择起手 · 信号显形 · 总部正序 · CEO 轻重自适应）

> 立卡：2026-12-04 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（两轮无历史上下文独立只读盲审：`0caacd90` 2 blocker 修复后 `2170eef9` APPROVE，0 blocker）
>
> **结论/去向**：note — [管理者友好对话体验与 DSH 原生减重 Note](../../../notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md)

**问题与期望结果：**
面向非 AI Agent 专家的管理者，当前界面存在四处明显摩擦：① 空白新会话与普通对话露出过多内部流程/工程黑话（`动议模板 ▾`、`策略：自动`、`斜杠命令要等会话开始后才回话`、`检核 ▾`、`培养此角色`）；② 侧栏 90% 以上会话均从 CEO 起手，全员显示相同 `[C]` 且悬停卡统一为 `CEO · 就绪`，正式推进大事、已出终稿与日常问答难以一眼区分；③ 梦之队总部 HQ 总览首屏被 6 张高管介绍墙与 3 个示范动议占满，真正关心的「待拍板」与「重要事项」压在底部，还混入全部碎聊并裸露技术 `shortSessionId`；④ CEO persona 要求起手即读 `CHARTER` + 最近 3 篇 `journal` 并走重流程，导致轻沟通体验笨重。
期望结果：**零改 `vendor/dsh/`、100% 依托 DSH 原生槽位与原生机制（不重复造轮子）**，实现「开口前像一张白纸、干起来像一家真公司」的管理者体验——启动页零额外选择、侧栏静默常态仅对组织信号显形、总部 HQ 聚焦老板工作台、CEO 具备轻重自适应分流。

**当前情况：**
- 前置研究 [session-shape-ux](../research/session-shape-ux/README.md) 已完成两轮推敲与交互原型收敛（[Owner 收敛版设计](../research/session-shape-ux/2026-12-03-session-shape-and-manager-ux.md)、[交互原型](../research/session-shape-ux/session-shape-ux-prototype.html)），状态已定性。
- 已实码核查 DSH 上游真实能力与槽位边界（`vendor/dsh/packages/client/ui-conversation/src/client/contract/slots.ts`、`EmptyHero.tsx`、`Rows.tsx`、`TodoPanel.tsx`、`QueueDock.tsx`、`ui-goal`），明确哪些直接复用 DSH 原生、哪些通过卸载/静音本包多余挂载做减法。

**未决问题：**
- 无方案层未决项；等待用户明确授权开工（授权后推进实施并回填 `## 落地证据`）。

**下一步：**
- 等用户确认授权后，按「Step 1（Host 投影 + 客户端 DSH 原生减重与 HQ 重排 + 双语/槽位/几何守卫）→ Step 2（CEO persona 轻重自适应 + preset/behavior 验证）」两步落地实施。

---

## 范围与排除项

### 纳入本卡（两步收口）

**Step 1 · Host 只读投影与客户端 DSH 原生体验减重**
1. **复用唯一既有 Host 只读投影 `companySessionPulse`**（`packages/company-pack/src/host/delegation/company-session-pulse.ts`）：
   - 仅增补单调累计整数字段 `delegationCount`（与已有 `activeDelegations` 同源监听 `DELEGATION_SPAWN_TOOLS` 的 `tool/call`，子任务结束后不归零；`stateVersion: 1 → 2`），配合已有 `pendingSignoffs`、`activeDelegations`、`presentedCount` 与原生 `agentTeam` 投影，客观判定会话是否进入「正式推进 / 已出成品」。
2. **启动页与输入框回归 DSH 原生白纸（做减法，零新造组件）**：
   - 卸载/不再在 `conversation.hero.options` 挂接 `HeroMotionOptions`（「动议模板 ▾」），把 Hero 空间完整归还 DSH 原生 `EmptyHero.tsx`；
   - `CommandScopeHint`（`conversation.input.left`）改消费 DSH 原生标准 prop `useInput(s => s.draft)`，**常态隐藏**，仅空白页用户输入以 `/` 开头时浮现提醒（零日常黑话且守住 `BUG-290`）；
   - `StrategyButton`（`conversation.input.left`）在全自动且未进入正式推进时返回 `null`（隐身），仅存在非自动策略覆盖或进入正式推进后温和露出；
   - `MotionCommandDock`（`conversation.input.left`）改名为「交付前检查」，仅在正式推进或已出成品后渲染，空白态与普通对话返回 `null`。
3. **侧栏静默常态 + 3 信号（复用现有 `sidebar.session.row.*` 原生槽）**：
   - `RoleBadge`（`sidebar.session.row.leading`，16px 格）：普通 CEO 对话返回 `null`（留白，不再刷满屏 `[C]`，不灰化标题、不加底部图例）；非 CEO 职能单聊保留 12px 角色色标（`F`/`O`/`M`/`E`/`S`）；真正发生组织动作的会话只亮 2 个 12px 原生令牌徽标——「正式推进中」（`delegationCount > 0 || agentTeam.tasks > 0`）与「已出成品」（`presentedCount > 0`）；「等你拍板 / 正在执行」继续完全交由 DSH 原生 `SessionStatusDots` 接管；
   - `SessionRowPulseHover`（`sidebar.session.row.hover`）：去除千篇一律的 `CEO · 就绪`，普通对话克制静默（返回 `null` 交还原生悬停卡或极简身份），推进中与已出成品用一句人话交代参与进展/待拍板/终稿；
   - `sidebar.workspaces.session.menu.item`：撤掉每条会话行常驻的 `培养此角色`（培养入口收归 HQ 培养工坊），普通对话仅留上游原生菜单，「在总部查看进展 / 查看成品」仅对正式推进/已出成品或职能单聊露出。
4. **回合收口与界面人话润色（复用既有槽位与双语字典）**：
   - 精修既有 `CompanyTurnTailCard`（`conversation.chat.turnTail`）与 `signoff-card` / `locales.ts` 中英双语文案，将面向管理者的「动议」「检核」「红线双签」等治理术语润色为自然商务表达（内部协议、目录路径、命令名与 API 保持兼容不变）。
5. **梦之队总部 HQ 总览正序（复用现有 `main` 面板 `dsh-company-pack/hq`）**：
   - 重排 `company-hq.tsx` `overview` 区块顺序：① 首屏置顶「需要你拍板」；② 核心主区「正在推进与近期成品」（按投影自动过滤日常纯对话，移除裸露技术 `shortSessionId`）；③ 下方收敛为紧凑「点名找高管」直聊入口，3 个 Day-0 示例仅在公司盘尚无正式事项时默认展开、已有真实业务后自动折叠。

**Step 2 · CEO 轻重自适应行为闭环（复用 DSH 原生 `@deepseek-ai/dsh-persona`）**
- 精修 `packages/company-pack/presets/ceo/agent.cordis.yml` 的 persona 指令（严守 `persona-budget` 字节上限）：区分「日常轻聊 / 单点问答 / 润色文案 / 探讨思路」与「正式推进事项」——前者直接给出简洁高水准人话结论，不强读全套档案、不反问验收标准、不建交付目录、不拉高管；后者或轻聊自然收敛到交办时，再切入完整公司闭环（最小必要装配高管、红线拍板、`present` 与台账）。

### 明确排除项（防过度发明与越界）

- **零改 `vendor/dsh/`**：绝不修改上游 `Rows.tsx`、`EmptyHero.tsx`、`slots.ts` 或任何受控文件。
- **不在 `conversation.input.dock` 自造「团队进展条」**：实码核查 DSH 原生 `conversation.input.dock` 已有 `TodoDock`、`QueueDock`、`GoalBar`，且对话内已有 `DelegationCard` / `TeamToolCard` / `CompanyTurnTailCard` 与右栏作战室，不再叠罗汉重复造轮子。
- **不引入 LLM 会话分类器、第二套会话投影、自定义状态存储或影子事件**：全部状态信号来自 DSH 原生 `SessionNode` / `agentTeam` / `agentPreset` 与既有 `companySessionPulse`（消费 `KNOWN_SESSION_EVENT_TYPES`）。
- **不做侧栏标题 CSS `:has()` 灰化、不做侧栏底部图例、不做「随口聊聊」归档催促条、不做 Hero 三列分类卡片、不把 `web_search` 单独划成侧栏图标**。
- **不改变现有内部目录结构（`.dsh-company/`）、斜杠命令名（`/req` `/prd` `/delivery`）与委派通道契约**。

---

## 已知与未决

- **已知事实**：
  - `vendor/dsh/packages/client/ui-workspace/src/client/rows/Rows.tsx` 已在 `row.archived`、`row.blank` 时留空，且 `showStatus`（`pendingInteraction` / `running` / `runningSubagentCount > 0`）优先渲染上游 `SessionStatusDots`，仅 idle 行挂载 `sidebar.session.row.leading`。
  - `packages/company-pack/src/host/delegation/company-session-pulse.ts` 目前只维护 `activeDelegationIds`（完成后移除归零），补 `delegationCount` 是区分「纯对话」与「曾经委派推进过」的最小原生增量。
  - `vendor/dsh/packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx` 无输入框下方三卡槽位；卸载本包在 `conversation.hero.options` 挂接的 `HeroMotionOptions` 即恢复 DSH 原生白纸 Hero。
  - `vendor/dsh/packages/client/ui-conversation/src/client/contract/slots.ts` `SessionStandardProps` 已向 `conversation.input.left` 注入 `useInput`（含 `draft`），`CommandScopeHint` 可直接按 `draft.trimStart().startsWith('/')` 条件渲染而无需额外 store。
  - 现行 `tests/client/` 与 `probes/browser-visual/cdp-probe.mjs` 存在对 `HeroMotionOptions`、`RoleBadge` 全员 `[C]`、`SessionRowCultivateMenuItem`、HQ 首屏区块的旧断言，实施 Step 1 时须同 diff 对齐更新测试与几何防线。
- **未决**：无技术未决；仅待用户审批开工授权。

---

## 方案与取舍

| 决策点 | 选定方案（DSH 原生优先） | 放弃的备选 | 取舍理由 |
|---|---|---|---|
| 启动页形态 | 卸载 `HeroMotionOptions`，彻底留白归还 DSH 原生 Hero | 放 3 张分类卡片 / 改名保留「试试这样说 ▾」 | 智能体应由模型自己判断意图，不在启动页增加选择；且 DSH 原生无三卡槽位，减法零维护债。 |
| 侧栏区分机制 | 静默常态（CEO 普通对话留白）+ 仅亮「原生状态点 / 推进中 / 已出成品」+ 非 CEO 单聊保留角色标 | 5 图标 + 图例 + 探索态指南针 + 标题灰化 | 需要图例即过载；`web_search` 太常见易误判；纯文字战略讨论不应被贬低灰化；无需脆弱 `:has()` CSS。 |
| 进展展示位置 | 复用 DSH 原生 `TodoDock` / `DelegationCard` / `CompanyTurnTailCard` + 顶栏待办角标 + HQ 总览 | 在 `conversation.input.dock` 新增手写团队横条 | `conversation.input.dock` 已有 3 个 DSH 原生组件，再叠自定义条会挤占对话高度并重复造轮子。 |
| 推进态数据源 | 在既有 `companySessionPulse`（DSH `sessionProjections`）补 1 个单调 `delegationCount` | 另建独立投影 / 跑 LLM 打标签 / 只靠客户端 `byId` | 单一事实源、零 LLM 幻觉、不受历史子会话归档/分页窗口截断，零改 `vendor/dsh/`。 |
| 轻重行为分流 | 在 `presets/ceo/agent.cordis.yml`（DSH `@deepseek-ai/dsh-persona`）内写清轻重两档纪律 | 造前置意图路由器或双 CEO preset | 保持单一 CEO 总入口与 DSH 原生组合，零额外编排层。 |

---

## 事实与读者

- **事实（新增/修改）**：
  - Host 投影：`companySessionPulse` wire 视图新增非负单调整数 `delegationCount`（`stateVersion: 1 → 2`）；
  - Client 扩展面：`HeroMotionOptions` 卸载、`CommandScopeHint` / `StrategyButton` / `MotionCommandDock` 条件静默、`RoleBadge` / `SessionRowPulseHover` / `SessionRowMenu` 按组织信号显形、`company-hq.tsx` 总览正序与碎聊过滤、`locales.ts` 双语词典同步；
  - Preset 行为：`presets/ceo/agent.cordis.yml` 补齐轻聊直答与正式推进分流；
  - 文档：`docs/contracts/client-ui.md`、`packages/company-pack/src/README.md` 与落地 Note 同 diff 更新。
- **唯一入口**：
  - 投影唯一定义：`packages/company-pack/src/host/delegation/company-session-pulse.ts`；
  - 客户端槽位注册：`packages/company-pack/src/client/index.ts` 与 `src/client/ux/register-s*.ts`；
  - 文案唯一字典：`packages/company-pack/src/client/locales.ts`；
  - CEO 人格：`packages/company-pack/presets/ceo/agent.cordis.yml`。
- **读载体 / 写载体**：投影为 Host 只读 wire 投影（随 DSH `sessions.list` 推送），Client 纯消费无额外写路径；HQ/菜单写动作沿用既有 `remote.commands.execute` 与 DSH 原生 session 操作。
- **环境坏法**：
  - **根/叶**：`companySessionPulse` 缺席（无投影旧快照或非公司会话）时安全降级为普通对话留白，绝不报错；
  - **生命周期**：`SlotTestRuntime` 注册与 `dispose()` 幂等，HMR 重载零残留监听器；
  - **内容**：CEO persona 改动严守 `persona-budget` 与 `role-resident-budget` 门禁上限，且不破坏多角色委派/签批回归。

---

## 抽象度

> Step 2 涉及 `presets/ceo/agent.cordis.yml` 角色人格内容，按 [content-charter](../../../docs/contracts/content-charter.md) 补齐抽象度核查：

- **换公司要改吗？** → 不会。区分「日常轻沟通」与「正式跨职能推进」是任何管理者与 CEO 协作的通用交互机制，不绑定具体公司名或行业。
- **换产品类型要改吗？** → 不会。产品类型仍按 `document-map` / `routing` 动态加载，仅在进入正式推进后按需生效。
- **换做法要改吗？** → 不会。UI 仅消费客观系统事件投影（委派/交付/待拍板），不硬编码特定公司方法论步骤。
- **只有机制本身变才改吗？** → 是。只有当 DSH 槽位契约、委派/交付事件模型或 CEO 接单机制变化时才需修改。
- **第二消费者**：客户端至少 4 处同源消费 `companySessionPulse` 三态判定（侧栏行首微标、侧栏悬停卡、输入框按需控件、HQ 老板工作台过滤）；CEO 轻重分流直接服务全部工作区下的所有管理者会话。
- **搬家成本**：低——UI 与投影收口于 `packages/company-pack/src/`，人格分流收口于 `presets/ceo/agent.cordis.yml`，零触碰 `vendor/dsh/`。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm verify` | 全部 74 项结构/预算/双语/vendor/backlog 门禁 `ALL PASS`（含 `persona-budget`、`vendor-pin`、`vendor-clean`、`backlog-liveness`） | 任一门禁 FAIL（如 persona 超字节预算、链接断裂或触碰 `vendor/`） |
| `pnpm typecheck` | pack 与 `tests/**` 零 TS 类型错误 | `CompanySessionPulseView` / 槽位 props / `locales.ts` 缺 key 报类型红 |
| `pnpm test` | `companySessionPulse`（`delegationCount` 单调累加且子任务结束后不归零）、`CommandScopeHint`（仅 `/` 开头显示）、`StrategyButton` / `MotionCommandDock`（空白与普通态隐身、推进态显形）、`RoleBadge`（CEO 普通对话返回 `null`、非 CEO 单聊保留色标、推进/成品显形）、`session-chrome`（无常驻 `培养此角色`、人话悬停）、`company-hq`（待拍板置顶、自动滤掉纯对话、无 `shortSessionId`）及 `HeroMotionOptions` 卸载全部 `PASS` | 还原任一过滤/条件渲染或删去 `delegationCount` 累加分支后对应 spec 稳定转红 |
| `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs` | CEO 及全量 company presets 真挂载通过、无工具/配置漂移 | `agent.cordis.yml` 语法或工具声明破损即红 |
| `source tools/dev/env.sh && node probes/browser-visual/cdp-probe.mjs --audit-layout` | `1440×900` / `1280×800` / `960×720` × `Light / Dark` 下白纸 Hero、侧栏 16px 格信号、推进态对话与重构后 HQ 零溢出、主对话高度 ≥ 65%、`console=0` | 任一视口溢框、侧栏徽标超 16px 格或控制台报错即红 |
| Step 2 行为对照验证（`checks/lanes/behavior-eval.entry.mjs` 或实测对照场景） | 轻问答场景（如润色微信/概念问答）CEO 直答、零委派且零建交付目录；正式交办场景 CEO 仍正常装配最小必要高管并按闭环推进 | 轻问答乱拉高管/建目录，或正式交办退化不委派即红 |

---

## 关闭条件

- Step 1 与 Step 2 全部变更落树并满足上述 `## 验收标准`；
- 同步更新现行文档（`docs/contracts/client-ui.md`、`packages/company-pack/src/README.md`）并写入实现 Note（落 `notes/implemented/feature/` 下，含三边 `Owns`/`Pin` 与验证指针）；
- 经无历史上下文的只读独立子代理盲审 PASS 且用户验收确认；
- 卡顶补齐 live 链接与 `审查：` 记录，连同研究目录 [session-shape-ux](../research/session-shape-ux/README.md) 按章程归档。

## 落地证据（`去向=note|implementation` 必填）

- 改了哪些系统面（路径）：
  - Host 只读投影：`packages/company-pack/src/host/delegation/company-session-pulse.ts`（单调 `delegationCount`、in-flight `callId` 去重、`stateVersion: 1 → 2`）。
  - Client DSH 原生减重与 HQ 老板工作台：`packages/company-pack/src/client/data/workspace-text.ts`（`deriveCompanySessionStage` / `readCompanyPulse`）、`ux/register-s1-ux.ts` & `ux/ambient-chrome.tsx`（卸载 `HeroMotionOptions`、`MotionCommandDock` 条件显形与「交付前检查」）、`startup/CommandScopeHint.tsx`（消费原生 `useInput(s => s.draft)` 仅空白页敲 `/` 现身）、`startup/StrategyButton.tsx`（全自动普通态隐身）、`ui/RoleBadge.tsx` & `ui/styles.ts`（普通 CEO 留白、非 CEO 保留色标、12px 推进/成品信号）、`ux/session-chrome.tsx` & `client/index.ts`（静默常态悬停、撤常驻培养菜单并清死 wiring）、`ux/company-hq.tsx`（总览待拍板与重点事项置顶、过滤纯对话、partial `liveValues` 合并、策略空态 `hq.strategyEmpty`、Day-0 示例有业务后折叠）、`locales.ts`（zh/en 对称 590/590）。
  - CEO 轻重自适应：`packages/company-pack/presets/ceo/agent.cordis.yml`（3311B/3328B）及回放 sidecar `snapshots/replay/company-handbook-smoke/replay/`。
  - 测试、探针与文档：`tests/host/delegation/company-session-pulse.spec.ts`、`tests/client/**`（11 支 spec 更新与新增分支用例）、`tests/presets/presets.spec.ts`、`tests/BUG-COVERAGE.generated.md`、`probes/browser-visual/cdp-probe.mjs`（`hero` + `hero-rightbar` `heroOptionsLeaked` 守卫）、`docs/contracts/client-ui.md`、`packages/company-pack/src/README.md`、`notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md` 及双向取代回链。
- 实跑命令与结果：
  - `node tools/dev/setup.mjs --step pack`：构建 `lib/index.js` + `lib/client.js` 通过。
  - `pnpm verify && pnpm notes:audit`：74/74 门禁 `ALL PASS`（含 `vendor-pin`/`vendor-clean`、`persona-budget` 3311/3328B、`doc-budget`、`backlog-liveness`、`notes-format`/`notes-supersession`）；`notes:audit` 零异常。
  - `pnpm typecheck && pnpm lint && pnpm dup`：零类型错、oxlint 0 warnings/errors、`company-static-audit` 0 violations、`jscpd` 0 clones。
  - `pnpm test && pnpm run test:coverage`：全量单测与覆盖率棘轮通过。
  - `source tools/dev/env.sh && node checks/lanes/preset.entry.mjs && node checks/lanes/client-load.entry.mjs && node checks/lanes/replay.e2e.mjs`：全量 preset 真挂载、client 真浏览器加载、5/5 replay 场景 `ALL PASS`。
  - `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --expected --audit-layout` 与 `--lang en --audit-layout`：中英真 Chromium 多视口双主题 `layoutAudit.passed=true`、`failures=[]`、`heroOptionsLeaked=false`、`en` 零中文残留。
  - Step 2 隔离真模型对照（`deepseek-chat`，`workspace-write` 沙箱，各 `repeat=3`）：
    - 轻聊快答（`ceo-light-copy-polish` ×3 + `ceo-light-concept-qa` ×3，基于 `runIsolatedPresetSession` + `COMPANY_HOST_RUNTIME_SIDE_EFFECTS`）：6/6 strict PASS（`pass@1=1.0`、`pass^3=1.0`、`toolCalls=0`、`childCount=0`、`Mb=0`、3.8–5.4s 直答）。
    - 正式跨职能委派（`checks/lanes/behavior-eval.entry.mjs --case ceo-product-def-two-piece --repeat 3`）：3/3 试验 `Rc=1.0`、`trajectoryPass=true`、`milestonePass=true`（7/7 里程碑 `spawn-cmo`→`spawn-vp-eng`→`task-board`→`write-mrd`→`write-prd`→`write-final`→`present-final`）、`minefieldHits=[]`（0 红线触雷）；如实注明 `strictPass=false`（`Mb=6/5/14`），系动议目录内辅助工作稿（`drafts/ceo.md`、`drafts/vp-eng.md`、`drafts/strs.md`、`drafts/review-cmo*.md`、`journal-ceo.md`）与 `.playwright-mcp/page-*.yml` 超出 `cases.json` 4 文件 target 白名单所致，`.dsh-company/kb/` 与名册零改动。
  - 独立盲审：第一轮 `0caacd90`（REQUEST_CHANGES，2 blocker + 4 non-blocking）全清后，第二轮 `2170eef9`（只读无历史上下文）`APPROVE`（0 blocker）。
