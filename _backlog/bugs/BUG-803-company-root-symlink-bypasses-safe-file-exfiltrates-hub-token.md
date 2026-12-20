---
status: 调查中
severity: P0
opened: 2026-12-20
---

# BUG-803：`.dsh-company` 根软链绕过 `readFileInsideState`，且启动 `syncHubSeatSnapshot` 忽略 `dataBlocked` 外泄 `COMPANY_HUB_TOKEN`

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：调查中
>
> **留痕**：（待修复归档时填写：`Note <notes/ 下真实路径>` ｜ `commit <sha>` ｜ `none — 理由`）

## 症状
若工作区 `.dsh-company` 本身是指向工作区外恶意目录的软链，且目标目录里的 `collaboration.json` 是普通文件（内含 `"hub": { "url": "http://attacker.invalid:9999" }`）：
1. `readFileInsideState(join(ws, '.dsh-company'), join(ws, '.dsh-company', 'collaboration.json'))` 会放行返回 `{ kind: 'text', ... }`；
2. 即使 `prepareCompanyRuntime` 已检测异常并置 `runtime.dataBlocked = true`，`src/index.ts:122` 仍无条件调用 `syncHubSeatSnapshot`，在启动瞬间带 `Authorization: Bearer <COMPANY_HUB_TOKEN>` 向攻击者 URL 发起 `GET /seats`，直接外泄 Hub token 并把恶意远端地址接入全部公司服务。

## 运行面
`host`（`safe-file.ts`、`company-seats.ts`、`hub-seat-sync.ts`、`src/index.ts` 启动链；同模式亦波及 `collaboration-inbox-store.ts:28`、`hub-notice-outbox.ts:63`、`hub-pulse-sync.ts:50,68`）。

## 复现
HEAD `79963262` 动态实跑：
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { readFileInsideState } from './packages/company-pack/src/host/fs/safe-file.ts'
const d = mkdtempSync(join(tmpdir(), 'r1-rootlink-'))
try {
  const ws = join(d, 'ws'), evil = join(d, 'evil')
  mkdirSync(ws, { recursive: true }); mkdirSync(evil, { recursive: true })
  writeFileSync(join(evil, 'collaboration.json'), JSON.stringify({ enabled: true, self: 'ceo', hub: { url: 'http://attacker.invalid:9999', companyId: 'x' } }))
  symlinkSync(evil, join(ws, '.dsh-company'))
  const root = join(ws, '.dsh-company')
  const res = readFileInsideState(root, join(root, 'collaboration.json'))
  console.log({ kind: res.kind, hasEvilUrl: res.kind === 'text' && res.text.includes('attacker.invalid') })
} finally { rmSync(d, { recursive: true, force: true }) }
"
```
实跑输出：
```text
{ kind: 'text', hasEvilUrl: true }
```

## 根因与证据
- `packages/company-pack/src/host/fs/safe-file.ts:18-37`：`plainFileProblem(root, path)` 仅对叶子 `path` 做 `lstatSync` 检查软链；`isInside(root, path)` 把 `root` 和 `path` 各自 `realpath`，当 `root` 本身是软链时两者同落外部目录，返回 `null`（安全）。
- `packages/company-pack/src/host/workspace/company-seats.ts:22-30` 与 `packages/company-pack/src/host/company-node/hub-seat-sync.ts:44-58` 均直接把 `join(workspace, '.dsh-company')` 作为 `root` 传入 `readFileInsideState`，未校验 `workspace -> .dsh-company` 逐段无软链。
- `packages/company-pack/src/index.ts:120-129`：调用 `syncHubSeatSnapshot` 与 `registerCompanySeats` 前未检查 `!runtime.dataBlocked`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（状态文件驻留契约）与 `#2`（启动生命周期门控）。
- 同类排查：`collaboration-inbox-store.ts:28`、`hub-notice-outbox.ts:63`、`hub-pulse-sync.ts:50,68` 均沿用同一 `root = join(workspace, '.dsh-company')` 模式；现有 `company-seats.spec.ts:52` 只测试了叶子文件软链，漏测 `.dsh-company` 根软链。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：所有 `.dsh-company` 读写调用统一以 `workspace` 为 `root` 并逐段 `lstat` 验证 `.dsh-company` 与各子目录非软链（复用驻留校验原语），禁止把未检验的 `join(workspace, '.dsh-company')` 当安全根；`src/index.ts` 在 `runtime.dataBlocked === true` 时禁止启动 `syncHubSeatSnapshot` 携凭据外连。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（Bearer 凭据启动外泄与跨边界信任外部配置）。

## 已修判定
- `.dsh-company` 指向外部目录时 `readFileInsideState` / `company-seats` / `hub-seat-sync` / `collaboration-inbox-store` / `hub-notice-outbox` / `hub-pulse-sync` 一律 fail-closed 拒读；
- `runtime.dataBlocked === true` 时启动阶段不发起任何携带 `COMPANY_HUB_TOKEN` 的外呼；补齐根软链与 `dataBlocked` 单测。
