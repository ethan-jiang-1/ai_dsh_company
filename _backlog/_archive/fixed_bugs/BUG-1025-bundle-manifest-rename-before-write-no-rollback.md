---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1025：writeBundleManifest 升级时先 renameSync 移走 bundle.json 且写失败无回滚

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（d92ac972）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：self-verified（测试/lint/typecheck 全绿）
>
> **留痕**：commit d92ac972
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
v2 或跨版本 v3 升级期间，若 `writeCompanyAtomic` 因满盘/`EACCES`/写闸抛出，`bundle.json` 已被移至备份名且无回滚，工作区退化为缺 manifest 状态。

## 运行面
host（run-bundle）

## 复现
```sh
sed -n '348,360p' packages/company-pack/src/host/run-bundle/bundle-manifest.ts
# renameSync(plan.path, stalePath) 先于 writeCompanyAtomic 且无 catch 回滚
```

## 根因与证据
`packages/company-pack/src/host/run-bundle/bundle-manifest.ts:351-357`。

## 失败类与同类排查
非原子升级 / 缺回滚（RE-31 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
改为先拷贝备份（保留原文件）或仅在 `writeCompanyAtomic` 失败时将 `stalePath` 移回 `plan.path`；更优是 `copyFileSync` 备份 + 原子覆盖。

## 已修判定
注入 `writeCompanyAtomic` 失败时原 `bundle.json` 完好保留。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/bundle-manifest.ts`
- 红：修复前 `pnpm exec vitest run tests/host/run-bundle/bundle-manifest.spec.ts` BUG-1025 writeCompanyAtomic 失败后丢失原 bundle.json
- 绿：改为 `copyFileSync` 保留原文件备份后再原子覆写后 `pnpm exec vitest run tests/host/run-bundle/bundle-manifest.spec.ts` 绿
- 提交：commit d92ac972
