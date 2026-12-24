---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1139：`dev-process` 用过期 lease 文件合成 holder 并直接 SIGTERM → PID 复用时误杀无关进程

> 严重级别：P1（误杀本地进程）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
DSH 崩溃会在 home 留下 `company-pack.lock`（`state: held|held-unverified`、带 `pid` 与 `isDsh: true`）。重启窗口时 `findLiveHomeHolders` 在 `lsof +D` 扫不到该 pid 的情况下走「补扫盘面 lease」分支，直接用磁盘旧值合成一条 holder（`isDsh: lease.isDsh === true`，零活体校验）；`stopHomeDshHolders` 随即对 `h.isDsh` 为真的目标 `terminatePid(pid,'SIGTERM')`。若该 pid 已被无关进程复用，被杀的是别人的进程。5 秒后的 SIGKILL 分支反而重新 `verifyPidIsDshInstance`，说明作者知道要验真，只有 SIGTERM 这一跳漏了。

## 运行面
tools/drivers（dev-process）＋ tools/lib/core（dev-instance）＋ tools/repo（e2e-clean）

## 复现
```sh
node --import tsx/esm -e "
import { readFileSync } from 'node:fs'
const src = readFileSync('tools/drivers/dev-process.ts', 'utf8').split('\n')
console.log(src.slice(250, 270).join('\n'))
console.log('---')
console.log(src.slice(307, 318).join('\n'))"
# 实测输出（节选）：
#   const lease = readCompanyLeaseFile(absHome)
#   const leaseHeld = lease.state === 'held' || lease.state === 'held-unverified'
#   if (leaseHeld && typeof lease.pid === 'number') {
#     ...
#     else { holders.push({ pid: lease.pid, ..., isDsh: lease.isDsh === true, openFiles: [] })   ← 无 verifyPidIsDshInstance
#   const targets = scan.holders.filter(h => h.isDsh && !excluded.has(h.pid))
#   for (const h of targets) { ...; terminatePid(h.pid, 'SIGTERM') }
```
破坏性路径未实跑（会真杀进程）；判据 = 合成 holder 分支无任何活体校验，而同一文件的 SIGKILL 分支有。

## 根因与证据
`tools/drivers/dev-process.ts:251-269`：lease 分支的 `else` 合成 holder 时 `isDsh` 逐字取自磁盘旧值，`held-unverified`（语义即「未核」）也被当真；`:308-317` 的 `stopHomeDshHolders` 立刻发 SIGTERM；`:330` 起的 SIGKILL 前才 `verifyPidIsDshInstance`。

## 失败类与同类排查
弱进程身份判定 / 误杀副作用（[failure classes](../../tests/failure-classes.md)）。与 BUG-1126（`tools/dev/team.ts` 的 lsof 路径 PID 复用）同族不同路径——该卡「同类排查」只点了 `tools/lib/core/dev-instance.ts`，未覆盖 `dev-process.ts` 的 lease 合成路径。

## 修复方案与范围
合成 holder 必须先 `verifyPidIsDshInstance(pid, { home })` 才允许 `isDsh = true`；`held-unverified` 一律按未验真处理；SIGTERM 前与 SIGKILL 前用同一判据。

## 已修判定
把 `company-pack.lock` 写成 `{state:'held', pid:<无关进程 pid>, isDsh:true}` 后跑窗口重启，该 pid 不会被 SIGTERM。
