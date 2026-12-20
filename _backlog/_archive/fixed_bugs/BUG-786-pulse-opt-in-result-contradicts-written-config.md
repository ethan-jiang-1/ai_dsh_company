---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-786：pulse on 在 Hub opt-in 成功、快照拉取失败时返回 `enabled:false`，本地 config 却已写 `pulseOptIn:true`

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`setCompanyPulseOptIn({enabled:true})` 的流程是：POST `/pulse/opt-in` 成功 → 写本地 `collaboration.json.pulseOptIn=true` → `pullCompanyPulseSnapshot`（GET `/pulse`）。若第二步失败/超时（Hub 刚同意 opt-in 后彼此短暂不可用）时，外层 `catch` 返回 `{ok:true, enabled:false, syncWarning:'HTTP 503'}`，但 config 已经变成 `pulseOptIn:true`，`collaboration-pulse.json` 又没写。结果是：设置命令报告“未开启 + 警告”，实际本地 config 已开启；后续 5s tick 会按 config true 继续拉取并可写入 `enabled:true` 快照，UI 在无再次确认下变成已开启。这是 consent/state 分叉。

## 运行面
`host`（`packages/company-pack/src/host/company-node/hub-pulse-sync.ts:84-100`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setCompanyPulseOptIn } from './packages/company-pack/src/host/company-node/hub-pulse-sync.ts'
import { parseCollaborationSeats } from './packages/company-pack/src/lib/company/collaboration-seats.ts'
const ws = mkdtempSync(join(tmpdir(), 'r1-pulse-split-')); mkdirSync(join(ws, '.dsh-company'), { recursive: true })
import { writeFileSync } from 'node:fs'
writeFileSync(join(ws, '.dsh-company', 'collaboration.json'), JSON.stringify({ enabled: true, self: 'ceo', seats: {}, hub: { url: 'http://hub.local', companyId: 'co' } }))
let n = 0
const r = await setCompanyPulseOptIn({ workspace: ws, enabled: true, hubUrl: 'http://hub.local', hubToken: 't', fetchImpl: async () => { n += 1; return n === 1 ? new Response('{\"ok\":true}', { status: 200 }) : new Response('no', { status: 503 }) } })
const cfg = parseCollaborationSeats(readFileSync(join(ws, '.dsh-company', 'collaboration.json'), 'utf8'))
console.log(JSON.stringify({ result: r, cfgPulseOptIn: cfg.ok && cfg.value.pulseOptIn }))
"
```
实跑输出：
```text
{"result":{"ok":true,"enabled":false,"syncWarning":"HTTP 503"},"cfgPulseOptIn":true}
```

## 根因与证据
- `hub-pulse-sync.ts:84-100`：`if (!optRes.ok) return` 之前不写 config（正确）；但 `writeCompanyAtomic(... pulseOptIn:true)` 在 **await pull 之前**，pull 在同一个 `try` 里抛错被外层 catch 统一返回 `enabled:false`。
- 截图状的结果对象只反映 `enabled` 局部值，不反映已经落盘的 config；`settings-command.ts:210-218` 把 outcome.enabled 直接渲染成“未开启”。
- 证据：第一次 fetch 200、第二次 503 时 `result.enabled:false`，但磁盘 `pulseOptIn:true`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#6`（持久化状态）＋ `#2`（服务契约）。
- 同类排查：同一函数的 disable 分支在 fetch 失败时写本地 false 后 return `{ok:true, enabled:false, syncWarning}`（这个方向是“本地关、Hub 仍开”，见 BUG-787）；enable 分支的读 config→await→写回也与并发 seat sync 存在覆写窗口（同根“非事务状态机”）。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：把 config 写入、结果对象、pulse 文件视为同一事务；或者拉取失败就回滚 config 并把 Hub opt-in 也撤回；返回值与落盘必须一致，不能既报 false 又存 true。pull 失败应保留明确待重试状态。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（内部状态机修复型）。

## 已修判定
- opt-in 成功但拉取失败后，结果里的 enabled 与本地 `pulseOptIn` 和 pulse 文件三者一致（fail closed 更好）；不会有“命令报未开启、后台自动变开启”的路径；
- 新增 mock fetch（opt-in 200 → pulse 503）的回归用例红→绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-pulse-sync.ts`
- 红：修复前同一 `pnpm test tests/host/company-node/hub-pulse-sync.spec.ts` 中 BUG-786 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/company-node/hub-pulse-sync.spec.ts` 通过。
- 提交：commit 4d41d8bc4e3b458b7956e2df68d440dc24656445
