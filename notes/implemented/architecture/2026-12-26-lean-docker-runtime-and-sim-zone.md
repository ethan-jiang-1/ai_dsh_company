# Agent Note: S4-local 生产闭包瘦身运行时与统一重型模拟专区 `tools/sim/`

Status: implemented

> Owns: `tools/sim/deploy/run.ts`
> Pin: `tests/tools/deploy-sim.spec.ts`
> Supersedes: 部分 notes/implemented/architecture/2026-12-26-multi-role-docker-stack-cli-and-slim-runtime.md（将 runtime 阶段从全量双份 node_modules 与 vendor/dsh 源码进一步收敛为上游 dsh-python-runtime-closure 单份生产闭包，并建立 tools/sim/ 统一重型模拟专区）
> 被部分取代：[2026-12-26-s4-node24-native-exec-no-wrapper.md](./2026-12-26-s4-node24-native-exec-no-wrapper.md)（容器运维依赖进一步剥离 `tsx`/`esbuild`，并以 `init: true` + `node-launch.sh` `exec` 取代常驻 `node-entry.ts`）
> 后续演进：[2026-12-26-sim-registry-and-cloud-l2-workflow.md](./2026-12-26-sim-registry-and-cloud-l2-workflow.md)（补齐 `tools/lib/sim/registry.ts` 双轴占位注册表、`--target` / `--list-targets` 与独立 L2 `.github/workflows/sim-deploy.yml`）

> （2026-12-26）

## 问题

两阶段 `bookworm → bookworm-slim` 过渡版虽已剥离编译工具链，但仍存在两类结构性摩擦：

1. **运行镜像仍背负双份开发依赖与源码树**：`runtime` 阶段复制了整棵 `/app/vendor/dsh` 与根/子仓两份 `node_modules`，且六席容器每次启动均经 `tsx` 转译 `vendor/dsh/apps/cli/src/bin.ts`，导致镜像偏大、拷贝层慢、内存与冷启仍有浪费。
2. **缺少可复跑的多容器端到端隔离与协作验收入口**：`verify-docker.ts` 只做临时单席 + Hub 首屏冒烟；如何一键证明「多席独立卷、私有金丝雀跨容器零泄漏、Hub 认证/同步/CAS/通知、容器内沙箱与运维 CLI、以及真模型跨容器委派」，同时又避免拖慢日常 `ci.yml` / `pre-push` 或污染仓库根目录、分散 Docker 知识，需要明确归宿。

## 决定

在严格遵守 `vendor/dsh/` 零字节只读（P0）与不自造本地 Caddy/Tailscale 垫片的前提下，落地两项收口：

1. **基于上游 `dsh-python-runtime-closure` 的单份生产闭包运行时**：
   - `tools/deploy/Dockerfile` 在 `builder` 阶段先完成 `setup.ts --step vendor-runtime`、目标架构 `native/system`（`system.node` + `landlock-run`）与 `setup.ts --step pack && --check`，再用 `pnpm --dir vendor/dsh --filter dsh-python-runtime-closure --prod --config.auto-install-peers=true --config.shamefully-hoist=true deploy --legacy /opt/dsh-stage/dsh` 导出单份生产闭包，并通过 `tools/lib/dev/materialize-deploy-runtime.ts` 把残留指向 `vendor/dsh` 的工作区软链单副本物化进 `/opt/dsh-stage/dsh/.vendor-pkgs/`、清理跨平台 `ENOENT` 悬空链。
   - `runtime` 阶段基于 `node:24.23.0-bookworm-slim`（仅装 `bubblewrap` + `ca-certificates`），`/app/node_modules` 仅放最小运维依赖（`tsx` + `yaml`），`/app/dsh` 放生产闭包，并将 `/app/packages/company-pack/node_modules` 软链到 `../../dsh/node_modules`，确保容器入口脚本与 DSH 加载 `company-pack` 共享同一套运行时模块实例。
   - `tools/deploy/node-entry.ts` 检测 `/app/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js` 存在时直接用 `node` 启动编译产物（跳过 `tsx`），`tools/deploy/verify-sandbox.ts` 从 `/app/dsh/package.json` 解析沙箱依赖。
2. **建立 `tools/sim/` 统一重型按需模拟专区，收口多容器模拟至 `tools/sim/deploy/`**：
   - 在 `tools/sim/` 归口所有与日常 `ci.yml` / `pre-push` / `pnpm test` 解耦的重型高保真模拟，不新增仓根顶层目录；首个子目录 `tools/sim/deploy/` 承载一站式 `README.md` 与执行入口 `run.ts`（`pnpm deploy:sim`），纯逻辑辅助归入 `tools/lib/dev/deploy-sim.ts` 以满足仓库 keyless 分层守卫。
   - `run.ts` 串行执行 5 套真容器验收：① 瘦身运行时与 Web UI `401→303→200`；② 每席独立命名卷、`collaboration.json` 与 CFO 私有金丝雀跨容器/跨 `duty-workspace` 零可见；③ Hub `401`/`403`/`409`、CEO↔CFO 共享文档双向同步与结构化通知收件箱投递；④ 容器内 `verify-sandbox.ts` 与 `rotate-seat-tokens.ts` dry-run；⑤ 可选 `--live-llm` 真模型跨容器委派（`CEO 容器 → Hub → CFO 容器 duty-*` 会话，通过 Hub HTTP API 核验 `非终局` 与 0 金丝雀泄漏并等待 CEO `turn/end`）。
   - `--build` 走单次 `docker build -t dsh-company-s4:local` 后再 `stack.ts up`，避免 `docker compose up --build` 对同一镜像并发重复构建。

## 备选方案

- **只 deploy `--filter @deepseek-ai/dsh`**：上游 `dsh-app-boot` / `dsh-skill` 将 `@deepseek-ai/dsh-scope`、`@deepseek-ai/cordis-plugin-group` 声明在 `peerDependencies` 而非 `dependencies`，裸 deploy 在运行期报 `ERR_MODULE_NOT_FOUND`；改用上游已维护的 `dsh-python-runtime-closure` 无需触碰 `vendor/dsh/` 即完整覆盖全部 workspace peer，故弃裸 filter。
- **走外网 npm 安装已发布 `@deepseek-ai/dsh` + tarball（R1）**：依赖外网 registry 且无法在发版前验证未发布 `vendor/dsh` pin 或 `packages/company-pack` 本地改动；R2 生产闭包已满足体积与速度目标且 100% 离线跟 HEAD，故否。
- **在仓库根目录新建 `deploy_sim/`**：仅 3 个文件撑不起独立仓根目录，且会让 Docker 知识在仓根与 `tools/deploy/` 之间割裂，也不利于承接未来非 deploy 类重型模拟；收口至 `tools/sim/deploy/` 既保持仓根干净，又让未来模拟有统一归宿，故否。

## 后果

- **买到**：运行镜像彻底剥离双份 dev `node_modules`、源码树与编译器；节点直跑编译态 `bin.js`；任何 fresh agent 进入 `tools/sim/deploy/README.md` 即可一次看全架构、文件地图、边界与命令；重大节点可一条命令完成真容器隔离与真模型跨容器协作实证，且不增加日常 CI 与 `pre-push` 负担。
- **付出**：`tools/deploy/Dockerfile` 依赖上游 `dsh-python-runtime-closure` 包名与 `materialize-deploy-runtime.ts` 软链物化步骤（若未来升 pin 改名，需同步更新 `Dockerfile` 与 `deploy-assets.spec.ts`）；`tools/deploy/verify-docker.ts` 与 `docker-smoke.yml` 已同步监控 `materialize-deploy-runtime.ts`。

## 验证

- [deploy-sim.spec.ts](../../../tests/tools/deploy-sim.spec.ts)：钉住 `tools/lib/dev/deploy-sim.ts` 参数解析（要求含 `ceo`+`cfo`）、席位命名卷唯一性 fail-closed、`collaboration.json` 角色与远端模式校验、汇总表格式（放行共享卷或漏 `cfo` 即红）。
- [deploy-assets.spec.ts](../../../tests/tools/deploy-assets.spec.ts) 与 [docker-verify.spec.ts](../../../tests/tools/docker-verify.spec.ts)：钉住 `dsh-python-runtime-closure` 导出指令、`materializeExternalWorkspaceSymlinks` 跨 macOS `realpath` 软链物化与剔除 `.tsbuildinfo`/`node_modules`、`CONTAINER_ARTIFACT_CHECK_SCRIPT` 检查 `/app/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js` 与 `verify-sandbox.ts`（退回全量拷贝或破坏产物断言分组即红）。
- [deploy-scripts.test.ts](../../../tests/checks/deploy-scripts.test.ts)：覆盖 `tools/sim/deploy/run.ts` `--help`、缺 `.env` fail-fast 与 `--live-llm` 缺 `DEEPSEEK_API_KEY` fail-fast。
- 真容器与真模型实证：通过 `tools/deploy/verify-docker.ts`、`pnpm deploy:sim --live-llm` 与 `pnpm deploy:sim --seats all` 在真实 Docker daemon 上完成构建、沙箱、隔离、Hub 同步与真模型跨容器委派实测（实测数据记于 `tools/sim/deploy/README.md`、归档研究材料及提交收尾回执）。
