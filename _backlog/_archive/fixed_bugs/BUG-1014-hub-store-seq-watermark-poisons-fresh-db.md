---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1014：新 Hub DB 被旧 .seq-watermark.json 污染，导致第二次重启误轮换 instanceId

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（a3379f81）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 327a6954 — 盲审确认保留 BUG-871 备份恢复轮换
>
> **留痕**：commit a3379f81
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
删库重建新 Hub DB（`dbMax=0`）而保留旧库 `A` 的 `.seq-watermark.json`（`maxSeq: 1000`）时，第一次启动会把 `maxSeq: 1000` 写入新库 `B` 的水位；第二次重启因 `recordedId === B && dbMax < 1000` 误轮换 `instanceId`（第三次起恢复稳定），诱发额外一轮全节点游标归零重放。

## 运行面
host（Hub）

## 复现
```sh
node --import tsx/esm -e "import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'; import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; const d=mkdtempSync(join(tmpdir(),'r6-hub-')); const p=join(d,'hub.sqlite'); writeFileSync(p+'.seq-watermark.json',JSON.stringify({instanceId:'old-A',maxSeq:1000})); const r=()=>JSON.parse(readFileSync(p+'.seq-watermark.json','utf8')).instanceId; const h1=new HubStore({dbPath:p,companyId:'c'}); const id1=r(); h1.close(); const h2=new HubStore({dbPath:p,companyId:'c'}); const id2=r(); h2.close(); const h3=new HubStore({dbPath:p,companyId:'c'}); const id3=r(); h3.close(); rmSync(d,{recursive:true,force:true}); console.log({id1,id2,id3})"
# 实测：id1 !== id2 且 id2 === id3
```

## 根因与证据
`packages/company-pack/src/host/hub/hub-store.ts:193-202` 在 `recordedId !== this.instanceId` 时未重置 `recorded`，反而将 `Math.max(dbMax, recorded)` 写进新 `instanceId` 名下。

## 失败类与同类排查
跨 epoch 水位不变量违背（RE-31 Ch.03）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`recordedId !== this.instanceId` 时应以 `dbMax` 为准重播新水位，不继承无关旧库的 `maxSeq`。

## 已修判定
上述 3 次重启中 `id1 === id2 === id3` 且新库水位从 `0` 起步。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-store.ts`
- 红：修复前 `pnpm exec vitest run tests/host/hub/hub-store.spec.ts` BUG-1014 新库继承旧 instanceId 水位 maxSeq=1000
- 绿：仅当 `recordedId === this.instanceId` 时继承 `recorded`，否则从 `dbMax` 起步后 `pnpm exec vitest run tests/host/hub/hub-store.spec.ts` 绿
- 提交：commit a3379f81
