---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-846：`rotate-seat-tokens --revoke-browser` 漏吊销 `client-remote-connection/browser-session`（30 天配对 Cookie 持续有效）且写凭据无锁

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
每个 S4 席位挂载 `@deepseek-ai/dsh-web-app`，同时激活两个浏览器认证签名密钥：
- `records['client-connection/browser-session']`（Cookie `dsh-auth-*`）
- `records['client-remote-connection/browser-session']`（Cookie `dsh-remote-*`，默认开启 `pairingEnabled: true`，30 天有效期）

运维按 `BUG-806` SOP 执行 `rotate-seat-tokens.ts --revoke-browser --apply` 或 `--revoke-browser-only --apply` 吊销失陷设备时，`revokeBrowserSessionSecret` 只删前者，完全保留 `client-remote-connection/browser-session`，使通过二维码/配对登录的攻击设备在轮换令牌与重建容器后仍保持最长 30 天的 `principal: { kind: 'owner' }` 完全控制权。此外，写入 `.credentials.yaml` 未获取 `credentials-local` 的跨进程文件锁，存在与运行中容器并发写竞态；且 `--revoke-browser-only` 未提示进程内存缓存的 `secret` 需重启才失效。

## 运行面
`tooling` / `deploy`（`tools/lib/dev/rotate-seats.ts`、`tools/deploy/rotate-seat-tokens.ts` 对接 `vendor/dsh` 远程配对认证）。

## 复现
在临时 `.credentials.yaml` 中同时写入 `client-connection/browser-session` 与 `client-remote-connection/browser-session` 后调用：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { revokeBrowserSessionSecret } from './packages/company-pack/../../tools/lib/dev/rotate-seats.ts'
const dir = mkdtempSync(join(tmpdir(), 'cred-'))
const file = join(dir, '.credentials.yaml')
writeFileSync(file, 'records:\n  client-connection/browser-session: stub-a\n  client-remote-connection/browser-session: stub-b\n')
console.log(revokeBrowserSessionSecret(file))
console.log(readFileSync(file, 'utf8'))
EOF
```
（等价命令：`node --import tsx/esm tools/deploy/rotate-seat-tokens.ts --revoke-browser-only --node-home <tmp> --apply`。）结果：`client-connection/browser-session` 被删除，而 `client-remote-connection/browser-session` 完好保留。

## 根因与证据
- `tools/lib/dev/rotate-seats.ts`（L14,198-222）：仅定义 `BROWSER_SESSION_CREDENTIAL_KEY = 'client-connection/browser-session'` 并只删除该键；经 `writeFileAtomic0600` 直接落盘，未配合 `credentials-local` 的跨进程文件锁。
- `tools/deploy/rotate-seat-tokens.ts`（L135-149,224-230）：`--revoke-browser-only` 仅调 `revokeBrowserSessionSecret` 且未提示需重启容器以清空内存 `secret`。
- `tools/deploy/node-entry.ts:67` 与 `vendor/dsh/packages/bundle/web-app/cordis.patch.yml`（L274-275,395-396）：同时启用两套会话认证。
- `vendor/dsh/packages/client/remote-connection/src/remote-auth.ts`（L14-15,255-289） 与 `vendor/dsh/packages/credentials/credentials-local/src/index.ts:680-725`：`client-remote-connection/browser-session` 签发 `dsh-remote-*`（30 天 owner Cookie）且运行期通过 `withFileLock` 串行写 `.credentials.yaml`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（凭据持久化 / 锁竞态）与 `#8`（运维吊销与容器边界）。
- 同类排查：直接绕过 `BUG-806` 的浏览器会话吊销保证；需同时确认 `vendor/dsh` `web-app` 组合中是否还有其他以 `browser-session` 结尾的签名密钥。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`revokeBrowserSessionSecret` 同时吊销 `client-connection/browser-session` 与 `client-remote-connection/browser-session`（并从单一列表驱动输出结果）；写入 `.credentials.yaml` 对齐 `credentials-local` 锁语义或在运行中容器明确要求停机/重启并打印重启警告。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（已吊销/失陷设备的 30 天 owner Cookie 持续有效）。

## 已修判定
- `--revoke-browser` 与 `--revoke-browser-only` 执行后 `.credentials.yaml` 内 `client-connection/browser-session` 与 `client-remote-connection/browser-session` 均被清除，并有对应测试覆盖；
- 并发写安全与需重启清空内存密钥的提示均已到位。

## 修复证据

- 改动面：`tools/lib/dev/rotate-seats.ts`、`tools/deploy/rotate-seat-tokens.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/tools/deploy-assets.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/tools/deploy-assets.spec.ts` 通过（绿）。
- 提交：commit 00890da0a45c92fa709d0b7e679679b036b55153
