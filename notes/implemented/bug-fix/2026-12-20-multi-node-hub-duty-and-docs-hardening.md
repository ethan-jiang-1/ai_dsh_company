# Agent Note: 多节点 Hub、值班会话与文档同步加固——吊销即断、权威绑定、有界防崩

Status: implemented

> Owns: `packages/company-pack/src/host/hub/hub-server.ts#assertSeatStillValid`
> Pin: `tests/host/hub/hub-server.spec.ts`
> Supersedes: 无

> （2026-12-20）
> 关联：[2B 协作可靠性加固](2026-12-20-part2-2b-reliability-hardening.md) · [多人协作合同](../../../docs/contracts/multi-human.md) · 第一轮全仓审计 Batch B（`BUG-804, 805, 807, 808, 810, 811, 817, 818, 819, 820, 821, 822, 823, 824`）。

## 问题

第一轮全仓审计在多节点协作主链路上集中暴露出 14 个高危缺口（6 P0 + 8 P1）：

- **Hub 鉴权与租约失效窗口**：`requireSeat` 只在入口鉴权一次，长轮询 `waitForInbox`/`waitForMessage` 与 `readJson` 等待期间席位 token 或 `seatEpoch` 被吊销仍可继续取消息或写入；`expireStaleLeases` 未覆盖读写入口；`dedupKey` 允许空白且未按公司/收发席位隔离；`consult-http` 413 未关连接并重置请求体，请求体读取无超时。
- **跨席位伪造与无端唤醒**：`applySignoffReceipt` 会改写签核人的入站 `signoffRequests` 且不核验 `fromSeat`/`role`；`chairmanPinned` 无 `fromSeat === 'ceo'` 限制；纯文本通知被解为 `owner-answer`；`deliverOwnerAnswerNotice` 不核对出站 `outboundConsults` 也不拒 `duty-*` 目标。
- **值班会话隔离与串话**：Web UI / 外部 `agents.resume` 恢复 `duty-*` 会话时绕过私有 `createSetup()` 护栏；Host 级 `duty-tool-guard.ts` 仅校验 `ask_user_question`（120s/允许省略，与 `duty-tools.ts` 60s 必填冲突）；`dutyDraftWriteProblem` 仅词法 `resolve`；`ownerTextFallbackOrigin` 不在普通轮次清空 `origin` 且误匹配过去时确认，`ownerAnswerOrigin` 跨轮次穿透，`DutyConsultTracker` 不核对 `turn`，`owner-answer-relay` 与 `DutyShell.watchOwnerAnswer` 单槽覆写且缺少 `dispose()`。
- **收件箱、outbox、文档同步与签核锚点**：同 `hubInstanceId` 超 2000 条通知后雪崩重放；`boundCollaborationInbox` 每轮对 7 桶同时 `.slice(1)` 连坐删光小桶；`updateCollaborationInbox` 与 outbox 把损坏/高版本文件静默折空覆写；永久 4xx 通知塞满 outbox；`runWorker` 在 `hubInstanceId` 切换或无进展时微任务空转 OOM；`hub-docs` 未解包 `PUT /docs` 的 `payload.doc`、未在拉取写入前复核本地哈希且 tombstone 清理后阻塞重推；`request_signoff` 忽略 `session.header.cwd` 与写闸、允许子代理覆写人类签核、先弹窗再验 `matchOpenSignoffRequest` 且回扫 8 轮旧消息。

## 决定

1. **Hub 实时复核席位与有界读取**（`BUG-804, 805, 824`）：`requireSeat` 返回 `{ seat, nodeId, seatEpoch, token }`，`assertSeatStillValid` 在长轮询回调与每次 `await readJson` 之后写入前复核；`expireStaleLeases()` 在 `getMessage`/`listMessages`/`claimMessage`/`recoverClaimed` 生效；`postNotice` 与 `POST /notices` 拒空白 `dedupKey` 并以公司与收发席位作作用域；`hub-server.ts` 的 `readJson` 设 30s 超时（超时返回 408，413 通过 `request.resume()` 排空并在 100ms 超时后销毁，未读完请求时发 `connection: close`）；`consult-http.ts` 的 `readLimitedBody` 设 30s 超时（返回 400）并清理监听，413/403/405/400 发送 `connection: close` 且 413 在响应结束后销毁请求流。
2. **通知零伪造与出站 consult 强关联**（`BUG-807`）：`decodeHubNoticePayload` 拒绝无信封前缀的纯文本（`missing-envelope-prefix`）；`applySignoffReceipt` 仅更新出站 `outboundSignoffs` 且校验 `fromSeat === item.toSeat && role === fromSeat`；`chairmanPinned` 仅对 `fromSeat === 'ceo'` 生效；`company-node` provider 在 Hub `POST /messages` 后回调 `onOutboundConsult` 写入内存 `Map` 并尽力落盘 `outboundConsults`；`deliverOwnerAnswerNotice` 拒 `duty-*` 目标且要求匹配已登记 `(consultId, fromSeat, threadKey)`。
3. **值班工具守卫下沉 Host 与防串话**（`BUG-808, 823`）：`registerDutyToolGuard` 挂载全局单调守卫，复用 `duty-tools.ts` 的 `DUTY_ALLOWED_TOOLS`、`tier1Scope`（`dutyDraftWriteProblem` 改走 `resolvePhysicalPath`）与统一 1..60s 必填 `DUTY_ASK_TIMEOUT_MAX_SECONDS`；识别非空 `session?.id` 否则回退 `session?.header?.id`。`ownerAnswerOrigin` 遇 `turn/end` 或非 consult `user/message` 即止，`ownerTextFallbackOrigin` 遇普通用户消息清 `origin`，`dutyNeedsOwnerText` 按分句排除过去时确认且不吞掉含待办指示词的答复；`mapDutySessionEvent` 保留 `turn`（当前 DSH `tool/result` 不含 `message.toolName`，运行时以 `consultTurn` 为主护栏），`DutyConsultTracker` 按 `consultTurn` 过滤挂起结果；`owner-answer-relay` 与 `DutyShell.watchOwnerAnswer` 均按 `callId` 用 `Map` 追踪多答复并补 `shell.dispose()` 接到 `scope.effect`。
4. **持久状态 fail-closed、单调去重与有界退避**（`BUG-810, 811, 818, 819, 820, 821, 822`）：同 `hubInstanceId` 下启用 `seq <= lastNoticeSeq || noticeAlreadySeen`（旧快照无 `hubInstanceId` 时启动游标归零）；`boundCollaborationInbox` 按字节权重每轮仅裁最大桶且优先已结案项；`deliverPendingOwnerAnswers` 逐条隔离异常并立即落盘剔除且清理超 7 天条目；`updateCollaborationInbox` 与 outbox 遇到 `'invalid' | 'unsafe'` 拒写保留原字节；`postHubNoticeDurably` 区分可重试错误（返回 `{ delivery: 'queued' }`）与永久 4xx（抛错不入队，flush 时剔除），outbox 设退避、20 次上限与 7 天 TTL（超限静默丢弃）；`runWorker` 从 `GET /messages` 顶层 `hubInstanceId` 感知切库并重置游标（附 10ms 间隔），无进展时睡 25ms，`recover()` 未成功前退避 `continue` 不拉取/认领新咨询，重试 `claim`/`postResult` 并在 `options.notice` 抛错时不推进游标；provider Hub 模式强制 `timeoutMs` 并在中止/超时时尽力调 `/cancel`；`hub-docs` 解包 `payload.doc`、拉取写前按 `(root, path)` 自身基线复核哈希防 TOCTOU（双根各自独立比对），并在进程内存已记录 tombstone 清理后允许 owner 重建。
5. **签核锚点与子代理保护**（`BUG-817`）：`request_signoff` 阻断 `parentSession`/`origin === 'subagent'`/`delegationDepth > 0` 子代理（对 `duty-*` 跳过落盘/结案，调用入口由 `duty-tool-guard.ts` 上游拦阻）；将 `session.header.cwd` 传入 `resolveCompanySessionRoot` 并校验 `targetWorkspaceWriteBlockReason(root)`；在 `ctx.approval.request()` 前执行 `matchOpenSignoffRequest` 且仅扫最新一轮非空 `user/message`（并校验显式 `requestId` 与 `slug` 一致）；`'cancelled'`/`'unavailable'` 不落盘不结案，`'rejected'` 不覆写已有 `allowed-once`。

## 备选方案

- **仅在 `duty-agent.ts` 复用 live agent 时补挂 `pre-execute`**：被否——若外部路径已直接触发了首个工具调用或以不同生命周期重挂载，私有 hook 无法构成单调边界；改为 Host 级 `tools.guard()` 对所有 `duty-*` 会话生效。
- **保留纯文本 `owner-answer` 兼容以防旧节点断连**：被否——无法区分正常跟进与同行注入唤醒；全部节点统一走 `dsh-notice:v1:` 信封并强绑定 `outboundConsults`。
- **对永久 4xx 通知仍保留在 outbox 等人工排查**：被否——永久 4xx 会无限占据 100 条容量并拖垮正常重试；改为直接抛错且 flush 时清出。

## 后果

- 买到：席位吊销即刻断开长轮询与在途写入；伪造回执/董事长置顶/无端唤醒全链阻断；UI 恢复的 `duty-*` 会话仍受完整白名单与 60s 超时约束；私密轮次不串话、多答复不丢答且无监听泄漏；损坏收件箱/outbox 不再被静默覆写；`hub-docs` 不再丢远端版本号或因 TOCTOU 覆盖本地编辑；签核严格归属当前工作区且人类批准不可被子代理覆写。
- 付出：无 `dsh-notice:v1:` 前缀的旧纯文本 `owner-answer` 会被丢弃；旧版测试里依赖纯文本或 `signoff-receipt` 关闭入站请求的断言已按新契约更新；`postHubNoticeDurably` 在可重试错误排队后返回 `{ delivery: 'queued' }` 而非抛错；`ask_user_question` 在所有 `duty-*` 会话一律要求显式 `1..60s` timeout。
- 未覆盖：跨容器真 Docker / 真浏览器 / 真模型端到端压测不在本批 keyless 门禁范围（Batch C/D/E 分批补齐 UI、preset/gate 与部署/脚本加固）。
- 不改变：`vendor/dsh/` 零字节；单机模式四桶与普通 owner 会话的 `ask_user_question` 默认语义不变。

## 验证

- `pnpm test tests/host/hub/hub-server.spec.ts tests/host/hub/hub-store.spec.ts tests/host/company-node/consult-http-route.spec.ts`：`BUG-804, 805, 821, 824` 负例红→绿。
- `pnpm test tests/host/company-node/collaboration-inbox-store.spec.ts tests/lib/company/collaboration-inbox.spec.ts tests/host/company-node/hub-duty.spec.ts tests/host/company-node/hub-docs.spec.ts tests/host/company-node/provider.spec.ts tests/host/commands/deliverables-command.spec.ts`：`BUG-807, 810, 811, 818, 819, 820, 821, 822` 负例红→绿。
- `pnpm test tests/host/delegation/duty-tool-guard.spec.ts tests/host/company-node/duty-tools.spec.ts tests/host/company-node/duty-shell.spec.ts tests/host/company-node/duty-host.spec.ts tests/lib/company/duty-owner-answer.spec.ts tests/lib/company/duty-consult.spec.ts tests/host/company-node/owner-answer-relay.spec.ts tests/host/commands/signoff-file.spec.ts`：`BUG-807, 808, 817, 823` 负例红→绿。
- 全量 `pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm verify && pnpm notes:audit --strict && pnpm test` 在 Commit 1 前实跑。
