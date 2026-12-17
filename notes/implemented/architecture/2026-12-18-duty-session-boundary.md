# Agent Note: 值班会话以 host 定义的 duty 身份收窄读根、等待上限与 no-progress

Status: implemented

> Owns: `packages/company-pack/src/lib/company/duty-session.ts#isDutySessionId`
> Pin: `tests/host/delegation/duty-tool-guard.spec.ts`
> Supersedes: 部分 notes/implemented/architecture/2026-12-01-workspace-read-fence.md

> （2026-12-18）

## 问题

远端协作要让「本人不在时，其他高管问到值班分身」成立。值班会话如果不与 owner 会话分层，
就会继承 owner 的只读白名单（`methods/`、`attachments/`、wiki）、接受模型的无限等待参数，
并因模型侧连续 5 次工具拒绝被 `no-progress` 硬停。S1 验证 V4 已实测：

- 同节点 owner/duty 对照中，duty 可读 `DSH_HOME/company/methods/` 与 `DSH_HOME/attachments/`；
- `ask_user_question` 的 `timeout:-1` 在 vendor schema 中合法，duty 会无限占住请求方；
- 连续 5 个非豁免 deny 触发 hardStop，值班回合被拒后没有可读答复。

这是 S0 的机制前置：只靠 duty prompt 或未来值班外壳里的“记得别读”不构成边界，必须在
共用工具守卫层生效。

## 决定

**duty 身份 = host 创建的值班根会话 id 的 `duty-` 前缀；所有守卫消费同一个
`isDutySessionId` 判据，对 duty 只收窄权限，不授予 owner 权限。**

该判据在 `src/lib/company/duty-session.ts` 定义，三处消费：

1. **工作区围栏**：duty 的只读白名单只保留 pack 公开面（`content/`、`presets/`）与自身锚点
   （S1 的共享投影盘）；`methods/`、`attachments/`、外置 wiki 归 owner。本角色方法只经角色
   preset 的 `skill` 装载；owner 行为不变。
2. **`ask_user_question` 参数守卫**：duty 可以省略 timeout（使用 preset 的 120 秒默认）或传
   整数 `1..120`；`-1`、`0`、超出 120 秒与非整数在工具执行前拒绝。这与 provider 的 120 秒
   咨询预算同轴，owner 继续遵循 vendor 语义。
3. **no-progress**：不为 duty 注册 per-agent 硬停；连续拒绝由值班外壳的超时/串行上限收口，
   不把 duty 回合提前判死。owner/support preset 的现有 no-progress 行为不变。

前缀不是 host 凭据：普通会话即使带 `duty-` 前缀，也只会被收窄读根、等待时间与失败闸，
不会获得额外权限。S1 外壳创建确定性 `duty-<hash>-g<n>` id 时必须复用同一判据，并确认
duty 派生的 subagent/fork 会话不会因非 `duty-` 前缀而继承 owner 读根。

## 备选方案

- **只在值班 prompt 里禁止读 methods/attachments、禁止 `timeout:-1`**：模型不服从即失效，
  且 V4 已证明工具名白名单不等于读根白名单；否。
- **为 duty 单独挂一整套 duty preset / 专用工具**：要复制角色人格、skill 装载和工具面，模型
  面与维护面都增厚；`duty-` 身份 + 共用守卫已足以让同一角色在值班模式收窄，否。
- **仅靠工具名白名单**：`read`/`glob`/`grep` 是正常工具，白名单只能放行工具名，不能区分
  owner 的 `methods/` 与 duty 可读的投影盘；否。
- **允许 `timeout:-1`，由外层定时器取消**：外层 `whenIdle` 不取消当前 turn，且 120 秒后的
  迟到继续会占住真实会话；在工具参数入口拒绝更窄、更确定，否。

## 后果

- 买到：duty 不再意外继承 owner 的私有读根；无人值守的等待有确定上限；模型拒绝流不会先把
  值班回合判死。三者都能在不新增模型工具、不改 `vendor/dsh` 的前提下成真。
- 付出：duty 本角色方法只能经 `skill` 读取，不能直接 `read` 方法目录；值班等待超过 120 秒
  会被拒绝而不是挂起，需由 S1 外壳把待答呈现为 pending；no-progress 豁免把“值班不无限空转”
  的责任明确交给 S1 外壳，S0 尚未拥有该外壳。
- 未覆盖：S1 值班外壳、线程串行、并发/常驻上限、回答归属与归档轮转不在本决定内；S1 必须
  使用同一 duty 判据生成/复用会话，并验证派生 subagent 的读根归属。

## 验证

- `tests/host/fs/workspace-fence.spec.ts`（owner/duty 读根对照、投影盘与 pack 公开面放行）
- `tests/host/delegation/no-progress-gate.spec.ts`（duty 不注册硬停）
- `tests/host/delegation/duty-tool-guard.spec.ts`（duty timeout 1..120、owner `-1` 仍放行、被拒不执行）
- 红形态：去掉 duty allowed-roots 分流、去掉 `dutyToolDenyReason`、或去掉 no-progress 的 duty
  跳过分支，对应 spec 即红。
- 相关旧决定：[工作区读围栏](2026-12-01-workspace-read-fence.md) ·
  [工作区不可变锚点与逐段物理路径](2026-12-05-workspace-anchor-and-physical-path-guards.md)。
