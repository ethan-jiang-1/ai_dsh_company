---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-945：`isInside` 用 `rel.startsWith('..')` 判界外，把工作区内合法 `..notes.md` / `..data/` 判成越界，读、写、删、围栏全拒

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit adb94b1b16e8cc0349183a07c0ea2ada4b83bcbb

## 症状
`isInside(root, target)` 的实现是 `relative()` 后 `!rel.startsWith('..')`；工作区根内一个合法名字 `..notes.md`（或目录 `..data/`）的 relative 结果就是 `..notes.md` → 被当界外。`safe-file.ts:41-47` 的 `isInside` 让 `plainFileProblem`/`readFileInsideState`/`readTextInside` 等全把它判 outside；6d18e51c 新抽的 `resolveMutableTargetInside`（`:233-239`）→ write/remove 返回 false；`workspace-fence-rules.ts:344-346` 的 `rel.startsWith('..')` 早退同源 → `fenceVerdict` deny。文件实际存在。6d18e51c 只修了 `bootstrap.ts` 的 `isAncestor`，`isInside` 一侧仍误杀。

## 运行面
`host`（`packages/company-pack/src/host/fs/safe-file.ts:41-47`、`:235-236`；`host/fs/workspace-fence-rules.ts:344-346`；另 ≥12 处同字面判据，清单见 `runtime/tmp/round4/w10-startup-fs.md`）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w10-probe.ts
```
实跑输出：
```text
isInside(root, root/..notes.md) = false
isInside(root, root/notes.md)   = true
readFileInsideState(root, root/..notes.md) = {"kind":"unsafe","problem":"outside",...}
writeTextInside(root, root/..notes.md) = false
removeTextInside(root, root/..notes.md) = false
fenceVerdict(read, root/..notes.md) = {"kind":"deny", ...}
fenceVerdict(read, root/notes.md) = {"kind":"allow"}
file still exists: inside-file
```

## 根因与证据
- `safe-file.ts:41-47` 的 `isInside` 返回 `rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))`：`rel === '..'` 是父目录，而 `rel === '..notes.md'` 是界内兄弟名；`startsWith('..')` 两者不分。
- `safe-file.ts:235-236`（`resolveMutableTargetInside`）同判据；`workspace-fence-rules.ts:344-346` 同。
- 对照 `bootstrap.ts:654-657` 的 `isAncestor` 已改 `rel !== '..' && !rel.startsWith('../')`（6d18e51c）→ 半修。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑）与 `#8`（文件系统）。
- 同类排查：`startsWith('..')` 同类判据还散落在 startup-store.ts:169、presented-ledger.ts:269/279/433/490、bootstrap.ts:122/359、bundle-manifest.ts:52、cultivation.ts:229、src/index.ts:395、content-id.ts:32、deliverable-path.ts:49、duty-tools.ts:49 等（同根因只报一条）。反方向（把 `..foo` 当界内）不存在。

## 修复方案与范围
- 根因方向（未修）：统一改用 `rel === '..' || rel.startsWith('..' + sep)`（与已修的 isAncestor 一致）并集中一个 helper；补 `..notes.md` 在根内的读写/围栏负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- `..notes.md` / `..data/` 在工作区内可正常读/写/删且 fenceVerdict allow（与 `notes.md` 同）；`../x` 仍拒。

## 修复证据

- 改动面：`packages/company-pack/src/lib/shared/path-sanitize.ts`、`packages/company-pack/src/host/fs/safe-file.ts`、`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`tests/host/fs/safe-file.spec.ts`、`tests/host/fs/workspace-fence-rules.spec.ts`
- 红：临时回退本批源码后 `pnpm exec vitest run tests/tools/team-migration.spec.ts tests/host/fs/safe-file.spec.ts tests/host/fs/workspace-fence-rules.spec.ts` → 3 failed / 48 passed（BUG-945 两条断言红）
- 绿：接回后 `pnpm exec vitest run tests/tools/team-migration.spec.ts tests/host/fs/safe-file.spec.ts tests/host/fs/workspace-fence-rules.spec.ts` → 51 passed
- 提交：commit adb94b1b16e8cc0349183a07c0ea2ada4b83bcbb
