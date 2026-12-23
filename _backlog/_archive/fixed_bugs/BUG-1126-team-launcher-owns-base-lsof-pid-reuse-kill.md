---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1126：tools/dev/team.ts launcherOwnsBase 回退 lsof 判定过宽，PID 复用时可误杀无关进程

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（ab488e9e）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：2682e7f4 (3 BLOCKERs + NITs fixed: restore-local.sh RESTORING=0 guard & per-item exit aggregation & real failing-mv rollback test; host-observability/dev-instance/dev-tab-diag opposite-quote credential redaction & authority-bounded URL_USERINFO; team.ts try/finally around hubServer.close(); feedback-trace Basic prose non-FP & JSON Cookie; non-vacuous BUG-1132 assertion; BUG-1123 sibling survival check)
>
> **留痕**：commit ab488e9e
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`ps` 失败或未匹配时，`launcherOwnsBase` 只要进程打开任意 `${base}/` 下文件就判归属，`stopPreviousTeam` 随后发 `SIGTERM`/`SIGKILL`，PID 复用时可杀死编辑日志的无关进程。

## 运行面
tools（dev / team）

## 复现
```sh
sed -n '325,342p;388,402p' tools/dev/team.ts
# 定位：:329-336 lsof 仅查打开文件前缀，未验证 node/tsx/team.ts 或启动时间
```

## 根因与证据
`tools/dev/team.ts`（行 329-336,391-400）（同类：`tools/lib/core/dev-instance.ts:213` 在 `ps` `EPERM` 且无 `url` 时同款短路）。

## 失败类与同类排查
弱进程身份判定 / 误杀副作用（RE-31 Ch.04）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
缺失 `ps` 确认或启动时间（`lstart`/pidfile nonce）匹配时 fail-closed 拒绝发信号并报人核对。

## 已修判定
`ps` 不可用且无关进程打开 `<base>/foo.log` 时不向该 PID 发 `SIGTERM`/`SIGKILL`。

## 修复证据

- 改动面：`tools/dev/team.ts`、`tests/checks/round7-r8-ops.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-r8-ops.test.ts` launcherOwnsBase 回退宽泛 lsof 前缀匹配，PID 复用可误杀编辑日志的无关进程
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-r8-ops.test.ts` 5/5 passed（移除 lsof 回退，ps 未确认命令与 --base 时 fail-closed）
- 提交：commit ab488e9e
