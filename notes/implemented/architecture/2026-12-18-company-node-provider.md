# Agent Note: S1 远端咨询由 company-node provider 异步执行，失败留在 result 且由 provider 写非终局前缀

Status: implemented

> Owns: `packages/company-pack/src/host/company-node/provider.ts#createCompanyNodeProvider`
> Pin: `tests/host/company-node/provider.spec.ts`
> Supersedes: 无

> （2026-12-18）

## 问题

S1 的六个命名席位行在协作模式下路由到 `company-node`。该 provider 不能等待网络再发布 activation，
否则父工具会阻塞；失败不能拒绝 `result`，否则父会话拿不到诊断；`maxDepth` 与 `agentPreset`
必须有 provider 侧检查；非终局标记必须由 provider 写，不能依赖对端或 Hub 的配合。

## 决定

- 注册一个名为 `company-node` 的 external provider，capabilities 为
  `{ agentOptions: false, agentPreset: true, outputSchema: false, depthLimit: true }`，
  `inheritsParentContext` 为 `false`，不声明 continuable；`request.agentPreset` 是目标席位，`self`
  来自 `companySeats`，`threadKey` 为 `request.parent.session.id`。
- `start()` 只做同步前置检查并返回 Run handle，网络在工作流 Promise 中执行；所有拒绝/失败以
  resolved `result` 的 `error` / `aborted` + 自限 diagnostic 返回，不把 token、路径或堆栈写进诊断。
  深度用 `delegationDepthOf(request.parent) + 1 <= request.maxDepth` 检查；render 时缺少
  `maxDepth` 或目标席位不是 remote 都 fail-closed。HTTP 连接采用显式 120 秒 timeout；`dispose()`
  幂等，终态后 no-op。
- 成功时 provider 无条件下发 `[<to> 分身代答 · 非终局]\n` 前缀（已有前缀则不重复）；HTTP 响应只接受
  非空 `{ text: string }`。请求为 `POST /company-node/consult`，Bearer 令牌来自
  `COMPANY_NODE_TOKEN`（S1 `dev:team` 写入各节点 `DSH_HOME/.env` 0600）；不得放进模型可读
  公司盘。不要用 `DSH_` 前缀：DSH app-boot 的 `.env` 层拒绝 bootstrap-only 名称。S1 直连不提供
  重启恢复或发布后的远端取消。
- host 在 `ctx.inject(['subagents'])` 后注册该 provider；注册失败或服务缺席由 preset 挂载面暴露，
  不静默回退本地 spawn。`CompanySeatsService` 因此提供 `self` 与 `remoteSeat()`，但 preset 表达式
  仍只用 `providerFor()`。

## 备选方案

- **每个席位注册一个 provider 名（company-cfo 等）**：五条 preset 行与配置需要额外映射，S2 的 Hub
  也按席位寻址；统一 `company-node` + 请求里的 `agentPreset` 更少派生，否。
- **start 等到 HTTP 完成再返回 handle**：父工具在远端 120 秒内阻塞；且 activation 发布前取消会
  直接 reject 而不是已发布结果，否。
- **失败让 result reject 或省略 diagnostic**：父会话只能看到不透明工具错误，无法提示「远端离线 /
  超时 / 未配置」、「非终局」边界；否。
- **不实现 provider 深度检查，只靠 manager 的 capabilities 校验**：capabilities 只保证行可挂载；
  provider 是对实际 `maxDepth` 的最终执行面，必须自己拒绝超限，否。
- **由 responder 或 S2 Hub 加前缀**：前缀是回答是否具约束力的请求方保护，不能依赖对端实现；否。

## 后果

- 买到：六个命名席位可在不阻塞工具的前提下发起远端咨询；失败统一可读；深度/首字节/前缀与
  token 边界在 provider 一侧有测试；真实 profile 能注册该 provider。
- 付出：新增 `@deepseek-ai/dsh-subagent`、`@deepseek-ai/dsh-llm` 的 peer/dev 依赖；
  host 构建后才进入真挂载；S1 需要 responder/值班外壳才可用；请求与响应仅支持 S1 直连。
- 未覆盖：值班外壳、HTTP 路由、consult→turn 归属、线程串行、generation 归档轮转与 `dev:team`
  两节点启动另见 [S1 值班外壳](2026-12-18-company-node-duty-shell.md)；`viewerSeats`/真 key 认证与
  S2 Hub 不在此 Note。

## 验证

- `tests/host/company-node/provider.spec.ts`：registrar 注册、能力位、HTTP 字段/Bearer、远端前缀、
  离线/403/空文本/缺 token/非 remote、深度拒绝、timeout 与 dispose 幂等。
- `checks/lanes/preset.entry.ts`：真实 company profile 能加载 host 新 provider 并挂载六角色；
  S1 阶段在真实两节点上走过 HTTP 前缀/鉴权/失败映射。
- 红形态：去掉 `maxDepth` 检查或改回阻塞 start，provider spec 对应用例红；移除 host 的
  `ctx.inject(['subagents'])` 注册，真实双节点场景会缺少 provider；改回由 responder 写前缀，
  前缀用例红。
- 前置路由：[companySeats 席位路由](2026-12-18-company-seats-routing.md)。
- 下游值班外壳：[S1 值班外壳](2026-12-18-company-node-duty-shell.md)。
