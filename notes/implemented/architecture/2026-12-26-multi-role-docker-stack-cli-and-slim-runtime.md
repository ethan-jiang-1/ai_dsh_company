# Agent Note: S4-local 多席位栈 CLI、两阶段瘦身运行时与主文档入口

Status: implemented

> Owns: `tools/deploy/stack.ts`
> Pin: `tests/tools/docker-stack.spec.ts`
> Supersedes: 部分 notes/implemented/architecture/2026-12-21-docker-verification-tiering-and-build-caching.md（将单阶段 Dockerfile 升级为两阶段 bookworm -> bookworm-slim 运行时镜像，保留分层缓存与验证分档口径）
> （2026-12-26；其中两阶段 runtime 镜像拷贝策略已被 [notes/implemented/architecture/2026-12-26-lean-docker-runtime-and-sim-zone.md](./2026-12-26-lean-docker-runtime-and-sim-zone.md) 部分取代，收敛为 `dsh-python-runtime-closure` 单份生产闭包）

## 问题

S4-cloud 远端上云认证于 2026-12-26 挂起（明确暂不做本地 Caddy 自签 TLS 或局域网/Tailscale 过渡暴露壳），本地多角色 Docker 栈（S4-local）仍有三处日常使用与交付摩擦：

1. **多席位操作繁琐且易误泄 token**：按需仅起核心 2–3 席需要手拼 `docker compose` 参数，查多席位登录 URL 需逐个容器 `docker logs | grep 'dsh web:'`（容器重启后还存在多条过期 `dsh web:` 行），且直接复制终端日志容易误泄明文 `?token=`。
2. **单阶段运行镜像偏重且残留编译工具链**：`tools/deploy/Dockerfile` 直接在 `node:24.23.0-bookworm` 上编译并运行，把完整 Debian 开发基座、`build-essential`、`musl-tools`、构建缓存与 `.tsbuildinfo` 全留在最终镜像里。
3. **缺少主文档导航入口**：多角色 Docker 用法仅存在于 `tools/deploy/README.md`，根 `README.md` 未给出指路指针。

## 决定

在保持「一镜像、一角一独立容器、13 个命名卷、`compose.yaml` 零 TLS」架构不变量的前提下，一次落齐三切片：

1. **多席位薄操作入口（`tools/lib/dev/docker-stack.ts` + `tools/deploy/stack.ts`）**：
   - 纯逻辑模块 `tools/lib/dev/docker-stack.ts` 复用 `TEAM_COMPANY_ROLE_IDS` / `TEAM_DEFAULT_ROLES` 单源角色表，提供 `up` / `down` / `status` / `urls` 参数解析与校验（非法动作、未知席位、互斥 flag 一律 fail-closed）。
   - `up` 支持 `--seats all|core|<role1,role2>`（`core = ceo,cfo,cmo`），始终前置 `hub` 服务以配合 `service_healthy`，并支持 `--dry-run` 与缺失 `.env` 时的快速失败提示；`down` 永远不传 `-v`/`--volumes`，保护 13 个持久化卷。
   - `urls` 遍历目标席位容器运行状态，从容器日志中严格提取**最后一条** `dsh web:` URL（避免跨重启读到旧进程 token），默认将 `?token=` 脱敏为 `<redacted>`，仅在显式传入 `--show-token` 时向终端输出可点击登录链接（绝不落盘）。
2. **两阶段瘦身 `Dockerfile`（`builder` → `runtime`）**：
   - `builder` 阶段沿用 `node:24.23.0-bookworm` 与原有按变更频率分层 + BuildKit pnpm cache mount，完成 `vendor-runtime`、`native/system`（`landlock-run` + `system.node`）与 `setup.ts --step pack && --check`，并清理 `.tsbuildinfo`。
   - `runtime` 阶段切到 `node:24.23.0-bookworm-slim`，仅安装 `bubblewrap` 与 `ca-certificates`（剥离 `build-essential` 与 `musl-tools`），最初从 `builder` 复制 corepack 缓存与双份工作区（现已被 `2026-12-26-lean-docker-runtime-and-sim-zone.md` 进一步收敛为 `dsh-python-runtime-closure` 单份生产闭包，彻底不再复制 `/app/vendor/dsh`）。
3. **主文档单行入口与路由登记**：
   - 根 `README.md` 仅新增一条指向 `tools/deploy/README.md` 的导航链接（遵守 one home per fact 与 `doc-budget`）；
   - `tools/deploy/README.md` 补充 `stack.ts` 快捷用法与两阶段镜像说明；`tools/lib/core/asset-lanes.ts` 将 `tests/tools/docker-stack.spec.ts` 接入 `tools/deploy/` 定向测试集。

## 备选方案

- **在 `compose.yaml` 里把部分角色挂到 `profiles:` 下，改变默认 `docker compose up` 行为**：会破坏现有六席默认全起的契约与 `deploy-assets.spec.ts` 既有假设；保持 `compose.yaml` 默认六席、由 `stack.ts up --seats` 显式选子集更干净，否。
- **在运行镜像里手工 `rm -rf` 删除 `node_modules/.pnpm/*` 中看似未用的包**：`vendor/dsh` 工作区与 `setup.ts --check` 存在传递依赖与插件加载路径，手工删包容易制造隐蔽运行期缺包故障；先用标准两阶段 `bookworm-slim` + 剥离编译器与构建缓存安全减重，否。
- **让 `stack.ts urls` 默认打印明文 `?token=` URL**：容易在排障贴终端输出时意外泄露进程令牌；默认脱敏 + 显式 `--show-token` 更安全，否。

## 后果

- **买到**：本地按需起 2–3 席与汇总最新席位 URL 成为一条命令；`down` 不会误删 13 个命名卷；运行镜像剥离编译工具链与构建缓存且离线 `pnpm exec`、沙箱与 Web UI 均保持绿灯；主 `README.md` 补齐多角色 Docker 导航。
- **付出**：`tools/deploy/` 新增一个薄 CLI 与其纯逻辑库；若将来需要进一步压缩运行镜像体积（如推送公网镜像仓库），需另行评估基于发布 tarball 而非源码仓全量 `node_modules` 构建。

## 验证

- [docker-stack.spec.ts](../../../tests/tools/docker-stack.spec.ts)：钉住角色表对齐、`all`/`core`/自定义子集解析与去重、非法参数 fail-closed、`hub` 前置、`down` 禁带 `-v`、跨重启取最新 `dsh web:` URL 及默认 token 脱敏（去掉脱敏、取首条旧 URL 或在 `down` 拼 `-v` 即红）。
- [deploy-assets.spec.ts](../../../tests/tools/deploy-assets.spec.ts)：钉住两阶段 `bookworm` → `bookworm-slim` 结构、`runtime` 阶段不含 `build-essential`/`musl-tools` 且保留 `bubblewrap`（现行闭包分层断言已随 `2026-12-26-lean-docker-runtime-and-sim-zone.md` 升级为 `/app/dsh` 生产闭包且不含 `/app/vendor/dsh`），以及 `README.md` 导航链接（退回单阶段或把编译器带入运行阶段即红）。
- [deploy-scripts.test.ts](../../../tests/checks/deploy-scripts.test.ts)：用 PATH 假 `docker` 桩覆盖 `stack.ts` `--help`、缺 `.env` fail-fast、`--dry-run`、子集 `up`、安全 `down` 与 `urls` 脱敏/原样输出。
- 真容器实证：通过 `tools/deploy/verify-docker.ts` 在真实 Docker daemon 上完成两阶段镜像构建、`verify-sandbox.ts` 沙箱探活、`setup.ts --check` 与临时 Hub/CEO Web UI 认证首屏冒烟（具体耗时与体积前后对比见提交记录与收尾回执）。
