# Agent Note: 参数化 `backup-local.sh`/`restore-local.sh` 供隔离栈直跑 `--ops-drill`

Status: implemented

> Owns: `tools/deploy/backup-local.sh`
> Pin: `tests/checks/deploy-scripts.test.ts`
> Supersedes: 无

> （2026-12-26）

## 问题

S4-local 的备份/恢复脚本（`tools/deploy/backup-local.sh`、`tools/deploy/restore-local.sh`）此前硬编码 `company-s4-*` 卷名且不接受 `compose -p` 项目名，导致两类缺口：

1. 无法在不触碰日常持久化栈 `company-s4-local` 与 `runtime/deploy/s4-local.env` 的前提下，真实演练「停栈备份 → 破坏篡改 → 整卷恢复」。
2. 若在 `tools/sim/deploy/` 里另写一套影子备份/恢复逻辑，演练结果将与真实生产脚本脱节（影子契约）。

## 决定

通过最小环境变量参数化复用生产脚本，并在默认隔离冷启模拟栈中提供 `--ops-drill` 全链路运维演练：

1. **`S4_VOLUME_PREFIX` 与 `S4_COMPOSE_PROJECT` 参数化（向后兼容）**：`backup-local.sh` 与 `restore-local.sh` 默认 `company-s4`，传入自定义前缀/项目名时先经严格正则校验（非法值在调用 `docker` 前直接 exit 2）；`restore-local.sh` 的顶层目录白名单随之绑定到当前 `VOLUME_PREFIX`，自动拒绝跨栈归档恢复。
2. **隔离栈 `--ops-drill`（禁 `--shared-stack`、默认并要求全 6 席）**：`tools/sim/deploy/run.ts` 将 `s4-local.env` 复制到 `runtime/tmp/sim-ops-<nonce>/s4-drill.env`（`0600`），所有编排、备份恢复与 token 轮换仅操作该隔离副本与独立命名空间，并在 `finally` 无条件删除临时 env 副本与备份归档目录。
3. **三段真回路与只读后态锚点**：Suite `4b` 依次实跑重启持久性、真 `backup-local.sh`→写篡改文件与改 Hub 文档→真 `restore-local.sh --yes` 逐字节回滚、以及 `cfo` token 热轮换+浏览器会话密钥吊销+重建后旧 Bearer 与旧 Cookie 均 401 且新 token 继续同步；Trace Manifest v2 写入 `opsDrill` 坐标（零密钥），`inspect.ts` 新增 `ops-drill-poststate` 只读核验 `seat_epoch` 递增、篡改文件消失与临时备份目录清除。

## 备选方案

- **在 `tools/sim/deploy/` 内编写专用备份/恢复函数**：避免改生产 shell 脚本，但造成影子实现，生产 `backup-local.sh` / `restore-local.sh` 的真实缺陷（如参数校验、软链排除、回滚顺序）仍无法在模拟中暴露，故弃。
- **在日常 `company-s4-local` 栈上跑 `--ops-drill`**：会停机篡改用户日常持久化卷并改写 `runtime/deploy/s4-local.env` 的席位 token，破坏双轨隔离原则，故禁止。

## 后果

- **买到**：运维韧性演练直接覆盖真实生产脚本与真实 13 卷布局；跨栈误恢复被顶层白名单在停栈前拦截；零碰日常栈与 `runtime/deploy/s4-local.env`。
- **付出**：`--ops-drill` 仅允许全 6 席隔离模式（以严格匹配 13 个生产命名卷），单次耗时较常规快排更长。

## 验证

- [deploy-scripts.test.ts](../../../tests/checks/deploy-scripts.test.ts)：覆盖合法 `S4_VOLUME_PREFIX`/`S4_COMPOSE_PROJECT` 往返、非法前缀/项目名在调用 `docker` 前 fail-closed、跨栈归档拒绝恢复、以及 `run.ts --shared-stack --ops-drill` 立即拒跑。
- [deploy-sim.spec.ts](../../../tests/tools/deploy-sim.spec.ts)：钉住 `--ops-drill` 参数约束、`opsDrill` Manifest v2 往返校验与中立性放行边界。
- 真容器实证：经隔离 7 容器 `pnpm deploy:sim --ops-drill` 与 `inspect.ts` 核验 `ops-drill-poststate` 及日常栈/env 零变化（结果记于提交说明）。
