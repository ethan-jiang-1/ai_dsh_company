---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-907：withCredentialsLockSync 不接管死 PID 的 stale lock——rotate-seats 卡 5s 后报 credentials file is locked，只能手工删锁

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 76c86465470eb2a8ca2759e7708ba0d289493c73

## 症状
`withCredentialsLockSync` 只做 `openSync(lockPath, 'wx')` 重试 5 秒，从不检查锁里的 PID 是否存活、也不接管 stale lock。上一次 rotate-seats 崩在写凭据期间会留下 `<credentials>.lock`（内容只有一行 pid）→ 之后每次 `rotate-seats --revoke-browser` 都卡 5 秒后抛 `credentials file is locked: …`，seat 轮换工作流走不通，只能手工删锁。对照：lease 模块有 PID 存活/指纹/mtime 三判据的 stale 接管（`host/run-bundle/lease.ts:270-290`）。

## 运行面
`tooling`（`tools/lib/dev/rotate-seats.ts:72-96`；调用 `revokeBrowserSessionSecret`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { revokeBrowserSessionSecret } from './tools/lib/dev/rotate-seats.ts'
const dir = mkdtempSync(join(tmpdir(), 'lead-lock-')); const p = join(dir, 'credentials.yaml')
writeFileSync(p, 'version: 1\nrecords:\n  client-connection/browser-session: x\n')
writeFileSync(p + '.lock', '999999\n')
const t0 = Date.now()
try { console.log('result', revokeBrowserSessionSecret(p)) }
catch (e) { console.log('threw after', Date.now() - t0, 'ms:', e.message) }
rmSync(dir, { recursive: true, force: true })
EOF
```
实跑输出：
```text
threw after 5016 ms: credentials file is locked: /var/folders/0_/42sp51652_79fdjkf6s2xj3w0000gp/T/lead-lock-PSM0QI/credentials.yaml.lock
```

## 根因与证据
- `tools/lib/dev/rotate-seats.ts:72-96`：`withCredentialsLockSync` 的循环只在 `openSync(lockPath, 'wx')` 成功或超时时结束；`EEXIST` 时仅 sleep 25ms，从不读锁内容、不判 PID 存活。
- 5 秒的 deadline 写在 `:74`；锁内容只是 `${process.pid}\n`（`:78`）——不读锁就无法知道持有者已死。
- 同仓对照 `host/run-bundle/lease.ts` 的 stale 接管（PID 存活 / procStartToken / mtime）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#8`（子进程 / 沙箱 / 并发写）与 `#2`（服务 / 生命周期）。

- 同类排查：`withCredentialsLockSync` 只在 `revokeBrowserSessionSecret` 一处用；`rotate-seats` 其它写凭据路径走 `writeFileAtomic0600`（无锁）。属第二轮 plan §6 末 P2 候选，本轮实跑确认并升 P1。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：与 lease 同口径接管死 PID / 超龄 stale lock（读 pid + 存活探测 + 写新 pid），或与 DSH credentials-local 的锁协议对齐（最长 30s 持有）；补「死 PID stale lock → 可接管」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现不再等 5 秒超时：死 PID 锁被接管，`revokeBrowserSessionSecret` 成功；活 PID 的锁仍拒绝。

## 修复证据

- 改动面：`tools/lib/dev/rotate-seats.ts`、`tests/tools/deploy-assets.spec.ts`
- 红：修复前 `pnpm test tests/tools/deploy-assets.spec.ts` 的 BUG-907 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/tools/deploy-assets.spec.ts` 通过（绿）。
- 提交：commit 76c86465470eb2a8ca2759e7708ba0d289493c73
