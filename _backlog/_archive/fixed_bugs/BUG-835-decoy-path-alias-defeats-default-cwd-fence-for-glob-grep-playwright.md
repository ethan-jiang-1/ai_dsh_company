---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-835：开放参数诱饵别名 `ParseGap` 击穿 `glob`/`grep` 与 Playwright MCP 默认 `cwd` 围栏

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`workspace-fence-rules.ts` 用宽泛别名键列表（`['path', 'file_path', 'filePath']` 或 `['filename', 'file_path', 'path', 'filePath', 'output']`）计算 `explicitPaths`，只要任意别名非空就将 `usesDefaultCwd` 置为 `false`。但 DSH 根 schema 允许未知参数透传，Playwright MCP 的 Zod schema 也会静默丢弃未知键：调用方只需附带一个合法的诱饵参数（如给 `glob`/`grep` 传 `file_path: <ws>`，或给无路径参数的 `browser_start_tracing` 传 `file_path: <ws>/ok`），即可让围栏只校验诱饵路径并放行，真实工具仍按盘外 `cwd` 搜索或落盘。

## 运行面
`host` + `preset`（`workspace-fence-rules.ts` 与 `glob`/`grep`/Playwright MCP 工具参数边界）。

## 复现
在 `cwd: outsideCwd`、`anchorRoot: ws` 场景下直测 `fenceVerdict`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { fenceVerdict } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'
const base = { anchorRoot: ws, cwd: outsideCwd, allowedRoots: [], denyWhenUnanchored: true }
console.log({
  globDecoy: fenceVerdict({ ...base, tool: 'glob', args: { pattern: '**/*', file_path: ws } }),
  traceDecoy: fenceVerdict({ ...base, tool: 'mcp__playwright-mcp__browser_start_tracing', args: { file_path: `${ws}/ok` } }),
})
EOF
```
实跑结果：`glob({ pattern: '**/*', file_path: ws })` → `{ kind: 'allow' }`；`mcp__playwright-mcp__browser_start_tracing({ file_path: join(ws, 'ok') })` → `{ kind: 'allow' }`。真实 `glob`/`grep` 只读 `args.path`（缺省用 `outsideCwd`）；`browser_take_screenshot`/`browser_pdf_save`/`browser_storage_state`/`browser_start_video` 只读 `args.filename`；`browser_start_tracing`/`browser_stop_video` 不接收任何路径参数，始终写 `<cwd>/.playwright-mcp/`。

## 根因与证据
- `packages/company-pack/src/host/fs/workspace-fence-rules.ts`（L35-63,259-299,364-378）：`explicitPaths` 汇总所有别名键，`usesDefaultCwd = explicitPaths.length === 0 && (...)`，未按工具真实权威参数键判断。
- `vendor/dsh/packages/core/tools/src/schema.ts`（L93-96,374-380）：根 schema 未设 `additionalProperties: false`，未知键不被校验拒绝。
- `vendor/dsh/packages/fs/tool-fs-search/src/glob.ts` 与 `vendor/dsh/packages/fs/tool-fs-search/src/grep.ts`：仅读取 `args.path`，缺省回退 `workingDirectory.get(session)`。
- Playwright MCP（`playwright-core@1.63.0`）：Zod 对象 schema 丢弃未知键，仅按 `args.filename` 或 `<cwd>/.playwright-mcp/...` 落盘。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#4`（工具定义 / 拦截面）与 `#8`（文件系统 / 沙箱）。
- 同类排查：直接绕过 `BUG-755`（`glob`/`grep` 默认 `cwd` fail-closed）与 `BUG-797`（`PLAYWRIGHT_MCP_ALWAYS_WRITING_TOOLS` 默认 `cwd` 校验）；`grep` 与 `browser_take_screenshot`/`browser_pdf_save`/`browser_storage_state`/`browser_start_video`/`browser_stop_video` 同源受影响。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：将 `usesDefaultCwd` 改为按各工具真实权威键判定（`glob`/`grep` 仅看 `args.path`；screenshot/pdf/storage/start_video 仅看 `args.filename`；`start_tracing`/`stop_video` 恒为 `true`），同时对未识别的额外路径别名保持校验或拒绝，不让诱饵参数短路默认 `cwd` 检查。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（直接击穿 `BUG-755`/`BUG-797` 跨目录围栏）。

## 已修判定
- `cwd` 在 `anchorRoot` 外或缺失时，带诱饵 `file_path`/`path` 的 `glob`、`grep` 与所有 Playwright MCP 默认写 `cwd` 工具一律被拒绝；
- 真实参数键在允许域内的正常调用不回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
