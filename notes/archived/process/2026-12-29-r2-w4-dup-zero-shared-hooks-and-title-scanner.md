# Agent Note: pnpm dup 归零——sharedHistory hook 与 test title 扫描器抽共享

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/contract/shared-history.ts#useSharedHistorySnapshot`
> Pin: `tests/client/tabs/attention-tab.spec.ts`
> Supersedes: 无

## 问题

`pnpm dup`（jscpd）红：AttentionTab 与 company-hq 两处复制 `useSyncExternalStore` 订阅 sharedHistory 的 8 行（我上一轮接 sharedHistory 时引入）；`bug-coverage.ts` 里 `bugGuards` 与 `testTitleIndex` 复制同一段 `it/test/describe` 括号配平扫描（W1-C 引入）。

## 决定

1. 新 `client/contract/shared-history.ts` 的 `useSharedHistorySnapshot(sharedHistory)`：Unity 订阅逻辑，company-hq 与 AttentionTab 都改用它（并清掉不再用的 import）。
2. `tools/lib/repo/bug-coverage.ts` 抽 `iterateTestTitles(root)` generator（`{file,title}`），`bugGuards` 与 `testTitleIndex` 都按它迭代——扫描逻辑单一实现。

## 备选方案

- **只给 jscpd 加 ignore**：把重复留在代码里；不选。
- **保留两块不动**：`pnpm dup` 继续红（W4 验收点名 dup 绿）；不选。

## 后果

- **买到**：`pnpm dup` → 0 clones；同一扫描/订阅语义单一实现。
- **付出**：新文件 + 两处 import 改动；行为等价（test/typecheck 证明）。
- **未覆盖**：`pnpm dup` 其它历史重复（当前 0）。

## 验证

- `pnpm dup` → Found 0 clones。
- `tests/client/tabs/attention-tab.spec.ts` + `tests/client/ux/company-hq.spec.ts`：sharedHistory 订阅或 company-hq 渲染回归时红。
- `tests/repo/budget/bug-coverage.spec.ts` / `tests/repo/budget/bug-graduation.spec.ts` / `tests/checks/bug-graduation-guard.test.ts`：标题扫描或 graduation 校验回归时红。
- `pnpm verify` / `pnpm typecheck` / `pnpm lint` 全绿。

相关：W5 [title wiring 抽出](2026-12-29-r2-w5-title-wiring-extraction.md)。

相关：W4 [client-error command codec](2026-12-29-r2-w4-client-error-command-codec.md)。
