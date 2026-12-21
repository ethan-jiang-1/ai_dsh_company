---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-876：`pnpm company` 每次启动在 `chmodSync(logPath)` 处 ENOENT 崩溃——`createWriteStream` 是异步建文件，BUG-866 的 0600 修复引入的回归

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit e3c3eecaed503513db6d3fa0a227c1b0cb8db7a3

## 症状
`tools/dev/company.ts:337` `createWriteStream(logPath, { flags:'a', mode:0o600 })` 是异步 open（`_construct` 下一 tick 才建文件），`:338` 立刻 `chmodSync(logPath, 0o600)` 必抛 `ENOENT`——文件是新建的（时间戳按 ms 唯一，不存在旧文件）。`pnpm company`（非 `--help` / `--install-only`）还没 spawn 子进程就退出，整个 dev company 启动入口不可用。BUG-866 为 0600 同时加了 `mode` 与 `chmod`，只留 `mode` 即可。

## 运行面
`tooling`（`tools/dev/company.ts:336-338`）。

## 复现
```sh
node --input-type=module -e 'import {createWriteStream,existsSync,chmodSync,mkdtempSync} from "node:fs"; import {tmpdir} from "node:os"; import {join} from "node:path"; const p=join(mkdtempSync(join(tmpdir(),"cws-")),"x.log"); createWriteStream(p,{flags:"a",mode:0o600}); console.log("exists=",existsSync(p)); try{chmodSync(p,0o600);console.log("ok")}catch(e){console.log(e.code,e.message)}'
```
实跑输出：
```text
exists= false
ENOENT ENOENT: no such file or directory, chmod '/var/folders/.../cws-.../x.log'
```
（`git blame tools/dev/company.ts` 显示 337-338 两行均出自 00890da0 的 BUG-866 修复。）

## 根因与证据
- `tools/dev/company.ts:337-338`：`createWriteStream(logPath, ...)` 返回后文件尚未创建；`chmodSync` 同步调用立即 ENOENT。
- `git log -S'chmodSync(logPath' -- tools/dev/company.ts` → `00890da0`（BUG-866 为日志加 0600 的提交）。
- 同文件 `runningNode` 的 `chmodSync(node.logFile, 0o600)` 在 `createWriteStream` 之前（且先 `writeFileSync` 建了文件），不受影响；这是唯一处。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#8`（子进程 / 启动）与 `#10`（配置 / 组合）。
- 同类排查：`grep createWriteStream` 后紧跟 `chmod` 的写法（仅此一处）；同文件 `flushLog` 无此问题。`BUG-866` 只报了 company.ts 日志 0644 / 跨 chunk 脱敏，本崩溃是那次修复新增的回归。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：删掉 `chmodSync(logPath, 0o600)`（`createWriteStream` 的 `mode: 0o600` 已足够，新建文件按 mode 落盘）；或先 `writeFileSync(logPath, '', { flag:'a', mode:0o600 })` 建文件再 chmod。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（dev 启动入口必崩）。

## 已修判定
- `pnpm company` 能走到 spawn（日志文件 0600 且无 ENOENT）；
- 上面一行复现在修复后不再抛错；日志脱敏 / 0600 仍成立。

## 修复证据

- 改动面：`tools/dev/company.ts`、`tools/lib/dev/company-log.ts`、`tests/tools/deploy-assets.spec.ts`
- 红：修复前 `pnpm test tests/tools/deploy-assets.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/tools/deploy-assets.spec.ts` 通过（绿）。
- 提交：commit e3c3eecaed503513db6d3fa0a227c1b0cb8db7a3
