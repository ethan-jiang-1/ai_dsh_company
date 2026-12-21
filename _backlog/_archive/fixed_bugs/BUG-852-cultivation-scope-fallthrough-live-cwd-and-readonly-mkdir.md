---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-852：`cultivation.ts` `companyScopeOf` 在 `headerCwd` 位于盘外时回落信任可变 `liveCwd`，且 `read-only` 下先行 `mkdirSync`

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
1. **`BUG-826` 注释承诺与实现倒挂**：当会话 `header.cwd` 指向盘外未初始化目录（`resolution.root === undefined`）但运行期可变 `liveCwd` 切入 `primaryRoot` 时，`companyScopeOf` 退出 `if (header !== undefined)` 分支后直接落入第 299 行 `if (liveCwd === primaryRoot) return targetWriteScopeResult(primaryRoot)`，向盘外会话授予 `primaryRoot` 完整培养读写/采纳/撤销权限；
2. **`read-only` 沙箱产生磁盘副作用**：全新工作区尚未建立 `.dsh-company/cultivation/records/` 时，在 `sandboxPolicy.mode === 'read-only'` 下调用 `cultivation_propose`，`writeRecordViaFs` 在调用 `fs.writeText(..., sandboxPolicy)` 检查只读策略**之前**先执行裸 `mkdirSync`（`ensureRecordsDirectory`），在只读沙箱下修改磁盘目录结构。

## 运行面
`host`（`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/host/cultivation/cultivation-storage.ts`）。

## 复现
对照源码路径复现：
```sh
node --import tsx/esm --input-type=module <<'EOF'
// 1. 盘外 header.cwd = '/tmp/untrusted' + primaryRoot = '/ws' + liveCwd = '/ws'
//    resolveCompanySessionRoot({ cwd: '/tmp/untrusted', bootWorkspace: '/ws' }) 返回 { source: 'none', dangerous: false }
//    companyScopeOf 跳过 if (header !== undefined) 落到 line 299: if (liveCwd === primaryRoot) return targetWriteScopeResult(primaryRoot)
// 2. 新工作区 sandboxPolicy = { mode: 'read-only' } 调 writeRecordViaFs：
//    ensureRecordsDirectory(recordsDir) 先行 mkdirSync，早于 fs.writeText 拒绝
EOF
```
详细分支见 `packages/company-pack/src/host/cultivation/cultivation.ts:284-305` 与 `packages/company-pack/src/host/cultivation/cultivation-storage.ts:565-580`。

## 根因与证据
- `packages/company-pack/src/host/cultivation/cultivation.ts:284-305`：第 286 行注释明确写明“绝不回落信任可变 `liveCwd` 跨越工作区边界”，但当 `header !== undefined` 且 `resolution.root === undefined` 时未 `return` 报错，穿透至第 299 行 `if (liveCwd === primaryRoot)`。
- `packages/company-pack/src/host/cultivation/cultivation-storage.ts:565-580`：`ensureRecordsDirectory(recordsDir)` 在 `await fs.writeText(..., sandboxPolicy)` 之前执行裸 `node:fs` `mkdirSync`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#8`（工作区边界 / `read-only` 沙箱零副作用）。
- 同类排查：直接违反 `BUG-826` 隔离约束；`cultivation-storage.ts` 内其他写入入口也应复核是否在 `sandboxPolicy` 放行后才建目录。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：在 `companyScopeOf` 的 `if (header !== undefined)` 末尾显式 `return uninitializedScopeError(...)` 或 `escapedCompanyRootError(...)`，绝不落入 `liveCwd === primaryRoot`；将 `writeRecordViaFs` 中的目录创建移入受 `sandboxPolicy` 保护的 `fs` 写入之后或前置检查只读策略拒绝。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（突破工作区隔离边界与 `read-only` 沙箱零突变）。

## 已修判定
- `header.cwd` 在盘外且 `liveCwd === primaryRoot` 时 `companyScopeOf` 返回拒绝错误，不再授予 `primaryRoot` 培养权限；
- `read-only` 沙箱调用 `cultivation_propose` 时磁盘上不生成 `.dsh-company/cultivation/records/` 目录。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/host/cultivation/cultivation-storage.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/cultivation/fs-record-sandbox.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/cultivation/fs-record-sandbox.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
