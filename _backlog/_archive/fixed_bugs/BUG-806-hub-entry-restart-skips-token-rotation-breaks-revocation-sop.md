---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-806：`hub-entry` 重启跳过已有席位 token 轮换，导致新节点 401 且旧 token / 30 天 Cookie 持续有效

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审 R3，0 blocker）
>
> **留痕**：Note [2026-12-20-deploy-tls-rotation-and-backup-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-deploy-tls-rotation-and-backup-hardening.md)

## 症状
按部署/云端文档执行 token 轮换或“旧设备吊销” SOP（更新 `DSH_HUB_TOKEN_*` / `DSH_NODE_TOKEN_*` 后重启 hub 与节点容器）时：
1. `hub-entry.ts` 调用 `missingHubBootstrapRoles()` 跳过所有已注册席位，全仓 `tools/deploy/` 没有任何轮换脚本调 Hub `POST /seats`，于是**旧 Hub token 仍返回 HTTP 200**；
2. `node-entry.ts` 启动时却无条件把新 `COMPANY_HUB_TOKEN` 写进 `/data/home/.env`，于是**合法重启后的节点反而全部 401 (`invalid node token`)**；
3. 轮换 `DSH_NODE_TOKEN_*` 完全不触碰 DSH 浏览器会话 HMAC 密钥（存在 `$DSH_HOME` 凭据中），已窃取的浏览器 Cookie 在重启后仍有效长达 **30 天**。

## 运行面
`tooling` + `release` / `deploy`（`tools/deploy/hub-entry.ts`、`node-entry.ts`、`prepare-env.ts` 与 `vendor/dsh` `browser-auth.ts` 边界）。

## 复现
HEAD `79963262` 动态实跑（`missingHubBootstrapRoles` + `HubStore`）：
```sh
node --import tsx/esm -e "
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { missingHubBootstrapRoles } from './tools/deploy/hub-entry.ts'
const d = mkdtempSync(join(tmpdir(), 'r1-rot-'))
try {
  const s = new HubStore({ dbPath: join(d, 'hub.sqlite'), companyId: 'co' })
  s.registerSeat({ seat: 'cfo', nodeId: 'cfo', token: 'old-tok', seatEpoch: 1 })
  console.log({
    missingRolesToRegister: missingHubBootstrapRoles(s.listSeats(), ['cfo']),
    oldRevokedTokenStillValid: s.authenticate('old-tok'),
    newRotatedTokenRejected: s.authenticate('new-tok'),
  })
  s.close()
} finally { rmSync(d, { recursive: true, force: true }) }
"
```
实跑输出：
```text
{
  missingRolesToRegister: [],
  oldRevokedTokenStillValid: { seat: 'cfo', nodeId: 'cfo', seatEpoch: 1 },
  newRotatedTokenRejected: undefined
}
```

## 根因与证据
- `tools/deploy/hub-entry.ts:37-48`：`for (const role of missingHubBootstrapRoles(store.listSeats(), roles))` 仅首次补齐缺失席位，忽略 env 中的新 token（BUG-764 修复后与 `node-entry.ts` 及文档 SOP 失配）。
- `tools/deploy/node-entry.ts:89-94, 139`：每次启动无条件覆写 `.env` 中的 `COMPANY_NODE_TOKEN` 与 `COMPANY_HUB_TOKEN`。
- `tools/deploy/prepare-env.ts:3, 31-48`、`tools/deploy/README.md:59`、`tools/deploy/cloud/README.md:69-75`：SOP 声称“轮换后重启即可吊销旧设备/旧 token”。
- `vendor/dsh/packages/host/authentication-token/src/browser-auth.ts:17, 298-314`：浏览器 Cookie HMAC 签名密钥持久化在 `client-connection/browser-session` 凭据，有效期 30 天，不随 `COMPANY_NODE_TOKEN` 轮换。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（吊销契约）与 `#10`（部署组合与 SOP 一致性）。
- 同类排查：现有 `tests/tools/deploy-assets.spec.ts:169-173` 只单测了 `missingHubBootstrapRoles([{ seat: 'ceo' }], ['ceo', 'cfo'])` 返回 `['cfo']`，未测轮换与吊销端到端路径。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：提供显式、幂等、可审计的 token 轮换/吊销 CLI（调 `POST /seats` 递增 `seatEpoch`，与 `hub-entry` 启动不回滚语义协同）并同步更正 `prepare-env.ts` / `README.md` / `cloud/README.md` SOP；旧设备浏览器吊销须显式轮换 DSH browser-session 签名密钥并说明重启影响；不改 `vendor/dsh/`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（BUG-764 后轮换 SOP 反噬导致节点集体 401 且吊销失效）。

## 已修判定
- 按文档 SOP 轮换后，旧 `DSH_HUB_TOKEN_*` 立即失效（401）、新节点正常连通（200）、`seatEpoch` 正确递增，且不发生无端回滚；
- 旧设备吊销步骤真实使旧浏览器 Cookie 失效；补齐端到端部署轮换测试。

## 修复证据

- 改动面：`tools/lib/dev/rotate-seats.ts`
- 改动面：`tools/deploy/rotate-seat-tokens.ts`
- 改动面：`tools/deploy/hub-entry.ts`
- 改动面：`package.json`
- 红：修复前 仓内无调 Hub `POST /seats` 的轮换/吊销 CLI、`hub-entry` 无漂移告警、根 `package.json` 缺 `yaml` 致洁净容器崩溃（对应 `pnpm test tests/tools/deploy-assets.spec.ts` 与 `pnpm test:checks` 失败）。
- 绿：修复后 经真实 Hub `POST /seats` 轮换使 `seatEpoch` `1 -> 2`、旧 token 401、新 token 200、`revokeBrowserSessionSecret` 仅删 `client-connection/browser-session` 且根 `package.json`/`pnpm-lock.yaml` 显式链接 `yaml@2.9.1`（同一 `pnpm test tests/tools/deploy-assets.spec.ts` 与 `pnpm test:checks` 通过）。
- 提交：commit 92a42ac70741dcbfbf8cad5f867925dbc7708abd
