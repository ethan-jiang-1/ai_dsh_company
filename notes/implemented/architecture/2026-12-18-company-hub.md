# Agent Note: S2 Hub 协议——按 prompt 归属的 claimOrSubscribe、显式 ack 与 cancel

Status: implemented

> Owns: `packages/company-pack/src/host/hub/hub-store.ts#claimOrSubscribe`
> Pin: `tests/host/hub/hub-store.spec.ts`
> Supersedes: 无

> （2026-12-18）

## 问题

S1 直连只有进程内 120s 超时与 per-thread 串行；S2 要把咨询/结果放进单进程 `node:sqlite` Hub，
让节点只出站长轮询，并在请求方重启、结果重投、同线程并发、cancel 迟到时仍不重跑、不串答、
不回旧结果。定稿 §11.3 已点出三个必须写死的冲突：`claimOrSubscribe` 的语义；DSH 没有 provider
request id 时“重试 vs 新问题”；结果 ack 的 at-least-once/at-most-once 边界。消息序号若进
`dedup_key` 就永远不能取旧结果，必须二选一。

## 决定

- **Hub 是独立单进程**：`node:sqlite` 三表 `seats` / `messages` / `docs`，WAL + `synchronous=FULL`
  + `busy_timeout=5000`；HTTP 长轮询（≤25s 回空），节点只出站。`messages` 的 `seq` 是给游标的
  自增主键；对外 id 是 `consult_<hash>`/`result_<hash>`，不拿 seq 当幂等键。schema 可带
  `prompt_hash`/`attempt`/`parent_id`/`claim_token`/`lease_until`/`acked_at` 这些状态列。
- **席位令牌**：每节点一枚随机 Bearer，只把 SHA-256 哈希存 `seats.token_hash`；`seat_epoch` 轮换即
  作废旧令牌（`registerSeat` 禁止显式 `seatEpoch` 小于库内现值，`hub-entry.ts` 重启只初始化缺失席位，
  防止用旧 env 覆写已轮换新 token；显式相等 `seatEpoch` 仍允许幂等覆盖）；`registerSeat` / `claimOrSubscribe` /
  `postNotice` 均校验 `isRoleId`，消息与通知还要求收发席位均已注册且 `from !== to`（BUG-770）；Hub 管理端用独立 `HUB_ADMIN_TOKEN` 的 `POST /seats` 注册/轮换（节点 token 只在
  节点 `$DSH_HOME/.env` 0600，名 `COMPANY_HUB_TOKEN`，不落公司盘）。普通消息/文档请求的 seat
  只从 token 推导，body 不能冒充别人。`collaboration.json` 增可选 `hub{url,companyId,nodeId}`，
  仍是本地快照；Hub seats 是最终权威，离线按最后快照路由。
- **claimOrSubscribe(thread, request)**：输入 `from,to,threadKey,prompt`。`promptHash=sha256(prompt)`；
  查同 `(from,to,threadKey,promptHash)` 的最新 **未 ack** consult（state ∈ pending|claimed|done|failed）。
  有则返回它/订阅，**不新建**（重试）；没有则新建 consult：`attempt = 同键历史条数 + 1`，
  `dedup_key=sha256(companyId|from|to|threadKey|promptHash|attempt)`，`UNIQUE`。同 prompt 在
  ack 或 cancel 之后再来是**新问题**（新 attempt）；不同 prompt 本来就是新问题。这样不用 DSH
  request id，也不用消息序号；`threadKey` 继续取 `request.parent.session.id`（动议 slug 没有可靠
  来源，接受每父根会话一条线程的累积）。**消息序号不进 dedup_key**。
- **状态机**：consult `pending → claimed → done|failed`，`canceled` 可从 pending/claimed 进入；
  `done|failed → acked`。requester 取得终态后显式 `POST /messages/:id/ack`；未 ack 的同 prompt
  重试只会再看到同一终态（不重跑）。采用 **at-most-once 显式 ack**：provider 收到并交出结果后
  ack；ack 成功即不重放，ack 与父会话落盘之间的窗口丢答复需重问（不伪造 at-least-once）。
  provider 对 failed 也 ack（释放同 prompt 的新问题）；ack 之后同 prompt 才会生成新消息。
- **worker 与重启**：worker 用 claim token 从 pending → claimed；同节点重启时把遗留 claimed
  全部标 `failed`（diagnostic「worker restarted mid-turn；请本人重问」），**不重跑**；done/failed
  保留到 requester ack。节点离线时消息留 pending，不把断线当取消。
- **message 级 cancel**：`POST /messages/:id/cancel` 只允许 from seat；对 pending/claimed 置
  `canceled` 并 append 一条 kind=`cancel` 的定向信（目标 worker 可见）；对 done/failed/acked/
  canceled 幂等 no-op，**终态后忽略迟到 cancel**；迟到 result 遇 canceled 也不得覆盖。cancel 不改
  其他 consult/线程，不删消息。
- **docs**：`sharedDocOwner(path)` 是纯归属表（`deliverables/<slug>/drafts/<role>.md`→role；
  `final.md`/`meta.md`→ceo；`signoffs/<role>.md`→role；`kb/<role>/interface.md`→role；公司制度
  `kb/*.md` 与 `kb/<role>/CHARTER.md` 为 host-owned，节点不可 PUT；journal/私有区永不同步）。
  `PUT /docs/<path>` 用 `If-Match: <version>`；不匹配 409 带 currentVersion；owner token 不符 403。
  `GET /docs?prefix=` 列表 + `GET /docs/<path>` 正文；节点同步先 `lstat` 非软链、写投影后记录版本，
  只 pull/push 归属路径。
- **S2 的 timeout 边界**：Hub 模式下 DutyShell 的 turn 等待放宽到 30 分钟（S1 直连仍 120s）；
  provider 不设硬超时，由前台按 updated_at 提示久未答；driver 自身仍有 300s 认证 cap。
- **provider / worker 接线**：S1 直连 route 保留为无 hub 的兼容路径；有 `collaboration.hub` 时
  provider 走 Hub `claimOrSubscribe` + 长轮询，duty-host 走 Hub worker 取件/回结果，不再用
  进程内 HTTP 直连。120s 超时只在 S1 直连；S2 消息本身没有硬超时，前台显示 updated_at 的
  长时间未答；parent signal 在 provider 发布前可 abort，发布后不宣称能取消远端。
- **docs 同步的节点桥**：每个节点对 owner 与 duty 两个公司盘做只读投影拉取；owner 侧只 push
  自己归属的路径；同一路径并发用 If-Match 409，绝不静默覆盖。host 生成的
  `deliverables-index.json`/`startup-options.json`/`exports/` 等不是共享 docs，不进 Hub。
- **`tier1Scope=draft` 按角色可选**：`collaboration.json` 可选 `tier1Scope`（默认 consult-only）；draft
  只额外放行本席 duty 盘 `.dsh-company/deliverables/<slug>/drafts/<self>.md` 的 `write`/`edit`，
  路径由 pre-execute 再校验（`final.md`/meta/其他角色/越界均拒）；`dev:team --draft-roles <roles>`
  只给指定节点写该字段。
- **Hub 单文件备份**：`tools/dev/hub-backup.ts` 用 Node 24 `node:sqlite backup()` 做在线一致性快照
  （包含 WAL 内容，不手抄 `-wal`/`-shm`）；从 `team.json.hub.dbPath` 或 `--db` 找 DB，默认写
  `runtime/deploy/backups/hub-<stamp>.sqlite`（0600）。
- **席位快照以 Hub 为准**：节点 boot 时若 collaboration 有 hub 且 `COMPANY_HUB_TOKEN` 存在，
  `syncHubSeatSnapshot` 调 Hub `GET /seats`，用权威 seats 替换本地 remote seats（跳过 self/未知/
  空 endpoint），保留 hub/tier1Scope；Hub 不可达只告警并保留旧快照；同步在 `registerCompanySeats` 前。
- **公司脉搏（元数据，默认关）**：`HubStore.companyPulse()` 只聚合每席 consult/pending 数与
  `finalDocs` 数（不读正文）；`GET /pulse` 需 seat token，`startHubServer.pulseSeats` 为显式白名单
  （启动时逐项校 `isRoleId`，非法角色启动即拒，BUG-766），缺省/空 = 404 关闭，非白名单席位调用返 403。
  `DSH_HUB_PULSE_SEATS` 可让 dev:team/S4 hub-entry 开启指定席位。

## 备选方案

- **把消息序号放进 dedup_key**：会与“同线程取旧结果”冲突；改用 prompt-hash + ack 代次。否。
- **把 provider 的随机请求 id 当 dedup**：DSH provider 不传 request id，且重试会变新 id；否。
- **at-least-once（结果留到父通知落盘再 ack）**：没有可靠的父会话落盘回调，需偷改 vendor 或猜时序；
  选显式 at-most-once 并写清窗口。否。
- **请求方重启后自动重放所有 pending**：会重跑有副作用的 duty 回合；只允许同 prompt 未 ack 的
  终态回放，in-flight 崩掉标 failed，由人重问。否。
- **把 cancel 当断线/直接删消息**：会误取消其他 consult、无法保证幂等；用定向 cancel 行和
  terminal guard。否。
- **docs 全盘同步或让 Hub 当文件系统**：泄漏 journal/私有草稿，违反 2B；只同步归属白名单。否。
- **Hub 在线状态/心跳塞进模型工具**：不新增模型工具；seats 只服务路由与 UI。否。

## 后果

- 买到：S2 咨询/结果可持久化、可订阅、可 ack、可 cancel；同 prompt 重试不会重跑，不同 prompt/
  ack 后同 prompt 是新问题；节点重启不自动重跑 claimed；docs 版本冲突显式 409。
- 付出：每个 provider 调用多一次 Hub claim + 至少一次 ack；Hub 是额外进程/DB（dev:team 负责）；
  provider ack 之后父会话崩溃的窄窗口丢答复；S2 无 120s 硬超时，需要前台展示久未答；本地
  collaboration 快照可能落后 Hub seats，重启前不能热切路由。
- 未覆盖（后续 S2-C/S3）：`interface.md` 公开计数/勾选标题、UI「找我的事」与签字、在线心跳展示。
  S1 直连认证不包含这些 S2 能力。
- S1 的 120s timeout / 单线程串行 / generation 归档轮转仍是 S1 直连的边界；S2 不复用它们冒充
  持久 claim/ack/cancel。

## 验证

- `tests/host/hub/hub-store.spec.ts`：claimOrSubscribe 重试/新 prompt/ack 后同 prompt、
  UNIQUE、worker claim/recover、cancel terminal guard、result late ignore。
- `tests/host/hub/hub-server.spec.ts`：token→seat 鉴权、长轮询、`If-Match` 409、docs owner 403。
- `tests/lib/company/shared-doc-paths.spec.ts`：归属白名单与私有路径拒绝。
- `tests/host/company-node/provider.spec.ts`：Hub claim→poll→result/failed→ack、缺 token、dispose。
- `tests/host/company-node/hub-duty.spec.ts`：worker claim/result 与重启 claimed→failed 不重跑。
- `tests/host/company-node/hub-docs.spec.ts`：双投影拉取、owner 本地 push、私路径不推。
- `tests/host/fs/safe-file.spec.ts`：只列普通非软链文件、写前祖先软链拒绝。
- `tests/host/company-node/duty-tools.spec.ts` / `duty-agent.spec.ts`：draft 自席路径放行、越界拒绝，
  waterfall 真接线；`tests/tools/team.spec.ts` 与 collaboration parser 覆盖 `tier1Scope` 字段。
- `tests/tools/hub-backup.spec.ts`：打开着 WAL Hub 的在线备份可读且 seat token 仍可鉴权；缺源 DB
  明确报错。
- `tests/host/company-node/hub-seat-sync.spec.ts`：Hub /seats 替换本地快照、鉴权 header、Hub 不可达
  不改文件、无 hub 不 fetch；`tests/lib/company/collaboration-seats.spec.ts` 覆盖纯合并 helper。
- `tests/host/hub/hub-pulse.spec.ts`：默认关闭返回 404；白名单开启只返回元数据（consults/pending/
  finalDocs）且不泄漏 message 正文。
- `checks/lanes/preset.entry.ts` 的 S2 阶段：真实 dev:team 三节点 + Hub + CEO→CFO Hub consult ack +
  docs 同步 3 节点 owner/duty 投影 + stale If-Match 409 + CEO interface.md push。
- 真 key 认证：`tools/dev/company-node-certification.ts --mode s2` 的 draft 模式证据与 driver 修正见
  [S2 真 key 认证](../../../_backlog/research/remote-agent-file-collaboration/2026-12-19-s2-real-key-certification.md)。
- 红形态：去掉 promptHash 匹配→同 prompt 重试新建消息；把 seq 加进 dedup→取旧结果测试红；
  去掉 ack→同 prompt 永远返回旧终态；去掉 terminal guard→迟到 result 覆盖 canceled；
  docs 不加 If-Match→并发 409 测试红；去掉 worker recover→重启重跑用例红。
