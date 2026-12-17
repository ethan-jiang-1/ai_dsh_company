---
status: 已修
severity: P1
opened: 2026-12-18
---

# BUG-756：duty 作用域缺边界：读根继承 owner 的 methods/attachments/wiki，`ask_user_question` 可用 `timeout:-1`，5 个 deny 触发 no-progress 硬停

> 严重级别：P1（重要）｜发现：2026-12-18｜状态：已修｜授权：用户 2026-12-18（RFC 批准 S0 全批）｜审查：agent（独立盲审）— s0-blind-review：B1/B2 cleared；B3 旧 owner Note 更新并互链后无剩余 blocker（2026-12-18）
>
> **留痕**：Note notes/implemented/architecture/2026-12-18-duty-session-boundary.md

## 症状

值班（duty）会话还没有统一的作用域边界，三处机制会把 owner 的权限或失败语义带进值班：

1. `duty-` 会话的 `read` / `glob` / `grep` 继承 owner 的全部只读白名单根，可读 `DSH_HOME/company/methods/`（其他角色方法）、`DSH_HOME/attachments/` 与外置 wiki；S1 验证 V4 已实测 duty 读 methods/attachments。
2. duty 调用 `ask_user_question` 时可传 `timeout:-1`（vendor 合法值 = 无限等待），与值班 120 秒无人在场预算冲突。
3. duty 连续 5 次非豁免工具失败/拒绝会触发 `no-progress` 的 `hardStopPending`，下一次自主 pre-step 直接被 reject；S1 验证 V4 已实测这会把值班答复变成空文本或旧答复。

影响面：S1 值班外壳接入后所有 `duty-` 会话；owner 会话的读根、timeout 与 no-progress 行为不应被改变。

## 运行面

host/fs `workspace-fence.ts`（按 agent 会话选择 allowed roots）· host/delegation `no-progress-gate.ts`（per-agent gate）· host/delegation 新 duty 参数守卫（`tools.guard()`）。测试在真 `ToolRuntime` + 真 `AgentLoop` 测试台跑。

## 复现

```sh
pnpm test tests/host/fs/workspace-fence.spec.ts tests/host/delegation/no-progress-gate.spec.ts tests/host/delegation/duty-tool-guard.spec.ts
```

修复前实跑（Node 24.23.0）关键输出：

```text
× BUG-756：duty 会话不继承 owner 的 methods/attachments/wiki 只读根，投影盘与 pack 公开面仍可读
  AssertionError: duty:.../methods/ceo/m/SKILL.md: expected 'allow' to be 'deny'
× BUG-756：duty 的 ask_user_question 只允许省略 timeout 或 1..120 秒；owner 仍可用 -1
  AssertionError: timeout=-1: expected false to be true
× BUG-756：duty 会话不注册 no-progress 硬停（值班外壳自带超时/限额）
  AssertionError: expected [ Array(1) ] to have a length of +0 but got 1
```

## 根因与证据

1. **没有可被各守卫消费的 duty 身份判据**。S1 设计以 `duty-` 前缀标识值班根会话（S1 验证 V7 同款），但 S0 的围栏/no-progress 只按 company preset 分类，duty 与 owner 共用同一套 roots 和失败计数。
2. **只读白名单是全局常量**：`registerWorkspaceFence` 把 `packReadRoots`、`methodsRoot`、`attachmentsRoot` 与 wikiRoot 无差别拼进每次调用的 `allowedRoots`，没有 owner / duty 分支；V4 的“同节点 owner/duty 对照”已确认放行不是工具名白名单问题。
3. **`timeout:-1` 是 vendor 的合法语义**：`tool-ask-user` 明确允许 `-1` 表示无限等，duty 必须在上层判据里拒绝/钳制；当前 company-pack 没有任何 duty 超时守卫。
4. **no-progress 对 duty 没有例外**：`registerNoProgressGate` 只判断 `isCompanyPolicyPreset`；5 个非豁免 inError/block 调用后一定 arm hard stop，duty 的拒绝流恰好会累积到这个阈值。

红测确认：新增的三组测试当前分别在三处断言失败（见复现）；owner 对照断言保持绿。

## 失败类与同类排查

- **失败类**：13（产品 Agent 副作用合规，`tools.guard()` 硬拦截）＋ 5（模型可见/可用行为边界）。
- **同类排查**：所有按 agent/session 做权限或预算决策的守卫都应按 duty 身份分区；本轮点名 `workspace-fence`、`no-progress-gate` 与新增的 `ask_user_question` 参数守卫。`tool-diet`、`compliance-guards` 等继续对所有公司会话生效，不因 duty 放宽；owner 行为不得变化。
- **边界**：duty 外壳的 120 秒总时限、线程串行与并发上限在 S1 值班 shell 中提供，不由本卡替代；本卡只保证“值班不会因为工具参数/拒绝流获得 owner 权限或提前被判死”。

## 修复方案与范围

- 新增共享纯判据 `isDutySessionId`（`src/lib/company/duty-session.ts`）；`duty-` 是 host 创建值班根会话的持久前缀，其他公司会话不匹配。
- `workspace-fence` 按 session 身份分流：duty 的 `allowedRoots` 只含只读 pack `content/` + `presets/`，保留锚点（投影盘）内读取；排除 methods / attachments / wiki。owner 不变。
- 新增 `duty-tool-guard`：duty 的 `ask_user_question` 只接受省略 timeout（用 preset 的 120 秒默认）或整数 `1..120`；其余（含 `-1`、`121`、非整数）由同步 `tools.guard()` 拒绝且工具不执行；owner 继续遵循 vendor schema。
- `no-progress-gate` 不为 duty agent 注册；值班的信号/超时边界由 S1 shell 承担。
- **不改面**：`vendor/dsh` 零改动；owner 的读根、timeout、no-progress 语义不变；S1 shell 本卡不实现，只提供可复用的边界判据。P1 材料性修复，授权记录在 RFC。

## 已修判定

同一命令下：owner 仍可读 methods/attachments/wiki 并可用 `timeout:-1`；duty 读这三个根被拒、缺省/1..120 秒 timeout 放行而越界值被拒且不执行工具、连续 5+ 次拒绝不产生 no-progress notice 或 hard stop；投影盘与公开 pack 面 duty 仍可读。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence.ts`、`packages/company-pack/src/host/delegation/no-progress-gate.ts`、`packages/company-pack/src/host/delegation/duty-tool-guard.ts`、`packages/company-pack/src/lib/company/duty-session.ts`、`packages/company-pack/src/index.ts` 及对应三份 spec
- 红：修复前 `pnpm test tests/host/fs/workspace-fence.spec.ts tests/host/delegation/no-progress-gate.spec.ts tests/host/delegation/duty-tool-guard.spec.ts` → 3 failed / 32 passed
- 绿：接回 duty 判据与三处消费后 `pnpm test tests/host/fs/workspace-fence.spec.ts tests/host/delegation/no-progress-gate.spec.ts tests/host/delegation/duty-tool-guard.spec.ts` → 3 files / 35 tests passed
- 提交：commit ed6cbaa3
