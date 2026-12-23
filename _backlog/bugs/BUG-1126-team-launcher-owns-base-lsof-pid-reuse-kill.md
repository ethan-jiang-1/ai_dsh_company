---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1126：tools/dev/team.ts launcherOwnsBase 回退 lsof 判定过宽，PID 复用时可误杀无关进程

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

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
弱进程身份判定 / 误杀副作用（RE-31 Ch.04）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
缺失 `ps` 确认或启动时间（`lstart`/pidfile nonce）匹配时 fail-closed 拒绝发信号并报人核对。

## 已修判定
`ps` 不可用且无关进程打开 `<base>/foo.log` 时不向该 PID 发 `SIGTERM`/`SIGKILL`。
