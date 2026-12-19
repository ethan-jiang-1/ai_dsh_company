---
status: 已修
severity: P2
opened: 2026-12-19
---

# BUG-763：compose 缺少 Hub healthcheck 且 hub-duty 以 100ms 固定间隔紧循环报错

> 严重级别：P2（次要）｜发现：2026-12-19｜状态：已修｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0；`bccdff4d` 清零 B1)
>
> **留痕**：commit d4733762

## 症状
S4-local 冷启动时，由于 `compose.yaml` 只声明 `depends_on: [hub]`（不等 `/health` 就绪），且 `hub-duty.ts` 在拉取失败时以固定 `100ms` 无退避重试，6 个角色容器在冷启动期全部瞬间刷出多条 `hub duty worker error: TypeError: fetch failed`（以及 `hub docs bridge error`）。当 Hub 短暂维护或重启时，每节点会以 ~10 次/秒持续刷日志与请求。

## 运行面
`tooling` + `host`（`tools/deploy/compose.yaml`、`packages/company-pack/src/host/company-node/hub-duty.ts`）。

## 复现
```sh
sh -c 'DOCKER_CONFIG=/tmp/docker-empty-config DOCKER_HOST=unix://$HOME/.docker/run/docker.sock sh -c "for r in ceo cfo cmo vp-eng vp-sales coo; do cnt=\$(docker exec \"company-s4-\$r\" sh -c \"grep -c \\\"hub duty worker error: TypeError: fetch failed\\\" /data/home/logs/company-host.log 2>/dev/null || true\"); echo \"\$r: duty_fetch_failed=\$cnt\"; done"'
```
实跑输出：
```text
ceo: duty_fetch_failed=6
cfo: duty_fetch_failed=6
cmo: duty_fetch_failed=6
vp-eng: duty_fetch_failed=6
vp-sales: duty_fetch_failed=6
coo: duty_fetch_failed=6
```
`company-s4-ceo` 日志片段（间隔仅 ~100ms）：
```text
09:37:05.753Z warn company:company-node hub duty worker error: TypeError: fetch failed
09:37:05.879Z warn company:company-node hub duty worker error: TypeError: fetch failed
09:37:05.991Z warn company:company-node hub duty worker error: TypeError: fetch failed
09:37:06.093Z warn company:company-node hub duty worker error: TypeError: fetch failed
09:37:06.199Z warn company:company-node hub duty worker error: TypeError: fetch failed
09:37:06.306Z warn company:company-node hub duty worker error: TypeError: fetch failed
```

## 根因与证据
- `tools/deploy/compose.yaml:17` 仅写 `depends_on: [hub]`，Hub 服务未定义 `healthcheck` 与 `condition: service_healthy`。
- `packages/company-pack/src/host/company-node/hub-duty.ts:118` 在 `catch` 分支硬编码 `await sleep(100)`，缺少指数退避与上限（jitter/backoff）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#10`（配置组合）与 `#11`（性能 / 资源节流）。
- 同类排查：6 个容器冷启动共计 36 条 `hub duty worker error`；同文件 `hub-docs.ts` 也按固定 1s `pollMs` 无退避轮询，修复时可一并评估退避策略。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：① 在 `compose.yaml` 为 `hub` 增加 `/health` healthcheck 并改节点为 `depends_on: { hub: { condition: service_healthy } }`；② 在 `hub-duty.ts` 对连续拉取失败引入有上限的指数退避（例如 100ms → 200ms → … → 5s），成功拉取后归零。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**。

## 已修判定
- `pnpm test tests/tools/deploy-assets.spec.ts tests/host/company-node/hub-duty.spec.ts` 绿灯（覆盖 `compose.yaml` `healthcheck`/`service_healthy` 与 `hub-duty` 连续失败指数退避，修复前红、修复后绿）；
- Hub 离线期间节点连续拉取间隔呈指数增长至上限，不再以 10 次/秒刷日志；
- S4-local 冷启动后 6 个节点 `company-host.log` 无启动竞态 `hub duty worker error` 风暴。

## 修复证据

- 改动面：`tools/deploy/compose.yaml`、`packages/company-pack/src/host/company-node/hub-duty.ts`、`tests/tools/deploy-assets.spec.ts`、`tests/host/company-node/hub-duty.spec.ts`
- 红：新增健康检查与退避守卫后运行 `pnpm test tests/tools/deploy-assets.spec.ts tests/host/company-node/hub-duty.spec.ts` → 4 failed（缺 `/health` healthcheck、`hubDutyRetryDelayMs is not a function`）
- 绿：补 `/health`、`service_healthy` 与可取消指数退避后运行 `pnpm test tests/tools/deploy-assets.spec.ts tests/host/company-node/hub-duty.spec.ts` → 13 passed（盲审修正 `bccdff4d` 补真实 worker `fail→fail→ok→fail` 间隔递增/归零实测并复跑通过）
- 提交：commit d4733762
