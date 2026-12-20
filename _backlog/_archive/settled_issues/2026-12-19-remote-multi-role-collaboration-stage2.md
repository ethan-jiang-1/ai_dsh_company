---
status: 已结
opened: 2026-12-19
---

# 推敲：远端多角色协作 Part 2（本地闭环与容器化就绪收口；2A 上云拆出独立卡）

> 立卡：2026-12-19 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审，BLOCKERS: 0；2026-12-21 用户显式批准选项 B：将已完成的本地阶段清账归档，未启动的 2A S4-cloud 拆出独立新卡）
>
> **结论/去向**：note — [Part 2 UX 与协作打磨](../../../notes/implemented/architecture/2026-12-19-part2-multi-node-ux-and-collaboration-polish.md) · [部署/轮换/备份/容器构建加固](../../../notes/implemented/bug-fix/2026-12-20-deploy-tls-rotation-and-backup-hardening.md) · [Docker 验证分档与分层缓存](../../../notes/implemented/architecture/2026-12-21-docker-verification-tiering-and-build-caching.md)（原 2026-12-18 RFC 仍保留于 [proposed RFC](../../../notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md)；未启动的 2A S4-cloud 真主机上云认证拆出至 [2026-12-21-s4-cloud-remote-deployment-certification.md](../../issues/2026-12-21-s4-cloud-remote-deployment-certification.md)）
>
> **阶段**：Part 2 本地收口。Part 1（本地 Demo）见 [Part 1 本地 Demo](./2026-12-17-remote-multi-role-collaboration.md)；Part 3 / 2A（S4-cloud 真主机上云认证）见独立活跃卡 [2026-12-21-s4-cloud-remote-deployment-certification.md](../../issues/2026-12-21-s4-cloud-remote-deployment-certification.md)。
> **批准/切分**：2026-12-18 用户批准 RFC；2026-12-19 切分为 Part 1 与 Part 2；2026-12-21 用户显式批准选项 B，将「2B 四项 + 2026-12-20 累计 59 张缺陷卡（2B 第一轮 BUG-773..796 共 24 张 + 全仓审计 Batch A–E BUG-797..831 共 35 张）全量清零 + S4-local 容器化就绪」作为本卡收口归档，把未启动的 `2A S4-cloud` 真主机上云认证拆成独立活跃卡。

Part 1 的本地 Demo 收口证据：[S4-local Docker 栈](../../../notes/implemented/architecture/2026-12-19-s4-local-docker-stack.md)。前置端到端测试卡（已叫停归档）：[2026-12-19-part1-e2e-bug-hunt-plan.md](../suspended_issues/2026-12-19-part1-e2e-bug-hunt-plan.md)；交接包：[2026-12-19-part2-handoff.md](../../research/remote-agent-file-collaboration/2026-12-19-part2-handoff.md)。

## 当前状态（2026-12-21 收口）

- **2B 四项（本地闭环）✅ 已落地**：见 [Part 2 Note](../../../notes/implemented/architecture/2026-12-19-part2-multi-node-ux-and-collaboration-polish.md)。
  - [x] `2B-1`：`interface.md` 公开计数与本人勾选标题 + 宿主席位闸（损坏配置 fail-closed）；
  - [x] `2B-2`：「找我的事」四桶完整 UI + 结构化 Hub notice 收件箱（仅 `owner-answer` 唤醒模型）；
  - [x] `2B-3`：签字通知 + 预填本人根会话 + 按动议 `deliverables/<slug>/signoffs/<role>.md` 防覆盖与回执；
  - [x] `2B-4`：公司脉搏节点自愿开关、UI 与 3 节点 Hub 端到端车道。
- **2026-12-20 累计 59 张缺陷卡 ✅ 全量清零**：2B 第一轮（`BUG-773..796`，24 张）与全仓审计 Batch A–E（`BUG-797..831`，35 张）已全部修复、经独立盲审并归档至 `_backlog/_archive/fixed_bugs/`（[`_backlog/bugs/`](../../bugs/README.md) 活跃缺陷 = 0）。
- **S4-local 容器化与长期分档验收 ✅ 已落地并实跑通过**：
  - `tools/deploy/` 完成轮换/吊销 CLI、Caddyfile HSTS 与 `; Secure`（`caddy:2.10` `caddy validate` + `caddy adapt` 通过）、原子备份/恢复与 `dev:team --restart` 加固（[加固 Note](../../../notes/implemented/bug-fix/2026-12-20-deploy-tls-rotation-and-backup-hardening.md)）；
  - `Dockerfile` 频率分层与 BuildKit pnpm cache mount、本地/云端 `restart` 策略解耦、统一分档入口 `tools/deploy/verify-docker.ts`（`--quick` / 增量 / `--no-cache`）、非阻塞 `pre-push` 提醒与窄路径 `ubuntu-latest` CI（`.github/workflows/docker-smoke.yml`）已落地并经真实 Docker Desktop 验证与盲审（[分档缓存 Note](../../../notes/implemented/architecture/2026-12-21-docker-verification-tiering-and-build-caching.md)）。
- **2A `S4-cloud` ⛔ 未开始，已拆出独立卡**：没有用户提供的真实云主机 / 域名 / 网络 / 凭据；本卡归档**不代表** `S4-cloud` 已认证，未完成项全部迁至 [2026-12-21-s4-cloud-remote-deployment-certification.md](../../issues/2026-12-21-s4-cloud-remote-deployment-certification.md)。
- 预检/审计依据：[S4 上云前置检查与阻塞点](../../research/remote-agent-file-collaboration/2026-12-19-s4-preflight.md) · [原生能力审计](../../research/remote-agent-file-collaboration/2026-12-19-dsh-native-capability-audit.md) · [cloud 模板前置](../../../tools/deploy/cloud/README.md)。

## 范围

- **本卡结案范围**：
  - **2B 后续打磨（已落地）**：`2B-1`、`2B-2`、`2B-3`、`2B-4`；
  - **2026-12-20 累计 59 张缺陷卡（`BUG-773..796` 24 张 + Batch A–E `BUG-797..831` 35 张）修复与归档清零**；
  - **S4-local 容器化就绪**（干净构建、`BUG-815` 真容器验收、`verify-docker.ts` 分档与窄路径 Linux CI 模板）。
- **已拆出（不在本卡关闭声明内）**：**2A `S4-cloud`** 真实主机部署、六席独立子域名 + TLS、异地浏览器连回、合盖过夜咨询、换机接管、旧设备吊销与 `device-hub` 小 spike——唯一归属卡为 [2026-12-21-s4-cloud-remote-deployment-certification.md](../../issues/2026-12-21-s4-cloud-remote-deployment-certification.md)。

## 验收标准

| 面 | 命令 / 证据 | 断言 | 红形态 |
|---|---|---|---|
| `interface.md` | 席位墙/培养页场景 | 显示公开计数；本人勾选标题后才公开；不公开 journal/正文 | 未勾选标题泄漏或计数错误 → 红 |
| 四桶 UI | S3 keyless + 真浏览器 | 待答、夜里代答、同事建议、指名签字四桶可见且可追到来源 | 缺桶/无来源/误唤醒 → 红 |
| 签字通知 | S3 场景 | notice → 本人根会话预填 → 本地签字 → 文件同步回请求方 | 无通知/签错节点/文件不同步 → 红 |
| 公司脉搏 | Hub + UI 场景 | 默认关；节点自愿开启后只显示元数据 | 默认开启或泄漏正文 → 红 |
| S4-local 与缺陷清零 | `pnpm verify` + `pnpm exec tsx tools/deploy/verify-docker.ts` | `_backlog/bugs/` 活跃清零；容器构建/产物/首屏/Caddy 校验通过 | 任一门禁红或容器验收失败 → 红 |

## 关闭条件

按 2026-12-21 用户显式批准的选项 B 边界切分：`2B-1..2B-4` 全部落地、2026-12-20 累计 59 张缺陷卡（`BUG-773..796` + Batch A–E `BUG-797..831`）全部修复归档、S4-local 容器化就绪并通过真容器验证、且 `2A S4-cloud` 真主机上云认证已独立拆出为活跃卡 [2026-12-21-s4-cloud-remote-deployment-certification.md](../../issues/2026-12-21-s4-cloud-remote-deployment-certification.md)，本卡满足关闭条件并归档。

## 落地证据

- 改了哪些系统面（路径）：
  - `packages/company-pack/src/host/company-node/`、`packages/company-pack/src/host/hub/`、`packages/company-pack/src/client/`
  - `tools/deploy/Dockerfile`、`tools/deploy/compose.yaml`、`tools/deploy/cloud/compose.tls.yaml`、`tools/deploy/cloud/Caddyfile`、`tools/deploy/rotate-seat-tokens.ts`、`tools/deploy/verify-docker.ts`、`tools/lib/dev/docker-verify.ts`
  - `checks/pre-push-surfaces.ts`、`tools/lib/core/asset-lanes.ts`、`.github/workflows/docker-smoke.yml`
- 实跑命令与结果：
  - `pnpm verify`（58/58 门 PASS，`dist-freshness` 按常态 SKIP；含 `fix-evidence ×119`、`guard-red-record ×886`、`backlog-liveness`）
  - `pnpm notes:audit --strict`（PASS，零收据、零状态不符）
  - `pnpm exec tsx tools/deploy/verify-docker.ts --quick`（0.9s PASS）与 `pnpm exec tsx tools/deploy/verify-docker.ts`（分层冷建 638.0s PASS、业务改动增量重建 15.6–16.7s PASS）
  - `pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test`（Batch A–E 及 `BUG-815` 具名守卫补齐后均通过；详见各批次提交记录）
