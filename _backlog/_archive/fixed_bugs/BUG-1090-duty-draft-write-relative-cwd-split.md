---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1090：dutyDraftWriteProblem 按 dutyWorkspace 而非会话实时 cwd 解析相对 file_path 导致越界写

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（76c535eb）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 3a6b8111）— 修复全部 6 处 blocker（prd-gate 全量扫描 .dsh-company 段、lease per-call owner symbol 与 runtime-guard 传递、compliance-guards 三处 Object.hasOwn、duty-tools 共享 resolveDutySessionCwd、for-each-agent 瞬时抛错与重入保护、verdict-hash-tool O_NOFOLLOW+fstat+大小上限）并去重 workspace-fence helper 后复验通过
>
> **留痕**：commit 76c535eb
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`duty-*` 会话若 `cwd` 与 `dutyWorkspace` 不同，提交相对路径 `.dsh-company/deliverables/x/drafts/cfo.md` 时，守卫按 `dutyWorkspace` 放行，而 `vendor/dsh` `write`/`edit` 执行器按会话实时 `workingDirectory` 写入 `/other/project/...`。

## 运行面
host（company-node / delegation）

## 复现
```sh
sed -n '45,56p' packages/company-pack/src/host/company-node/duty-tools.ts && sed -n '62,76p' packages/company-pack/src/host/delegation/duty-tool-guard.ts
# 定位：duty-tools.ts:48-52 用 options.dutyWorkspace，忽略会话 live cwd
```

## 根因与证据
`packages/company-pack/src/host/company-node/duty-tools.ts:48-52` 与 `duty-tool-guard.ts:68` 未传入会话实时 `workingDirectory`（对比 `prd-gate.ts:485` 与 `workspace-fence.ts:255`）。

## 失败类与同类排查
守卫↔执行器基准目录分裂（RE-31 Ch.02 `ParseGap`）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
在 `duty-tool-guard.ts` 解析实时 `workingDirectory`，若与 `dutyWorkspace` 不一致则按真实目标路径校验并拒绝越出 `dutyWorkspace`。

## 已修判定
相对路径在 `cwd !== dutyWorkspace` 时被守卫按执行器实际目标路径拦截。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/duty-tools.ts`、`packages/company-pack/src/host/delegation/duty-tool-guard.ts`、`packages/company-pack/src/host/company-node/duty-agent.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/duty-tool-guard.spec.ts` BUG-1090 相对路径 cwd 解析在守卫与执行器间分裂
- 绿：修复后 `pnpm exec vitest run tests/host/delegation/duty-tool-guard.spec.ts` 抽取共享 resolveDutySessionCwd(agent)（优先 live workingDirectory，回退 header.cwd）统一两端
- 提交：commit 76c535eb
