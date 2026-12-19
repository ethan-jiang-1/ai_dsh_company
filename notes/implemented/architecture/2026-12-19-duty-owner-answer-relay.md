# Agent Note: S3 第二档发现与 owner 作答回推——duty attention、文本需本人、Hub notice

Status: implemented

> Owns: `packages/company-pack/src/host/company-node/owner-answer-relay.ts#startOwnerAnswerRelay`
> Pin: `tests/host/company-node/owner-answer-relay.spec.ts`
> Supersedes: 无

关联交付面：[attention-history.ts](../../../packages/company-pack/src/client/contract/attention-history.ts)
（`historyCandidates`）、[attention.ts](../../../packages/company-pack/src/lib/presence/attention.ts)
（`pendingQuestions`）、[duty-shell.ts](../../../packages/company-pack/src/host/company-node/duty-shell.ts)
（`DutyShell` watcher）、[hub-store.ts](../../../packages/company-pack/src/host/hub/hub-store.ts)
（`postNotice`）与对应 spec；本 Note 的 Own 锚点只取其中一条（三边判据），其余为同一决定的交付面。

> （2026-12-19）

前置：[S1 值班外壳](2026-12-18-company-node-duty-shell.md) · [S2 Hub](2026-12-18-company-hub.md)。

## 问题

S1/S2 的 owner 注意力只扫同 cwd 会话，值班盘的 `userQuestions` 与“需本人”文本永远不会出现在
owner 私有工作区；owner 次日作答也无法把后续结论回推给原请求方；查询上下文只在内存里时，重启后
语义更难续上。S3 需要在不新增 Host 协议、不依赖模型必调 `ask_user_question` 的情况下解决
发现与回推，并保持普通跨 cwd 隔离不变。

## 决定

1. **duty 会话跨 cwd 只放行 `question` 注意力。** `historyCandidates` 把 `duty-` 前缀会话列为
   候选；`createMergedAttentionObservable` 只允许其 `question` 项进入合并流，`completion` 等
   仍按原规则过滤。普通会话的 cwd 过滤保持 fail-closed；duty 无前缀/无标题时不会被当作候选。
2. **“需本人”文本线索单独识别。** `pendingQuestions` 在没有结构化 pending 时，对 duty 会话最后
   一轮 completed assistant 文本调用 `dutyNeedsOwnerText`，生成 `kind:'question'` 注意力。
   规则是确定性短语（“需/请/待…本人/owner…决定/签核/批准…”等），非模型判断；owner 之后发消息
   或新的非 completed 回合会清掉旧文本项。结构化 pending 优先，文本项不重复。
3. **作答按 callId 归属。** Duty 事件流记录 `tool/result(pending)` 的 `callId`；`DutyShell` 在
   consult 返回后仍监听该 duty 会话，第一次 `user-question-reply` 新 turn 的 outcome 生成
   `onOwnerAnswer`。全局 `owner-answer-relay` 从 session 事件里按 `ask_user_question.callId`
   找之前的 company-consult（`ownerAnswerOrigin`），并覆盖 Host 重启后 owner 才作答的情况。
4. **回推用 Hub notice，不用等待原 provider。** `postNotice` 写 `kind:'notice'`、`state:'sent'`，
   带 `parentId=consultId` 与 `dedupKey=owner-answer:<consultId>:<callId>` 幂等；新
   `POST /notices`、`POST /messages/:id` 等原消息路由不动。请求方节点 worker 收到 notice 后
   投递为 `company-owner-answer` 的 `user/message` 到 `threadKey` 指向的 live 请求会话；没有
   live 会话时只记警告（不冒写旧会话）。
5. **不新增发现协议。** 发现仍走既有 `session/list` + `remote.session.page` 注意力重建；
   Hub notice 是既有 messages 表的新 kind，不引入新的主机 RPC。

## 备选方案

- **只依靠 `ask_user_question` 投影**：S1 已证真模型会只在最终文本点名需本人；否。
- **只把 duty 会话的 cwd 改成 owner cwd**：会破独立盘锚点与隔离；否。
- **owner 作答后继续让原 provider 等**：part 咨询可能被前端长连/重启割断；S1 已把第二档定为
  notice 回推；否。
- **只保留内存 watcher**：Host 重启后作答就无法找到原 requester；全局事件监听 + callId 追溯
  覆盖重启；否。
- **按最后一个 company-consult 归属**：ask 之后又来新 consult 会串答；按 callId 找 ask 之前
  的 consult；否。
- **给 requester 发一条新的 consult 以唤醒**：会执行模型、产生副作用；只投递 notice 用户消息；
  否。

## 后果

- 买到：owner 不打开值班会话即可在既有注意力/HQ 待办里发现 duty 结构化 pending 与文本需本人；
  owner 作答后 requester 收到带原 consult 关联的 Hub notice；重启后会话仍可凭历史叫回。
- 付出：文本需本人是启发式，可能把一般提到 owner 的句子误标；只有 `duty-` 前缀会话生效；requester
  不在线时 notice 只留 Hub 并警告，不保证再次投递；notice 不自动 ack/清理。
- 未覆盖（后续 S3 片）：四桶“找我的事”完整 UI、签字通知 / 预填本人会话、公司脉搏 UI/节点开关。
  本节点 `request_signoff` 落 `signoffs/<role>.md` 已另见
  [签字记录文件](2026-12-19-signoff-record-file.md)；迁移工具见
  [单机盘按席位迁移](2026-12-19-team-migration-tool.md)。本 Note 只固定发现与 notice 回推的合同。

## 验证

- `tests/client/contract/attention-history.spec.ts` / `tests/client/wiring/attention-source.spec.ts`：
  duty 会话跨 cwd 候选、只放行 question；普通 cwd 隔离用例仍全绿。
- `tests/client/wiring/attention.spec.ts`：duty 文本线索可见、owner 回复后清除、结构化 pending 不重复。
- `tests/host/company-node/duty-shell.spec.ts`：ask pending → owner 稍后作答续跑 → `onOwnerAnswer` 文本与
  归属；`tests/host/company-node/owner-answer-relay.spec.ts`：全局 watcher 在内存 watcher 不在场时
  仍回推，文本回退手动回复也回推。
- `tests/host/hub/hub-store.spec.ts` / `hub-server.spec.ts` / `tests/host/company-node/hub-duty.spec.ts`：
  notice 持久化/幂等/不可 claim/HTTP 认证/worker 回调。
- S3 真 key 认证（10 次，结构化 ask 与文本回退两路）见
  [S3 真 key 认证](../../../_backlog/research/remote-agent-file-collaboration/2026-12-19-s3-real-key-certification.md)。
- `checks/lanes/preset.entry.ts` 的 S3 阶段（真实 dev:team + Hub 三节点 + scripted model）：
  `session/projections.userQuestions.active(continued)` 发现 → `userQuestions/answer` → Hub notice →
  CEO 会话收到 `CFO-OWNER-CONFIRMED`；去掉发现/回推任一环，该阶段即红。
