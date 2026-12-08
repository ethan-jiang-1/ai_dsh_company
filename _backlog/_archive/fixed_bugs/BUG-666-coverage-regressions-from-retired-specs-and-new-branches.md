---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-666：退役 spec + 本轮新增分支留下的覆盖空洞，把 `coverage:ratchet` 从 7 处压到 2 处后仍未清零

> 严重级别：P2（发布门 `coverage:ratchet` 红：不能 `--update`、不能发版）｜发现：2026-12-09｜状态：已修｜审查：agent — 棘轮 PASS + 全链
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。承接 BUG-662（覆盖棘轮回归，已归档）。

> **留痕**：commit 27768b3e（补测批次）

## 症状

串行覆盖率判定（BUG-665 修好后可判定）连续报回归，随补测逐步收敛：

| 轮次 | 剩余回归 |
|---|---|
| 初始 | 7 处（cultivation-data / BoardSections / Inbox / company-guide / cultivation / browser-audit / safe-file） |
| 补 5 组用例后 | 5 处（BoardSections / Inbox / company-guide / safe-file / browser-audit） |
| 再补 safe-file + browser-audit 用例 | 3 处（BoardSections / Inbox / company-guide） |
| 再补 company-guide 用例 | 2 处（BoardSections 84.97% / Inbox 91.72%） |
| 本轮最终 | **0 处 → `coverage-ratchet: PASS（305 文件；基线 2026-12-08；豁免 4 条）`** |

## 运行面

`checks/lib/coverage-baseline.ts`（判据）、`tests/client/cultivation/*`、`tests/client/ux/company-guide.spec.ts`、`tests/host/fs/safe-file.spec.ts`、`tests/tools/browser-audit.spec.ts`。

## 复现

```sh
pnpm coverage:ratchet --force --maxWorkers 1
```

## 根因与证据

两条叠加：
1. **退役 spec 的空洞**：BUG-640 删掉 `CultivationView`/`CultivationTab` 两份 spec 时，它们顺带覆盖的收件箱/采纳区/看板分支没迁到存活 spec（`CultivationInbox` 因此掉 2.76 个点）；
2. **本轮新增分支**：`mergeEnViews`、`localizeJournalTitle` 调用点、`displayPath`、`redactHostPaths`、check/revoke 守卫等新分支只补了部分用例。

## 失败类与同类排查

- 失败类：#6 工具链（门禁红在"没测试"）、#11 探索→下沉（删旧 spec 的覆盖迁移没做全）。
- 同类排查：`host/fs/write-failure.ts`、`host/ledger/*` 的改动都有对应用例；`smoke:all` 与五档真浏览器车道不受覆盖判定影响。

## 修复方案与范围

按文件补用例（不动基线）：
- `CultivationInbox` / `CultivationBoardSections`：坏记录条数、未展开条数、work/contextProblem/背景块、只读、空态、读取失败、撤回态与非法验证时间等形态各一渲染；
- `company-guide`：`partitionGuideEntries` 的 providerId 分流、`selectRecentDeliverablesWithMeta` 的 presented 优先/kickoff 倒序/坏文本；
- `safe-file`：`displayPath` 的根内/根外/尾分隔符与 `not-file` 文案；
- `browser-audit`：`parseCssColor` 的 srgb/百分比 alpha/8 位 hex；
- `cultivation-data`：`splitSourcePathAndNote` 的"只有备注无路径"分支。

## 已修判定

- `pnpm coverage:ratchet --force --maxWorkers 1` → `coverage-ratchet: PASS（305 文件；基线 2026-12-08；豁免 4 条）`；
- 用例总数 3588 → 3595+（本轮累计补齐）；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`tests/client/cultivation/cultivation-board.spec.ts`、`tests/client/cultivation/cultivation-data.spec.ts`、`tests/client/ux/company-guide.spec.ts`、`tests/host/fs/safe-file.spec.ts`、`tests/tools/browser-audit.spec.ts`
- 红：`pnpm coverage:ratchet --force --maxWorkers 1`（补测前：2 处回归）
- 绿：`pnpm coverage:ratchet --force --maxWorkers 1`（补测后：`coverage-ratchet: PASS（305 文件；基线 2026-12-08；豁免 4 条）`）
- 提交：commit 27768b3e

补测后用例数 3588 → **3601**；串行覆盖率判定由「2 FAILURE」转为 **PASS**（本轮同时修掉 BUG-665 让门禁可判定）。
`pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。
