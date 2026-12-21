---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-853：Playwright MCP `browser_network_request` 响应体保存与自动下载绕过 `read-only` 围栏

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`BUG-797` 仅列举了 6 个 `PLAYWRIGHT_MCP_ALWAYS_WRITING_TOOLS`，假定其余 `mcp__playwright-mcp__*` 工具仅在显式传入 `filename`/`output` 参数时才会写盘。但在 `playwright-core@1.63.0` 中：
1. `mcp__playwright-mcp__browser_network_request({ index: 1, part: 'response-body' })` 在**无 `filename`** 且响应为二进制（PNG/PDF/octet-stream）时，会调 `saveResponseBody` 自动写入 `<cwd>/.playwright-mcp/response-*.<ext>`；
2. `browser_navigate` / `browser_click` 触发下载时会调 `download.saveAs` 自动写入 `<cwd>/.playwright-mcp/download-*`。
二者在 `read-only` 沙箱或 `cwd !== anchorRoot` 时均绕过 `isMutatingToolCall` 与 `usesDefaultCwd` 围栏。

## 运行面
`host` + `preset`（`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`packages/company-pack/src/host/fs/workspace-fence.ts`）。

## 复现
在 `cwd` 位于 `anchorRoot` 之外的场景下直测 `fenceVerdict`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { fenceVerdict } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'
console.log(fenceVerdict({
  tool: 'mcp__playwright-mcp__browser_network_request',
  args: { index: 1, part: 'response-body' },
  anchorRoot: '/ws',
  cwd: '/outside',
  allowedRoots: [],
  denyWhenUnanchored: true,
}))
EOF
```
实跑结果：`{ kind: 'allow' }`。

## 根因与证据
- `packages/company-pack/src/host/fs/workspace-fence-rules.ts`（L52-63,75-81）：`PLAYWRIGHT_MCP_ALWAYS_WRITING_TOOLS` 未含 `browser_network_request`（当 `part: 'response-body'`）及可触发下载的交互工具；`isMutatingToolCall` 在缺 `filename`/`output` 时返回 `false`。
- `packages/company-pack/src/host/fs/workspace-fence.ts:214-229`：`read-only` 沙箱模式仅拦 `isMutatingToolCall(...) === true` 的 Playwright 工具。
- `node_modules/.pnpm/playwright-core@1.63.0/node_modules/playwright-core/lib/coreBundle.js:64800,67033-67054,67110-67130`：`saveResponseBody` 与下载处理自动落盘至 `<cwd>/.playwright-mcp/`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#4`（工具围栏拦截面）与 `#8`（`read-only` 沙箱与外部 MCP 子进程）。
- 同类排查：直接延续 `BUG-797` 未枚举完整的 Playwright MCP 自动落盘工具面；诱饵参数绕过默认 `cwd` 另立 `BUG-835`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：将 `browser_network_request`（`part === 'response-body'` 或未指定文本限制）纳入默认 `cwd` 检验与可变工具判定，并在 `read-only` 沙箱下明确收紧可触发 `download.saveAs` 或响应体自动落盘的 Playwright MCP 调用；或改为对 Playwright MCP 落盘路径进行统一白名单/沙箱约束。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（`read-only` 沙箱与跨 `cwd` 围栏存在未经拦截的磁盘写入）。

## 已修判定
- `cwd` 在 `anchorRoot` 外或 `read-only` 沙箱下，`browser_network_request({ index: 1, part: 'response-body' })`（无 `filename`）被围栏拒绝；
- 正常允许域内的只读请求/浏览不回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
