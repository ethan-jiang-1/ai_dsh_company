# Agent Note: 引入 Redis（SET NX EX 锁 + Streams）承担多人写作协作锁与事件流

Status: rejected — 引入 Redis（SET NX EX 锁 + Streams）把唯一事实源劈成两半且属上游两连否的 TTL 租约家族；改以原生 fs-observation-policy + 占位认领 + 版本核对替代

## 问题

多人协作模式下，多个物理人各自打开角色根会话并共享同一份公司工作盘，存在同文件并发覆写、撞 slug 混装、合稿引用旧稿版号与跨根会话缺少实时感知等协作摩擦。若仅靠流程口头约定“同一文件同一时刻一个写者”，缺乏机制化的写入新鲜度守卫与版本对账。

## 提案

在公司插件外引入 Redis 守护进程，由 `company-pack` 暴露锁与事件流工具（`motion_lock` / `motion_event_log`）：用 `SET NX EX` + Lua 释放（及 TTL 续租/fencing）实现跨进程写作互斥锁，用 Redis Streams 维护追加式“谁在何时写了什么”的写作事件流与审计日志，并用 Pub/Sub 或 Hash 辅助变更通知与元数据索引。

## 否决理由与证据

1. **大部分“锁”语义已由 DSH 原生能力覆盖**：`vendor/dsh` 的 `fs-observation-policy` 随 base bundle 常驻激活，提供读后写守卫、`FS_STALE_VERSION` 版本拒写与不存在路径的受保护创建；`fs-local` 提供进程内 per-target 排队锁，而现行多人协作 runbook 为单 `dsh web` 进程多浏览器门，同进程并发已被罩住（2026-10-03 E1 活体实测 4/4 盲写与 stale 拒写成立）。
2. **Redis 锁属于上游两连否的 TTL 租约家族且无法消除外部绕过**：`vendor/dsh` 在 `agent-teams` 与 `cross-process-session-write-lease` 裁决中已明确否决将 advisory ownership 当硬锁以及 TTL 记录式续租锁（续租、崩溃接管、fencing token 在残余竞态下仍可能双写，外部编辑器或非 Redis 写者同样绕过；“虚假互斥比显式告警更危险”）。
3. **Redis Streams 把唯一事实源劈成两半**：DSH 会话日志本身已是带署名的持久追加事件流，公司业务状态与交付物权威住工作盘文件与 git；引入 Redis 既增加独立守护进程与角色工具面开发/运维税，又与“不搞 client/server、不复杂化部署”的既有边界冲突。
4. **生态与先例一致性**：2026-09-29/30 生态扫描未见成熟 Redis 型 DSH 文件协作锁插件；Redis 在 agent 生态的典型定位是 checkpoint/memory 后端，而非共享文件写作锁层。

## 备选方案

- **已采用（R0 满载原生 + 门禁补强）**：在 [multi-human.md](../../../docs/contracts/multi-human.md) 与公司手册明示 `fs-observation-policy` 仅管新鲜度、不管独占且跨进程不闭合的边界；采用 `drafts/<角色>.md` 首行「占位=认领，非出稿」显式化抢注；由 `authorship-audit` 对合稿引用版号与稿面署名版号做机械交叉核对；工作区数据与权威边界收口于 [data-model.md](../../../docs/contracts/data-model.md)。
- **跨进程维护脚本侧串行化（R1(a)）**：若维护脚本确有单机跨进程写冲突，使用 `vendor/dsh` 原生 `dsh-atomic-write`（`wx` 锁 + liveness 接管），不引入外部 daemon。

## 重启条件

同时满足以下条件才可重新打开（仅限排练场 time-boxed 实验，非直接进默认形态）：

1. 真实多人动议中撞上原生方案罩不住的系统性并发损坏（例如单进程内守卫失效、或产品升级为“多机多 home 实时协同写入”且 git/共享盘 + 上游 seam 均无法承载）；
2. 已按上游优先原则核查现行 `vendor/dsh` 与成熟插件生态仍无原生解；
3. 获得用户明确批准引入常驻外部服务（打破“不引入额外 daemon/client-server”的现行边界）。

## 历史出处

- 历史推敲归档卡：[2026-09-29-writing-collab-locks-redis.md](../../../_backlog/_archive/settled_issues/2026-09-29-writing-collab-locks-redis.md)
- 历史落地快照（冻结）：[2026-10-03-redis-r0-native-collab.md](../../../notes/archived/architecture/2026-10-03-redis-r0-native-collab.md)
- 现行活合同：[multi-human.md](../../../docs/contracts/multi-human.md) · [data-model.md](../../../docs/contracts/data-model.md)
