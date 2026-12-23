---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1097：verdict-hash-tool.ts check 分支漏 VERDICT_REL_RE 范围校验且无大小上限同步读盘

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（76c535eb）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 3a6b8111）— 修复全部 6 处 blocker（prd-gate 全量扫描 .dsh-company 段、lease per-call owner symbol 与 runtime-guard 传递、compliance-guards 三处 Object.hasOwn、duty-tools 共享 resolveDutySessionCwd、for-each-agent 瞬时抛错与重入保护、verdict-hash-tool O_NOFOLLOW+fstat+大小上限）并去重 workspace-fence helper 后复验通过
>
> **留痕**：commit 76c535eb
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`VERDICT_REL_RE` 仅在 `action === 'fix'` 中校验；`action === 'check'` 接受工作区内任意文件（如 `.dsh-company/collaboration.json`）返回 SHA-256 与 `body-sha256` 头；且两分支均无上限调用 `readFileSync`。

## 运行面
host（commands）

## 复现
```sh
sed -n '153,166p;195,224p' packages/company-pack/src/host/commands/verdict-hash-tool.ts
# 定位：:198 VERDICT_REL_RE 仅护 fix；:164 裸 readFileSync 无 size 上限
```

## 根因与证据
`packages/company-pack/src/host/commands/verdict-hash-tool.ts`（行 153-164,197-199,209-222）。

## 失败类与同类排查
守卫不对称 / 信息泄露与同步 DoS（RE-31 Ch.07 `RES-REM`）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
将 `VERDICT_REL_RE` 提升为 `check`/`fix` 共同前置校验，并在读盘前校验 `stat.size` 上限。

## 已修判定
`check` 非 `quality-loop/*.md` 路径与超限文件均被显式拒绝。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/verdict-hash-tool.ts`
- 红：修复前 `pnpm exec vitest run tests/host/commands/verdict-hash-tool.spec.ts` BUG-1097 check 分支跳过 VERDICT_REL_RE 且跟随软链/无大小上限
- 绿：修复后 `pnpm exec vitest run tests/host/commands/verdict-hash-tool.spec.ts` check 与 fix 均校验 VERDICT_REL_RE，改用 O_RDONLY|O_NOFOLLOW + fstatSync(isFile, <= 2 MiB) 经 fd 读取
- 提交：commit 76c535eb
