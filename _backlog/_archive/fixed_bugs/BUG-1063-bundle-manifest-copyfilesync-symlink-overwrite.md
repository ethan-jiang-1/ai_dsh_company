---
status: 已修
severity: P0
opened: 2026-12-23
---

# BUG-1063：writeBundleManifest 升级备份改用 copyFileSync 后跟随软链覆写任意宿主文件

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：已修（388215ef）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 a0599f2d）— 修复全部 6 处 blocker（自环软链 ELOOP、非 .dsh-company 父目录软链、lastIndexOf 真红用例、bootstrap .. 词法折叠、governance-export 写闸用例与 lstat 错误、signoff-tool 损坏收件箱 fail-closed）后复验通过
>
> **留痕**：commit 388215ef
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
B8（`d92ac972` / `BUG-1025`）把 `renameSync` 改为 `copyFileSync(plan.path, stalePath)`；当 `.dsh-company/bundle.json.v2.bak` 或 `.v3-<old>.bak`（或 `plan.path`）被预置为软链时，升级会跟随软链把 `bundle.json` 内容覆写到任意宿主机文件（实测 `victim.txt` 由 `ORIGINAL_SECRET` 被覆写为 `{"schema":2,"version":"0.1.0"}`）。

## 运行面
host（run-bundle）

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeBundleManifest } from './packages/company-pack/src/host/run-bundle/bundle-manifest.ts';
const dir = mkdtempSync(join(tmpdir(), 'r7-bm-'));
try {
  const ws = join(dir, 'ws'); const victim = join(dir, 'victim.txt');
  mkdirSync(join(ws, '.dsh-company'), { recursive: true });
  writeFileSync(victim, 'ORIGINAL_SECRET');
  writeFileSync(join(ws, '.dsh-company/bundle.json'), JSON.stringify({ schema: 2, version: '0.1.0' }));
  symlinkSync(victim, join(ws, '.dsh-company/bundle.json.v2.bak'));
  writeBundleManifest({ action: 'upgrade', path: join(ws, '.dsh-company/bundle.json'), legacyPath: join(ws, '.dsh-company/bundle.json.v2.bak'), backupPath: join(dir, 'bk.json'), manifest: { schema: 3, companyId: 'cid-1', pack: { name: 'dsh-company-pack', version: '0.14.2' }, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', kind: 'company' } } as any);
  console.log('victim:', readFileSync(victim, 'utf8'));
} finally { rmSync(dir, { recursive: true, force: true }); }"
# 实测输出：victim: {"schema":2,"version":"0.1.0"}（ORIGINAL_SECRET 被覆写）
```

## 根因与证据
`packages/company-pack/src/host/run-bundle/bundle-manifest.ts:354-359` 在调用 `copyFileSync(plan.path, stalePath)` 前未对 `plan.path` 与 `stalePath` 执行 `lstatSync` / `companyFileProblem` 软链检查，也未用 `O_NOFOLLOW` / `COPYFILE_EXCL` 写备份。

## 失败类与同类排查
修复回归（Trail of Bits PR regression，RE-31 Ch.05）/ 软链跟随任意文件覆写。同类：`appendUpgradeLog`（`:62`）已用 `companyFileProblem`，`writeBundleManifest` 漏检。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`writeBundleManifest` 写入备份前同时检查 `plan.path` 与 `stalePath` 非软链（或经临时文件 `wx` + `O_NOFOLLOW` 原子落盘/拒绝软链目标）。

## 已修判定
预置软链于 `bundle.json.v2.bak` / `bundle.json.v3-<old>.bak` / `bundle.json` 时，宿主机目标文件字节不变且抛出/拒绝或跳过备份。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/bundle-manifest.ts`
- 红：修复前 `pnpm exec vitest run tests/host/run-bundle/bundle-manifest.spec.ts` BUG-1063 软链 victim.txt 被覆写为 bundle.json
- 绿：修复后 `pnpm exec vitest run tests/host/run-bundle/bundle-manifest.spec.ts` 通过 lstatSync + COPYFILE_EXCL 临时备份与 renameSync 不再跟随软链
- 提交：commit 388215ef
