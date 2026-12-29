# Agent Note: company-hq 写路径 ABA——作用域字符串相等换成单调 scope epoch

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/ux/hq-state.ts#beginScopeEpoch`
> Pin: `tests/client/ux/hq-state-machine.spec.ts`
> Supersedes: 无

## 问题

`company-hq.tsx` 的 3 处写 handler（revoke rule / verify rule / bucket action）用 `activeScopeRef.current !== capturedScope` 做失效判断；A→B→A 快速回切后，旧作用域的 in-flight 响应把字符串相等误判成当前作用域，回写新状态的 busy / feedback（BUG-1211 类 ABA 活缺陷）。

## 决定

在 `hq-state.ts` 加 `ScopeEpoch { key, epoch }` 与 `beginScopeEpoch` / `isCurrentScopeEpoch`：每次 `charterScopeKey` 变化（含 A→B→A 回切）epoch +1，单调不回退。`company-hq.tsx` 的 `activeScopeRef` 删除，换 `scopeEpochRef`；三处 handler 捕获 `scopeEpochRef.current` 的 epoch 并用 `isCurrentScopeEpoch` 判断失效。

## 备选方案

- **只在 scope 变化 effect 里 +1**：effect 在渲染后才跑，Await 回调可能先于 effect；改在 render 里同步 `beginScopeEpoch`。
- **每次都用随机 token**：也可行，但 epoch 单调便于断言；不选。

## 后果

- **买到**：A→B→A 回切后旧响应不再被当作当前结果；3 处 ABA 归零。
- **付出**：`ScopeEpoch` 为新导出面；`charterScopeKey` 变必须走渲染期退化。
- **未覆盖**：ABA 的完整 UI 层竞态测试（`SlotTestRuntime` 旅程）未做；只加 epoch 纯函数单测 + 既有 company-hq 77 测试。

## 验证

- `tests/client/ux/hq-state-machine.spec.ts`：A→A 不变、A→B→A epoch 递增、旧 epoch 不再 current。
- `tests/client/ux/company-hq.spec.ts`：既有 77 测试仍绿。
- `pnpm verify` / `pnpm typecheck` 全绿。

相关：W4 [client-error command codec](2026-12-29-r2-w4-client-error-command-codec.md)。
