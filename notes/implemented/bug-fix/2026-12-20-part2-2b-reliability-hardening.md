# Agent Note: 2B 协作可靠性——按身份而非序号去重，失败显式且状态有界

Status: implemented

> Owns: `packages/company-pack/src/lib/company/collaboration-inbox.ts`
> Pin: `tests/lib/company/collaboration-inbox.spec.ts`
> Supersedes: 无

> （2026-12-20）
> 关联：[Part 2 多节点协作 Note](../architecture/2026-12-19-part2-multi-node-ux-and-collaboration-polish.md) · [后续 Hub/值班/文档加固](2026-12-20-multi-node-hub-duty-and-docs-hardening.md) · [BUG-773..796](../../../_backlog/bugs/README.md) · 第一轮找 bug 计划 `2026-12-20-part2-round1-bug-hunt-plan.md`（research）。

## 问题

2B-1..2B-4 的首版把若干“只在快乐路径成立”的假设当成了不变量：

- 跨节点文档同步的 `syncOnce` 把逐文件推拉放进一个 try/catch；409 后放弃本地编辑、拉回远端覆盖，删除记录被跳过而本地旧副本又推回；`writeTextInside` 的 false 被丢弃。
- 通知去重只靠 `lastNoticeSeq` 单调 + 1：Hub 换库/序号回退后新通知全被跳过，inbox 损坏又会把水位归零导致旧 owner-answer 重放；离线会话的 owner-answer 在水位推进后永久丢失；`postHubNotice` 一遇 5xx 就丢。
- inbox 只有条数上限而无文本/字节上限；`dutySessionId`（一次 generation 会话）被当成一条答复的主键；`duty-correct` 在多个 consult 共享该 id 时永远改第一条；relay 迟答不更新本地 needs-owner 行。
- 签字请求没有 requestId 进入 `request_signoff` 的上下文，同 slug 只匹配 `.find` 第一条；仅记收到的请求，没有 outbound 请求/回执状态；`request-signoff` 在损坏 `collaboration.json` 下仍发出。
- 脉搏刷新把长期 signal 传给 `pullCompanyPulseSnapshot`，覆盖 5s 超时；旧 tick 能在 opt-out 后写回 `enabled:true`；opt-in 拉取失败返回与已落盘 config 相反；opt-out 在 Hub 未确认时仍称成功；403/404 后继续显示旧计数；容器重启的 seed merge 丢掉 `pulseOptIn`。
- `interface.md` 只在四个命令成功路径生成，启动/迁移回填缺失。

## 决定

1. **Hub docs 以 tombstone 和显式冲突为契约**：pull 对 `deleted:true` 删除本地投影，push 不把本地旧副本推回；409 或任意推送失败阻塞该 path 的 pull，保留本地字节并 `onError`；同一份冲突在本地文件改变前不反复 auto-resolve。逐文件 try/catch，任何单文件失败不阻塞其余文档；`writeTextInside` 返回 false 要报告，不再静默成功。
2. **通知以消息身份去重、以持久 Hub 实例身份判纪元**：inbox 增加 `seenNoticeIds`（2000 个上限）与 `hubInstanceId`；`HubStore` 把随机 `instanceId` 持久在 `hub_meta`（同 DB 重启稳定，换库重置），`/messages` 每条消息带 `hubInstanceId`。`routeIncomingHubNotice` 见到不同 `hubInstanceId`（或旧快照没有它）就清空 `seenNoticeIds`/`lastNoticeSeq` 并记新 id，只有同一 epoch 才按 ID 去重；不再用 seq 水位 skip。**边界**：旧 inbox 没有 `hubInstanceId`，无法证明与当前 Hub 同一纪元，首次消息按新纪元保守处理（可能重放旧历史一次；不再用不可靠的 seq 探针）。坏 JSON / 未知 v 状态必须由 `readCollaborationInboxState` 辨为 invalid，route 返回 `false`，hub-duty worker 不推进 cursor 并 100ms 退避重试，不再把坏文件当空快照重放。owner-answer 投递失败（回调返回 false）入 `pendingOwnerAnswers`，duty-host 每 3s `deliverPendingOwnerAnswers` 重试成功才删。`postHubNotice` 对 5xx/传输错误做有界 3 次重试（同 dedupKey，Hub 侧幂等）；最终失败再由 `postHubNoticeDurably` 写入 `.dsh-company/collaboration-notice-outbox.json`（按 dedupKey 去重、最多 100 条），duty-host 每 5s `flushHubNoticeOutbox` 重发；所有 `postHubNotice` 调用点（owner-answer、suggestion/receipt、duty-correction、request-signoff、signoff-receipt）均走 durable。
3. **把 row 身份统一到 consult：** `deriveFourBuckets` 不再按 `dutySessionId` 折叠 `needs-owner`，允许 `escalation` attention 入桶；`duty-correct` 先按 `consultId` 定位，只有唯一 `dutySessionId` 命中才兼容旧输入，多条则明确报 ambiguous；HQ 的 `correctingConsultId` 与 data 属性全部用 consultId。owner-answer relay 也写本地 `dutyAnswered`（保留原 `promptSummary`），与 DutyShell 内存路径同效。
4. **inbox 有界：** `boundCollaborationInbox` 截断所有超 4000 字符的字符串（尾部加 `…`），并在序列化超过 1,000,000 字节时丢弃最旧条目；`writeCollaborationInbox` 统一走该函数；`company-hq` 读失败/截断时显示 `data-hq-inbox-problem` 错误态（四桶为空态），不再把它当正常空态；`workspaceFileExists` 存在性探针区分“缺文件”（正常空态）与“存在但读失败/too-large”（`unreadable` 错误态）。
5. **签字请求的身份与回执可追：** HQ 预填 prompt 增加 `[signoff-request: <requestId>]`；`extractSignoffRequestId` 与 `matchOpenSignoffRequest` 优先按 requestId 命中，否则仅在 slug/line 唯一时匹配；歧义/过期 requestId 返回 `decision:'request-unmatched'`（不写记录、不发回执、不假成功），无关 slug 的本地签字仍可写本地记录。inbox 增加 `outboundSignoffs`，`request-signoff` 成功即记 sent，`signoff-receipt` 同时更新 incoming 与 outbound 的 decided/decision/path；HQ 的桶 4 展示 outbound 列表。`request-signoff` 的 `--slug` 改为尾置（line 之后）并以 `::` 为值边界，parser 拒绝含空格/旧前缀，UI 也发送前校验；损坏 seat table fail-closed。
6. **脉搏三份状态同一状态机：** `pullCompanyPulseSnapshot` 每次都加 5s 超时（组合传入 signal）；`refreshCompanyPulseIfEnabled` 按 workspace 单飞防重入，await 后重读 config（opt-out 后不写），401/403/404 把快照降为 disabled 0；`setCompanyPulseOptIn` 禁用先 Hub 确认，失败返回 `code:'hub-failed'` 不改本地；启用成功但拉取失败仍返回 `enabled:true` 并对齐 pulse 文件为空计数，后续 tick 重试。`seedOrMergeNodeCollaboration` 与 dev:team 的 `seedNode` 重启路径均保留 `pulseOptIn`。
7. **启动回填名片：** `registerCultivation` 的启动恢复阶段按 records 为存在 active adopted 的每个角色幂等写 `interface.md`（沿用同一纯派生与 render），修复升级/迁移前已有 adopted 记录时席位墙无卡片的问题。

## 备选方案

- **用旧的 lastNoticeSeq + 连续性探针（检查 seq 处仍有消息）判同一 Hub**：被否——新 Hub 长到同一 seq 会假命中；改为 HubStore 持久随机 `instanceId` 并随 `/messages` 下发。旧 inbox 没有 instanceId 时无法证明同一纪元，按新纪元保守处理。
- **只用 seenNoticeIds、完全不做旧快照迁移**：会让旧 inbox 升级首轮按新纪元重放历史；接受并写入后果，不假装有足够身份信息。
- **通知只做内存重试、不做持久 outbox**：初版更小，但 Hub 短暂不可达超过重试窗口后 owner-answer/回执仍永久丢；最终加 `hub-notice-outbox`（不存 token，flush 用调用方凭据），按 dedupKey 幂等重发。
- **409 后把远端写入本地冲突副本**：需要新的冲突文件/UI；本轮保留本地字节并停在冲突态，等用户改本地或后续处理，绝不静默覆写。
- **duty-correct 继续只用 dutySessionId**：多 consult 同 session 必然歧义；以 consultId 为主键，唯一 dutySessionId 仅作兼容。
- **脉搏 opt-out 本地先写 false 再 warn**：会出现“本地已关、Hub 仍开”的假成功；改为 Hub 先确认，失败返回错误保持本地 true。
- **在读取 `interface.md` 时按 0 条兜底**：无法补出已有 adopted 计数；改启动回填，并保留“无文件=未生成”的现有读面语义。

## 后果

- 买到：删除与冲突不再被静默吞掉；通知重放/丢失有 ID 去重与持久待投递；同一 duty 会话多条待答可见且可更正；签字可追到唯一请求与回执；脉搏的 consent 不再被旧 tick/重启静默翻面；inbox 不再靠 2 MiB 阈值把四桶清零；旧 adopted 记录升级后有名片。
- 付出：inbox JSON 增加字段并在 1,000,000 字节/4000 字符处有损裁剪（最旧行丢弃）；同 epoch 的 `seenNoticeIds` 上限 2000（超量后旧通知可能被重新处理，属显式边界）；旧 inbox 无 `hubInstanceId` 时升级首轮可能重放历史一次；`postHubNotice` 最多 3 次尝试、增加少量延迟；409 冲突停在本地，需用户改本地或处理冲突——不会自动化合并。
- 未覆盖：outbox flush 仅由 duty-host 的 5s tick 驱动（非多节点上下文只走调用内重试）；3 节点真 Docker / 真浏览器 / 真模型认证档未在本轮重跑（2A S4-cloud 仍 blocked）。
- 不改变：`vendor/dsh/` 零字节；单机分支 DOM 与旧 `/deliverables audit` 行为不变；Hub 协议既有路径不变。

## 验证

- `pnpm vitest run tests/host/company-node/hub-docs.spec.ts tests/host/company-node/hub-docs-errors.spec.ts`：删 tombstone/409/失败隔离后分别红；接回绿。
- `pnpm vitest run tests/lib/company/collaboration-inbox.spec.ts tests/host/company-node/collaboration-inbox-store.spec.ts`：去掉 escalation/consultId/seen ID/bound 或把坏 inbox 当 EMPTY 时对应断言红。
- `pnpm vitest run tests/host/company-node/hub-pulse-sync.spec.ts tests/host/company-node/hub-duty.spec.ts tests/host/company-node/owner-answer-relay.spec.ts`：超时/防重入/回退/重试/relay inbox 各失败分支红→绿。
- `pnpm vitest run tests/host/commands/signoff-file.spec.ts tests/host/commands/deliverables-command.spec.ts tests/client/ux/company-hq.spec.ts tests/host/cultivation/interface-card-and-seat-gate.spec.ts tests/tools/deploy-assets.spec.ts`：requestId/outbound/gate/回填/seed merge 回归。
- `pnpm test`（全量 keyless）与 `pnpm typecheck` / `pnpm lint` / `pnpm verify` 在收口跑（结果见提交与收尾回执）。
