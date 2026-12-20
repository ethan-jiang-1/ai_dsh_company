---
topic: 远端多角色协作 Part 2 自包含交接包（假定 Part 1 端到端测试与阻塞缺陷收口后接手）
intent: 为接手 Part 2（2A S4-cloud 真主机认证 + 2B 四项 UX/协作后续打磨）的新会话提供最小必读闭集、源码接缝地图、外部输入清单与红绿验收门
---

# Part 2 自包含交接包：远端上云（S4-cloud）与后续打磨（2B）

> 本文是**新会话冷启动交接包**，假定 Part 1 的端到端找 bug 战役（[2026-12-19-part1-e2e-bug-hunt-plan.md](../../_archive/suspended_issues/2026-12-19-part1-e2e-bug-hunt-plan.md)）已收口/叫停，阻塞/必修缺陷已归档。本文不复述源码与长文，只给最小必读闭集、现成接缝、实施顺序、外部输入与门禁红线。

## 1. 接手前提与开工自检（5 条命令）

**接手假设前提**：

- Part 1（[已归档 Part 1 卡](../../_archive/settled_issues/2026-12-17-remote-multi-role-collaboration.md)）与端到端测试战役（[2026-12-19-part1-e2e-bug-hunt-plan.md](../../_archive/suspended_issues/2026-12-19-part1-e2e-bug-hunt-plan.md)）已收口或按用户指令叫停；
- 阻塞/必修缺陷已修并归档至 `_backlog/_archive/fixed_bugs/`（明确延后的缺陷已入 `_backlog/_archive/suspended_bugs/`，并在[活跃缺陷清单](../../bugs/README.md)留清去向）；
- 接手分支基于已收口的 `feature/remote-multi-role-collaboration`（或已合入的新基线）。

**冷启动必跑 5 条命令**：

```sh
# 1) 确认工作树干净与当前提交
git status -sb

# 2) 确认无遗留阻塞缺陷卡
sed -n '1,30p' _backlog/bugs/README.md

# 3) 跑仓库全量结构门禁、类型检查与静态审计
source tools/dev/env.sh && pnpm verify && pnpm typecheck && pnpm lint

# 4) 跑 preset 真挂载与 S1/S2/S3 keyless 端到端车道
source tools/dev/env.sh && tsx checks/lanes/preset.entry.ts

# 5) 核实 vendor/dsh 钉住 dsh-v0.3.0-rc.2（3c8592f5417a5cb74e52832ac656260f3a3b58ee）零字节改动
git submodule status vendor/dsh
```

## 2. 必读上下文最小闭集（按阅读顺序，不扫全仓）

### 2.1 任务源与定稿

| 顺序 | 文档 | 读什么 |
|---|---|---|
| 1 | [2026-12-19-remote-multi-role-collaboration-stage2.md](../../_archive/settled_issues/2026-12-19-remote-multi-role-collaboration-stage2.md)（已结） / [2026-12-21-s4-cloud-remote-deployment-certification.md](../../issues/2026-12-21-s4-cloud-remote-deployment-certification.md)（活跃 2A） | Part 2 本地收口归档（2B + 缺陷清零 + S4-local）与拆出的 2A S4-cloud 唯一范围/验收标准表 |
| 2 | [2026-12-18-remote-multi-role-collaboration.md](../../../notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md) | 已批总 RFC：接口边界、S0–S4 验收表与已登记风险 |
| 3 | [2026-12-17-final-unified-node-architecture.md](2026-12-17-final-unified-node-architecture.md) | v4.0 定稿：重点读 §1.4 执行体、§4–§7 边界/工程契约/切片、§11 S1 验证修订 |
| 4 | [2026-12-17-multi-node-ux-rethink.md](2026-12-17-multi-node-ux-rethink.md) + [原型](ux/multi-node-ux-proposal.html) | 2B 设计基线：重点读 §3 逐面行为、§4.7（一个快照、三个来源、五条规则）、Q0–Q7 |

### 2.2 Part 1 已落地 11 篇架构 Note（改对应模块前必读并跑 `pnpm notes:for <path>`）

- **S0 边界与独立性**：
  - [2026-12-18-duty-session-boundary.md](../../../notes/implemented/architecture/2026-12-18-duty-session-boundary.md)
  - [2026-12-18-company-disk-independence-gate.md](../../../notes/implemented/architecture/2026-12-18-company-disk-independence-gate.md)
- **S1 路由、Provider、值班壳与客户端席位快照**：
  - [2026-12-18-company-seats-routing.md](../../../notes/implemented/architecture/2026-12-18-company-seats-routing.md)
  - [2026-12-18-company-node-provider.md](../../../notes/implemented/architecture/2026-12-18-company-node-provider.md)
  - [2026-12-18-company-node-duty-shell.md](../../../notes/implemented/architecture/2026-12-18-company-node-duty-shell.md)
  - [2026-12-18-viewer-seats.md](../../../notes/implemented/architecture/2026-12-18-viewer-seats.md)
- **S2 Hub 与同步**：
  - [2026-12-18-company-hub.md](../../../notes/implemented/architecture/2026-12-18-company-hub.md)
- **S3 回推、签字文件与迁移**：
  - [2026-12-19-duty-owner-answer-relay.md](../../../notes/implemented/architecture/2026-12-19-duty-owner-answer-relay.md)
  - [2026-12-19-signoff-record-file.md](../../../notes/implemented/architecture/2026-12-19-signoff-record-file.md)
  - [2026-12-19-team-migration-tool.md](../../../notes/implemented/architecture/2026-12-19-team-migration-tool.md)
- **S4-local、上云预检与上游能力审计**：
  - [2026-12-19-s4-local-docker-stack.md](../../../notes/implemented/architecture/2026-12-19-s4-local-docker-stack.md)
  - [2026-12-19-s4-preflight.md](2026-12-19-s4-preflight.md)
  - [2026-12-19-dsh-native-capability-audit.md](2026-12-19-dsh-native-capability-audit.md)

### 2.3 活区合同、否决护栏与完成定义 Skill

- **现行合同**：
  - [multi-human.md](../../../docs/contracts/multi-human.md)
  - [delegation.md](../../../docs/contracts/delegation.md)
  - [cultivation.md](../../../docs/contracts/cultivation.md)
  - [client-ui.md](../../../docs/contracts/client-ui.md)
  - [runtime.md](../../../docs/contracts/runtime.md)
  - [policy.md](../../../docs/policy.md)
- **否决禁区（不可重新发明）**：
  - [2026-09-26 不造账号/权限层](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md)
  - [2026-09-29 不引 Redis 写作锁](../../../notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md)
- **动手前按改动面必读的 Skill**：
  - UI 变更：[company-ui-change-definition](../../../.agents/skills/company-ui-change-definition/SKILL.md)
  - 测试资产：[test-asset-definition](../../../.agents/skills/test-asset-definition/SKILL.md)
  - Preset 变更：[preset-change-definition](../../../.agents/skills/preset-change-definition/SKILL.md)
  - Note 编写：[agent-note-definition](../../../.agents/skills/agent-note-definition/SKILL.md)
  - 收尾回执：[close-out-definition](../../../.agents/skills/close-out-definition/SKILL.md)

## 3. Part 1 现成代码接缝地图

| 域 | 现行文件 | Part 1 已实现能力 | Part 2 扩展接点 |
|---|---|---|---|
| **共享纯原语** | `packages/company-pack/src/lib/company/`（`collaboration-seats.ts`、`duty-consult.ts`、`duty-owner-answer.ts`、`duty-session.ts`、`shared-doc-paths.ts`、`viewer-seats.ts`） | 席位表解析/合并、consult 归属追踪、owner 作答溯源、值班会话 id、共享文档白名单、客户端席位派生 | 新增 `interface.md` 纯渲染/计数解析（放行已存在）、四桶归类纯函数、按动议签字路径约定 |
| **签字纯函数** | `packages/company-pack/src/lib/accounting/signoff.ts` | 签字原因编解码、决定说明与记录文本渲染 | 扩展动议 slug 关联元数据，区分顶层与动议内签字记录 |
| **Hub 存储与 HTTP** | `packages/company-pack/src/host/hub/hub-store.ts`、`hub-server.ts` | `seats` / `messages` / `docs` 三表、`If-Match` CAS、长轮询、`POST /notices`、`GET /pulse`（默认 404、`pulseSeats` 白名单） | 签字通知 / 建议 notice 沿用 `POST /notices` 与 `kind='notice'`；公司脉搏沿用 `GET /pulse`（严禁夹带正文） |
| **节点协作与同步** | `packages/company-pack/src/host/company-node/`（`provider.ts`、`duty-host.ts`、`duty-shell.ts`、`hub-duty.ts`、`hub-docs.ts`、`hub-seat-sync.ts`、`owner-answer-relay.ts`） | `company-node` provider、值班外壳、Hub duty worker、docs 双根桥接、boot 期 `/seats` 同步、owner 延迟作答回推 | 扩展 `notice` 分发（建议 / 签字通知）、按需把脉搏开关与节点侧状态接出；修补 Part 1 测试暴露的可靠性边界 |
| **签字工具** | `packages/company-pack/src/host/commands/signoff-tool.ts` | `request_signoff` 决定后写 `.dsh-company/signoffs/<role>.md` | 补按动议落盘防覆盖（`.dsh-company/deliverables/<slug>/signoffs/<role>.md`）与请求方通知回执联动 |
| **客户端状态** | `packages/company-pack/src/client/contract/`（`viewer-seats.ts`、`attention-source.ts`、`attention-history.ts`） | `viewerSeats` 快照、`duty-*` 待答跨会话重建与归并 | 扩展「找我的事」四桶聚合源，保持旧单机模式零额外噪音 |
| **客户端界面** | `packages/company-pack/src/client/ux/`（`company-hq.tsx`、`inline-coaching-overlay.tsx`、`register-s1-ux.ts`、`register-s3-ux.ts`） | 总部席位墙 `self` / `remote` 徽标、行内培养浮层、顶栏待办角标 | 席位墙挂 `interface.md` 公开计数与勾选标题、四桶视图、签字通知预填本人根会话、脉搏可选元数据卡片 |
| **本地运维工具** | `tools/dev/`（`team.ts`、`hub-backup.ts`、`migrate-team.ts`、`company-node-certification.ts`） | `dev:team`（默认三席/`--restart`）、Hub 在线备份、按席位 dry-run 迁移、真 key 认证驱动 | 配合 S4-cloud 校验与端到端回归驱动 |
| **容器部署壳** | `tools/deploy/` 与 `tools/deploy/cloud/` | S4-local 七容器 compose、备份/恢复脚本；cloud Caddy + TLS 模板（仅配置/语法校验） | 注入真实主机/域名/证书/凭据并跑四项 S4-cloud 认证 |
| **端到端验证车道** | `checks/lanes/lib/company-node-scenario.ts`、`checks/lanes/preset.entry.ts` | S1/S2/S3 keyless 真实多节点剧本 | 按 2B 新增四桶、签字通知、`interface.md`、脉搏默认关场景 |

## 4. Part 2 分块实施指南与推进顺序

> 建议顺序：主机未就位前先完成 **2B-1 → 2B-2 → 2B-3 → 2B-4** 本地闭环（每块单独红→绿提交）；主机/域名/凭据一到立即推进 **2A `S4-cloud`**。

### 4.1 2B-1 · `interface.md` 公开名片（公开计数 + 本人勾选标题 + 席位墙展示）

- **现状**：`packages/company-pack/src/lib/company/shared-doc-paths.ts` 已放行 `.dsh-company/kb/<role>/interface.md` 归属同步。
- **要做**：培养页提供本人勾选开关（默认不自动公开具体规则标题）；纯函数生成 `interface.md`（公开计数 + 已勾选标题，严禁混入 `journal/`、私有草稿或未勾选规则正文）；席位墙卡片读取并展示公开计数与已勾选标题。
- **红形态**：未勾选规则标题出现在 `interface.md` 或席位墙，或计数与本地已采纳规则不一致。

### 4.2 2B-2 · 「找我的事」四桶完整 UI

- **现状**：现有 `attention-source.ts` / `attention-history.ts` 只覆盖 **桶 1（待我回答的值班问询）**。
- **要做**：遵守 [UX 重想 §4.7](2026-12-17-multi-node-ux-rethink.md) 与六轴 UI 完成定义，补齐其余三桶：
  - **桶 2（夜里代答过的）**：非阻塞摘要，可跳转原值班会话看详情或纠偏；
  - **桶 3（同事提给我的建议）**：跨节点建议 notice 进入本节点，配合宿主侧席位闸（禁止直接 enact/adopt 他人席位），只能由本席位主人采纳或驳回；
  - **桶 4（指名要我签的字）**：承接 2B-3 签字通知。
- **红形态**：缺任一桶、条项无法追溯来源会话/动议、误唤醒值班或旧单机模式冒出多节点噪音。

### 4.3 2B-3 · 跨节点签字通知 + 预填本人根会话

- **现状**：`packages/company-pack/src/host/commands/signoff-tool.ts` 已在签字人本节点写入 `.dsh-company/signoffs/<role>.md`，`hub-docs.ts` 可同步。
- **要做**：请求方发出指名签字 notice → 签字人节点进入桶 4 → 点击打开或切换签字人本人根会话并预填动议上下文 → 在签字人本节点执行 `request_signoff` → 落盘并同步回请求方。
- **关键坑**：必须区分按动议的 `.dsh-company/deliverables/<slug>/signoffs/<role>.md` 与顶层 `.dsh-company/signoffs/<role>.md`，防止同角色多动议签字相互覆盖。
- **红形态**：无通知、落在错误节点/值班会话、文件未同步回请求方或覆盖前序动议签字。

### 4.4 2B-4 · 公司脉搏 UI 与节点侧自愿开关

- **现状**：`HubStore.companyPulse()` 与 `GET /pulse` 已存在，默认 404 关闭，需 `DSH_HUB_PULSE_SEATS` 白名单才返回每席 `consults` / `pending` 与 `finalDocs` 计数（不含正文）。
- **要做**：补节点侧自愿开关与 `company-hq.tsx` 可选元数据摘要展示；未开启时 UI 静默隐藏且 `GET /pulse` 仍返回 404。
- **红形态**：默认开启或响应/UI 中泄漏任何消息正文、草稿或私密文件路径。

### 4.5 2A · `S4-cloud` 真主机部署与四项认证（阻塞输入清单 + Spike 顺序）

**开工前必向用户索取的 5 项外部输入**（缺一即保持 blocked，严禁用本机 Docker 冒充）：

1. 目标云主机 SSH、OS 版本与 Docker / Compose 环境信息；
2. `hub.<domain>` 与六个角色独立子域名的 DNS 解析与 TLS 方式（Caddy ACME 邮箱或自有证书）；
3. 私有网络边界方案（公网仅暴露 HTTPS 443，Hub 与节点内部端口不直接裸露公网）；
4. 0600 生产模型 API key 的注入方式与预算上限；
5. 部署目录最终定名确认：保持 `tools/deploy/` 还是迁至根部 `deploy/`。

**推荐执行顺序**：

1. 在真主机上部署 `tools/deploy/cloud/`（先跑配置校验与健康检查）；
2. **先做 `device-hub` + `remote-connection` 小 spike**（依据 [原生能力审计](2026-12-19-dsh-native-capability-audit.md)）：在真主机上验证重启后设备列表持久性与单设备退登吊销，决定是否取代当前 token 轮换 SOP；
3. 实跑四项硬认证并留脱敏证据：
   - 异地浏览器连回六个独立子域名；
   - 合盖过夜咨询（第一档代答 + 第二档挂起）；
   - 换机接管（新设备接入并看到完整状态）；
   - 旧设备吊销（确认旧设备/旧凭据立即失效）。

## 5. 本仓硬门禁与防踩坑清单

- **`vendor/dsh/` P0 零字节只读**：任何上游缺口只能本包扩展或上报，严禁修改 `vendor/dsh/` 一字节。
- **门禁封顶**：`checks/gates/` 不得新增 gate 文件；新规则合入既有门禁并保留红→绿反证。
- **公司盘写入口登记**：新增任何写 `.dsh-company/` 的模块必须登记到 `checks/lib/carrier-registry.ts`。
- **静态审计 R1–R6 零违规**：禁用 `as never`；不新增 `as unknown as`、`Record<string, unknown>`、`failOpenUndefined`；禁止读取冻结的 `session.header.cwd` / `agentPreset`；禁止在 `packages/company-pack/src/lib/` 写中文文案。
- **手册字节预算**：`handbook-budget` 紧绷（`ceo` 剩余 0 B），改动角色提示或手册前先核预算。
- **文档与路径卫生**：`docs/` 禁止链接 `_backlog/`（`doc-taxonomy`）；全仓追踪文件禁止出现本机绝对 home 路径（`tracked-portability`）；`bare-path` 会校验活区反引号路径真实存在且非 gitignored。
- **交付纪律**：代码改动走 TDD 红→绿；智能体/preset 行为补 Given/When/Then 场景并留实跑证据；非平凡变更同 diff 更新对应 Note 与合同；收口前拉起无历史上下文的只读独立子代理做 P5 盲审。
