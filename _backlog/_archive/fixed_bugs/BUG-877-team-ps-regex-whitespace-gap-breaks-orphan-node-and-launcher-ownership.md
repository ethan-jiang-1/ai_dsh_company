---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-877：ps 身份正则 `(?:^|[\\/])` 漏了空格——`dev:team --restart` 的孤儿节点清理与 launcher 归属双失效

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit e3c3eecaed503513db6d3fa0a227c1b0cb8db7a3

## 症状
`dev:team` 启动的 node 子进程 argv 是**相对**路径 `vendor/dsh/apps/cli/src/bin.ts`（`tools/dev/team.ts:224`），`ps -o command=` 里 `vendor` 前面是空格；而 `teamNodeProcessMatches` 的正则要求 `vendor` 前是行首或 `/`（`(?:^|[\\/])`）→ 永不匹配。于是 launcher 崩溃/被杀后（`team.json` 还在、`teamPid` 已死）再 `--restart`，`stopOrphanTeamNodes` 对每个真实节点都返回 false，孤儿节点继续持有 `<base>/<role>/home` 的会话锁，新 team 起不来。`teamLauncherCommandMatches` 同一形状的漏空格使 `--restart` 的 `--base` 归属核验 ps 分支也永不命中，只剩 `lsof` 前缀回退（可误杀复用 PID / 无 lsof 时拒绝正确 launcher）。

## 运行面
`tooling`（`tools/dev/team.ts:348`、`tools/dev/team.ts:333-341`、`tools/lib/dev/team.ts:33-49`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { teamLauncherCommandMatches } from './tools/lib/dev/team.ts'
const nodeCmd = 'node --import tsx/esm vendor/dsh/apps/cli/src/bin.ts --profile company -- --port 45678 --no-open'
const nodeRe = /(?:^|[\\/])vendor[\\/]dsh[\\/]apps[\\/]cli[\\/]src[\\/]bin\.ts(?:\s|$)/u
console.log('launcherRelative:', teamLauncherCommandMatches('node --require /app/node_modules/.pnpm/tsx@4.23.15/node_modules/tsx/dist/preflight.cjs --import file:///app/node_modules/.pnpm/tsx@4.23.15/node_modules/tsx/dist/loader.mjs tools/dev/team.ts --base /x'))
console.log('launcherAbsolute:', teamLauncherCommandMatches('node /repo/tools/dev/team.ts --base /x'))
console.log('orphanNodeMatch:', nodeRe.test(nodeCmd))
EOF
```
实跑输出：
```text
launcherRelative: false
launcherAbsolute: true
orphanNodeMatch: false
```

## 根因与证据
- `tools/dev/team.ts:348`：`/(?:^|[\\/])vendor[\\/]dsh[\\/]apps[\\/]cli[\\/]src[\\/]bin\.ts(?:\s|$)/u` —— 真实 argv 是 `... tsx/esm vendor/...`，`vendor` 前是空格，不匹配。同文件 `:349` 的 `--port` 正则用的是 `(?:^|\\s)`，是对的。
- `tools/lib/dev/team.ts:34`：`teamLauncherCommandMatches` 的 `(?:^|[\\/])tools[\\/]dev[\\/]team\.ts` 同病（真实 `pnpm dev:team` 经 tsx 的 argv 也是相对路径）；`tools/dev/team.ts:333-341` 的 lsof 回退只比前缀、不核验 command。
- 对照 `tools/lib/core/dev-instance.ts` 的 `DSH_COMMAND_RE` 用的是 `(?:^|[/\\s])`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#8`（子进程 / 锁）与 `#2`（生命周期 / 残留）。
- 同类排查：同文件/同家族所有 ps 身份正则（`teamLauncherCommandMatches`、`teamNodeProcessMatches`）；`--port` 正则正确可作对照。`BUG-865` 新加的 `teamNodeProcessMatches`/`stopOrphanTeamNodes` 未覆盖此形状；`tests/tools/team.spec.ts:64` 只测了绝对路径 `/repo/tools/dev/team.ts`（盲区）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：两个正则的分隔符前置改为 `(?:^|[\\/\\s])`；补「相对 argv」用例；lsof 回退应同时核验 command 含 team.ts 而非只比路径前缀。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（`--restart` 无法清理孤儿节点、无法识别正确 launcher → 工作流走不通 / 可能误杀）。

## 已修判定
- 上面复现的 `launcherRelative` 与 `orphanNodeMatch` 都变 true；绝对路径与旧有正例不回归；
- `stopOrphanTeamNodes` 能按真实 argv 命中并终止孤儿；`--restart` 的 `--base` 归属核验走 ps 分支成立。

## 修复证据

- 改动面：`tools/lib/dev/team.ts`、`tools/dev/team.ts`、`tests/tools/team.spec.ts`
- 红：修复前 `pnpm test tests/tools/team.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/tools/team.spec.ts` 通过（绿）。
- 提交：commit e3c3eecaed503513db6d3fa0a227c1b0cb8db7a3
