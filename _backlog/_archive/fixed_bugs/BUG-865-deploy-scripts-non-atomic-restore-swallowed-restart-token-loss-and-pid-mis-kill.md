---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-865：部署/开发脚本缺陷——非原子恢复、吞重启失败、令牌轮换丢明文、悬空软链崩溃与 PID 误杀

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
S4 部署与本地开发编排脚本存在五组同类可靠性缺陷：
1. **`restore-local.sh` 非原子先删后拷且覆盖 S4-cloud 编排**：`find "/data/$vol" -mindepth 1 -delete` 逐卷原地删空再拷入，中途失败（如 ENOSPC）即致跨卷脑裂与旧数据永久销毁；且硬编码 `-f compose.yaml` 忽略 `cloud/compose.tls.yaml`，在 S4-cloud 场景误将全栈还原回 loopback/无 TLS；
2. **`backup-local.sh` 吞重启失败且漏半停机恢复**：`cleanup` 对 `docker compose start` 加了 `|| true`（容器未起来仍退 `0`），且 `STOPPED=1` 置在 `stop` 完成之后，中断半停机后不拉起已停子集；
3. **`rotate-seat-tokens.ts` 全循环完才落 `.env` + `parseEnvFile` 差异**：若 `.env` 只读（`EACCES`）、单文件 bind-mount（`EBUSY`）或中途崩溃，Hub 已提交新哈希与新 `seatEpoch` 而新明文令牌永久丢失；`DSH_HUB_HOST_PORT=` 空串绕过 `?? '3180'`，且 `parseEnvFile` 不识别 `export KEY=val` 与行尾 `# comment`；
4. **`node-entry.ts` / `prepare-env.ts` 启动崩溃与覆写**：`existsSync(link)` 对悬空软链返 `false` 致 `symlinkSync` 无限 `EEXIST` 崩溃循环；`writeNodeEnv` 每次重启清空 `/data/home/.env` 中的代理/`BASE_URL` 配置且未剥离外部 `COMPANY_*_TOKEN`；`prepare-env.ts` 无防覆写保护且空 YAML 抛 `TypeError`；
5. **`window.ts` 与 `team.ts` 误杀/孤儿锁/关库竞态**：`window.ts:182` 用裸 `isPidAlive(state.dshPid)` 短路了 `verifyPidIsDshInstance` 向任意复用 PID 发 `SIGTERM`；`team.ts:315` `launcherOwnsBase` 不核验 `--base` 会误杀另一集群，`--restart` 不清理 `manifest.nodes[*].pid` 孤儿进程致写锁冲突，且 `hubServer.close()` 未 await 即同步 `hubStore?.close()`。

## 运行面
`deploy` / `tooling`（`tools/deploy/{restore-local,backup-local}.sh`、`tools/deploy/{rotate-seat-tokens,node-entry,prepare-env}.ts`、`tools/lib/dev/rotate-seats.ts`、`tools/dev/{window,team}.ts`）。

## 复现
以 `backup-local.sh` 吞失败与 `window.ts` 短路逻辑为例：
```sh
# 1. stub docker 令 compose start 退 1 后执行：
#    bash tools/deploy/backup-local.sh -> 仍退出 0
# 2. 对照 tools/lib/dev/rotate-seats.ts:28-47 检查 parseEnvFile 对 `export DSH_HUB_ADMIN_TOKEN=...` 与行尾 `# comment` 的处理
# 3. 对照 tools/dev/window.ts:182-194：当 state.dshPid 被无关进程复用时 dshPidAlive 为 true，短路 verifyPidIsDshInstance 直接 terminatePid
```
全部行号与分支均已在当前源码逐行核对。

## 根因与证据
- `tools/deploy/restore-local.sh`（L18,101-118）：硬编码 `COMPOSE="$ROOT/tools/deploy/compose.yaml"` 且逐卷原地删除后拷贝，无备份回滚。
- `tools/deploy/backup-local.sh:37-52`：`docker compose ... start >/dev/null || true` 与后置 `STOPPED=1`。
- `tools/deploy/rotate-seat-tokens.ts`（L169,198-219） 与 `tools/lib/dev/rotate-seats.ts:28-47`：未预检 `.env` 可写性且循环结束才一次性写入；`envMap.get('DSH_HUB_HOST_PORT') ?? '3180'` 不处理空串；`parseEnvFile` 未剥离 `export` 与未加引号的行尾 `#`。
- `tools/deploy/node-entry.ts`（L59-74,89-93,155-166） 与 `tools/deploy/prepare-env.ts:15-52`：`existsSync` 误判悬空软链；`writeNodeEnv` 全量截断 `.env` 且未清理 `child.env` 中 `COMPANY_*_TOKEN`；`prepare-env.ts` 无 `existsSync(out)` 护栏与空 YAML 防御。
- `tools/dev/window.ts:171-196` 与 `tools/dev/team.ts`（L313-351,456-471）：`isPidAlive` 短路 `verifyPidIsDshInstance`；`launcherOwnsBase` 只匹配脚本名不核验 `--base`；`void hubServer.close(); hubStore?.close()` 竞态。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#8`（进程生命周期 / 锁 / 备份恢复）与 `#6`（凭据与环境一致性）。
- 同类排查：`BUG-806` 与 `BUG-830` 的遗留缺口；`restore-local.sh` 嵌套软链/硬链逃逸另立 `BUG-847`，`rotate-seat-tokens` 漏吊销 `dsh-remote-*` 另立 `BUG-846`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：恢复改先备旧卷/同盘原子替换并支持叠加 `compose.tls.yaml`；备份在 `stop` 前设 `STOPPED=1` 且不吞 `start` 失败；轮换前预检可写性、逐角色落盘并补齐 Docker dotenv 解析；`node-entry` 用 `lstatSync` 清理悬空软链、保留非托管 `.env` 键、剥离外部令牌；`prepare-env` 加防覆写保护与空 YAML 检查；`window.ts` 仅在 `ps` 不可用（`EPERM`）时回退 `isPidAlive`；`team.ts` 核验 `--base`、清理孤儿 `nodes[*].pid` 并先 await `hubServer.close()` 再关 `hubStore`。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（备份恢复脑裂、轮换失锁丢失明文、容器死循环与误杀无关进程）。

## 已修判定
- 上述五组缺陷均有对应单测或 stub 脚本负例由红转绿（恢复失败可回滚且保留 TLS 叠加、备份重启失败退非 0、`.env` 不可写时轮换不提前改 Hub、悬空软链不 `EEXIST`、PID 复用不发 `SIGTERM`、`team --restart` 不误杀异 `--base` 且无孤儿写锁与关库竞态）。

## 修复证据

- 改动面：`tools/deploy/restore-local.sh`、`tools/deploy/backup-local.sh`、`tools/lib/dev/rotate-seats.ts`、`tools/deploy/rotate-seat-tokens.ts`、`tools/deploy/node-entry.ts`、`tools/deploy/prepare-env.ts`、`tools/dev/window.ts`、`tools/dev/team.ts`
- 红：删除本轮修复/回归断言时，`pnpm test:checks tests/checks/deploy-scripts.test.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test:checks tests/checks/deploy-scripts.test.ts` 通过（绿）。
- 提交：commit 00890da0a45c92fa709d0b7e679679b036b55153
