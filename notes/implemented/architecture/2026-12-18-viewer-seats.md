# Agent Note: S1 viewerSeats 与每节点席位 preset 隔离：单一快照，旧单机 DOM 不变

Status: implemented

> Owns: `packages/company-pack/src/lib/company/viewer-seats.ts#viewerSeatsFromCollaboration`
> Pin: `tests/lib/company/viewer-seats.spec.ts`
> Supersedes: 无

> （2026-12-18）

## 问题

多节点后客户端必须知道「本节点是谁、默认选哪个主席位、六席各在哪个位置」，又不能为此新开 Typert remote；
每节点的角色 preset 必须只剩自己的席位（否则选角仍把其他高管当本机角色）；旧单机（无席位文件）的界面
必须与今天零 DOM 差异。席位表同时喂 host provider 路由、preset 部署与客户端 `viewerSeats`，三者不能各
写一份同样容易漂的派生。

## 决定

- **纯派生**：`viewerSeatsFromCollaboration(raw)` 复用 `parseCollaborationSeats`——文件缺失或 disabled 返回
  legacy `single-host`（primarySeat=`ceo`，六席 local）；enabled 返回 `multi-node`、`self`、`primarySeat=self`，
  seats 按本席 / 显式 remote / 显式 local / 缺省 unlisted 给位置；坏 JSON/角色未知返回 `ok:false`，不伪装
  旧单机。UI 统一读
  `viewerSeats.primarySeat`；席位墙只在 multi-node 显示位置徽标（`我的席位 · 本节点` / `其他席位 · 独立节点` /
  `本节点` / `不在名册`），非本席卡片隐藏开始会话、培养与立规矩，保留看名片；旧单机 fallback 与旧 DOM
  完全一致。
- **传输不另开 API**：client 在既有 `registerSidebarIdentity` 的 `remote.workspaceFiles.read` 旁读
  `${RUN_BUNDLE_PATHS.collaboration}`（同时消费 `eof`，读失败/截断不喂坏快照），写入 `createViewerSeatsStore`。
  HQ、起步卡、立规默认与 inline-coaching 默认读该 store；默认值仍 `ceo` 仅用于 legacy/未读快照。坏文本
  `applyText` 返回 false、不覆盖上次合法快照。
- **每节点部署补丁**：`dev:team` 为每节点写 `$DSH_HOME/cordis.patch.yml`，把 `agent-preset-registry.default`
  设成 self、仅关闭其他五个公司角色 preset（support presets 保留，worker 子代理仍可用）。Host 在注册
  command 路由前用同一个 `companyPresetIsolationProblem` 校验 `agentPresets.list()`/`defaultId`：
  其他公司角色启用、本席位缺席/损坏或 default 不是 self 时不注册 consult route；S1 keyless 场景再用节点
  RPC 断言两节点的公司角色 roster 都只有 self 且 isDefault=self。精选选角在 roster 只剩 self 时只产出
  本席 option（legacy 紧凑配置仍是 CEO primary + 五席 secondary，不新增模型面）。

## 备选方案

- **新增 host→client `viewerSeats` remote / session projection**：要新 API 生成面与客户端接线；一份
  host-owned 文件 + 既有 workspaceFiles 已够，S2 Hub 仍沿这一通道。否。
- **每个组件自己读文件/自己写六角色位置**：多次读取且三派生漂移；由纯派生 + 单 store 集中。否。
- **多节点仍把六张席位卡都当可开会/可培养**：会把其他席位当本机角色（且本节点 preset 已不存在）；
  非本席仅保留名片与后续信/建议入口。否。
- **不改每节点 preset，只靠客户端过滤**：host RPC 仍能用别的角色建会话，选角外也可绕过；必须用
  preset 关闭 + host roster 断言。否。
- **在 legacy（文件缺失）也渲染位置徽标/隐藏按钮**：违反旧单机 DOM 零差异；只在 multi-node 显示，legacy
  走原路径。否。

## 后果

- 买到：`viewerSeats` 一个快照派生本席/远端/位置与 primarySeat；客户端通过既有 wiring 读文件（仅多一次
  workspaceFiles/read）；HQ 座位墙有位置徽标，其他席位无本机动作；每节点只启用本席公司 preset，host
  与 keyless 场景都断言一致；旧单机无席位文件/disabled 时 DOM 完全相等。
- 付出：`dev:team` 节点 home 下新增生成式 `cordis.patch.yml`，若手工改坏会由 host roster 校验让 consult
  route 不注册；多节点中未配置的席位 position 为 unlisted（显示「不在名册」、无本机动作），显式
  `mode:local` 仍为 local；provider 的 remote/其余 spawn 路由未改，不是「在线/离线」。
  `workspaceFiles.read` 次数由 1 变 2（测试已对齐）。
- 未覆盖：Hub 的在线/离线、其他席位的「提建议」通道与公开计数（S2/S3）；真实模型认证；非 HQ 的 lead 语义
  文案和个别旧 helper 仍以 CEO 为 legacy 默认（本轮只切了 HQ 起步/立规、席位墙、coaching 默认）。
  `viewerSeats` 文本非法时客户端不覆盖上次合法快照（host 路由仍因 companySeats 失败而 fail-closed）。

## 验证

- `tests/lib/company/viewer-seats.spec.ts`：legacy/multi-node/缺失 self 表/坏 JSON；`companyPresetIsolationProblem` 正反例。
- `tests/client/wiring/viewer-seats.spec.ts`：store 迁移/重置/坏文本、roster 只剩 cfo 时 curated 只列 cfo。
- `tests/client/ux/company-hq.spec.ts`：同一 HQ 在“无 store / legacy store”下 innerHTML 相等且无位置徽标；
  multi-node 六卡、cfo self badge、ceo remote badge、缺省 cmo 的 unlisted badge、ceo 无 start、starter 以 primarySeat=cfo 调
  startStarterMotion；`tests/client/company-client-composition.spec.ts` 证明 collaboration.json 经
  workspaceFiles 读入并在 HQ inject 中可读。
- `tests/tools/team.spec.ts`：`teamNodePresetPatch` default/五席 disabled、support 不关；
  `checks/lanes/lib/company-node-scenario.ts` 在真实 dev:team 上对 CEO/CFO 的 `agentPresets/list` 断言。
- 红形态：去掉 multi-node 的徽标条件/self 动作条件 → HQ DOM 用例红；改回 starter 'ceo' → primarySeat
  用例红；去掉节点 patch 或 host roster 校验 → keyless roster 断言/ route 注册失败；去掉 read 的 eof 消费
  → client static audit 红。
- 前置：[S1 值班外壳](2026-12-18-company-node-duty-shell.md) · [companySeats 路由](2026-12-18-company-seats-routing.md)。
