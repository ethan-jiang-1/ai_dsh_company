---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-862：`hub-pulse-sync.ts` 退订静默泄漏同意、无锁竞态覆盖 `collaboration.json` 且开启失败返反转成功

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
公司脉搏同意开关 `setCompanyPulseOptIn` 存在三重隐私与并发问题：
1. **退订静默泄漏同意**：当 `collaboration.json` 配有 `hub` 且 `pulseOptIn: true` 但启动未设 `COMPANY_HUB_TOKEN` 时，`settings-command.ts:199` 调 `setCompanyPulseOptIn({ workspace, enabled: false })` 未传 `hubUrl`/`hubToken`，第 78 行静默跳过远端退订，只改本地为 `false` 并返回 `{ ok: true, enabled: false }`（无错误/无告警），而 Hub SQLite 仍保持 `pulse_opt_in = 1` 继续向同辈暴露计数；
2. **无串行锁覆盖竞态**：与已加锁并在 `await` 后重读盘的 `refreshCompanyPulseIfEnabled` 不同，`setCompanyPulseOptIn` 无锁且不重读 `collaboration.json`，慢 `opt-in` 叠加快速 `opt-out` 会把本地盘覆写回 `pulseOptIn: true` 并吞掉并发席位修改；
3. **开启遇 500 返回反转“已关闭”成功**：`setCompanyPulseOptIn({ enabled: true })` 遇 HTTP 500/断连时，未写盘却返回 `{ ok: true, enabled: false, syncWarning: 'HTTP 500' }`，`settings-command.ts` 把它包装成 `kind: 'success'`（中文文案称“已关闭公司脉搏……本地已保存，但 Hub 同步暂失败”），同时 HQ 触发 `CULTIVATION_CHANGED_EVENT`。

## 运行面
`host` + `client`（`packages/company-pack/src/host/company-node/hub-pulse-sync.ts`、`packages/company-pack/src/host/commands/settings-command.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`）。

## 复现
用返回 HTTP `500` 的 `fetchImpl` 调用 `setCompanyPulseOptIn({ enabled: true })`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setCompanyPulseOptIn } from './packages/company-pack/src/host/company-node/hub-pulse-sync.ts'
const ws = mkdtempSync(join(tmpdir(), 'pulse-'))
mkdirSync(join(ws, '.dsh-company'), { recursive: true })
writeFileSync(join(ws, '.dsh-company', 'collaboration.json'), JSON.stringify({ enabled: true, self: 'cfo', hub: { url: 'http://127.0.0.1:3180' }, seats: {} }))
console.log(await setCompanyPulseOptIn({ workspace: ws, enabled: true, hubUrl: 'http://127.0.0.1:3180', hubToken: 'tok', fetchImpl: async () => new Response('', { status: 500 }) }))
EOF
```
实跑结果：`{ ok: true, enabled: false, syncWarning: 'HTTP 500' }`。

## 根因与证据
- `packages/company-pack/src/host/company-node/hub-pulse-sync.ts:56-135`：第 78 行缺 `hubUrl`/`hubToken` 时静默跳过远端退订；第 102-119 行 `opt-in` 失败返 `ok: true, enabled: false, syncWarning`；全函数无串行锁且 `await fetchImpl` 后未重读 `collaboration.json` 即回写。
- `packages/company-pack/src/host/commands/settings-command.ts:201-224`：将 `{ ok: true, enabled: false, syncWarning }` 渲染成 `kind: 'success'` 的“已关闭 / 本地已保存”双重误导回执。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（多存储一致 / 并发竞态）与 `#9`（用户可见状态与错误回执）。
- 同类排查：与 `hub-pulse-sync.ts` 内 `refreshCompanyPulseIfEnabled` 已有加锁重读模式形成直接对照；未见于 `BUG-797..831`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：退订发现已配 `hub` 但缺 `hubUrl`/`hubToken` 时显式报错/告警而非静默假成功；`opt-in` 失败对齐 `opt-out` 返回 `{ ok: false, code: 'hub-failed' }` 且不谎称“已关闭/本地已保存”；为 `setCompanyPulseOptIn` 补按 `workspace` 的串行锁并在 `await fetchImpl` 后重读最新 `collaboration.json` 再合并写入。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（隐私同意退订假成功、跨存储竞态与错误回执反转）。

## 已修判定
- 配有 `hub` 但缺 token 时调用退订不返回无警告假成功；
- `opt-in` 遇 HTTP 500 返回 `ok: false`（`settings-command` 返回 `kind: 'error'`）且不改既有 `pulseOptIn`；
- 慢 `opt-in` 与快 `opt-out` 并发执行后盘上与 Hub 状态一致且不丢并发席位更新。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-pulse-sync.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/company-node/hub-pulse-sync.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/company-node/hub-pulse-sync.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
