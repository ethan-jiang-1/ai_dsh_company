---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1027：runtime-guard 在安全与版本校验前就持久化写入 company/settings.json

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（d92ac972）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit d92ac972
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
从不安全目录、不存在目录或损坏/v99 `bundle.json` 工作区启动时，`writeSavedWorkspace` 在 `validateCompanyHome`、`existsSync` 与 `readBundleManifestState` 之前执行，将坏工作区永久写入默认设置。

## 运行面
host（run-bundle）

## 复现
```sh
sed -n '139,184p' packages/company-pack/src/host/run-bundle/runtime-guard.ts
# :141-145 早于 :151 / :158 / :179
```

## 根因与证据
`packages/company-pack/src/host/run-bundle/runtime-guard.ts:141-180`。

## 失败类与同类排查
副作用先于校验（RE-31 Ch.05/07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
把 `writeSavedWorkspace` 移至全部安全、存在性与 manifest 兼容性校验通过之后。

## 已修判定
传入不安全/不存在/v99 盘时 `company/settings.json` 保持不变。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/runtime-guard.ts`
- 红：修复前 `pnpm exec vitest run tests/host/run-bundle/runtime-guard.spec.ts` BUG-1027 未校验盘先写入 settings.json
- 绿：将 `writeSavedWorkspace` 移至安全/存在性/manifest 校验通过之后后 `pnpm exec vitest run tests/host/run-bundle/runtime-guard.spec.ts` 绿
- 提交：commit d92ac972
