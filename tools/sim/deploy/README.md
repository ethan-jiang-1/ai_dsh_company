# tools/sim/deploy/ · Docker 多容器高保真隔离与协作模拟

> **给 fresh agent 的一站式总览**：读完本页即可完全掌握「隔离冷启多容器模拟怎么跑、基线验收合同是什么、取证与防串通工具怎么用、边界在哪里」。

---

## 一、模拟什么，不模拟什么

### 模拟并证明的核心问题
1. **一角一独立节点（0 卷冷启 + 独立容器 + 独立持久化卷）**：每个席位运行独立 Node.js / DSH 进程，拥有独立 `DSH_HOME`（`/data/home`）、owner 公司盘（`/data/workspace`）与代班隔离盘（`/data/home/duty-workspace`），零共享磁盘。
2. **跨容器 Hub 协作**：所有席位经私有 Docker 网络访问唯一 `hub` 容器（持有 `node:sqlite`），完成 Bearer 鉴权、共享文档双向同步（CAS + 归属写权 403）、结构化通知收件箱与跨容器代班委派（`CEO → Hub → CFO duty-workspace`）。
3. **Linux 生产运行时保真**：`node:24.23.0-bookworm-slim`（`1.03 GB`，零编译器/零 `tsx`/零 `esbuild`），全容器 `init: true`，内置原生 `system.node`、`landlock-run` 与 `bubblewrap` 沙箱，席位经 `node-launch.sh` 一次性 bootstrap 后 `exec` 编译态 `bin.js`。

### 明确不在此模拟的事项
- **不做本机 Caddy 自签 TLS、局域网或 Tailscale 暴露**：仅绑定 `127.0.0.1`。
- **真实云主机 S4-cloud 认证已挂起**：详见 [S4-cloud 叫停卡](../../../_backlog/_archive/suspended_issues/2026-12-21-s4-cloud-remote-deployment-certification.md) 与 [重开触发器](../../../_backlog/triggers.md)。
- **不进日常 CI / `pre-push` / `pnpm test`**：仅在改容器/编排/Hub 协议、升 `vendor/dsh` pin 或重大发版前手动跑。

---

## 二、文件全景地图

| 路径 | 职责 |
|---|---|
| [`run.ts`](./run.ts) | **模拟总入口**（`pnpm deploy:sim`）：默认隔离 0 卷冷启栈跑 5 套真容器验收，导出 Trace Manifest v2，支持 `--shared-stack` 与 `--cleanup <manifest>` |
| [`compose.isolated.yaml`](./compose.isolated.yaml) | 最小 Docker Compose 覆盖层（仅重写 project / 容器名 / 13 卷名 / 网络名），复用 [`tools/deploy/compose.yaml`](../../deploy/compose.yaml) 单一事实源 |
| [`inspect.ts`](./inspect.ts) | **只读取证快照器**：从活体容器、卷、HTTP、只读 SQLite、inbox 与 `.jsonl.zstd` 抽原始证据与语义摘录 |
| [`../pev-audit.ts`](../pev-audit.ts) | **P-E-V 防串通审计器**：机械核验 3 份 `transcript.jsonl`（SHA-256、时间线、只读、通信隔离、零污染）与 Manifest 洁净锚点 |
| [`tools/lib/dev/deploy-sim.ts`](../../lib/dev/deploy-sim.ts) | `run.ts` 与 `inspect.ts` 共享的 keyless 纯逻辑（命名空间、安全拆除、中立性校验、Manifest v1/v2 解析） |
| [`tools/lib/dev/pev-audit.ts`](../../lib/dev/pev-audit.ts) | `pev-audit.ts` 的 keyless 纯逻辑 |
| [`tests/tools/deploy-sim.spec.ts`](../../../tests/tools/deploy-sim.spec.ts) · [`tests/tools/pev-audit.spec.ts`](../../../tests/tools/pev-audit.spec.ts) | 上述纯逻辑模块的 keyless 单元测试与负例反证 |
| [`tools/deploy/Dockerfile`](../../deploy/Dockerfile) | 两阶段瘦身镜像配方（`builder` → `bookworm-slim` `runtime`，`1.03 GB`，上游 `dsh-python-runtime-closure`） |
| [`tools/lib/dev/materialize-deploy-runtime.ts`](../../lib/dev/materialize-deploy-runtime.ts) | 物化 `pnpm deploy --legacy` 残留的外部 `vendor/dsh` 工作区软链 |
| [`tools/deploy/compose.yaml`](../../deploy/compose.yaml) · [`stack.ts`](../../deploy/stack.ts) · [`prepare-env.ts`](../../deploy/prepare-env.ts) | 日常持久化栈（`company-s4-*`，`3180..3186`）的编排、启停 CLI 与 env 生成 |
| [`tools/deploy/hub-entry.ts`](../../deploy/hub-entry.ts) · [`node-entry.ts`](../../deploy/node-entry.ts) · [`node-launch.sh`](../../deploy/node-launch.sh) · [`verify-sandbox.ts`](../../deploy/verify-sandbox.ts) · [`rotate-seat-tokens.ts`](../../deploy/rotate-seat-tokens.ts) | 容器入口、无外壳 `exec` 启动器、沙箱探活与 token 轮换运维 CLI（Node 24 原生 TS） |

---

## 三、隔离冷启 vs 日常持久化栈（双轨分离）

| 维度 | 隔离模拟栈（默认 `--isolated`） | 日常持久化栈（`--shared-stack` / `stack.ts`） |
|---|---|---|
| Compose Project / 前缀 | `company-s4-sim-<slug>`（每 Nonce 独立） | `company-s4-local` / `company-s4` |
| 回环端口（`127.0.0.1`） | `3280..3286`（可用 `--port-base` 调整） | `3180..3186` |
| 启动语义 | 启动前对本隔离 project 执行 `down -v`，确保 **0 卷冷启** | 保留 13 个历史卷，适合人工开 Web UI 长期试用 |
| 清理方式 | `pnpm deploy:sim --cleanup <manifest>`（拒绝拆除 `shared`） | `pnpm exec tsx tools/deploy/stack.ts down`（永远不删卷） |

> 决策背景见 [轨道工具与隔离模拟 Note](../../../notes/implemented/process/2026-12-26-pev-paved-road-tools-and-isolated-sim.md)、[隔离运维演练 Note](../../../notes/implemented/process/2026-12-26-isolated-ops-drill-and-prefixed-backup.md)、[Node 24 无外壳启动 Note](../../../notes/implemented/architecture/2026-12-26-s4-node24-native-exec-no-wrapper.md) 与 [瘦身运行时 Note](../../../notes/implemented/architecture/2026-12-26-lean-docker-runtime-and-sim-zone.md)。

---

## 四、常用命令（开箱即跑）

```sh
# 0) 首次准备 gitignored env 文件（0600，自动写入随机 token 与本机 DEEPSEEK_API_KEY）
pnpm exec tsx tools/deploy/prepare-env.ts

# 1) 默认隔离 0 卷冷启快排（Hub + CEO/CFO/CMO 4 容器，端口 3280..3283，零污染日常栈）
pnpm deploy:sim

# 2) 全量 6 席 + 隔离运维演练（重启持久性 + 真 backup/restore-local 往返 + cfo token 热轮换与 Cookie 吊销，零碰日常栈与 s4-local.env）
pnpm deploy:sim --ops-drill --nonce pev-20261226-ops --manifest runtime/tmp/pev-manifest-pev-20261226-ops.json

# 3) 全量 6 席 + 故障排队恢复 + 多席位真模型协作（含 consult-only 席位零越权写盘；可追加 --ops-drill；导出 Manifest v2）
pnpm deploy:sim --seats all --fault-drill --live-llm --target-seats cfo,vp-eng --nonce pev-20261226-demo --manifest runtime/tmp/pev-manifest-pev-20261226-demo.json

# 4) 只读取证快照（Validator 使用；再补 ≥2 条独立直查与语义审查）
pnpm exec tsx tools/sim/deploy/inspect.ts --manifest runtime/tmp/pev-manifest-pev-20261226-demo.json --window-start <T_START> --window-end <T_END>

# 5) 三代理防串通与 Manifest 洁净锚点机械审计（Planner 收口使用；未提交开发树演练可加 --allow-dirty）
pnpm exec tsx tools/sim/pev-audit.ts --planner <P_ID> --executor <E_ID> --validator <V_ID> --manifest runtime/tmp/pev-manifest-pev-20261226-demo.json

# 6) 验毕安全拆除隔离模拟栈及其临时卷（拒绝拆除 company-s4-local）
pnpm deploy:sim --cleanup runtime/tmp/pev-manifest-pev-20261226-demo.json
```

> **排查提示**：
> - `run.ts` 与 `inspect.ts` 均自动通过 `buildDockerSubprocessEnv()` 注入 macOS Docker Desktop socket。
> - `bookworm-slim` 无 `ps` 命令，进程检查通过 `node -e` 读 `/proc/*/cmdline`。
> - 盘上 `.jsonl.zstd` 会话日志原始记录的事件类型位于**顶层 `r.type === "turn/end"`**（非 RPC `session/page` 包装的 `r.event.type`）。

---

## 五、基线验收合同（`B1`–`B7`，Planner 直接套用并按需追加增量命题）

| 编号 | 验收命题 | 取证方式 / 边界说明 |
|---|---|---|
| **B1** | 瘦身运行时镜像匹配 `imageId`、≤ 1.5 GB、含 `bwrap` 与编译态 `bin.js`、零 `gcc`/`musl-gcc`/`tsx`/`esbuild`/`.tsbuildinfo`/悬空软链、无 `/app/vendor/dsh`、活体 CEO 仅跑 `bin.js` 且 Hub 仅跑 `hub-entry.ts`（零包装进程） | `inspect.ts` + 直查 `docker inspect` / `/proc/*/cmdline` |
| **B2** | 目标容器全部 `running` 于隔离网络、卷数 = `1 + 2×席位数` 且严格互不复用、各席 `collaboration.json` 的 `enabled`/`self`/`hub.companyId`/`seats`（`mode: remote`）正确 | `inspect.ts` + 直查 `docker inspect` |
| **B3** | 只读 HTTP 鉴权边界（Hub `/health`=200、无效 Bearer `/seats`=401、各席未认证 `/`=401）及容器内 `verify-sandbox.ts` 与 `rotate-seat-tokens.ts` dry-run | `inspect.ts`（`403`/`409` 瞬时负例归 `run.ts` 运行期断言与静态审码） |
| **B4** | 只读 Hub SQLite 含本次 `sim-<nonce>` 双向文档记录与 `sim-notice-<nonce>` 且落窗；CFO 收件箱收到该 notice | `inspect.ts`（`DatabaseSync(..., { readOnly: true })`）+ 注意删后墓碑属预期 |
| **B5** | （`--live-llm`）Hub 含配对 `consult`/`result`（`ok:true`、含「非终局」、落窗），CFO `dutyAnswered` 映射到 `duty-*`；**语义审查**：答复口径准确、未越权/编造 | `inspect.ts` + Validator 人工审 `semanticExcerpts` |
| **B6** | 内存解压 CEO 与 CFO `duty-*` 的 `.jsonl.zstd` 双含 `<nonce>` 与顶层 `turn/end`、CFO 含「非终局」、零 `*sim-canary*` 残留与零 `CFO-PRIVATE-CANARY-` 泄漏 | `inspect.ts` + ≥1 原始直查（金丝雀植入动作本身归静态审 `run.ts`） |
| **B7** | Manifest v2 中立无结论/无密钥、与活体交叉吻合；终提交证据须 `gitDirty=false`（`pev-audit.ts` 强制，`v1` 缺失亦拒）；主仓与 `vendor/dsh` 均无违规改动（P0 零字节） | `inspect.ts` + `pev-audit.ts`（无 `--allow-dirty`） |

> **观察分级**：Validator 将 `异常观察` 显式分为 **阻塞项（判 `FAIL`）** 与 **非阻塞结构观察（`PASS` 但记账交人决定后续优化）**。
> **条件追加项**：当 Manifest v2 含对应演练坐标时，`inspect.ts` 会自动追加 `ops-drill-poststate`（Hub SQLite `seat_epoch` 单一事实源 + 全部席位容器 `tamperPath` 清除核验）与 `consult-only-zero-deliverables`（`B10`：`consult-only` 席位在 Hub SQLite 及容器 deliverables 目录零新增写入）。

---

## 六、五套模拟验收矩阵

| 套件 | 证明对象 | 失败条件 |
|---|---|---|
| **1. Lean Runtime & Web UI Auth** | 镜像体积、零编译器、含 `bwrap`、Hub `/health` 200、各席 `401→303→200` 与内存 | 任一容器异常、残留编译器或认证失败 |
| **2. Per-Seat Isolation & Privacy Canary** | 每席独立命名卷、`collaboration.json`、CFO 私有金丝雀对 CEO 与 CFO `duty-workspace` 零可见 | 卷复用、`self` 错乱或金丝雀泄漏 |
| **3. Cross-Container Hub Sync & Auth** | 无效 token 401、跨席写/跨席读收件箱/伪造 `from` 403、并发 CAS 409、CEO↔CFO 双向同步与通知收件箱送达 | 认证越权、CAS 失效或未同步落盘 |
| **4. In-Container Sandbox & Ops CLI** | 容器内 `verify-sandbox.ts` 与 `rotate-seat-tokens.ts --revoke-browser-only` dry-run | 沙箱或运维脚本不可用 |
| **4b. Ops Resilience Drill**（`--ops-drill`） | 重启持久性、参数化 `backup-local.sh`→篡改→`restore-local.sh --yes` 往返、及 `cfo` token 热轮换+浏览器 Cookie 吊销后继续同步（临时 env 副本，零碰 `s4-local.env`） | 丢状态、恢复错卷、旧 token/Cookie 未 401 或泄露 token |
| **4c. Fault & Queue Recovery**（`--fault-drill`） | 停用首个 `consult-only` 席位 → 离线写入 Hub `notice`（含 `--live-llm` 时再排队 `pending` `consult`）→ 重启后自动投递/认领并回填 `non-final` 答复 | 离线消息丢失、未保持 `pending` 或重启未自动认领 |
| **5. Live LLM Multi-Container Collaboration** | CEO 容器依次委派 `--target-seats`（默认 `cfo` + 首个 `consult-only` 席位）→ Hub → 各目标独立 `duty-*` 会话代答（带「非终局」、`consult-only` 零新增 deliverables 写入）→ CEO `turn/end` | 未走 Hub、无「非终局」、越权写盘、未 `turn/end` 或泄漏 |
