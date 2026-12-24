---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1139：`dev-process` 用过期 lease 文件合成 holder 并直接 SIGTERM → PID 复用时误杀无关进程

> 严重级别：P1（误杀本地进程）｜发现：2026-12-24｜状态：已修（87eb42422d87941c091537183dbf944966b34163）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 fbb98713）— PASS（blocker 0；首轮 1 blocker 边界修复于 5476fe88，两轮新 blocker 修复于 6bb9d45c/fbb98713 复核清零；主修复 87eb4242）
>
> **留痕**：commit 87eb42422d87941c091537183dbf944966b34163
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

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
弱进程身份判定 / 误杀副作用（[failure classes](../../../tests/failure-classes.md)）。与 BUG-1126（`tools/dev/team.ts` 的 lsof 路径 PID 复用）同族不同路径——该卡「同类排查」只点了 `tools/lib/core/dev-instance.ts`，未覆盖 `dev-process.ts` 的 lease 合成路径。

## 修复方案与范围

实际落地（commit 87eb42422d87941c091537183dbf944966b34163）：findLiveHomeHolders 的 lease 合成分支改活体 verifyPidIsDshInstance(lease.pid,{home,startedAt})（held-unverified 永不当已验真，不直接信 lease.isDsh）；stopHomeDshHolders 发 SIGTERM 前用与 SIGKILL 相同判据再验一次；lease 读取提前。


## 已修判定
把 `company-pack.lock` 写成 `{state:'held', pid:<无关进程 pid>, isDsh:true}` 后跑窗口重启，该 pid 不会被 SIGTERM。

## 修复证据

- 改动面：`tools/drivers/dev-process.ts`、`tests/checks/round7-r8-ops.test.ts`、`tests/tools/dev-instance.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1139 的回归测试）运行 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-r8-ops.test.ts` 实测非零退出（防御性加固：基线读侧 readCompanyLeaseFile 已 verifyPidIsDshInstance（原卡零活体校验前提不成立），无可复现红；新增不变量回归在基线亦绿）
- 绿：修复后运行同一条 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-r8-ops.test.ts` 实测通过（round7-r8-ops.test.ts 7/7 passed（lease 文件 isDsh:true 但 pid 非 DSH → holder.isDsh false / held-unverified））
- 提交：commit 87eb42422d87941c091537183dbf944966b34163
