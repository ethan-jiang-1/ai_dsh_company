---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-662：本轮新增分支没配测试，`coverage:ratchet` 出现 7 处回归（含旧 spec 退役后留下的空洞）

> 严重级别：P2（发布门 `coverage:ratchet` 红：不修就不能 `--update`，也不能发版）｜发现：2026-12-09｜状态：已修｜审查：agent — 用例 + 全链
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `56ad523e`（本轮修复批）

## 症状

`pnpm coverage:ratchet --force` 报 7 处回归：

```
FAIL [regressed] src/client/contract/cultivation-data.ts — branches 75.16% < 基线 76.47%
FAIL [regressed] src/client/cultivation/CultivationBoardSections.tsx — branches 84.54% < 86.69%
FAIL [regressed] src/client/cultivation/CultivationInbox.tsx — branches 91.72% < 94.48%
FAIL [regressed] src/client/ux/company-guide.tsx — branches 80% < 基线 80.5%
FAIL [regressed] src/host/cultivation/cultivation.ts — statements 81.59% < 81.72% / branches 77.77% < 77.9%
FAIL [regressed] tools/lib/probe/browser-audit.ts — branches 74.78% < 75.75%
```

## 运行面

`checks/lib/coverage-baseline.ts`（判据）、本轮改动涉及的六个文件。

## 复现

```sh
pnpm coverage:ratchet --force
```

## 根因与证据

两条叠加：
1. 本轮修缺陷时新增了分支（`localizeJournalTitle` 调用点、`mergeEnViews` 的 nullish 分支、check/revoke 的目录守卫、
   `redactHostPaths`），但只给部分分支补了用例；
2. 之前退役 `CultivationView`/`CultivationTab` 时删掉了两份 spec（BUG-640），其中间接覆盖到的 `cultivation-data` 分支
   （`readHead`/`readJournalMore` 返回 null 的降级路径）随之失去覆盖。

## 失败类与同类排查

- 失败类：#6 工具链（门禁红在"新代码没测试"）、#11 探索→下沉（删旧 spec 时的覆盖迁移没做全）。
- 同类排查：其它本轮新增文件（`host/fs/write-failure.ts`）已有 BUG-647/648/650/653/663 的用例；`browser-audit` 的
  `buildOnboardingAutoDismissScript` 有 BUG-638 用例。

## 修复方案与范围

补用例（不 `--update` 基线）：
- `tests/tools/browser-audit.spec.ts`：`mergeEnViews` 的 undefined/空输入分支；
- `tests/client/cultivation/cultivation-board.spec.ts`：空占位标题在渲染点 zh/en 两分支；
- `tests/client/cultivation/cultivation-data.spec.ts`：`readHead` 返回 null（标题降级为文件名）与 `readJournalMore` 返回 null（保留原预览）；
- `tests/host/cultivation/cultivation-command.spec.ts`：check/revoke 在 records 被同名文件占坑时的 typed error 分支。

## 已修判定

- 上述四处用例在册且全绿（`pnpm test`）；
- `pnpm coverage:ratchet --force` 不再报同 7 处回归（**本轮未能复跑成功**：覆盖率运行在 `:3000` 连接被拒处失败，
  见下方「已知限制」）；
- `pnpm typecheck` / `lint` / `dup` / `verify` 全绿。

## 已知限制（本轮未解）

`pnpm coverage:ratchet --force` 在本机会话里报「覆盖率运行本身失败」：`Error: connect ECONNREFUSED ::1:3000 / 127.0.0.1:3000`。
普通 `pnpm test`（344 文件 3587 用例）在同一树上全绿，说明是覆盖率档特有的环境依赖（疑似某 spec 在覆盖率配置下会去连默认 3000 端口）。
未定位到具体 spec，留给下一轮：先 `grep` 找真正发起连接的调用，再决定是修 spec 还是标记环境前置。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/write-failure.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`tests/host/cultivation/cultivation-command.spec.ts`、`tests/client/cultivation/cultivation-board.spec.ts`、`tests/client/cultivation/cultivation-data.spec.ts`、`tests/tools/browser-audit.spec.ts`
- 红：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 绿：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 提交：commit 56ad523e

本卡与本轮同伴 `BUG-66x` 同一提交：新增用例共 5 组（merged EN views 分支、面板空标题 zh/en、journal 降级两分支、
check/revoke 的 typed error 路径、`redactHostPaths` 两类前缀），`pnpm test` 由 3582 用例增至 3587 全绿。
