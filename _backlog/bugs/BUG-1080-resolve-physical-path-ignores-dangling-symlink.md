---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1080：resolvePhysicalPath 吞掉悬空软链 ENOENT 回退词法路径，绕过 dutyDraftWriteProblem

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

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
软链校验 fail-open（`BUG-808`/`BUG-984` 盲区，RE-31 Ch.07）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
对悬空软链使用 `lstatSync` + `readlinkSync` 递归解析目标（带环检测），或在写闸入口直接拒绝任何软链。

## 已修判定
悬空软链指向 `drafts/<self>.md` 以外路径时 `dutyDraftWriteProblem` 明确拒绝。
