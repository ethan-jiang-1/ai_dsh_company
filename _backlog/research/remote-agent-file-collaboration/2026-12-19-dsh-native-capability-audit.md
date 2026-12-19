---
topic: DSH 0.3.0-rc.2 原生能力使用审计与 S4-cloud device-hub 机会
intent: 回答“我们是否充分利用 DSH 0.3.0 原生能力”，把已用缝、未用缝与 S4-cloud 旧设备吊销的 device-hub 评估入口说清
---

# DSH 0.3.0-rc.2 原生能力使用审计（2026-12-19）

## 结论

**核心协作路径基本吃到了 0.3.0-rc.2 的原生缝，但不是把 0.3.0 的所有新功能都用满。**
没有另造模型工具、会话/提问系统、文件通道或审批通道；最明显还没用上的相关原生能力是
`device-hub` + `remote-connection` 的浏览器设备目录 / 配对 / 设备退登，正好对应 S4-cloud 的
换机接管与旧设备吊销。

## 已用（有代码/实跑）

| 原生面 | 我们怎么用 |
|---|---|
| `ctx.subagents.registerProvider` + 原生 `tool-subagent` | `company-node` provider；CEO 原 `cfo` 等既有工具不改名、不新增模型工具 |
| agent preset + `agentPreset`/`depthLimit` | 每节点只启用本角色 preset、default=self，provider 真校验 `maxDepth` |
| `session/projections`（`userQuestions.active`） | S3 不开值班会话即可发现 pending / continued 待答 |
| `ask_user_question` timed pending | duty 第二档挂起；owner `userQuestions/answer` 续跑 |
| `session-auto-resume` | 保留原生插件，owner 答后续跑，不重造唤醒 |
| `ctx.approval` + pre-execute 事件 | duty 审批 `never` + 白名单（read/glob/grep/skill/ask_user_question）+ 围栏 |
| `remote.workspaceFiles` / session remote | `viewerSeats`、`collaboration.json`、docs、公司 UI 数据 |
| `node:sqlite`（Node 24） | Hub 三表与单文件在线备份（`tools/dev/hub-backup.ts`） |

## 有意不用（不该硬用）

- **`exec-host-ssh`**：它是远程工具执行 host，不是“一个角色一个常驻 DSH 节点”；不能替代
  `company-node` provider。角色需要自己的常驻会话、home、盘与培养沉淀。
- **`subagent-dsh-sdk` / ACP / Codex provider**：临时在调用方机器起子进程，读调用方盘，不是
  “在 CFO 自己的节点上用 CFO 的数据常驻”；定稿 X-08 已否决。
- **`sidechat`、`computer-use`、`browser-use`、IM 连接器、forge/worktree、PTC/workflow、schedule**：
  多数超出本 RFC 范围，或与多节点安全边界冲突；`browser-use` 在多节点默认关。

## S4-cloud 要补的 device-hub 评估（未集成）

DSH 0.3.0-rc.2 已有 `device-hub`（已认证 Peer ↔ 设备身份、设备目录、在线 presence）和
`remote-connection`（二维码 / 私密链接 / owner 审批配对、设备退登）。Token 认证包也实现
“设备退登时撤销该设备关联的浏览器凭据并关闭连接”。见
[device-hub README](../../../vendor/dsh/packages/host/device-hub/README.zh.md) 与
[remote-connection README](../../../vendor/dsh/packages/client/remote-connection/README.zh.md)。

当前 S4-cloud 仍只有“轮换 seat token / 重启节点”的手动 SOP；在真主机上做 device-hub spike 前
不能宣称旧设备吊销已认证。已知风险（R1 评审记录）：设备目录曾为内存态、退登持久化但重启后可能
找不到旧设备 id；必须用真实主机验证 **重启后的设备列表与退登**，再决定是否替换 token 轮换。

**建议顺序**：S4-cloud 真主机前，先做 device-hub/remote-connection 的只读设计与重启实验；
若可用，用它作为旧设备吊销主路径，token 轮换保留为兜底；若重启后设备 id 丢失，继续当前 SOP。
