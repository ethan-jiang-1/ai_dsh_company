---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1161：`rotating-log` 的 `backupSafe` 把「`<log>.1` 是软链」从安全轮转变成永不轮转 + 无界追加

> 严重级别：P1（资源耗尽型回归）｜发现：2026-12-24｜状态：已修（87eb42422d87941c091537183dbf944966b34163）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 fbb98713）— PASS（blocker 0；首轮 1 blocker 边界修复于 5476fe88，两轮新 blocker 修复于 6bb9d45c/fbb98713 复核清零；主修复 87eb4242）
>
> **留痕**：commit 87eb42422d87941c091537183dbf944966b34163
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
BUG-1077 的修复在轮转前检查 `<log>.1`：若它是软链或非普通文件，`backupSafe = false` → 跳过 rename → 随后仍 `O_APPEND` 追加。于是日志突破上限后无限增长、永不轮转。实测 `maxBytes = 10`、`.1` 预置为指向盘外文件的软链时，追加 5 行后日志 110 字节、从未轮转（盘外文件未被触碰，所以不是越权写，而是可用性回归）。修复前的裸 `renameSync(path, path + '.1')` 在 POSIX 下替换目标目录项本身、不跟随目标软链，本来就安全。

## 运行面
host/logging（rotating-log）→ host 观测日志与 `<DSH_HOME>/logs/*.log`

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, writeFileSync, symlinkSync, readFileSync, statSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendRotatingLine } from './packages/company-pack/src/host/logging/rotating-log.ts'
const dir = mkdtempSync(join(tmpdir(), 'r8-1161-'))
const log = join(dir, 'host.log')
const outside = join(dir, 'outside.txt')
writeFileSync(outside, 'ORIGINAL\n', 'utf8')
symlinkSync(outside, join(dir, 'host.log.1'))
for (let i = 0; i < 5; i++) appendRotatingLine(log, 'line ' + i + ' padding padding', 10)
console.log(JSON.stringify({ logBytes: statSync(log).size, maxBytes: 10, rotated: existsSync(join(dir, 'host.log.1')) && !readFileSync(join(dir, 'host.log.1'), 'utf8').startsWith('ORIGINAL'), outsideIntact: readFileSync(outside, 'utf8') === 'ORIGINAL\n' }))"
# 实测输出：
# {"logBytes":110,"maxBytes":10,"rotated":false,"outsideIntact":true}
```

## 根因与证据
`packages/company-pack/src/host/logging/rotating-log.ts:72-86`：`backupSafe` 为 false 时不 rename，随后仍 `openSync(..., O_APPEND)` 追加；修复把「目标可疑」一律降级为「不轮转」，未区分「拒绝轮转但仍要保上限」（例如改用 `unlink` 后 rename、或轮转到 `.2`）。

## 失败类与同类排查
过度拒绝导致的资源回归（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1077（本条是其修复引入的新缺陷）。同类排查：其它「可疑目标 → 放弃操作但继续写入」的守卫（`host/run-bundle/lease.ts` 的锁文件处理、`host/cultivation/revoke-journal.ts` 的 pending 恢复）。

## 修复方案与范围

实际落地（commit 87eb42422d87941c091537183dbf944966b34163）：rotating-log 在 .1 是软链时先 unlinkSync 链接本身（不跟随目标）再 rename，仍按 maxBytes 轮转；非文件非软链与 stat EACCES 仍跳过轮转（旧行为）；rename 失败仍吞掉。


## 已修判定
`<log>.1` 为软链时日志仍按 `maxBytes` 轮转，且不写穿到软链目标。

## 修复证据

- 改动面：`packages/company-pack/src/host/logging/rotating-log.ts`、`tests/host/logging/rotating-log.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1161 的回归测试）运行 `pnpm exec vitest run tests/host/logging/rotating-log.spec.ts` 实测非零退出（<log>.1 为软链时 backupSafe=false → 跳过轮转仍追加 → 日志无界增长）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/host/logging/rotating-log.spec.ts` 实测通过（rotating-log.spec.ts 全绿（.1 软链时仍按 maxBytes 轮转且不写穿目标））
- 提交：commit 87eb42422d87941c091537183dbf944966b34163
