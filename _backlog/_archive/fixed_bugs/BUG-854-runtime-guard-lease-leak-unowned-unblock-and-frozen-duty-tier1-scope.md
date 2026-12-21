---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-854：`dataBlocked` 启动泄漏写锁、无主 `unblockCompanyWrites()` 误清他 fiber 停写且 `tier1Scope` 启动冻结

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
运行时写锁与停写闸存在三重边界缺陷：
1. **`dataBlocked` 启动泄漏写锁（DoS）**：`prepareCompanyRuntime` 在第 117 行先获取 `company-pack.lock` 并启动 30s 心跳，随后若配置的工作区不存在、`validateCompanyHome` 失败或 `bundle.json` 损坏/不支持，设置 `dataBlocked = true` 后直接返回，未调用 `lease.release()`——导致后续同 `dshHome` 的健康宿主被永久锁死在只读态；
2. **无主 `unblockCompanyWrites()` 串扰**：在同进程多 fiber 场景（如重载或双 fiber 测试）下，fiber A 持有 `blockedOwner = guardOwnerA` 时，fiber B 命中 `held.get(path)` 在第 134 行调用不带 `owner` 的 `unblockCompanyWrites()`，直接清掉 fiber A 的停写状态（破坏 `BUG-477`）；
3. **值班 `tier1Scope` 启动冻结**：`src/index.ts:299` 在启动时冻结 `tier1Scope` 传入 `registerDutyToolGuard`，运行期一旦丢失写锁（`companyWriteBlockReason() !== null`），`dutyToolDenyReason` 与 `dutyPreExecuteDecision` 不再复核实时停写闸，值班会话仍可继续写 `drafts/<self>.md`。

## 运行面
`host`（`packages/company-pack/src/host/run-bundle/{runtime-guard,write-gate,lease}.ts`、`packages/company-pack/src/index.ts`、`packages/company-pack/src/host/delegation/duty-tool-guard.ts`）。

## 复现
依据真实源码路径可构造三组独立触发：
```sh
node --import tsx/esm --input-type=module <<'EOF'
// 1. 写锁泄漏：向 prepareCompanyRuntime 传入不存在的 workspace 配置或损坏 bundle.json，
//    观察 runtime.dataBlocked === true 且 dshHome 下 company-pack.lock 仍被持有心跳未释放
// 2. 无主清闸：fiber A 调 activateWriteBlock(..., ownerA) 后，fiber B 走 runtime-guard.ts:134
//    无参 unblockCompanyWrites() -> companyWriteBlockReason() 被清空为 null
// 3. 失锁写草稿：tier1Scope='draft' 启动后调用 activateWriteBlock(...)，
//    再调 dutyToolDenyReason / dutyPreExecuteDecision 检查写 drafts/<self>.md 仍不被拒
EOF
```
（上述三处均已逐行核对源码；本卡未依赖环境变量覆盖 PoC。）

## 根因与证据
- `packages/company-pack/src/host/run-bundle/runtime-guard.ts:117-199`：第 117 行获取 `lease`；第 134 行无参调用 `unblockCompanyWrites()`；第 151-156 与 177-195 行及工作区缺失分支触发 `activateWriteBlock` 后未释放 `lease`。
- `packages/company-pack/src/host/run-bundle/write-gate.ts:27-44`：`unblockCompanyWrites()` 缺省 `owner` 参数时无条件清空全局 `blockedReason`/`blockedOwner`。
- `packages/company-pack/src/index.ts:296-300` 与 `packages/company-pack/src/host/delegation/duty-tool-guard.ts:51-60`：`tier1Scope` 在启动期快照绑定，未在每次工具执行前实时读取 `companyWriteBlockReason()` 与 `targetWorkspaceWriteBlockReason(dutyWorkspace)`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#2`（生命周期 / 锁释放残留）与 `#8`（多宿主并发写锁隔离）。
- 同类排查：未在 `BUG-808`/`BUG-809` 覆盖；需一并核对 `lease.ts`（L189-197,207） 的引用计数复用路径是否也调用无参 `unblockCompanyWrites()`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`prepareCompanyRuntime` 在返回 `dataBlocked: true` 且不负责后续写入时释放所持 `lease`；`unblockCompanyWrites` 强制要求匹配 `owner`（清除无主清空入口）；`dutyToolDenyReason` / `dutyPreExecuteDecision` 在每次写操作前动态检查实时 `companyWriteBlockReason()` 与目标盘写阻断原因。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（写锁泄漏造成宿主永久只读 DoS，停写闸可被跨 fiber 抹除或在失锁后继续值班写盘）。

## 已修判定
- `dataBlocked` 启动分支返回前已释放 `company-pack.lock` 且不留心跳，同 `dshHome` 健康宿主可正常取锁；
- 带不同 `owner` 的 fiber 无法清除他人持有的停写闸；
- 运行期失锁后 `duty-*` 的 `draft` 写入工具立即被拒绝。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/runtime-guard.ts`、`packages/company-pack/src/host/run-bundle/write-gate.ts`、`packages/company-pack/src/host/delegation/duty-tool-guard.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/run-bundle/runtime-guard.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/run-bundle/runtime-guard.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
