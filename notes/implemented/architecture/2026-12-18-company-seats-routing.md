# Agent Note: S1 席位路由由 host 的 companySeats 同步服务决定，旧单机保持 spawn

Status: implemented

> Owns: `packages/company-pack/src/host/workspace/company-seats.ts#createCompanySeatsService`
> Pin: `tests/presets/seat-routing.spec.ts`
> Supersedes: 无

> （2026-12-18）

## 问题

远端节点要求 CEO 的五个命名席位工具与 VP-Eng 的 `vp_cmo` 在公司协作模式下改走 `company-node`，
而旧单机公司必须继续走本地 `spawn`。preset 行只有静态 `provider` 时做不到二态；把六行固定成
`company-node` 又会让本地 spawn 语义、continuable 与旧单机行为一起坏掉。席位表还必须由 host 读、
模型不可写，服务缺失或配置坏时不能静默回落 `spawn`。

## 决定

- host 在 workspace 解析后注册同步只读服务 `companySeats`，从 `.dsh-company/collaboration.json`
  读取一次。缺文件或 `enabled:false` 返回旧单机服务（全部 `spawn`）；启用的表按 `agentPreset`
  席位查 `seats`：显式 `remote` 返回 `company-node`，未列或 `local` 返回 `spawn`。服务另提供
  `self`（本节点席位）与 `remoteSeat(seat)`（remote 端点）；坏 JSON、未知角色、非 remote 缺
  node/url、非法 URL、软链/不可读文件都由 `providerFor`/`remoteSeat` 抛错，preset 挂载失败。
- 六条命名席位行（CEO 的 `vp_eng`/`vp_sales`/`vp_cmo`/`coo`/`cfo` 与 VP-Eng 的 `vp_cmo`）加
  `inject: ['companySeats']`，`provider` 写
  `!!js "ctx.get('companySeats')?.providerFor('<seat>')"`。服务缺失时表达式得到 `undefined`，
  非字符串 provider 使挂载失败，不回落 `spawn`。`agentPreset`/`maxDepth` 不变；通用
  `subagent`/`subagent_research`、`subagent_fork` 与 `quality_loop_*` 行保持静态 `provider`。
- `.dsh-company/collaboration.json` 是 host-owned：写围栏按基名/任意深度拒绝角色写入。
  表达式只在 preset 挂载时求值一次，S1 改表要重启/重挂载；S2 改读 Hub 快照缓存时沿用同一
  `providerFor` 接口。
- S1 的两节点开发配置可以只列 remote 席位；未列席位按旧单机 `spawn` 兼容。公司角色之间一律 remote
  是 S1/S4 的部署约束，不靠缺省项静默变成隐私承诺。

## 备选方案

- **六行固定 `provider: company-node`，provider 内部本地 spawn**：本地 provider 不调用 external
  `start`，且会叠加一层 activation/catalog/name 语义；为兼容旧单机改 provider 核心，否。
- **在 preset 表达式里直接读 `collaboration.json`**：绕开 host 的同步服务与 host-owned 文件边界，
  表达式也拿不到 workspace 权威路径；配置坏时只能靠模型可见的异常，否。
- **用环境变量代替席位表**：缺 `self`/多席位/多节点配置，且环境变量无法表达逐席位 remote 路由；否。
- **启用协作表后缺席位即抛错**：会让只配置两节点 remote 席位的 S1 场景整棵 CEO preset 挂不上，
  也会让兼容旧单机的缺省行失去意义；缺席位返回 `spawn`，只有坏配置/缺服务才 fail-closed。
- **每轮会话读一次表以支持热切换**：preset 的 `!!js` 在挂载时求值一次；热切换要另定重挂载机制，
  属 S2，不提前承诺。

## 后果

- 买到：旧单机零行为变化；显式 remote 席位走 `company-node`；六行不需要新增模型工具或改 toolName/
  参数/persona；host-owned 表与 fail-closed 解析避免模型改路由；preset 真实挂载已能解析注入与表达式。
- 付出：服务在 preset 挂载时必须已注册，且必须完成 host 构建；S1 改表需重启/重挂载；未列席位仍
  本地 `spawn`，部署器必须显式列全 remote 席位；S2 的热切换不在此决定。
- 未覆盖：端到端双节点、真 key 与 `viewerSeats`/选角 UI 不在本 Note；`company-node` provider 见
  [company-node provider](2026-12-18-company-node-provider.md)，值班外壳见
  [S1 值班外壳](2026-12-18-company-node-duty-shell.md)。

## 验证

- `tests/presets/seat-routing.spec.ts`：旧单机六个席位 `spawn`、协作表 remote 全部 `company-node`、
  通用调研行仍 `spawn`、六行 `inject`/表达式形状、服务缺失得 `undefined`、坏服务异常传播。
- `tests/host/workspace/company-seats.spec.ts`：真实临时公司盘的缺失/remote/坏 JSON/软链。
- `tests/lib/company/collaboration-seats.spec.ts`：enabled/self/seats/remote 形状与未知席位 fail-closed。
- `tests/host/index/host-composition.spec.ts`：host 组合注册与 dispose 摘除 `companySeats`。
- `tests/host/fs/workspace-fence-rules.spec.ts`：`collaboration.json` 任意深度/大小写为 host-owned。
- 真挂载：`checks/lanes/preset.entry.ts` 走 company profile 挂载六角色与 support preset；缺 host 服务时
  报 `waiting for companySeats`，服务接线后全量挂载通过。
- 红形态：去掉六行 `inject` 或把表达式改回静态 `spawn` ⇒ seat-routing spec 红；移除 host
  `registerCompanySeats` ⇒ preset.entry 报 `waiting for companySeats`；移除 host-owned 名单 ⇒
  workspace-fence-rules spec 红。

## 相关

- 下游 provider：[company-node provider](2026-12-18-company-node-provider.md)。
- 下游值班外壳：[S1 值班外壳](2026-12-18-company-node-duty-shell.md)。
