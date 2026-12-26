# Agent Note: S4 容器全面改用 Node 24 原生 TS 与 `exec` 无外壳启动

Status: implemented

> Owns: `tools/deploy/node-launch.sh`
> Pin: `tests/checks/deploy-scripts.test.ts`
> Supersedes: 部分 notes/implemented/architecture/2026-12-26-lean-docker-runtime-and-sim-zone.md（将容器运维依赖从 `tsx` + `yaml` 进一步收敛为仅 `yaml`，并以 `init: true` + `node-launch.sh` `exec` 顶替常驻 `node-entry.ts` 包装进程）

> （2026-12-26）

## 问题

即便 S4-local 运行镜像已切到上游 `dsh-python-runtime-closure` 单份生产闭包，七容器运行态取证仍暴露两处常驻浪费与脆弱点：

1. **席位容器常驻无意义的 `tsx` + `esbuild --service` 包装进程**：`node-entry.ts` 仅做一次性目录初始化与参数拼接，随后 `spawn` 编译态 `bin.js`，却作为 PID 1 长期驻留（同时拉起常驻 `esbuild --service`），六席与 Hub 合计白耗大量内存与多余子进程。
2. **Hub 运行期误引 `company-node` 依赖与非可擦除 TS 语法**：`hub-server.ts` 仅为 `sleepWithSignal` 引入 `company-node/hub-duty.ts`，且 `hub-store.ts` 与 `hub-server.ts` 使用两处 `constructor(readonly ...)` 参数属性，导致 Node 24 原生 TS 剥离模式拒绝直跑 `hub-entry.ts`，被迫在运行镜像里保留 `tsx`/`esbuild`。

## 决定

在不改动 `vendor/dsh/`（P0）的前提下，将 S4 容器运行态收敛为「零 `tsx` / 零 `esbuild` / 零常驻包装进程」：

1. **解除 Hub 对 `company-node` 的偶然依赖并兼容 Node 24 原生 TS 剥离**：将 `sleepWithSignal` 下沉至 `packages/company-pack/src/host/hub/hub-store.ts`（`hub-duty.ts` 转导出），将 `HubError` 与 `HttpError` 的参数属性改为显式字段声明，使 `hub-entry.ts`、`node-entry.ts`、`verify-sandbox.ts` 与 `rotate-seat-tokens.ts` 均可在容器内裸 `node` 直跑。
2. **镜像剥离 `tsx`/`esbuild`**：`tools/deploy/Dockerfile` 的 `/opt/dsh-stage/ops` 仅保留 `yaml`；`CONTAINER_ARTIFACT_CHECK_SCRIPT` 与 `tools/sim/deploy/inspect.ts` 均硬断言 `/app/node_modules/tsx` 与 `/app/node_modules/esbuild` 不存在且 `/proc` 中零 `tsx`/`esbuild`/包装进程。
3. **`init: true` + `node-launch.sh` 一次性 bootstrap 后 `exec` 顶替**：`node-entry.ts` 新增 `--bootstrap-only --launch-file <path>`（写入 `0600` 无密钥行格式启动文件，拒绝 CR/LF/NUL）；`tools/deploy/node-launch.sh`（兼容 bash 3.2/5.2，零 `eval`/`source`）完成启动参数读取、删临时文件、清杂余 `COMPANY_*_TOKEN` 并导出节点 token 后 `exec node` 直跑 `bin.js`；`tools/deploy/compose.yaml` 全七服务启用 `init: true`（由 Docker 内建 C `tini` 接管 PID 1 信号与 `bwrap` 僵尸回收）。
4. **模拟收尾时序收敛**：`tools/sim/deploy/run.ts` 在 `finally` 中先经 Hub API 墓碑化临时草稿并有界等待同步收敛、执行双盘清理、再等待 live-LLM `.jsonl.zstd` 落盘非空后才戳 `manifest.finishedAt`。

## 备选方案

- **在 `builder` 阶段额外用 `esbuild`/`tsdown` 预编译 `hub-entry.ts` / `node-entry.ts`**：多出一条构建产物链和同步维护面；既然 Node 24 原生 TS 仅被两处参数属性阻塞，直接修两处源头更简洁、零额外构建步骤。
- **保留 `node-entry.ts` 常驻、只去掉 `tsx`**：虽能省掉 `esbuild --service`，但六席仍各常驻一份冗余 Node 进程；改为 `node-launch.sh` + `exec` + `init: true` 一步清掉包装进程并补齐正确的 PID 1 僵尸回收语义。
- **让 `node-launch.sh` 直接用 `source` 读取 env 文件**：易被特殊字符注入且耦合凭据落盘；改用显式 `case` 行解析非密钥启动文件、在 `exec` 前删文件并由环境映射 token，边界更窄。

## 后果

- **买到**：七容器彻底移除 `tsx`、`esbuild --service` 与常驻包装 Node 进程；Hub 不再在运行期牵引 `company-node` 依赖图；`init: true` 提供标准 PID 1 信号转发与僵尸进程回收；`inspect.ts` 将零包装进程升级为硬断言防回退。
- **付出**：`tools/deploy/hub-entry.ts`、`node-entry.ts` 及其直接依赖图不得重新引入参数属性、`enum` 或 `namespace` 等 Node 24 strip-only 不支持的 TS 语法（已由 `deploy-scripts.test.ts` 裸 `node` 冒烟钉住）；`node-launch.sh` 需随 `docker-verify.ts` 的 `DOCKER_FULL_SURFACE_GLOBS` 监控。

## 验证

- [deploy-scripts.test.ts](../../../tests/checks/deploy-scripts.test.ts)：裸 `node` 启动 `hub-entry.ts` 断言不报 `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`；验证 `--bootstrap-only --launch-file` 输出 `0600` 无密钥文件、`--launch-file` 单独使用 fail-closed、以及 `node-launch.sh` 剥离杂余 `COMPANY_*_TOKEN` 并删临时文件后 `exec`（回退参数属性或漏删临时文件即红）。
- [deploy-assets.spec.ts](../../../tests/tools/deploy-assets.spec.ts)：钉住 `compose.yaml` 全服务 `init: true`、无 `tsx/esm`、以及 `Dockerfile` 仅安装 `yaml` 并走 `node-launch.sh`。
- [docker-verify.spec.ts](../../../tests/tools/docker-verify.spec.ts)：钉住 `node-launch.sh` 入 `DOCKER_FULL_SURFACE_GLOBS` 及 `CONTAINER_ARTIFACT_CHECK_SCRIPT` 禁 `tsx`/`esbuild` 与裸 `node` 跑 `verify-sandbox.ts`。
- 真容器实证：经 `tools/deploy/verify-docker.ts`、`pnpm deploy:sim --build`、`inspect.ts` 与活体 `/proc` / `docker stats` 对账确认零包装进程与内存收益（实测数据记于当次提交说明）。
