---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-686：`cultivation.ts` 在宿主无启动工作区启动时跳过公司盘根校验，可在非公司目录、高版本 `v99` 子目录或危险根写入 `.dsh-company/cultivation/`

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：Note [2026-12-14-session-company-root-resolution.md](../../../notes/implemented/architecture/2026-12-14-session-company-root-resolution.md)

## 症状

当宿主以 `companyHome: undefined` 启动（例如从主目录、桌面或无工作区启动后再切换到不同工作目录）时，使用 `/cultivation enact`、`correct` 或 `suggest`：

1. 在**任意未初始化普通目录**（无 `.dsh-company/`）执行 `/cultivation suggest cfo ...`，命令返回 `kind: "success"` 并直接在该普通目录下强行创建 `.dsh-company/cultivation/records/`；
2. 在受 `BUG-677` 停写保护的高版本（`schemaVersion: 99`）工作区子目录 `<wsV99>/sub` 下执行 `/cultivation suggest cfo ...`，命令同样**绕过停写保护**返回 `kind: "success"` 并在 `<wsV99>/sub/.dsh-company/cultivation/records/` 落盘；
3. 当会话位于无启动盘支持的危险根目录且 `companyHome === undefined` 时，也缺少 `isDangerousRoot` 前置拦截。

## 运行面

host / cultivation（`packages/company-pack/src/host/cultivation/cultivation.ts` 中 `companyScopeOf` 与 `targetWriteScopeResult`）。

## 复现

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
npx tsx -e "
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { registerCultivation } from './packages/company-pack/src/host/cultivation/cultivation.ts'

const wsV99 = mkdtempSync(join(tmpdir(), 'exp-c-v99-'))
const plain = mkdtempSync(join(tmpdir(), 'exp-c-plain-'))
const dshHome = mkdtempSync(join(tmpdir(), 'exp-c-dsh-'))
try {
  mkdirSync(join(wsV99, '.dsh-company', 'kb'), { recursive: true })
  writeFileSync(join(wsV99, '.dsh-company', 'bundle.json'), JSON.stringify({ schemaVersion: 99, companyHome: wsV99 }), 'utf8')
  const sub = join(wsV99, 'sub')
  mkdirSync(sub, { recursive: true })
  const ctx = new Context()
  const cmds = new Map<string, any>()
  ctx.provide('commands', { register(d: any) { cmds.set(d.name, d); return () => {} } } as any)
  ctx.provide('tools', { register() { return () => {} } } as any)
  ctx.provide('agents', { list: () => [] } as any)
  registerCultivation(ctx, { root: join(dshHome, 'methods') })
  const cmd = cmds.get('cultivation')
  const makeAgent = (cwd: string) => {
    const actx = new Context()
    actx.provide('agentPresets', { composedPreset: () => 'ceo' } as any)
    return { ctx: actx, session: { id: cwd, header: { cwd }, append() {} } }
  }
  console.log('plainDir:', await cmd.handler({ rawInput: 'suggest cfo --work=w --expect=e', agent: makeAgent(plain) }))
  console.log('plain records exists:', existsSync(join(plain, '.dsh-company', 'cultivation', 'records')))
  console.log('v99Sub:', await cmd.handler({ rawInput: 'suggest cfo --work=w --expect=e', agent: makeAgent(sub) }))
  console.log('v99Sub records exists:', existsSync(join(sub, '.dsh-company', 'cultivation', 'records')))
} finally {
  rmSync(wsV99, { recursive: true, force: true })
  rmSync(plain, { recursive: true, force: true })
  rmSync(dshHome, { recursive: true, force: true })
}
"
```

实测关键输出：

```text
1C-c plainDir suggest: {
  kind: 'success',
  text: '已提交培养记录 20261214-014350-f0l6（建议 → CFO，待其本人在 CFO 会话里处理）。培养页可查收件箱。'
}
1C-c plainDir records exists: true
1C-c v99Sub suggest: {
  kind: 'success',
  text: '已提交培养记录 20261214-014350-udo6（建议 → CFO，待其本人在 CFO 会话里处理）。培养页可查收件箱。'
}
1C-c v99Sub records exists: true
```

## 根因与证据

`packages/company-pack/src/host/cultivation/cultivation.ts:228-233` 的 `companyScopeOf` 在 `companyHome === undefined` 分支里仅检查了 `isInsideRoot(header, liveCwd)` 后就无条件返回 `targetWriteScopeResult(header)`（`:230`）或 `targetWriteScopeResult(liveCwd)`（`:232`），完全跳过了：
1. 危险根目录拦截（`isDangerousRoot`）；
2. 已初始化公司盘校验（`isInitializedSecondaryCompanyRootDir` / 上溯 `findCompanyWorkspaceRoot`）；导致既能在非公司空白目录制造 `.dsh-company/cultivation/`，又会在 `<wsV99>/sub` 里绕过 `wsV99` 根的 `targetWorkspaceWriteBlockReason`。

## 失败类与同类排查

- **失败类**：#10 / #1 无启动盘分支缺公司盘根与写停校验（`BUG-677` / `BUG-481` 遗漏场景）。
- **同类排查**：检视 `cultivation.ts` 内 `companyHome !== undefined` 分支（`:234-248`）已校验 `isInitializedSecondaryCompanyRootDir`；后台目录/派生写入点 `catalog.ts` 与 `startup-watch.ts` 未查 `targetWorkspaceWriteBlockReason` 另建 BUG-687 追踪。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/cultivation/cultivation.ts` 与 `tests/host/cultivation/cultivation-command.spec.ts`。
  - 在 `companyHome === undefined` 时复用统一的工作区根校验：拒绝危险目录与未初始化目录；先上溯所属公司工作区根再校验 `isInitializedSecondaryCompanyRootDir(..., undefined)` 与 `targetWorkspaceWriteBlockReason`，避免落入未初始化盘或 `v99`/`corrupt` 子目录。
- **不改面**：`vendor/dsh/` 零字节不碰。
- **材料性判断**：属于修复培养记录越权写入非公司盘/只读高版本盘子目录的写门禁漏洞。

## 已修判定

- `companyHome === undefined` 启动下，普通非公司目录、危险根目录、`v99`/`corrupt` 盘及其子目录调用 `/cultivation` 写子命令一律被明确拒绝且不在磁盘生成 `.dsh-company/cultivation/`；只有已初始化且未停写的公司工作区根（或其内部正常 `cd` 后的会话）允许写入记录。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：恢复无启动盘分支「信 header/liveCwd 直接写」→ 普通目录/v99 子目录落盘断言红 → `pnpm test tests/host/cultivation/cultivation-command.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/cultivation/cultivation-command.spec.ts` 全绿
- 提交：commit b42f133e
