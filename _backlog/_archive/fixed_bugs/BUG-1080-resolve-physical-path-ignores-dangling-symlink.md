---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1080：resolvePhysicalPath 吞掉悬空软链 ENOENT 回退词法路径，绕过 dutyDraftWriteProblem

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（388215ef）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 a0599f2d）— 修复全部 6 处 blocker（自环软链 ELOOP、非 .dsh-company 父目录软链、lastIndexOf 真红用例、bootstrap .. 词法折叠、governance-export 写闸用例与 lstat 错误、signoff-tool 损坏收件箱 fail-closed）后复验通过
>
> **留痕**：commit 388215ef
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
在 `drafts/cfo.md` 预置指向不存在目标（如 `../../../signoffs/ceo.md`）的悬空软链时，`resolvePhysicalPath` 捕获 `ENOENT` 后直接回退词法路径，导致 `dutyDraftWriteProblem` 误判合法放行。

## 运行面
host（company-node / run-bundle）

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dutyDraftWriteProblem } from './packages/company-pack/src/host/company-node/duty-tools.ts';
const d = mkdtempSync(join(tmpdir(), 'r7-dt-'));
try {
  mkdirSync(join(d, '.dsh-company/deliverables/acme/drafts'), { recursive: true });
  symlinkSync('../../../signoffs/ceo.md', join(d, '.dsh-company/deliverables/acme/drafts/cfo.md'));
  console.log('result:', dutyDraftWriteProblem({ file_path: '.dsh-company/deliverables/acme/drafts/cfo.md' }, 'cfo', d));
} finally { rmSync(d, { recursive: true, force: true }); }"
# 实测输出：result: undefined（放行悬空软链）
```

## 根因与证据
`packages/company-pack/src/host/run-bundle/paths.ts:23-35` 对 `realpathSync.native` 报错直接回退 `current = next`，未用 `lstatSync` 识别并跟随/拒绝悬空软链。

## 失败类与同类排查
软链校验 fail-open（`BUG-808`/`BUG-984` 盲区，RE-31 Ch.07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
对悬空软链使用 `lstatSync` + `readlinkSync` 递归解析目标（带环检测），或在写闸入口直接拒绝任何软链。

## 已修判定
悬空软链指向 `drafts/<self>.md` 以外路径时 `dutyDraftWriteProblem` 明确拒绝。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/paths.ts`、`packages/company-pack/src/host/company-node/duty-tools.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/duty-tools.spec.ts` BUG-1080 悬空软链与自环软链被放行
- 绿：修复后 `pnpm exec vitest run tests/host/company-node/duty-tools.spec.ts` lstat+readlink 展开悬空软链并在 40 跳抛 ELOOP fail-closed
- 提交：commit 388215ef
