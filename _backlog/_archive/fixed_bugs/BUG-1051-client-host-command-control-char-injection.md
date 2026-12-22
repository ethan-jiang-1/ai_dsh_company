---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1051：saveStartup 与 handleRequestSignoff 未拒 \r/\n/\u0000 穿透命令边界

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（97374b60）｜授权：用户授权（2026-12-23 第六轮全部自主修完）｜审查：自审 + 回归测试
>
> **留痕**：commit 97374b60
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
在 `StrategyPanel` wiki 输入或 HQ `request-signoff` 的 `line`/`summary` 中含 `\r`/`\n`/`\u0000` 时，客户端拼接与宿主解析器均放行，污染 `startup.json` 与外发 Hub notice。

## 运行面
client/host（命令）

## 复现
```sh
sed -n '64,70p' packages/company-pack/src/client/startup/startup-handlers.ts && sed -n '70,78p' packages/company-pack/src/host/commands/settings-command.ts && sed -n '1556,1578p' packages/company-pack/src/client/ux/company-hq.tsx
```

## 根因与证据
BUG-829 只拦 `::` 与 `--slug=`，未拒控制字符；`saveStartup` 与 `settings-command.ts` 同样漏检。

## 失败类与同类排查
控制字符注入 / BUG-829 不完整。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
在 Client 构造端与 Host 解析端统一拒绝 `[\r\n\u0000]`（或全部 C0 控制字符）。

## 已修判定
含换行或 NUL 的输入在两端均被拒绝且不发命令。

## 修复证据

- 改动面：`packages/company-pack/src/client/startup/startup-handlers.ts`、`packages/company-pack/src/host/commands/settings-command.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/startup/startup-handlers.spec.ts`、`tests/host/commands/settings-command.spec.ts`
- 红：`pnpm exec vitest run tests/client/startup/startup-handlers.spec.ts tests/host/commands/settings-command.spec.ts`（修前未拒绝 \r/\n/\0 控制字符）
- 绿：`pnpm exec vitest run tests/client/startup/startup-handlers.spec.ts tests/host/commands/settings-command.spec.ts`（全绿）
- 提交：commit 97374b60
