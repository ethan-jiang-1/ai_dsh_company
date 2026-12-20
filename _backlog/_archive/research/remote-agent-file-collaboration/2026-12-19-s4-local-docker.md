---
topic: S4-local 六席 Docker 栈与云端 TLS 模板的实跑证据
intent: 记录 2026-12-19 本地 Docker 六席栈的构建/启动/浏览器验证、cloud TLS 模板校验、红绿证据与仍未认证的 S4-cloud 边界
---

# S4-local 六席 Docker 栈与云端 TLS 模板（2026-12-19）

## 范围与结论

- 用户 2026-12-19 将 S4 劈为 **S4-local**（本机 Docker 栈）与 **S4-cloud**（真实主机/TLS/异地/过夜/
  换机/吊销）。本次只完成并验证 S4-local 的部署壳与 cloud 模板校验；**S4-cloud 仍 blocked**。
- 六角色一律一角一节点：CEO、CFO、CMO、VP-Eng、VP-Sales、COO。早先的 3 节点 `dev:team` 只是
  S1/S2 验收子集，不能当 S4-local 默认；本次 compose 已改为六席。
- 部署物独立在 [`tools/deploy/`](../../../tools/deploy/)；cloud 模板在 `tools/deploy/cloud/`，不揉进
  `tools/dev` 或 S1–S3 代码。

## 实跑（本机 Docker Desktop 29.1.3 / Compose v2.40.3）

1. `pnpm exec tsx tools/deploy/prepare-env.ts` → `runtime/deploy/s4-local.env`（0600；随机 token；
   从 dev credentials 读取 `DEEPSEEK_API_KEY`，不打印）。
2. `docker compose --env-file runtime/deploy/s4-local.env -f tools/deploy/compose.yaml config --quiet`
   → 通过。
3. `docker compose ... up -d` → 七个容器全部 Up：
   `company-s4-hub`、`company-s4-ceo`、`company-s4-cfo`、`company-s4-cmo`、
   `company-s4-vp-eng`、`company-s4-vp-sales`、`company-s4-coo`；
   本机端口 3180（Hub）/ 3181–3186（六席），全部绑定 `127.0.0.1`。
4. 六节点日志均出现 `dsh web: http://127.0.0.1:<port>/?token=...`；修正 vendor 自己的 pnpm lock
   安装后，`typert-loader` 缺 `zod` 的告警消失。
5. 用 headless Playwright 打开 CEO 节点（3181）→ 点「高管班子」：六个 `data-hq-seat-position`
   依次为 ceo=self + 五个 remote；DOM 文本分别是「我的席位 · 本节点」与五张
   「其他席位 · 独立节点」。
6. 用 Caddy 2.10 容器执行 `caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`
   → `Valid configuration`。用 cloud override + 占位域名运行 `docker compose config`：
   caddy 仅暴露 80/443，hub/六席的 ports 均为空；六席的 `DSH_NODE_PUBLIC_URL` /
   `DSH_NODE_TRUSTED_HOSTS` 分别指向各自的 `https://<domain>`。

## 红→绿 / 守卫

- 缺省席位语义：先在 `tests/lib/company/viewer-seats.spec.ts` 与
  `tests/client/ux/company-hq.spec.ts` 加断言，实跑红（`expected 'local' to be 'unlisted'`，
  cmo 的 badge 找不到）；再把 multi-node 缺省 position 改为 `unlisted`、加 zh/en 文案与
  `seatPositionKey` 分支后绿（45 tests）。
- `tests/tools/deploy-assets.spec.ts`：临时把 `company-s4-cmo` 容器名改错，spec 红；还原后绿。
  该 spec 钉六席服务/容器名/独立卷/loopback 端口，以及 cloud override 只剩 Caddy 端口、
  六子域名与 `flush_interval -1`。
- `runtime/deploy` 槽位：初版 env 写在 `runtime/s4-local.env`，`runtime-layout` 测试红；把
  env 迁到 `runtime/deploy/s4-local.env` 并登记 `RUNTIME_SLOTS.deploy`、更新
  `docs/contracts/runtime.md` 后绿。
- `pnpm verify` 曾报 `tools/AGENTS.md` 为顶层散件与 `AGENTS.md` 超字节预算；已把 AGENTS.md 加入
  tools 顶层允许项、压缩 AGENTS.md 行并保持 `tools/AGENTS.md` 后 verify 全绿。
- 最终 `pnpm test`：397 files / 4103 tests passed；`pnpm typecheck` / `pnpm lint` 通过。

## 边界（未认证）

- **没有**把本地 Docker 写成 S4 完成：没有真实主机、DNS/ACME 证书、异地浏览器、合盖过夜、
  换机接管或旧设备吊销证据。
- 备份/恢复与接管/吊销目前只有模板/SOP 草稿，尚未在真主机验证；cloud compose 与 Caddy
  只做过配置/语法校验，未起公网服务。
- 本片（S4-local）时点 S2/S3 宽口径附带项未做；随后 [local-extras-checkpoint](2026-12-19-local-extras-checkpoint.md)
  记录已完成 Hub 备份、默认三席、`--restart`、seats 快照、公司脉搏元数据、signoff 文件、迁移工具；
  `interface.md`、四桶完整 UI、签字通知、公司脉搏 UI 仍留 Part 2。

## 备份 / 恢复演练（2026-12-19）

- `bash tools/deploy/backup-local.sh`：停七容器 → 用镜像 tar 打包 13 个命名卷 →
  `runtime/deploy/backups/s4-local-20261219-091315.tgz`（176344B、0600）→ 七容器自动重启。
- `bash tools/deploy/restore-local.sh <archive> --yes`：第一次演练发现“tar 覆盖不删除新增文件”，
  marker 仍在；把恢复改为先清空 13 个卷再解包，重做后 marker 消失、七容器重新 Up。
- 恢复是整卷替换；env 必须是备份当时同一份（token 也在卷内 .env），轮换 token 后需
  `prepare-env.ts` 再重启。
