---
status: 调查中
severity: P1
opened: 2026-12-20
---

# BUG-826：宿主根锚点倒置与多处绕过 `resolveCompanySessionRoot` / 写闸（含无 `header.cwd` fail-open）

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：调查中
>
> **留痕**：（待修复归档时填写：`Note <notes/ 下真实路径>` ｜ `commit <sha>` ｜ `none — 理由`）

## 症状
多处宿主根锚点解析不一致，导致高版本/损坏（`v: 99`）工作区停写闸与未锚定拒写保护被绕过：
1. **`resolveCompanySessionRoot` 优先级倒置**：外层 `/ws-v99` 仅有 `bundle.json`（`v: 99`，无 `kb/`），内层 `/ws-v99/sub` 有 `.dsh-company/kb/` 时，`resolveCompanySessionRoot` 不核验 `outermost` 是否为 `bundleRoot` 的祖先，直接选中**内层** `sub` 放行写入；
2. **`cultivation.ts`（`companyScopeOf`）绕过 `resolveCompanySessionRoot` 且回落 `liveCwd`**：在正常有 `companyHome` 时，子目录 `/ws-v99/sub` 绕过父级 `v: 99` 写闸；非公司/未受信任会话通过 `working_directory` 改 `liveCwd` 可获写权限；
3. **`verdict-hash-tool.ts` 使用内层 `findCompanyWorkspaceRoot(...) ?? sessionCwd`**：危险根（`$HOME`/`/`）会退化为直接用 `sessionCwd` 做文件存在探测与写入；`/ws-v99/sub` 可绕过写闸；`action: "fix"` 直写 `node:fs` 绕过 `fs-sandbox` `read-only`；
4. **`/deliverables request-signoff` 在 `targetWorkspaceWriteBlockReason` 之前提前返回**：在 `v: 99`/损坏副工作区仍写入 `collaboration-inbox.json`/`outbox`，且从越界/危险根会话仍发真实 Hub 通知；
5. **`workspace-fence.ts` 两处口子**：缺 `session.header.cwd` 且无 `overrides.workspace` 时 `denyWhenUnanchored` 为 `false`，借真实 `WorkingDirectoryService.get()` 回落到 `process.cwd()` 成为可写信任根；`wikiRootFor` 在词法路径上检 `acceptableWhitelistRoot` 与 `!isInside`（二段软链可指 `/Users`），且 `wikiCache` 不复验软链重指。

## 运行面
`host`（`session-company-root.ts`、`cultivation.ts`、`verdict-hash-tool.ts`、`deliverables-command.ts` 与 `workspace-fence.ts`）。

## 复现
HEAD `79963262` 动态实跑（`resolveCompanySessionRoot` 倒置已动态复现；其余 4 处为源码核对实证）：
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { resolveCompanySessionRoot } from './packages/company-pack/src/host/workspace/session-company-root.ts'
const d = mkdtempSync(join(tmpdir(), 'r1-root-'))
try {
  const outer = join(d, 'ws-v99'), inner = join(outer, 'sub')
  mkdirSync(join(outer, '.dsh-company'), { recursive: true })
  mkdirSync(join(inner, '.dsh-company/kb'), { recursive: true })
  writeFileSync(join(outer, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
  const res = resolveCompanySessionRoot({ cwd: inner, bootWorkspace: join(d, 'boot') })
  console.log({ resolvedEndsWithSub: res.root?.endsWith('/sub'), source: res.source })
} finally { rmSync(d, { recursive: true, force: true }) }
"
```
实跑输出：
```text
{ resolvedEndsWithSub: true, source: 'session' }
```

## 根因与证据
- `packages/company-pack/src/host/workspace/session-company-root.ts:45-53, 97-106`：`:101` 未判断 `outermost` 是否为 `bundleRoot` 的祖先；`findBundleRoot` 停在最近 `bundle.json` 而非最外层。
- `packages/company-pack/src/host/cultivation/cultivation.ts:231-239, 269-301`：另起一套 `isInitializedSecondaryCompanyRootDir` 且在 `header !== undefined` 时仍回落检查 `liveCwd`。
- `packages/company-pack/src/host/commands/verdict-hash-tool.ts:45-68, 138-184`：`?? sessionCwd` 恢复危险根，且直调 `writeCompanyAtomic` 绕过 `ctx.fs`。
- `packages/company-pack/src/host/commands/deliverables-command.ts:212-277`：`request-signoff` 分支在 `:273` 写闸检查之前就已执行并 `return`。
- `packages/company-pack/src/host/fs/workspace-fence.ts:106-135, 173-190` 与 `workspace-fence-rules.ts:313-325`：缺 `header.cwd` 时 `denyWhenUnanchored=false`；`wikiRootFor` 词法校验与缓存未检物理路径重指。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（公司根与写闸契约）与 `#13`（越权写边界）。
- 同类排查：现有 `session-company-root.spec.ts` 的 `withBundle()` 总是同时建 `kb/` 掩盖倒置；`cultivation-command.spec.ts` BUG-686 仅测了 `companyHome === undefined`；`verdict-hash-tool` / `deliverables-command` 均未测子目录与危险根；`workspace-fence.spec.ts` 仅 mock `ensuredCwd: null`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：以 `resolveCompanySessionRoot` 为唯一根锚点原语并修正为始终取最外层合法祖先（包含仅含 `bundle.json` 的外层根）；收拢 `cultivation.ts`、`verdict-hash-tool.ts`（且改用 `ctx.fs` 遵守沙箱）、`deliverables-command.ts`（前置写闸与禁空根外发）复用之；`workspace-fence.ts` 在无锚点时默认 fail-closed，并对 `wikiRootFor` 先 `realpathSync` 再跑全部白名单/非内含校验。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（多处突破 v99/损坏停写保护、危险根拒写与白名单物理边界）。

## 已修判定
- 上述复现中 `resolvedEndsWithSub === false`（锚定外层 `ws-v99` 并受写闸阻断）；
- `cultivation`、`verdict-hash-tool`、`deliverables request-signoff` 与 `workspace-fence` 在危险根/无 `header.cwd`/子目录 `v: 99`/软链 `wiki` 指向系统顶层目录时全部 fail-closed；补齐对应单测。
