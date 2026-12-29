# Agent Note: W5 第十九刀——company-hq 覆盖补齐（coverage-ratchet 17→0 PASS）

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/ux/company-hq.tsx#hasUncoveredWorkshopSession`
> Pin: `tests/client/ux/company-hq-wave3-b.spec.ts`
> Supersedes: 无

## 问题

coverage-ratchet 只剩 `client/ux/company-hq.tsx`（statements 398/430=92.55 需 ≥92.92、branches 305/364=83.79 需 ≥84.3）。缺的是 hook 事件处理器的边：composeIntent 只有 filePath 路径被测过、`hasUncoveredWorkshopSession` 只在「cwd 相同 + 工坊标题」形态下跑过、starter 确认框只测了 overwrite 没测 cancel。

## 决定

- `tests/client/ux/company-hq.spec.ts`：加「composeIntent messageId（无 filePath）→ selectCultivationRole(viewerRole)」用例 → 命中 line 690 的 messageId 分支。
- `tests/client/ux/company-hq-wave3-b.spec.ts`：在 S1 座位用例已创建 CMO 工坊会话后，先改 `cwd=/tmp/ws-other` 再改 `displayTitle=普通会话` 两次重渲染 → 命中 `hasUncoveredWorkshopSession` 的 cwd continue / untitled 分支；starter 冲突框先点 cancel（关闭、不调用覆盖）再重开点 overwrite → 命中 line 981 的 onCancel statement。
- `coverage-ratchet --maxWorkers 3` 复跑 PASS（413 文件，豁免 4 条）；随即 `--update` 锁基线（含 W5 新文件与向上抬的 floors；baseline 395→413 文件（+18 新条目，0 降低））。

## 备选方案

- **删不可达分支**：试算两条 `typeof window === 'undefined'` 守卫删掉反而 83.98% 更差；不删。
- **等豁免**：豁免只适用 statements<50 的空洞，不适用回归；只能补真测试。

## 后果

- **买到**：coverage-ratchet **PASS**；W5「17 项红」债清零；基线锁住本轮上调（client/index 87.46/71.33、AttentionTab 95.34 等）。
- **付出**：company-hq 测试加 2 处（+55 行 / S1 用例 +19 行）；`coverage-baseline.json` 重写。
- **未覆盖**：`cultivation-copy.ts` 695 退役、16+ 补丁测试文件，仍是 W5 余项。

## 验证

- `coverage-ratchet` 复跑 PASS 并完成 `--update`；`pnpm verify` / lint / typecheck 全绿；full `pnpm test` 全绿。

相关：W5 [safe-file-edges 并回主 spec](2026-12-29-r2-w5-safe-file-edges-merge.md)。
