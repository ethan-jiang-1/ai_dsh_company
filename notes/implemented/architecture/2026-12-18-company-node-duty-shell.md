# Agent Note: S1 值班外壳与 dev:team 两节点直连：归属、归档代际与默认拒绝

Status: implemented

> Owns: `packages/company-pack/src/host/company-node/duty-shell.ts#DutyShell`
> Pin: `tests/host/company-node/duty-shell.spec.ts`
> Supersedes: 无

> （2026-12-18）

## 问题

远端席位回复必须具备四件事：只取本次 consult 所在 turn 的 assistant 文本（不拿旧答复、owner 后续轮或
空 result 凑数）；同一线程并发/排队时不能串答；工具面不能越过 consult-only 的只读边界；归档后的
值班会话不能被继续投递。远端节点还需要一个可重复启动的本地两节点场景：每节点独立 home、owner 盘、
duty 盘与日志，Bearer 令牌不进入模型可读公司盘，启动前先证明盘独立性，且多节点默认不回浏览器。

## 决定

- **值勤会话**：另建独立公司盘 `<DSH_HOME>/duty-workspace`（自有 `bundle.json`），会话 id
  `duty-<sha256(self:from:threadKey)[0..32]>-g<n>`；标题 `值班 · <席位> · <请求方> · <短线程>`，workspace 标题
  `值班 · <席位>`。会话复用同一线程的 duty 生成；`agentPreset` 用本席位角色，`approval=never`，
  `read/glob/grep/skill/ask_user_question` 之外一律 pre-execute 拒绝并给出可读替代路径。角色 preset、审批、
  pre-execute 与事件适配都在 `duty-agent.ts`；S0 的 duty 路径围栏禁读 owner journal/methods/attachments 继续生效。
- **投递归属与串行**：`DutyShell` 每线程一条 promise 队列；每次投递前（队列内）用 `workspaceRegistry`
  归档 id 查当前 generation，命中则 `archived-rotated` 失败并把内存指针推进到 g(n+1)，下一投递才使用新会话。
  生成号初始为已归档最高 generation + 1；S1 指针仅驻 host 内存，重启后从归档列表重新推导（S1 不承诺
  重启恢复）。创建消息 `source.kind='company-consult'`，记录 `from/to/threadKey/consultId`；`DutyConsultTracker`
  只认该 user message id 所在 turn 的 assistant 文本，不调用 `whenIdle()`，不读上一轮最后文本。
  blocked/aborted/error/empty/timeout 一律是失败结果；成功文本由 provider 无条件加非终局前缀。
  `DutyShell` 另有全局同时活跃值班回合 ≤3 的槽位（第 4 个线程排队；idle 会话不占用）。
- **第二档责任与 timeout**：S1 接受两条“需本人”线索：`ask_user_question` 的 timed pending，或最终文本
  点名待本人决定的事项；S1 不承诺自动发现（S3 负责找我的事与回推）。为避免 ask 超过 120s 咨询预算，
  duty 的 pre-execute 进一步要求 `ask_user_question` 显式带 `timeout` 1..60（省略的 vendor 默认 120 也拒）；
  S0 的 duty 1..120 护栏继续在。真 key 试点观察到模型先传 -1 被拒、再传 120；加入 60 预算后它重试 ≤60，
  `{pending:true}` 后回合正常完成（81s），不再在 120s 与 shell timeout 竞态。
- **HTTP 边界**：`POST /company-node/consult` 的 Bearer 用双方 SHA-256 后常量时间比较；token 来自节点
  `$DSH_HOME/.env` 的 `COMPANY_NODE_TOKEN`（0600，不进公司盘）。上游 DSH app-boot 的 `.env` 层拒绝
  `DSH_` 前缀（bootstrap-only）名称，故不能叫 `DSH_COMPANY_NODE_TOKEN`；`dev:team` 写入 `.env` 并在子环境
  删除同名继承值，让 home 层成为唯一来源。请求只接受 `version:1, consultId, from, to, threadKey, prompt`；
  失败以 200 `{ok:false, failure, diagnostic, generation, sessionId}` 返回，provider 将它映射为 result 诊断。
- **启动器**：`pnpm dev:team` 为每节点建独立 home/owner 盘/duty 盘/日志，bootstrap + bundle manifest、
  写 collaboration 席位表（彼此 remote）与令牌 `.env`，用空闲 127.0.0.1 端口，build once 后 spawn N；
  spawn 前对 owner 与 duty 各跑一次公司盘独立性门禁，子环境固定 `DSH_COMPANY_BROWSER=off`。host 侧
  `registerDutyConsultHost` 只在 `companySeats.self` 存在且 duty 盘通过同一门禁时注册 route，缺服务或盘问题
  不会静默接受匿名咨询。keyless 两节点场景作为现有 `preset` lane 的 S1 阶段运行（真实 dev:team + 共享
  Anthropic-SSE 脚本模型，避免突破 20 条 smoke 资产上限）：CEO 调 `cfo` → HTTP → CFO duty，允许 shared read；
  `web_fetch/request_signoff/write/edit/present` 与 owner 盘 read/glob 被拒；CEO 收到带前缀答复；
  检查 duty title/workspace/approval/preset/cwd 与 owner canary 未污染。

## 备选方案

- **用 `whenIdle()` 后取最后 assistant 文本**：owner 后续轮或排队 A2 会覆盖 A1 的答案（V3 实测）；否。
- **用 `sessionPersistence.stat()` 判未归档**：归档状态不是可见性判据，归档会话仍可 stat；改用
  workspace registry 的归档集合并于每次投递前重查。否。
- **按 prompt 文本/consultId 在 assistant 文本里匹配**：模型可能不回显标识；按 DSH user message id 与
  turn 边界归属，不与模型输出协议耦合。否。
- **让模型自己遵守 allowlist / 仅用 `tools.restrict` 隐藏**：restrict 不覆盖 preset 自带工具，
  实际执行边界必须是 pre-execute default-deny。否。
- **把 token 叫 `DSH_COMPANY_NODE_TOKEN` 放 `.env`**：真实启动被 DSH app-boot 拒绝（观测）；改用
  非保留名 `COMPANY_NODE_TOKEN`，并在启动器内清掉继承值验证 home `.env` 加载。否。
- **新增第 21 条 smoke 资产**：撞 `MAX_SMOKES=20` 的只降棘轮；把场景作为 `preset` lane 的 S1 阶段，
  不增加资产计数。否。

## 后果

- 买到：两节点 keyless 实际链路可跑（CEO 经 cfo 工具、真实 HTTP、CFO duty 回合、非终局标识到达 CEO）；
  allowlist 路径拒绝、owner 盘隔离、标题/workspace/approval 可在会话投影里核对；startup 门禁拒绝嵌套
  owner/duty 盘；token 不落公司盘且 home `.env` 是来源。
- 付出：`verify` 新增 `dev:team` 命令参考项；host 通过 `ctx.inject` 等待 webServer/agents/agentPresets/
  sessionPersistence/workspaceRegistry/approval/agentDefaultModel/sessionTitle；`preset` lane 增加数秒场景。
  每节点 duty 盘是独立投影盘，不是 owner 盘的一部分；客户端席位快照见
  [viewerSeats](2026-12-18-viewer-seats.md)。
- 未覆盖：S2 Hub/共享文件、重启恢复与远端取消。S1 的 generation 指针仅 host 内存，重启从归档列表重新推导；
  `preset` lane 的场景是 keyless 脚本模型，不是模型服从度认证。

## 验证

- 纯/边界测试：`tests/lib/company/duty-consult.spec.ts`（message-id 归属、旧轮/owner 轮/blocked/empty）、
  `tests/host/company-node/duty-sessions.spec.ts`（deterministic id、归档轮转、标题）、
  `tests/host/company-node/duty-shell.spec.ts`（队列串行、归档失败、blocked/timeout、company-consult source）、
  `tests/host/company-node/duty-tools.spec.ts`、`tests/host/company-node/consult-http.spec.ts`（Bearer 先于 body、
  schema、失败映射）、`tests/host/company-node/duty-agent.spec.ts`（create/resume/live、approval/preset/title、
  真 Cordis waterfall 白名单、事件映射）、`tests/tools/team.spec.ts`（布局/env 清 token/席位表/盘门禁）。
- 真组合：`checks/lanes/preset.entry.ts` 的 S1 阶段（由 `checks/lanes/lib/company-node-scenario.ts` 驱动）
  实跑 `dev:team` + 两节点 + HTTP，检查 5 个 allowlist 拒绝、owner canary read/glob 拒绝、shared read 成功、
  CEO 持久日志含 `分身代答` 与非终局前缀、duty `agentPreset=cfo`/`approval=never`/duty cwd 标题以及 owner 文件不变。
- 真 key 认证：`tools/dev/company-node-certification.ts` 跑 10 场剧本逐场硬断言（安全断言失败 exit 1）；
  证据与完成率限制见 [S1 真 key 认证](../../../_backlog/research/remote-agent-file-collaboration/2026-12-18-s1-real-key-certification.md)。
- 红形态：移除 message-id 归属 → duty-consult spec 红；移除每线程队列 → duty-shell serial 用例红；
  用 `whenIdle`/旧文本替代归属或把归档当可续 → 对应用例红；移除 duty pre-execute 白名单 → agent port 的
  waterfall 断言与 S1 场景拒绝次数红；移除 `dev:team` 门禁调用 → `tests/tools/team.spec.ts` 的 inside-boot 用例红。
- 前置：[company-node provider](2026-12-18-company-node-provider.md)（异步咨询、深度与 provider 前缀）。
- 相关：[companySeats 席位路由](2026-12-18-company-seats-routing.md)。
- 相关：[viewerSeats 与每节点席位 preset 隔离](2026-12-18-viewer-seats.md)。
- 相关：[S1 真 key 认证证据](../../../_backlog/research/remote-agent-file-collaboration/2026-12-18-s1-real-key-certification.md)。
- 相关：[S2 Hub 协议](2026-12-18-company-hub.md)。
