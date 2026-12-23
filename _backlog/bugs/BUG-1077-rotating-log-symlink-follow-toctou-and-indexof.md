---
status: 调查中
severity: P0
opened: 2026-12-23
---

# BUG-1077：rotating-log.ts 跟随叶/父软链追加任意文件、轮转存在 ENOENT 竞态且 indexOf 截错工作区

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
若 `<DSH_HOME>/logs/company-host.log`（或 `client-errors.log`、`upgrade.log`）为软链，`appendRotatingLine` 会直接跟随软链向宿主机任意文件追加日志；多进程轮转在 `existsSync` 与 `statSync` 间存在未捕获 `ENOENT`；且 `path.indexOf(marker)` 在祖先目录含 `.dsh-company/` 时截错工作区。

## 运行面
host（logging）

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, symlinkSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendRotatingLine } from './packages/company-pack/src/host/logging/rotating-log.ts';
const d = mkdtempSync(join(tmpdir(), 'r7-log-'));
try {
  const victim = join(d, 'victim.txt'); const link = join(d, 'host.log');
  writeFileSync(victim, 'CLEAN\n'); symlinkSync(victim, link);
  appendRotatingLine(link, '{"msg":"injected"}\n', 1024);
  console.log('victim:', JSON.stringify(readFileSync(victim, 'utf8')));
} finally { rmSync(d, { recursive: true, force: true }); }"
# 实测输出：victim: "CLEAN
{"msg":"injected"}
"
```

## 根因与证据
`packages/company-pack/src/host/logging/rotating-log.ts`（行 20-23,27-34） 未检查 `lstatSync`/`O_NOFOLLOW`、`existsSync`+`statSync` 位于 `try/catch` 之外、`path.indexOf(marker)` 应为 `lastIndexOf`。

## 失败类与同类排查
软链跟随写 + TOCTOU 竞态（RE-31 Ch.04/05）。同类对比：`safe-file.ts` 已严格校验软链。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
检查叶文件与父目录非软链（优先 `openSync(..., O_APPEND | O_CREAT | O_NOFOLLOW)`），把 `statSync` 收入 `try/catch` 处理 `ENOENT`，并改用 `lastIndexOf`。

## 已修判定
软链目标不被写入；并发轮转不抛未捕获 `ENOENT`；嵌套 `.dsh-company` 路径解析到内层工作区。
