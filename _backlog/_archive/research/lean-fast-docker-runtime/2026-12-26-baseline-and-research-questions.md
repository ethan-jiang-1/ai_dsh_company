---
topic: 又小又快的多角色 Docker 模拟环境基线与研究问题
intent: 沉淀 2026-12-26 实测镜像体积账本，拆清剩余 4.2 GB 依赖构成，并列出通往小体积快启动高保真模拟环境的 4 条候选路线与验收问题
---

# 又小又快的多角色 Docker 模拟环境：基线盘点与研究提纲（2026-12-26）

## 1. 目标定义（用户口径）

不是为了压体积而牺牲保真度，而是要得到一个**又小又快、且足以模拟今后绝大多数真实实施环境**的本地多角色容器环境：
- **保真底线不可丢**：一角一独立容器 + 独立 `DSH_HOME`/workspace 卷 + Hub（`node:sqlite`）+ 真实 Linux 沙箱（`bwrap`/`landlock-run`）+ 真实 DSH Web UI 与跨节点协作协议；`vendor/dsh/` 零字节改动（P0）。
- **核心诉求**：镜像足够小（便于冷建、拉取、多机复现）、构建与启停足够快（日常排练与回归零心理负担）、内存可控（按需起 2–3 席或 6 席不拖垮开发机）。

## 2. 2026-12-26 实测基线账本

两阶段 `bookworm` → `bookworm-slim` 改造已完成并验证（[2026-12-26 Note](../../../../notes/implemented/architecture/2026-12-26-multi-role-docker-stack-cli-and-slim-runtime.md)）：

| 维度 | 改造前（单阶段 `bookworm`） | 改造后（两阶段 `bookworm-slim`） | 变化 |
|---|---:|---:|---|
| 镜像体积 | 6.13 GB | **4.86 GB** | -1.27 GB（-20.7%），剥离 `build-essential` / `musl-tools` 与项目 `.tsbuildinfo` |
| 增量重建 + 冒烟 | — | 92.5 s（`vendor-runtime` 命中 `CACHED`） | 仍含 `COPY --from=builder` ~4.2 GB `node_modules` 拷贝开销（~28 s） |
| 7 容器闲置内存 | ~1.6 GiB（Hub ~52 MiB；每席 ~240–303 MiB） | 同量级 | 可用 `stack.ts up --seats core` 降至 4 容器（~0.8 GiB） |

### 剩余 ~4.86 GB 的真实去向（容器内 `du -sh` 实测）

1. **`/app/vendor/dsh/node_modules`：~2.3 GB**（与根重复安装了一整套 DSH 工作区全部 475 包的 dev + optional 依赖）
2. **`/app/node_modules`：~1.9 GB**（根工作区同样拉齐了全部 `vendor/dsh` 工作区依赖）
3. **`/app/vendor/dsh/packages` + `apps` + `docs` + `snapshots`：~550 MB**（含源码、`tests/`、`docs/`、`snapshots/`）
4. **单包体积 Top 项（在两份 `node_modules` 中各存一份，合计 ~1.6+ GB 重复）**：
   - `@openai/codex`（~279 MB × 2）
   - `@deepseek-ai/libreoffice-kit-linux-arm64-glibc`（~231 MB × 2）
   - `@anthropic-ai/claude-agent-sdk-linux-arm64`（~206 MB × 2）
   - `chrome-devtools-frontend`（~83 MB × 2）、`mermaid`（~83 MB）、`@tencentcloud/tmeet`（~50 MB × 2）、`sherpa-onnx`（~39 MB × 2）、`@trycua/cua-driver`（~39 MB × 2）、`electron-winstaller`（~29 MB × 2）等——**虚拟公司节点容器运行期几乎都用不到这些外部 CLI/桌面/Office/会议/语音重包**。

## 3. 待调研的四条候选路线

| 路线 | 核心思路 | 预期体积 / 速度 | 待核验风险与阻塞问题 |
|---|---|---|---|
| **R1 · 基于已发布产物安装（npm `@deepseek-ai/dsh` + `dsh-company-pack` `.tgz`）** | 运行镜像不拷贝 `vendor/dsh` 源码与双份 `node_modules`，直接按真实用户安装形态装 DSH CLI + `company-pack` tarball，且可用 `node` 直接跑 compiled JS（无需 `tsx` / `typescript`） | 预期 **~400–800 MB**；冷/增量构建均大幅提速 | ① 与源码仓内未发版 `vendor/dsh` pin 或未打 tarball 的 `packages/company-pack` 改动如何保持同代验证？② `hub-entry.ts` / `node-entry.ts` 是否改用 `tsc` 产出的 JS 入口？③ 外部网络依赖（离线构建可行性） |
| **R2 · 源码仓内 `pnpm deploy --prod` 裁剪运行集** | 在 `builder` 阶段从 `vendor/dsh` 产出的 CLI/web bundle 与 `packages/company-pack` 导出最小生产依赖闭包（仅含 `company` profile 实际挂载的插件与 `hub-entry`/`node-entry`），消除双份 `node_modules` 与 devDependencies | 预期 **~700 MB–1.2 GB**；100% 紧跟当前源码 HEAD、零外部 registry 依赖 | ① `vendor/dsh` 内部循环工作区依赖能否被 `pnpm deploy` 干净打包？② `dsh-base` / `dsh-web-app` 可选重包（codex/claude/libreoffice/electron）是否在 `dependencies` 还是 `optionalDependencies`？③ `setup.ts --check` 对全工作区 473 包的检查需与「运行时最小产物检查」解耦 |
| **R3 · 共享单份 `node_modules` + 清理非运行目录（渐进式）** | 核查为何容器内需同时装根与 `vendor/dsh` 两份 `node_modules`（历史 BUG-761 `typert-loader` 缺 `zod`）；若能收敛为单份 hoisted/workspace 安装并剔除 `vendor/dsh/{docs,snapshots,benchmarks,website,tests}` 与测试/lint 工具 | 预期 **~1.8–2.5 GB**；改动最小 | 仍保留部分上游 optional 大包，体积天花板不如 R1 / R2 |
| **R4 · 启动速度与内存优化（叠加在 R1/R2 之上）** | ① `node-entry.ts` / `hub-entry.ts` 预编译为纯 JS，免去容器每次启动 `node --import tsx/esm` 冷解析开销；② 容器常驻热镜像 + `stack.ts up --seats core`（3 席）作为默认快速排练档；③ 核查每席 ~250 MiB 内存构成与冷启动耗时瓶颈 | 目标容器冷启 **≤ 2s**、3 席总内存 **≤ 700 MiB** | 需实测 `tsx` 去掉后的启动时间收益与开发调试体验权衡 |

## 4. 源码核证与实测结论（2026-12-26 已定性并落地）

1. **为什么裸 `--filter @deepseek-ai/dsh` 失败而上游 `dsh-python-runtime-closure` 成功**：
   - `vendor/dsh` 内部如 `dsh-app-boot` / `dsh-skill` 把 `@deepseek-ai/dsh-scope`、`@deepseek-ai/cordis-plugin-group` 声明在 `peerDependencies`（兼 `devDependencies`）而非 `dependencies`，裸 deploy `@deepseek-ai/dsh` 会漏装这些 `workspace:*` peer。
   - 上游 `vendor/dsh/python/sdk-runtime/package.json`（`dsh-python-runtime-closure`）本身就是为运行时分发维护的 dependency-only 闭包清单，显式收齐 `@deepseek-ai/dsh`（含 `dsh-web-app` / `dsh-web-frontend`）及全部 `workspace:*` peer，**无需改动 `vendor/dsh/` 一字节**。
2. **外部工作区软链与模块单实例收口**：
   - `pnpm deploy --prod --legacy /opt/dsh-stage/dsh` 仍残留 69 处指向 `/app/vendor/dsh/...` 的相对软链及跨平台未安装可选包悬空链（如 Linux 下的 `dsh-cua-macos`）。`tools/lib/dev/materialize-deploy-runtime.ts` 在 `builder` 阶段将 69 个工作区包单副本物化进 `/opt/dsh-stage/dsh/.vendor-pkgs/` 并清理 `ENOENT` 悬空链，使 `runtime` 阶段完全脱离 `/app/vendor/dsh`。
   - `runtime` 阶段将 `/app/packages/company-pack/node_modules` 软链指向 `../../dsh/node_modules`，既满足 `hub-entry.ts` / `node-entry.ts` 解析 `@deepseek-ai/dsh-session` 等依赖，又确保 DSH 加载 `company-pack` 时共享同一份 Cordis/DSH 运行时模块实例。
3. **最终实测对照（macOS Docker Desktop `linux/aarch64`）**：
   - 镜像体积：**`6.13 GB → 4.86 GB → 1.04 GB`**（-83%，达成 `≤ 1–1.5 GB` 目标；零编译器、零 `.tsbuildinfo`）。
   - `tools/deploy/verify-docker.ts` 全量冒烟：**`52.3 s`**（`container artifacts & verify-sandbox.ts` `0.7 s`，Hub `/health` + CEO Web UI 200 冒烟 **`2.0 s`**，因为 `node-entry.ts` 直跑 `/app/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js` 跳过 `tsx`）。
   - `pnpm deploy:sim --live-llm`（Hub + CEO/CFO/CMO 4 容器）：4 套 keyless 隔离/隐私金丝雀/Hub 同步 CAS 通知/沙箱运维合计 **`3.9 s`**（4 容器总内存 ~747 MiB），叠加第 5 套真实 DeepSeek 模型跨容器委派（`CEO 容器 → Hub → CFO 容器 duty-workspace`，`非终局` 核验通过、0 金丝雀泄漏、CEO `turn/end=true`）总计 **`11.0 s`**（模型往返 `6.7 s`）。
   - `pnpm deploy:sim --seats all`（全部 6 席 = 7 容器、12 个独立席位卷 + 1 Hub 卷）：4 套 keyless 合计 **`6.8 s`** 全绿。
4. **为什么弃选 R1 与 R3**：
   - **弃 R1（外部 npm tarball）**：依赖外网 registry 且无法在发版前验证未发布 `vendor/dsh` pin 或 `packages/company-pack` 本地改动；R2+R4 已压到 `1.04 GB` 且 100% 紧跟当前 HEAD、零外网依赖。
   - **弃 R3（保留双/单完整工作区去 docs）**：仍残留 ~2+ GB 开发/可选重包，收益远不如 R2+R4。
5. **归口与落地**：决策与守卫沉淀至 [瘦身运行时与模拟专区 Note](../../../../notes/implemented/architecture/2026-12-26-lean-docker-runtime-and-sim-zone.md)，全套多容器高保真模拟与一站式文档收口至 [`tools/sim/deploy/`](../../../../tools/sim/deploy/README.md)。
