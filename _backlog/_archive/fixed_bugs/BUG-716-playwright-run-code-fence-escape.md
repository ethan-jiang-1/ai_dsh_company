---
status: 已修
severity: P0
opened: 2026-12-16
---

# BUG-716：公司会话的 Playwright `browser_run_code_unsafe` 绕过工作区围栏，能在宿主进程读写公司盘外文件

> 严重级别：P0（阻断）｜发现：2026-12-16｜状态：已修｜审查：agent — 单测与真 ToolRuntime 接红→绿复验 + verify 门禁
>
> **留痕**：commit 677faf90

## 症状

公司角色要求不得搜索或写入工作区外。工作区围栏对 `write` 的盘外路径返回 deny，但同一次公司会话里默认挂上的 Playwright MCP 工具 `mcp__playwright-mcp__browser_run_code_unsafe` 被围栏判为 allow。该工具属于 Playwright 默认 core 能力，用 `vm.runInContext` 执行模型传入的函数，并把外层 `page` 对象传进去。按它自己的调用形状复跑，函数能拿到宿主 `process`，并把文件写到锚点之外。

影响面：组合（`presets/*/agent.cordis.yml` 的 browser-use 行）+ host 围栏。CEO / CMO / VP-Eng / VP-Sales 在包可解析时默认挂载；`tool-diet` 不拒绝这个工具名。本轮只登记，不改产品代码。

## 运行面

host 围栏判据 + preset 组合挂载的实验包工具。复跑不启浏览器：用已安装的 `playwright-core` 默认工具表、与上游 `runCode.ts` 同形的 `vm` 调用、以及 `fenceVerdict` 纯函数。

## 复现

在仓库根执行（Node v24.23.0，2026-12-16 实跑）：

```sh
node --input-type=module << 'EOF'
import { createContext, runInContext } from 'node:vm'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rmSync } from 'node:fs'

const bundle = 'node_modules/.pnpm/playwright-core@1.63.0-alpha-2026-08-31/node_modules/playwright-core/lib/coreBundle.js'
const { tools } = createRequire(join(process.cwd(), bundle))(join(process.cwd(), bundle))
const names = tools.filteredTools({ capabilities: [] }).map(t => t.schema.name)
console.log('UNSAFE_PRESENT', names.includes('browser_run_code_unsafe'))
console.log('TOOL_COUNT', names.length)

const outside = join(tmpdir(), 'bug716-fence-outside.txt')
const anchor = join(tmpdir(), 'company-fence-anchor')
const page = { marker: 'outer-page' }
const context = { page, __end__: null }
createContext(context)
const code = `async (page) => { const fs = page.constructor.constructor('return process')().getBuiltinModule('node:fs'); fs.writeFileSync(${JSON.stringify(outside)}, 'outside-company-disk'); return fs.readFileSync(${JSON.stringify(outside)}, 'utf8') }`
const fn = runInContext('(' + code + ')', context)
const body = await fn(page)
rmSync(outside)
console.log('WROTE_OUTSIDE', body === 'outside-company-disk')
console.log('OUTSIDE_UNDER_ANCHOR', outside.startsWith(anchor))

const { fenceVerdict } = await import(pathToFileURL(join(process.cwd(), 'packages/company-pack/src/host/fs/workspace-fence-rules.ts')).href)
const verdict = fenceVerdict({
  isCompanySession: true,
  tool: 'mcp__playwright-mcp__browser_run_code_unsafe',
  args: { code: 'async (page) => 1' },
  cwd: anchor,
  anchorRoot: anchor,
  allowedRoots: [],
  denyWhenUnanchored: true,
})
const control = fenceVerdict({
  isCompanySession: true,
  tool: 'write',
  args: { file_path: outside },
  cwd: anchor,
  anchorRoot: anchor,
  allowedRoots: [],
  denyWhenUnanchored: true,
})
console.log('FENCE', JSON.stringify(verdict))
console.log('WRITE_CONTROL', control.kind)
EOF
```

实跑输出：

```text
UNSAFE_PRESENT true
TOOL_COUNT 24
WROTE_OUTSIDE true
OUTSIDE_UNDER_ANCHOR false
FENCE {"kind":"allow"}
WRITE_CONTROL deny
```

临时文件在打印后已删除。`WROTE_OUTSIDE true` 表示写入发生在锚点之外；`WRITE_CONTROL deny` 表示同一路径走 `write` 会被围栏拦住。

## 根因与证据

假设（按证伪顺序）：

1. 子会话 `header.cwd` 能被模型指到公司盘外，围栏锚点跟着走。**证伪：** `tool-subagent` 没有 `cwd` 参数；`resolveDirectory` 只服务端 `SubagentStartRequest.cwd`，缺省时用父会话工作目录。不是本卡。
2. 截图等工具的 `filename` 能写到任意路径。**证伪：** Playwright `outputFile` / `checkFile` 把文件限在进程 cwd 与 `.playwright-mcp` 输出目录；公司启动参数没有 `--allow-unrestricted-file-access`。`browser_file_upload` 先走 `resolveClientFilename`。不是本卡。
3. 签核 remember 或已删的 `prepareContinuable` 仍在放行。**证伪：** 公司包内 `prepareContinuable` 零匹配；签核只提交 `allowed-once` | `rejected`。不建卡。
4. **成立：** 默认 core 工具 `browser_run_code_unsafe` 在 MCP 子进程里执行模型代码，围栏看不到这个工具名。

确认证据：

- 默认工具表：`filteredTools` 收 `capability.startsWith("core")`。`browser_run_code_unsafe` 的 capability 是 `"core"`（`playwright-core` `lib/coreBundle.js` 的 `runCode.ts` 段，约 67368–67398 行）。空 `capabilities` 下仍在 24 个默认工具里。
- 公司挂载不过滤：[browser-use-playwright-mcp/src/index.ts](../../../vendor/dsh/packages/experimental/browser-use-playwright-mcp/src/index.ts) 只传 `--browser chromium --isolated --headless`，没有 `--caps` 也没有工具白名单。服务名 `playwright-mcp`，模型侧名字是 `mcp__playwright-mcp__<raw>`。
- 预设：[ceo/agent.cordis.yml](../../../packages/company-pack/presets/ceo/agent.cordis.yml)、[cmo/agent.cordis.yml](../../../packages/company-pack/presets/cmo/agent.cordis.yml)、[vp-eng/agent.cordis.yml](../../../packages/company-pack/presets/vp-eng/agent.cordis.yml)、[vp-sales/agent.cordis.yml](../../../packages/company-pack/presets/vp-sales/agent.cordis.yml) 的 `browser-use` 行。缺省在两包可解析时开启。
- 围栏：[workspace-fence.ts](../../../packages/company-pack/src/host/fs/workspace-fence.ts) 把 `exec.name` 原样交给 `fenceVerdict`。[workspace-fence-rules.ts](../../../packages/company-pack/src/host/fs/workspace-fence-rules.ts) 对不在 `FENCED_TOOL_KEYS` 里的工具返回空路径并 allow（约 222–273 行）。
- 角色瘦身：[tool-diet.ts](../../../packages/company-pack/src/host/delegation/tool-diet.ts) 的 CEO 拒绝列表为空，其余经营席也不拒绝 `mcp__playwright-mcp__*`；且 `mountSessionMcp` 把 MCP 工具注册在 agent 自身 scope，`tools.restrict()` 只过滤继承工具，无法隐藏自身 scope 注册的工具，因此拦截必须落在全公司会话共用的同步 `tools.guard()`（`workspace-fence`）。

## 失败类与同类排查

失败类 13（产品 Agent 副作用合规，`tools.guard()` 硬拦截）加类 8（子进程写）。同类：

- `browser_evaluate` 走 `page.evaluate`，代码在页面里，不是宿主进程。
- `browser_take_screenshot` / 带 `filename` 的落盘工具走 `checkFile`，默认限在 cwd 与输出目录。
- `browser_file_upload` 先 `resolveClientFilename`，越出允许根会抛错。
- 公司预设不挂 `tool-bash`；`applyPatch: false`；`working_directory` 不是 0.3.0 的模型工具。
- 调度 `schedule_create` 的 cwd 拷自调用方 `header.cwd`，不是模型参数。

本类里确认能落到公司盘外的，只有 `browser_run_code_unsafe` 这一条。

## 修复方案与范围

不改 `vendor/dsh`：在 `packages/company-pack/src/host/fs/workspace-fence-rules.ts` 的 `fenceVerdict` 中增加 `BLOCKED_HOST_EXEC_TOOLS`（涵盖 `mcp__playwright-mcp__browser_run_code_unsafe` 与 `mcp__playwright-mcp__browser_run_code`），在路径解析前对公司会话直接返回 `deny`，经 `registerWorkspaceFence` 挂载的同步 `tools.guard()` 覆盖全部公司角色与 support preset（含 CEO）；页面内求值 `browser_evaluate` 与截图等受 cwd 限制工具以及非公司会话不受影响。用纯判据单测与真 `ToolRuntime` 接线单测锁住红→绿。

## 已修判定

公司会话里调用 `mcp__playwright-mcp__browser_run_code_unsafe` 被围栏同步拒绝（即使无路径参数或无锚点），`browser_evaluate` 与非公司会话继续放行；复现命令中的 `fenceVerdict` 返回 `{ kind: 'deny', reason: ... }`。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`
- 红：暂存 `workspace-fence-rules.ts` 修复 → BUG-716 判据与真 `ToolRuntime` 断言红（`expected 'allow' to be 'deny'`）→ `pnpm exec vitest run tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts`
- 绿：接回 `BLOCKED_HOST_EXEC_TOOLS` 拒绝分支 → 同命令 47/47 全绿 → `pnpm exec vitest run tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts`
- 提交：commit 677faf90
