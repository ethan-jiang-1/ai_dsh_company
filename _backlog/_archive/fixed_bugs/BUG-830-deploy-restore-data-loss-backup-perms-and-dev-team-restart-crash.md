---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-830：部署备份/恢复丢数与权限过宽，且 `dev:team --restart` 崩溃并孤立旧 Hub 数据

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审 R3，0 blocker）
>
> **留痕**：Note [2026-12-20-deploy-tls-rotation-and-backup-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-deploy-tls-rotation-and-backup-hardening.md)

## 症状
运维与本地多节点开发脚本存在四处破坏性缺陷：
1. **`restore-local.sh` 非原子先删全量 13 卷**：校验备份包完整性之前就执行 `find "$dir" -mindepth 1 -delete` 且 `sh -c` 无 `set -e`，若备份包损坏或解压中途失败，`EXIT` trap 仍无条件 `up -d` 启动空栈并生成全新空 `hub.sqlite`；
2. **`backup-local.sh` 在 Linux 生成 `root:root 0644` 含密备份且 `chmod 600` 失败**：宿主机 `umask 077` 对容器内 `root` 无效，非 root 运维员执行 `chmod 600` 报 `Operation not permitted` 并留世界可读敏感压缩包；
3. **`hub-backup.ts` 读写打开活体 WAL 库且无 `busy_timeout` / 原子写 / `0600`**：在线备份撞写锁即 `SQLITE_BUSY`，直写最终路径失败留半截损坏文件且默认 `0644`；
4. **`tools/dev/team.ts` 两处故障及明文日志**：`stopPreviousTeam` 不检 `processAlive(pid)` 遇陈旧 `team.json` 必崩；`--with-hub --restart` 每次生成新随机 `companyId` 打开旧 `hub.sqlite`（保留 `hubInstanceId` 不变）导致全部历史数据孤立；且 `node.log` 以 `0644` 明文写入 `?token=<secret>` URL。

## 运行面
`tooling` + `release` / `deploy`（`tools/deploy/restore-local.sh`、`backup-local.sh`、`tools/lib/dev/hub-backup.ts`、`tools/dev/hub-backup.ts`、`tools/dev/team.ts`）。

## 复现
静态核对（源码实证，未在本轮执行破坏性卷清理或启动多节点容器）：
```sh
sed -n '36,43p' tools/deploy/restore-local.sh
sed -n '48,50p' tools/deploy/backup-local.sh
sed -n '9,17p' tools/lib/dev/hub-backup.ts
sed -n '315,326p;363,372p' tools/dev/team.ts
```
核对结果：`restore-local.sh:37-42` 无 `tar tzf` 预校验与 `set -e`；`backup-local.sh:48-50` 无容器内 `umask 077` 或 `chown`；`hub-backup.ts:9-17` 默认 `readOnly: false, timeout: 0` 且无临时文件原子替换与 `chmodSync(0o600)`；`team.ts:322-325` 无 `processAlive(pid)`，`:366-368` 每次随机生成 `companyId`，`:235, 256` 未调 `redactTokenUrls`。

## 根因与证据
- `tools/deploy/restore-local.sh:36-43`：先清空 13 卷后解压，失败仍拉起空栈。
- `tools/deploy/backup-local.sh:6, 48-50`：容器 `root` umask 为 `0022` 覆盖宿主机 `umask 077`。
- `tools/lib/dev/hub-backup.ts:9-17` 与 `tools/dev/hub-backup.ts:31-35`：缺只读/超时/原子写/函数内 `0600`。
- `tools/dev/team.ts:235, 256, 315-326, 363-391` 与 `hub-store.ts:148`：缺存活检查、缺复用原 `companyId`、未脱敏日志。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#8`（持久化原子性/并发备份）与 `#10`（部署与运维脚本）。
- 同类排查：`backup-local.sh`/`restore-local.sh` 当前零测试；`hub-backup.spec.ts` 只测空闲单进程 DB；`team.spec.ts` 只测纯函数未测 `stopPreviousTeam` 与 `--with-hub --restart`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`restore-local.sh` 先 `tar tzf` 校验归档与顶层结构、加 `set -e`、解压至临时区校验后再切换并在失败时不自动拉起空栈；`backup-local.sh` 在容器内设 `umask 077` 并以宿主 UID/GID 写回或 stdout 重定向；`hub-backup.ts` 设 `readOnly: true, timeout: 5000`、先写 `0600` 临时文件再原子 `renameSync`（失败删除）；`team.ts` 先检 `processAlive(pid)`、`--with-hub` 复用持久化 `companyId`、日志输出接入 `redactTokenUrls`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（坏归档致 13 卷全毁、含密备份权限过宽、重启丢失全部本地 Hub 状态）。

## 已修判定
- 传损坏归档给 `restore-local.sh` 时退出非零且 13 个原卷数据完整保留、不启动空栈；
- `backup-local.sh` 与 `hub-backup.ts` 生成 `0600` 文件、在线 WAL 写入期间不报 `SQLITE_BUSY` 且失败不留残缺文件；
- `team.ts --with-hub --restart` 对陈旧 `team.json` 不崩、保留原 `companyId` 数据且 `node.log` 无明文 token；补齐单测。

## 修复证据

- 改动面：`tools/deploy/restore-local.sh`
- 改动面：`tools/deploy/backup-local.sh`
- 改动面：`tools/lib/dev/hub-backup.ts`
- 改动面：`tools/lib/dev/team.ts`
- 改动面：`tools/dev/team.ts`
- 红：修复前 `restore-local.sh` 先删 13 卷后解压且失败仍 `up -d`、`backup-local.sh` 在容器写 `0644`、`hub-backup.ts` 读写打开无原子写与 `0600`、`team.ts` 不判存活/随机 `companyId`/硬编码 `seatEpoch: 1`/日志明文写 token（对应 `pnpm test tests/tools/hub-backup.spec.ts tests/tools/team.spec.ts` 与 `pnpm test:checks` 失败）。
- 绿：修复后 预校验全部 13 卷与遍历/软链且失败保持停栈、stdout 流式 `0600` 备份、`readOnly + timeout` 原子 `0600` 备份（清理 `-wal`/`-shm`/`-journal`）、`decidePreviousTeamAction` + `resolveHubCompanyId` + 行缓冲 `redactTokenUrls` + `'close'` 关日志（同一 `pnpm test tests/tools/hub-backup.spec.ts tests/tools/team.spec.ts` 与 `pnpm test:checks` 通过）。
- 提交：commit 92a42ac70741dcbfbf8cad5f867925dbc7708abd
