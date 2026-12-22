---
status: 已修
severity: P0
opened: 2026-12-23
---

# BUG-1002：tracked-secrets 漏检反引号模板串、env 回退/三元、YAML 块标量注释与 PGP 私钥

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：已修（5c2ef56d）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent adfe13fe — 盲审拦截 3 处 blocker（UTF-16 奇长/help 前置/JSX 正则）后全部修复复验
>
> **留痕**：commit 5c2ef56d
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
提交反引号赋值、环境变量回退 `env.foo || '...'`、`process.env['X'] || '...'`、三元赋值、首行带 `#` 注释的 YAML `|`/`>` 块标量或 PGP 私钥块头（`BEGIN ... PGP PRIVATE KEY BLOCK`）时，`pnpm verify` 全部报告通过。

## 运行面
checks（安全门禁）

## 复现
```sh
node --import tsx/esm -e "import { findSecretAssignments } from './checks/lib/tracked-secrets.ts'; const k='a9f8'.repeat(8); const pgp=['-----BEGIN ','PGP PRIVATE KEY BLOCK-----'].join(''); console.log({ backtick: findSecretAssignments('const apiKey = \`'+k+'\`').length, fallback: findSecretAssignments('const token = env.foo || \''+k+'\'').length, ternary: findSecretAssignments('const apiKey = cond ? \''+k+'\' : \'\'').length, pgp: findSecretAssignments(pgp).length, baseline: findSecretAssignments('const token = \''+k+'\'').length })"
# 输出：{ backtick: 0, fallback: 0, ternary: 0, pgp: 0, baseline: 1 }
```

## 根因与证据
`checks/lib/tracked-secrets.ts:16-24` 的 `QUOTED_ASSIGN_RE` 漏反引号、仅匹配 `=` 直连；`:31` 的 `PRIV_KEY_RE` 漏 `BLOCK` 后缀；`:237-252` 的 YAML 块标量循环仅读首条非空行。

## 失败类与同类排查
门禁元漏洞 / 双解析器漏检（RE-51 Ch.05）。同类：`checks/gates/tracked-secrets.ts`（见 BUG-1053）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
补齐反引号、常见回退/三元右侧字面量、PGP `BLOCK` 私钥头与 YAML 块标量跳过注释/短前导行的扫描，并配负例回归。

## 已修判定
上述 6 类触发串在 `findSecretAssignments` 中全部命中，同时不增加既有仓库误报。

## 修复证据

- 改动面：`checks/lib/tracked-secrets.ts`、`checks/gates/tracked-secrets.ts`
- 红：修复前 `pnpm exec vitest run tests/repo/security/tracked-secrets.spec.ts` BUG-1002 漏检反引号、兜底/三元、YAML 块注释与 PGP 私钥
- 绿：补齐对应扫描模式并收紧误报边界后 `pnpm exec vitest run tests/repo/security/tracked-secrets.spec.ts` 绿
- 提交：commit 5c2ef56d
