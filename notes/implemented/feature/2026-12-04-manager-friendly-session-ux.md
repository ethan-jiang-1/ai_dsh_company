# Agent Note: 管理者友好对话体验与 DSH 原生减重（零选择起手 · 信号显形 · 总部正序 · CEO 轻重自适应）

Status: implemented

> Owns: `packages/company-pack/src/client/contract/workspace-text.ts#deriveCompanySessionStage`
> Pin: `tests/host/delegation/company-session-pulse.spec.ts`
> Supersedes: 部分 `notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md`

> （2026-12-04）；关联问题卡 = [`2026-12-04-manager-friendly-session-ux.md`](../../../_backlog/_archive/settled_issues/2026-12-04-manager-friendly-session-ux.md)；研究依据 = [`session-shape-ux`](../../../_backlog/_archive/research/session-shape-ux/README.md)；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)。
> 被部分取代 = [空间正交与本案现场 Note](2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk.md)（2026-12-06 以右栏收起才现身、右栏展开即隐身的互斥 32px 丝带取代早期「完全无推进提示」取舍，并将 `companySessionPulse` 扩至 v5）。

## 问题

面向非 AI Agent 专家的管理者，此前界面存在四处明显摩擦：① 空白新会话与普通纯对话即露出 `动议模板 ▾`、`策略：自动`、`斜杠命令要等会话开始后才回话`、`检核 ▾`、`培养此角色` 等流程与工程术语，把「判断意图」的负担甩给用户；② 侧栏 90% 以上会话均从 CEO 起手，行首全员 `[C]` 且悬停卡统一为 `CEO · 就绪`，无法区分正式推进、已出成品与日常问答；③ 梦之队总部 HQ 总览首屏被 6 张高管职责简介墙与 3 个示范动议占据，真正关心的「需要你拍板」与「重点工作」压在底部并混入全部碎聊及裸技术 `shortSessionId`；④ CEO persona 要求起手即读 `CHARTER` + 最近 3 篇 `journal` 并澄清验收标准，导致日常轻沟通体验笨重。

## 决定

在严格**零改 `vendor/dsh/`** 与**全部借助 DSH 原生机制、绝不重复造轮子**的约束下，用「单一客观阶段推导 + 客户端原生槽位减法 + 总部老板工作台正序 + CEO 原生 persona 轻重分流」一次收口：

1. **Host 只读投影单调补齐（零影子事件、零 LLM 分类）**：在既有标准 DSH `sessionProjections` 贡献点 [`company-session-pulse.ts`](../../../packages/company-pack/src/host/delegation/company-session-pulse.ts) 增补单调累计整数字段 `delegationCount` 与高管审批计数器 `signoffCount`（后于 [event-contract bug-fix Note](../bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md) 升至 `stateVersion: 3`，改为仅在非错误 `tool/result` 或原生事件落地后计次并追踪 `activation` 生命周期），并与原生 `agentTeam` / `presentedCount` 统一收敛到客户端唯一读函数 [`deriveCompanySessionStage`](../../../packages/company-pack/src/client/contract/workspace-text.ts)（输出 `normal` / `initiative` / `delivered` 三态）。
2. **启动页与输入框归还 DSH 原生白纸**：
   - 卸载 [`register-s1-ux.ts`](../../../packages/company-pack/src/client/ux/register-s1-ux.ts) 在 `conversation.hero.options` 挂接的 `HeroMotionOptions`（移除 `动议模板 ▾`）；
   - [`CommandScopeHint.tsx`](../../../packages/company-pack/src/client/startup/CommandScopeHint.tsx) 直接消费 DSH 原生标准 prop `useInput(s => s.draft)`，常态彻底隐身，仅在空白页用户真实键入 `/` 开头时浮现提醒（日常零黑话且完整守住 `BUG-290`）；
   - [`StrategyButton.tsx`](../../../packages/company-pack/src/client/startup/StrategyButton.tsx) 在未读盘或全自动且普通对话态返回 `null`，仅存在显式策略覆盖或进入正式推进后温和显形；
   - [`MotionCommandDock`](../../../packages/company-pack/src/client/ux/ambient-chrome.tsx) 改名为「交付前检查」，仅在 `stage !== 'normal'` 后现身。
3. **侧栏静默常态 + 3 种直觉信号**：
   - [`RoleBadge.tsx`](../../../packages/company-pack/src/client/contract/RoleBadge.tsx)（`sidebar.session.row.leading` 16px 格内 12px 尺寸）：普通 CEO 纯对话返回 `null`（留白，不再满屏 `[C]`、不灰化标题、不加底部图例）；非 CEO 单聊保留 12px 角色色标并在 `initiative` / `delivered` 叠加阶段信号 ring 与合并无障碍标签；CEO 在 `initiative` / `delivered` 亮 12px 平台令牌组织信号；待拍板与运行中继续完全由上游原生 `SessionStatusDots` 接管；
   - [`session-chrome.tsx`](../../../packages/company-pack/src/client/ux/session-chrome.tsx)：普通 CEO 纯对话悬停返回 `null` 交还原生悬停卡（彻底消灭 `CEO · 就绪`），停止注册常驻 `SessionRowCultivateMenuItem`（培养入口收归 HQ），`SessionRowHqMenuItem` 与总部 `formalSessionEntries` 同口径仅在 `stage !== 'normal' || isRunning` 时露出。
4. **总部 HQ 老板工作台正序与双语人话润色**：
   - [`company-hq.tsx`](../../../packages/company-pack/src/client/ux/company-hq.tsx) 总览重排为：① 首屏「需要你拍板」+「正在推进与近期成品」（按 `deriveCompanySessionStage` 与 `running` 自动过滤日常纯对话，移除裸露 `shortSessionId` 并提示收起条数）；② 6 高管直聊墙；③ 3 个 Day-0 示例在存在正式事项或待办后自动折叠进 `<details>`；
   - [`locales.ts`](../../../packages/company-pack/src/client/locales.ts) 中英双语同步润色管理者可见文案（拍板、交付前检查、推进收口与总部标题），保持内部协议、命令名与目录契约不变。
5. **CEO 轻重自适应分流（原生 `@deepseek-ai/dsh-persona`）**：在 [`presets/ceo/agent.cordis.yml`](../../../packages/company-pack/presets/ceo/agent.cordis.yml) 写入轻重分流不变量——日常轻问答、润色、探讨或简单查询直接回答、不读全套档案也不拉高管；用户交办交付物、跨职能评估或推进议题时再进入完整公司闭环。

## 备选方案

- **在启动页保留 3 张分类卡片或改名保留「试试这样说 ▾」菜单**：本质上仍在把「判断对话类型」的负担前置给管理者，违背智能体直觉，且 DSH `EmptyHero.tsx` 并无下方三卡槽位；彻底卸载归还原生白纸零维护债。
- **侧栏设 5 种图标 + 底部图例 + 把 `web_search` 独立划成「探索调研」态 + 用 CSS `:has()` 灰化纯对话并附底部归档催促条**：需要图例即认知过载；联网搜索太日常会导致大量误判；高价值纯文字战略讨论被灰化与催归档会让管理者感到被系统评判；且依赖脆弱跨层 `:has()` 选择器。
- **在 `conversation.input.dock` 自造一条「团队进展横条」**：实码核查 DSH 原生已在 `conversation.input.dock` 挂载 `TodoDock`、`QueueDock`、`GoalBar`，叠加自造条会挤占对话高度并重复造轮子；复用原生 `TodoDock`、既有 `DelegationCard` / `TeamToolCard` / `CompanyTurnTailCard` 与顶栏待办角标更克制。
- **新造独立会话分类投影、LLM 打标器或双 CEO preset 路由器**：引入额外模型延迟、幻觉标签或双真相源；在既有 `companySessionPulse` 补 1 个单调计数器并在 CEO 原生 persona 内分流最简单可靠。

## 后果

- **买到**：启动页零额外选择、日常对话零流程黑话、侧栏零图例即可一眼扫出待拍板/推进中/已出成品与职能单聊、总部 HQ 首屏聚焦老板决策与大事且不被碎聊污染、CEO 轻聊快答不端架子；100% 零改 `vendor/dsh/` 与零重复造轮子。
- **付出与边界**：历史已存在的旧会话（升级前未写过 `delegationCount` 的快照）在 `stateVersion` 升级重算后自动补齐；未通过委派/团队/交付工具的纯文字深度战略讨论保持普通对话安静形态（可在侧栏原位置顶或继续聊，不在 HQ 重点工作列表占坑）。

## 验证

- [`tests/host/delegation/company-session-pulse.spec.ts`](../../../tests/host/delegation/company-session-pulse.spec.ts)：钉住 `delegationCount` 单调累加、`tool/result` 结束后不归零及 `stateVersion`；去掉累加逻辑即红。
- [`tests/client/ui/role-badge.spec.ts`](../../../tests/client/ui/role-badge.spec.ts) 与 [`tests/client/ux/session-chrome.spec.ts`](../../../tests/client/ux/session-chrome.spec.ts)：钉住普通 CEO 纯对话留白且悬停静默、非 CEO 单聊保留角色标、推进/成品信号显形及无常驻「培养此角色」菜单；恢复全员 `[C]` 或 `CEO · 就绪` 即红。
- [`tests/client/startup/command-scope-hint.spec.ts`](../../../tests/client/startup/command-scope-hint.spec.ts)、[`tests/client/startup/strategy-panel.spec.ts`](../../../tests/client/startup/strategy-panel.spec.ts)、[`tests/client/ux/ambient-chrome.spec.ts`](../../../tests/client/ux/ambient-chrome.spec.ts)：钉住 `CommandScopeHint` 仅空白页敲 `/` 现身、`StrategyButton` / `MotionCommandDock` 在普通态隐身与推进态显形。
- [`tests/client/ux/company-hq.spec.ts`](../../../tests/client/ux/company-hq.spec.ts)、[`tests/client/company-client-composition.spec.ts`](../../../tests/client/company-client-composition.spec.ts)、[`tests/client/company-client-lifecycle-and-surface.spec.ts`](../../../tests/client/company-client-lifecycle-and-surface.spec.ts)：钉住 `conversation.hero.options` 零公司挂载、HQ 待拍板与重点事项置顶并过滤纯对话、移除技术 `shortSessionId` 及全量 HMR 卸载零残留。
- [`tests/presets/presets.spec.ts`](../../../tests/presets/presets.spec.ts)、[`checks/lanes/preset.entry.mjs`](../../../checks/lanes/preset.entry.mjs) 与 [`checks/lanes/replay.e2e.mjs`](../../../checks/lanes/replay.e2e.mjs)：钉住 CEO 轻重自适应不变量、字节预算、全量 preset 真挂载与 `company-handbook-smoke` 系统提示词回放一致性。
- [`checks/lanes/behavior-eval.entry.mjs`](../../../checks/lanes/behavior-eval.entry.mjs) 与 [`tools/drivers/sdk-eval-driver.mjs`](../../../tools/drivers/sdk-eval-driver.mjs)（`runIsolatedPresetSession` 隔离真模型对照）：钉住日常轻聊（润色/概念问答）零委派、零读档、零改盘直答，同时正式跨职能立项（`ceo-product-def-two-piece`）仍完整拉起 CMO / VP-Eng、落盘两件套与终稿并零触雷；轻聊误拉高管/建目录或正式立项退化跳团队即红。
- [`checks/lanes/ui-scene.entry.mjs`](../../../checks/lanes/ui-scene.entry.mjs) 与 [`probes/browser-visual/cdp-probe.mjs`](../../../probes/browser-visual/cdp-probe.mjs)：真 Chromium 多视口双主题实测 `hero` 与 `hero-rightbar` 下 `heroOptionsLeaked=false`、零溢出与双语洁净。
