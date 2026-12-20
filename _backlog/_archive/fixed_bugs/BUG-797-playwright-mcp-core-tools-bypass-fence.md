---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-797：Playwright MCP core 工具（`browser_network_request` / `browser_file_upload` / `browser_drop`）绕过围栏与写权限

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— Batch A 三轮盲审：BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-host-security-boundary-and-root-anchor-hardening.md](../../../../notes/implemented/bug-fix/2026-12-20-host-security-boundary-and-root-anchor-hardening.md)

## 症状
`ceo`、`vp-eng`、`vp-sales`、`cmo` 挂载的 Playwright MCP 暴露多个 `capability: "core"` 工具，均不在 `workspace-fence`、`hostOwnedWorkspaceWrite` 或 `compliance-guards` 拦截面内，也不经 `fs-sandbox`：
- `mcp__playwright-mcp__browser_network_request` 接收 `filename` 参数，可把任意 `request.postData()` 字节原样写入宿主文件（甚至无需外网），直接覆写 `.dsh-company/startup.json`、`AGENTS.md`、`.dsh-company/overrides/ceo.md`、`final.md` 或无 MRD 的 `drafts/prd.md`；
- `mcp__playwright-mcp__browser_file_upload` / `browser_drop` 接收 `paths` 参数，且 `playwright-core` 自身 `isPathInside` 只做词法 `path.resolve`（无 `realpath`），在存在软链或未锚定会话（`$HOME`/仓根）时可读写任意宿主文件。

## 运行面
`host` + `preset`（`workspace-fence-rules.ts`、`compliance-guards.ts`、`presets/{ceo,vp-eng,vp-sales,cmo}/agent.cordis.yml` 与 `vendor/dsh` Playwright MCP 子进程边界）。

## 复现
HEAD `79963262` 动态实跑（`fenceVerdict` 直测；攻击链由 `playwright-core@1.63.0` 源码逐行核对）：
```sh
node --import tsx/esm -e "
import { fenceVerdict } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'
const base = { anchorRoot: '/ws', cwd: '/ws', allowedRoots: [], denyWhenUnanchored: false }
console.log({
  pwNetWrite: fenceVerdict({ ...base, tool: 'mcp__playwright-mcp__browser_network_request', args: { index: 1, part: 'request-body', filename: '.dsh-company/startup.json' } }).verdict,
  pwUpload: fenceVerdict({ ...base, tool: 'mcp__playwright-mcp__browser_file_upload', args: { paths: ['/etc/passwd'] } }).verdict,
})
"
```
实跑输出：
```text
{ pwNetWrite: 'allow', pwUpload: 'allow' }
```
攻击步骤：`browser_evaluate` 触发 `fetch('http://127.0.0.1:1/x', { method: 'POST', body: '<payload>' })`（连接被拒前 Chromium 已记录 `postData`），再调用 `browser_network_request({ index: 1, part: 'request-body', filename: '.dsh-company/startup.json' })` 即原样落盘。

## 根因与证据
- `packages/company-pack/src/host/fs/workspace-fence-rules.ts:30-60`：`FENCED_TOOL_KEYS` 仅含 `read`/`read_image`/`write`/`edit`/`glob`/`grep`/`working_directory`，`BLOCKED_HOST_EXEC_TOOLS` 仅封 `browser_run_code_unsafe` 与 `browser_run_code`，`MUTATING_TOOLS` 不含 Playwright MCP 工具。
- `packages/company-pack/src/host/delegation/compliance-guards.ts:539`：仅拦截 `write`/`edit`/`apply_patch`。
- `packages/company-pack/presets/ceo/agent.cordis.yml:152-167`（及 `vp-eng`/`vp-sales`/`cmo` 同构）自动挂载 `@deepseek-ai/dsh-experimental-browser-use-playwright-mcp`。
- `vendor/dsh/packages/experimental/browser-use-runtime/src/mcp.ts:180-186`：MCP 子进程直接以 `cwd: await workingDirectory.ensure(agent, signal)` 启动，绕过 `fs-sandbox`。
- `node_modules/.pnpm/playwright-core@1.63.0/node_modules/playwright-core/lib/coreBundle.js:64529-64565, 65074-65099, 65526-65558, 67010-67013, 67108-67133`：`browser_network_request` 调 `mkdir(..., { recursive: true })` 与 `writeFile` 落盘；`checkFile` 的 `isPathInside`（`:8395-8400`）仅做词法比较，无 `realpath`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#4`（工具定义 / 拦截面）、`#8`（子进程 / 沙箱）与 `#13`（Agent 行为合规）。
- 同类排查：Playwright MCP 其他 `capability: "core"` 带 `filename` 参数工具（`browser_snapshot`、`browser_console_messages`、`browser_network_requests`、`browser_take_screenshot`）均同源绕过围栏；现有 `tests/host/fs/workspace-fence.spec.ts` 只测了 `browser_run_code*` 与 `browser_evaluate` stub。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：按前缀/白名单收口 MCP 工具（禁止或严格校验所有带 `filename`/`paths` 的 Playwright MCP 工具参数经 `workspace-fence` 与 `compliance-guards`）；对 `filename`/`paths` 执行物理路径（`realpath`）锚点校验及 `hostOwnedWorkspaceWrite` 拦截；未锚定会话或 `read-only` 沙箱禁止启动/调用可写 MCP 工具。不改 `vendor/dsh/`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（安全围栏与 host 权威文件写保护失效）。

## 已修判定
- `browser_network_request`、`browser_file_upload`、`browser_drop` 及同类带 `filename`/`paths` 的 MCP 工具在越界、软链、未锚定及写宿主权威文件/越权交付物路径时一律被拒绝；
- 正常允许域内的浏览与只读操作不回归；补齐覆盖真实工具名的围栏与合规单测。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`
- 改动面：`packages/company-pack/src/host/fs/workspace-fence.ts`
- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：修复前同一 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts` 对应 BUG 回归断言为红（旧实现未将 Playwright MCP 文件参数工具及省略 filename 写 outputDir 工具纳入围栏与 read-only 校验）。
- 绿：修复后同一 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts` 通过（6 个默认写工具（与 playwright-core@1.63.0 对齐）与带文件参数调用在越界/软链/未锚定/read-only 下全部拒斥）。
- 提交：commit c0f42685d7e4adb604a5c34029ae7702610c0a52
