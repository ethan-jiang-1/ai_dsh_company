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
> **下一步（2026-12-20 更新）**：**阻塞（2A S4-cloud）**：等 5 项外部输入（见下「开工前提」）；**Part 2 尚未完全做好，暂不测试、不关闭**。**2B-1..2B-4 已落地**（见下）；**2A S4-cloud 尚未开始/未认证 → 本卡继续挂在 `待落地`（blocked）**。到齐前**暂停 Part 2 的 S4-cloud 验收/认证测试，不用本机 Docker 或未认证模板冒充通过**。新会话接手交接包：[2026-12-19-part2-handoff.md](../research/remote-agent-file-collaboration/2026-12-19-part2-handoff.md)；前置端到端测试卡（已叫停归档）：[2026-12-19-part1-e2e-bug-hunt-plan.md](../_archive/suspended_issues/2026-12-19-part1-e2e-bug-hunt-plan.md)。

Part 1 的本地 Demo 收口证据：[S4-local Docker 栈](../../notes/implemented/architecture/2026-12-19-s4-local-docker-stack.md)。

## 当前状态（2026-12-20）

- **2B 四项（本地闭环）✅ 已落地**：见 [Part 2 Note](../../notes/implemented/architecture/2026-12-19-part2-multi-node-ux-and-collaboration-polish.md)（`feature/remote-multi-role-collaboration`）。
  - [x] `2B-1`：`interface.md` 公开计数与本人勾选标题 + 宿主席位闸（损坏配置 fail-closed）；
  - [x] `2B-2`：「找我的事」四桶完整 UI + 结构化 Hub notice 收件箱（仅 `owner-answer` 唤醒模型）；
  - [x] `2B-3`：签字通知 + 预填本人根会话 + 按动议 `deliverables/<slug>/signoffs/<role>.md` 防覆盖与回执；
  - [x] `2B-4`：公司脉搏节点自愿开关、UI 与 3 节点 Hub 端到端车道。
- **2A `S4-cloud` ⛔ 未开始（blocked，缺外部输入）**：没有用户提供的真实主机 / 域名 / 网络 / 凭据。`tools/deploy/cloud/` 只有**未认证模板**，不得把模板当认证。**Part 2 尚未完全做好**：不能关闭本卡、不能写 `可关闭：是`，也不得把 Part 2 写进 Part 1 的 Demo 完成声明。
- **暂停 Part 2 测试**：外部输入到齐前，**不执行、也不宣称** Part 2 的 S4-cloud 验收/认证测试内容；既有 2B keyless 证据已留档，不再重复跑。
- 预检/审计依据：[S4 上云前置检查与阻塞点](../research/remote-agent-file-collaboration/2026-12-19-s4-preflight.md) · [原生能力审计](../research/remote-agent-file-collaboration/2026-12-19-dsh-native-capability-audit.md) · [cloud 模板前置](../../tools/deploy/cloud/README.md)。

## 开工前提：5 项外部输入（缺一即保持 blocked）

来源：[Part 2 交接包 §4.5](../research/remote-agent-file-collaboration/2026-12-19-part2-handoff.md) + [tools/deploy/cloud/README.md](../../tools/deploy/cloud/README.md)「前置」。

1. **目标云主机与执行环境**：可 SSH 的主机（地址 / 账号 / 密钥授权、OS 版本）、Docker + Compose 可运行、能出网到 ACME，是否允许持久卷；或明确授权可用的 DEV 主机。
2. **域名与 TLS**：`hub.<domain>` 与六个角色独立子域名（`ceo` / `cfo` / `cmo` / `vp-eng` / `vp-sales` / `coo`）DNS A/AAAA 指向该主机、80/443 可达；TLS 方式 = Caddy ACME 邮箱 或 自有证书。**DSH browser-auth 不认 `X-Forwarded-Proto`，不能做路径前缀共域**，必须每席独立 origin。
3. **私有网络边界**：公网只暴露 443（+ ACME 80、运维 SSH），Hub 与节点内部端口（如 3180–3186）不得直接裸露公网；或选择私网方案（Tailscale / WireGuard / VPC）替代公网域名路线。请指定网络形态与地址/端口规划。
4. **生产模型凭据与预算**：`DEEPSEEK_API_KEY` 的注入方式（0600 env 或 secret，不落 Git/日志；不打印）与预算上限。
5. **真实验收窗口与授权**：至少一台真实外部设备/异地网络，能完成「异地浏览器连回、合盖过夜咨询、换机接管、旧设备吊销」的验收窗口；并确认旧设备吊销手段：轮换 `DSH_NODE_TOKEN_*` / `DSH_HUB_TOKEN_*` + 重启容器（是否另接 `device-hub` 见下）。

另需用户确认：部署目录最终定名（保持 `tools/deploy/` 还是迁根 `deploy/`）；参与席位（至少 CEO + CFO，建议 3 席含 CMO）及每席域名/端口规划。

## 恢复顺序建议（S4-cloud，外部输入到齐后再做）

1. 按 [cloud 模板前置](../../tools/deploy/cloud/README.md) 核对：可 SSH 云主机、六席子域名、80/443、Docker + ACME；安全组只放 80/443（+ 运维 SSH）。
2. 复制 `runtime/deploy/s4-local.env` → `runtime/deploy/s4-cloud.env`（token 保持不变、不入 Git），追加 `DSH_ACME_EMAIL`、`DSH_CEO_DOMAIN` … `DSH_COO_DOMAIN`。
3. 部署：`docker compose --env-file runtime/deploy/s4-cloud.env -f tools/deploy/compose.yaml -f tools/deploy/cloud/compose.tls.yaml up -d --build`，先看 `ps` / Caddy 证书日志 / 各 `dsh web:` URL，确认模板健康。
4. **先做 `device-hub` + `remote-connection` 小 spike**（[原生能力审计](../research/remote-agent-file-collaboration/2026-12-19-dsh-native-capability-audit.md)：其设备目录是**内存态**，重启后离线设备行会丢）：在线退登可作快路径；跨重启吊销仍保留 token 轮换 + 容器重启 SOP 为强制兜底，不把重启后的设备列表当持久事实源。
5. 做四项真机硬认证并留脱敏证据：异地浏览器连回六子域名；合盖过夜咨询（一档代答 + 二档挂起）；换机接管（新设备拿到完整状态）；旧设备吊销（旧凭据立即 401）。
6. 回填备份/恢复（Hub `node:sqlite` 单文件 + 节点 home/owner/duty 卷）与 SOP，写 S4-cloud Note；四项验收通过前本卡保持打开。

## 范围

- **2A S4-cloud**：真实主机部署、每节点独立子域名 + TLS、异地浏览器连回、合盖过夜咨询、换机
  接管、旧设备吊销；`device-hub` 源码核证已完成（内存设备目录，重启丢离线行），线上退登作快路径、
  signing-key / seat-token 轮换 + 容器重启 SOP 留作强制兜底，待真云主机验收。
- **2B 后续打磨（已落地，见 [Part 2 Note](../../notes/implemented/architecture/2026-12-19-part2-multi-node-ux-and-collaboration-polish.md)）**：
  - [x] `2B-1`、`2B-2`、`2B-3`、`2B-4`——内容见「当前状态」。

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
在 5 项外部输入到齐、2A 四项真机认证完成之前，本卡保持 `status: 待落地`（blocked），不关闭、不归档。
