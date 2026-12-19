---
status: 已修
severity: P1
opened: 2026-12-19
---

# BUG-762：node-entry 每次启动无条件覆盖 collaboration.json 抹除已同步的 Hub 席位快照

> 严重级别：P1（重要）｜发现：2026-12-19｜状态：已修｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0；`bccdff4d` 清零 B2)
>
> **留痕**：commit d4733762

## 症状
容器每次启动或 `docker restart` 时，`tools/deploy/node-entry.ts` 都无条件用静态环境变量 `DSH_NODE_SEATS` 重写 `.dsh-company/collaboration.json`。这会把之前启动期从 Hub `GET /seats` 同步下来的权威席位快照直接覆盖回静态初始表；一旦重启时 Hub 暂不可达（或席位已新增/变更/移除），节点会丢失最新权威快照并回退到过时配置。

## 运行面
`tooling` + `host`（`tools/deploy/node-entry.ts` 与 `packages/company-pack/src/host/company-node/hub-seat-sync.ts` 衔接面）。

## 复现
```sh
sh -c 'DOCKER_CONFIG=/tmp/docker-empty-config DOCKER_HOST=unix://$HOME/.docker/run/docker.sock sh -c "for r in ceo coo; do echo \"\$r StartedAt=\$(docker inspect --format \"{{.State.StartedAt}}\" company-s4-\$r)\"; docker exec \"company-s4-\$r\" ls -l --full-time /data/workspace/.dsh-company/collaboration.json; done"'
```
实跑输出：
```text
ceo StartedAt=2026-12-19T09:37:08.959644584Z
-rw-r--r-- 1 root root 678 2026-12-19 09:37:10.036563001 +0000 /data/workspace/.dsh-company/collaboration.json
coo StartedAt=2026-12-19T09:37:09.055255875Z
-rw-r--r-- 1 root root 678 2026-12-19 09:37:10.044563001 +0000 /data/workspace/.dsh-company/collaboration.json
```
（容器启动 1 秒后即被 `node-entry.ts` 重写，覆盖持久卷中既有文件。）

## 根因与证据
- `tools/deploy/node-entry.ts:124-133` 直接调用 `writeFileSync(join(workspace, '.dsh-company', 'collaboration.json'), ...)`，未判断文件是否已存在或是否已由 `syncHubSeatSnapshot` 更新。
- `tools/deploy/node-entry.ts:134` 对 `cordis.patch.yml` 同款无条件重写（但该文件属静态角色隔离补丁，重写可接受；`collaboration.json` 在 Hub 模式下是运行期同步快照，无条件重写会破坏 “Hub 不可达时保留旧快照” 语义）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（持久化 / 状态契约）与 `#10`（配置组合）。
- 同类排查：扫描 `tools/deploy/node-entry.ts` 其余写入：`seedDisk` 走 `only-fill`（不覆盖），唯有 `collaboration.json`（及 `cordis.patch.yml` / `.env`）直接 `writeFileSync`。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：仅在 `collaboration.json` 不存在时写入种子配置；若已存在且 `self` / `hub.url` / `hub.companyId` / `tier1Scope` 匹配，保留既有 `seats` 快照（或仅合并 env 中显式变化的连接参数）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（部署入口未遵守既有 `hub-seat-sync` 保留旧快照的约定）。

## 已修判定
- `pnpm test tests/tools/deploy-assets.spec.ts` 绿灯（断言 `node-entry.ts` 启动复用既有 `collaboration.json` 的 `seats` 快照且空卷写入种子，修复前红、修复后绿）；
- 先在持久卷 `.dsh-company/collaboration.json` 写入由 Hub 同步的变更席位，停止 Hub 后重启节点容器，重启后文件仍保留上次同步的权威席位快照而非退回 `DSH_NODE_SEATS`；首次空卷启动仍正常写入种子 `collaboration.json`。

## 修复证据

- 改动面：`tools/lib/dev/team.ts`、`tools/deploy/node-entry.ts`、`tests/tools/deploy-assets.spec.ts`
- 红：新增 `seedOrMergeNodeCollaboration` 守卫后运行 `pnpm test tests/tools/deploy-assets.spec.ts` → 3 failed / 6 passed（`seedOrMergeNodeCollaboration is not a function`）
- 绿：实现幂等种子与快照保留后运行 `pnpm test tests/tools/deploy-assets.spec.ts` → 9 passed（盲审修正 `bccdff4d` 补齐 `enabled`/`companyId`/`isHttpUrl` 负例并复跑通过）
- 提交：commit d4733762
