---
status: 待落地
opened: 2026-12-19
---

# 推敲：远端多角色协作 Part 2 — 远端上云与后续打磨

> 立卡：2026-12-19 ｜ 状态：待落地 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：否
>
> **阶段**：Part 2/2。Part 1（本地 Demo）已收口：[Part 1 本地 Demo](../_archive/settled_issues/2026-12-17-remote-multi-role-collaboration.md)。
> **结论/去向**：rfc — [2026-12-18-remote-multi-role-collaboration.md](../../notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md)
> **批准/切分**：2026-12-18 用户批准 RFC；2026-12-19 用户把工作切成 Part 1 本地 Demo 与 Part 2 远端/后续打磨。Part 1 收口后不再继续加本地功能，Part 2 等第二阶段指令。
> **下一步**：按用户 2026-12-19 启动指令推进 2B 四项本地闭环；2A S4-cloud 仍等用户提供真实主机/网络/凭据。新会话接手交接包：[2026-12-19-part2-handoff.md](../research/remote-agent-file-collaboration/2026-12-19-part2-handoff.md)；前置端到端测试卡（已叫停归档）：[2026-12-19-part1-e2e-bug-hunt-plan.md](../_archive/suspended_issues/2026-12-19-part1-e2e-bug-hunt-plan.md)。

Part 1 的本地 Demo 收口证据：[S4-local Docker 栈](../../notes/implemented/architecture/2026-12-19-s4-local-docker-stack.md)。

## 问题与期望结果

Part 1 已在本机形成可 Demo 的六席协作栈。Part 2 要解决真实上云与剩余打磨：在用户提供的
真实主机/域名/网络/凭据上完成 S4-cloud 认证；同时补齐 Part 1 未做的公开名片、四桶 UI、
签字通知与公司脉搏 UI 等后续打磨。

## 范围

- **2A S4-cloud**：真实主机部署、每节点独立子域名 + TLS、异地浏览器连回、合盖过夜咨询、换机
  接管、旧设备吊销；`device-hub` 源码核证已完成（内存设备目录，重启丢离线行），线上退登作快路径、
  signing-key / seat-token 轮换 + 容器重启 SOP 留作强制兜底，待真云主机验收。
- **2B 后续打磨（已落地，见 [Part 2 Note](../../notes/implemented/architecture/2026-12-19-part2-multi-node-ux-and-collaboration-polish.md)）**：
  - [x] `2B-1`：`interface.md` 公开计数与本人勾选标题 + 宿主席位闸（损坏配置 fail-closed）；
  - [x] `2B-2`：「找我的事」四桶完整 UI + 结构化 Hub notice 收件箱（仅 `owner-answer` 唤醒模型）；
  - [x] `2B-3`：签字通知 + 预填本人根会话 + 按动议 `deliverables/<slug>/signoffs/<role>.md` 防覆盖与回执；
  - [x] `2B-4`：公司脉搏节点自愿开关、UI 与 3 节点 Hub 端到端车道。

## 验收标准

| 面 | 命令 / 证据 | 断言 | 红形态 |
|---|---|---|---|
| S4-cloud | `pnpm verify` + 真实主机部署 + 异地浏览器认证档 | 异地浏览器连回；合盖过夜咨询；换机接管；旧设备吊销 | 任一不可达/旧设备仍可用 → 不通过 |
| `interface.md` | 席位墙/培养页场景 | 显示公开计数；本人勾选标题后才公开；不公开 journal/正文 | 未勾选标题泄漏或计数错误 → 红 |
| 四桶 UI | S3 keyless + 真浏览器 | 待答、夜里代答、同事建议、指名签字四桶可见且可追到来源 | 缺桶/无来源/误唤醒 → 红 |
| 签字通知 | S3 场景 | notice → 本人根会话预填 → 本地签字 → 文件同步回请求方 | 无通知/签错节点/文件不同步 → 红 |
| 公司脉搏 | Hub + UI 场景 | 默认关；节点自愿开启后只显示元数据 | 默认开启或泄漏正文 → 红 |

## 关闭条件

Part 2 的全部验收标准通过（S4-cloud 需要真实主机认证），并留下对应 Note、证据与
用户确认的收口记录；在此之前不得把 Part 2 写进 Part 1 的 Demo 完成声明。
