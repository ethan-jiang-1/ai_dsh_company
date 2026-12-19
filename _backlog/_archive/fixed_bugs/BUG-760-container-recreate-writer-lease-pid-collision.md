---
status: 已修
severity: P0
opened: 2026-12-19
---

# BUG-760：容器重建后 writer lease 残留与 PID 复用导致 5/6 席位永久 dataBlocked

> 严重级别：P0（阻断）｜发现：2026-12-19｜状态：已修｜授权：用户 2026-12-19（全批 13 张缺陷修复授权）｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0；`bccdff4d` 清零 B1–B3；S4-local 真栈总验随组 E 执行)
>
> **留痕**：Note [2026-12-19-s4-local-docker-stack.md](../../../notes/implemented/architecture/2026-12-19-s4-local-docker-stack.md)

## 症状
在 S4-local Docker 栈执行 `docker compose up -d --build` 重建容器后，6 个角色容器中的 5 个（`ceo`、`cfo`、`cmo`、`vp-eng`、`vp-sales`）启动时均因 `company-pack.lock` 未清除且新鲜容器 PID 命名空间内存在/复用低 PID（`13` / `14`），判定为“另一个 writer 正在使用这个 home”，进入 `dataBlocked=true` 并令 `syncHubSeatSnapshot` 失败。且启动后 **3 小时以上**锁文件早已远超 `LEASE_STALE_MS`（120s）仍不会自动恢复，导致节点公司数据持续停写。影响后续 W10 真栈多角色写盘演练。

## 运行面
`host` + `composition` + `environment`（`packages/company-pack/src/host/run-bundle/lease.ts`、`tools/deploy/node-entry.ts`）。

## 复现
```sh
npx tsx -e "
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireCompanyLease } from './packages/company-pack/src/host/run-bundle/lease.ts'
const dir = mkdtempSync(join(tmpdir(), 'lease-repro-'))
try {
  writeFileSync(join(dir, 'company-pack.lock'), JSON.stringify({
    schema: 1, pid: process.ppid, token: 'old-container',
    startedAt: new Date(Date.now() - 3600_000).toISOString(),
  }))
  console.log('LEASE_RES:', JSON.stringify(acquireCompanyLease(dir)))
} finally { rmSync(dir, { recursive: true, force: true }) }
"
```
实跑输出（脱敏路径）：
```text
LEASE_RES: {"acquired":false,"path":"<TMP>/lease-repro-wJNbDm/company-pack.lock","reason":"另一个 writer 正在使用这个 home（pid 72620）","reasonEn":"Another writer is using this home (pid 72620)","holder":{"schema":1,"pid":72620,"token":"old-container","startedAt":"2026-12-19T11:34:56.098Z"}}
```
Live S4-local 容器现场（`StartedAt=2026-12-19T09:37:08Z`，排查时间 `2026-12-19T12:34:34Z`）：
```text
ceo: {"ts":"2026-12-19T09:37:18.849Z","level":"warn","name":"company:company-node","message":"company-pack: seat snapshot sync failed: CompanyWriteBlockedError: 公司数据已停写：另一个 writer 正在使用这个 home（pid 13）"}
ceo: dataBlocked=true (lock mtime=2026-12-19 09:36:49Z, pid=13; 当前存活 PID 仅 1/15/27/35)
cmo/vp-eng/vp-sales: dataBlocked=true (lock pid=14; 当前容器 PID 14 为 @esbuild/linux-arm64)
cfo: dataBlocked=true (lock pid=13)
coo: dataBlocked=false (pid=27)
```

## 根因与证据
- `packages/company-pack/src/host/run-bundle/lease.ts:234-249` 仅凭 `isAlive(current.pid) && age <= LEASE_STALE_MS`（120s）判断是否真有另一个 writer 持锁，不包含进程启动时间、容器/hostname 标识或可执行命令校验。
- 容器重建时，旧锁 mtime（`09:36:49Z`）距新容器启动（`09:37:18Z`）仅 ~29s（`<= 120s`），而新容器独立 PID 命名空间内 PID `13`/`14` 被新子进程（如 `@esbuild/linux-arm64`）复用，导致 `acquireCompanyLease` 误拒锁并停写。
- 停写状态一旦在 boot 写入 `write-gate`，后续没有重新尝试抢锁或恢复机制，即使 3 小时后旧锁已过期/PID 消失，5/6 容器仍永久停留在 `dataBlocked=true`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#8`（子进程 / 并发写 / 独立 home）与 `#2`（生命周期）。
- 同类排查：5/6 容器同因受影响（`ceo`、`cfo`、`cmo`、`vp-eng`、`vp-sales`），已合并为本单一张卡，不按席位拆卡；`tools/deploy/node-entry.ts` 对 `SIGTERM` 转发子进程后亦需确认锁文件已释放。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：① 在 `LeaseHolder` 记录进程/容器启动特征（如 `bootId` / `hostname` / `procStartTime`），容器重建或跨 boot 一律识别为陈旧锁；② `tools/deploy/node-entry.ts` 或容器入口确保单容器唯一 writer 且停机等待子进程退出；③ 评估启动期遇到可恢复 stale 锁的退避重试或清晰操作提示。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（P0 且触碰 writer lease 公开行为与 `runtime.md` 边界）；修复前须请示用户并确认是否补 Note。W10 真栈演练前若暂不修代码，只能先用清理陈旧锁/重建干净测试栈绕过。

## 已修判定
- `pnpm test tests/host/run-bundle/lease.spec.ts` 绿灯（修复前新增 `BUG-760` 异进程/容器重建低 PID 复用锁用例为红，修复后为绿）；
- 容器 `docker compose up -d --build` 重建（间隔 < 120s）后，全部 6/6 席位容器均成功获取 writer lease，`company-host.log` 中 `dataBlocked=false` 且零 `seat snapshot sync failed`；
- 模拟同 home 存在异 boot/已退出旧容器留下的低 PID 复用锁时，`acquireCompanyLease` 可安全接管；真同容器双进程抢同一 home 仍拒绝第二个 writer。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/lease.ts`、`tests/host/run-bundle/lease.spec.ts`
- 红：新增 `procStartToken` 守卫后运行 `pnpm test tests/host/run-bundle/lease.spec.ts` → 2 failed / 10 passed（`parseLinuxProcStartTicks is not a function` 与指纹不一致未接管）
- 绿：实现 `procStartToken` 指纹接管后运行 `pnpm test tests/host/run-bundle/lease.spec.ts` → 12 passed（盲审修正 `bccdff4d` 并入 `boot_id` 并区分 `fingerprint mismatch` 告警，12/12 复跑通过）
- 提交：commit 5955144b
