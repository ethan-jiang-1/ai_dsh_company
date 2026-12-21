---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-837：`session-company-root.ts` 跳过外层 Schema 损坏或软链/目录形态 `bundle.json`，绕过写锁锚定

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`findBundleRoot` / `isUnsupportedOrUnparseableBundle` 在向上寻找最外层受阻 `bundle.json` 时，仅把 JSON 语法错误或 `unsupportedVersion !== undefined`（`v > 3`）视为受阻根：
1. 若外层 `bundle.json` 是合法 JSON 但 Schema 损坏（如 `{}`、`{"v": 1}`、`{"v": 3, "id": "../bad"}`），返回 `false`；
2. 若外层 `bundle.json` 是软链或目录，先被 `isPlainFile` 过滤跳过，使 `isUnsupportedOrUnparseableBundle` 中 `read.kind !== 'missing'` 成为死代码。
结果当嵌套子目录存在合法 v3 `bundle.json` 时，`resolveCompanySessionRoot` 错误锚定到子目录 `child`，直接绕过外层停写锁（`BUG-826`）。

## 运行面
`host`（`packages/company-pack/src/host/workspace/session-company-root.ts` 及依赖其根锚定的命令、`request_signoff`、`quality_loop_verdict_hash` 与 `workspace-fence`）。

## 复现
构建外层 `{"v": 1}`（或 `{}` / 软链 / 目录）的 `outer/.dsh-company/bundle.json` 与合法 v3 的 `outer/child/.dsh-company/bundle.json` 后执行：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { resolveCompanySessionRoot } from './packages/company-pack/src/host/workspace/session-company-root.ts'
const outer = mkdtempSync(join(tmpdir(), 'outer-'))
const child = join(outer, 'child')
mkdirSync(join(outer, '.dsh-company'), { recursive: true })
writeFileSync(join(outer, '.dsh-company', 'bundle.json'), JSON.stringify({ v: 1 }))
mkdirSync(join(child, '.dsh-company'), { recursive: true })
writeFileSync(join(child, '.dsh-company', 'bundle.json'), JSON.stringify({ v: 3, id: 'c', name: 'c' }))
console.log(resolveCompanySessionRoot({ cwd: child }))
EOF
```
实跑结果：`{ root: '.../outer/child', source: 'session', dangerous: false }`（未锚定至受阻外层 `outer`）。

## 根因与证据
- `packages/company-pack/src/host/workspace/session-company-root.ts:44-72`：`isUnsupportedOrUnparseableBundle` 仅判 `validateBundleManifestValue(parsed).unsupportedVersion !== undefined`，未对齐 `packages/company-pack/src/host/run-bundle/bundle-manifest.ts`（L222,234-243）与 `packages/company-pack/src/host/fs/safe-file.ts:207-208` 的 `!validation.ok && validation.legacyVersion === undefined` 判据；同时第 64 行 `if (isPlainFile(cursor, join(cursor, '.dsh-company', 'bundle.json')))` 先过滤掉了软链与目录形态的 `bundle.json`，导致第 46 行 `read.kind !== 'missing'` 永远不可达。
- 对照：`packages/company-pack/src/host/run-bundle/bundle-manifest.ts`（L222,234-243）与 `packages/company-pack/src/host/fs/safe-file.ts:207-208` 均将非普通文件及 Schema 损坏（无 `legacyVersion`）视为停写（`corrupt`）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#6`（持久化 / manifest 契约）与 `#8`（工作区根隔离）。
- 同类排查：直接绕过 `BUG-826`（外层受阻根锚定）；需与 `host/run-bundle/bundle-manifest.ts` 和 `safe-file.ts` 复用同一 `bundle.json` 受阻判定函数，消除第二事实源。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：让 `session-company-root.ts` 直接以路径存在（`lstatSync` 或 `readFileInsideState`）识别外层 `bundle.json`，并复用 `host/run-bundle/bundle-manifest.ts` / `safe-file.ts` 同一停写判据覆盖 Schema 损坏、软链与目录形态；消除不可达死分支。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（破坏 `BUG-826` 最外层受阻根不变量，允许各命令与围栏绕过外层停写）。

## 已修判定
- 外层 `bundle.json` 为 `{}`、`{"v": 1}`、非法 `id`、软链或目录且内层有合法 v3 时，`resolveCompanySessionRoot({ cwd: child })` 均返回外层 `outer`；
- 与 `host/run-bundle/bundle-manifest.ts` / `safe-file.ts` 停写判据一致，无死代码分支。

## 修复证据

- 改动面：`packages/company-pack/src/host/workspace/session-company-root.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/workspace/session-company-root.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/workspace/session-company-root.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
