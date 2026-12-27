---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1226：培养正文超过 16000 字时显示错的校验文案（复用 workTooLong → 2000 字「工作事实」提示）

> 严重级别：P2（文案错：16000 上限被说成 2000 字工作事实限制）｜发现：2026-12-27｜状态：已修（889da077）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 33ec9ffa → 889da077 复验）— PASS（BLOCKER=0；首轮 1 blocker 全修后 delta 复验通过）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 889da0779c3dc42a82a4f73aa2ad5b125a352f9c

## 症状

`validateBodyLimit`（16000）复用了 `code: 'workTooLong'`，而 `resolveDraftProblem` 按 code 查表搜到的是 `problemWorkTooLong`（2000 字工作事实）。16001 字 → code workTooLong，raw message 对（「补充说明不得超过 16000 字。」），但 Compose 渲染出的却是「工作事实最多 2000 个字符…」。同族：`validateContextToken` 的 `code:'bodyEmpty'` 会显示「正文不能为空…」；`rejectLine` 非法 id 的 en 文案被 reason code 换掉。

## 运行面

client 培养：DraftProblem resolve（CultivationCompose:614 渲染路径）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/cultivation/cultivation-actions.spec.ts -t "BUG-1226" --reporter=verbose
# 修复前（红）：16001 字 body 的 code=workTooLong，resolveDraftProblem 渲染 2000 字工作事实文案；修复后（绿）：code=bodyTooLong，显示 16000 字上限。
```

## 根因与证据

- `packages/company-pack/src/client/contract/cultivation-actions.ts:294-303`（validateBodyLimit 复用 workTooLong）、`:57-75`（resolveDraftProblem 按 code 查表）。
- 同族：`:179-189`（contextToken 用 bodyEmpty）、`:209`（rejectLine）。

## 失败类与同类排查

失败类 9（文案 / 错误码复用）。去重：无。

## 最低层下沉

client 纯函数。载体：`tests/client/contract/cultivation-actions*.spec.ts`。

## 修复方案与范围

给 16000 上限独立 code（及对应 zh/en 文案），或让 problem 自带 message 先于 code 查表；逐个修同族复用。

## 已修判定

16001 字 → 显示「补充说明不得超过 16000 字」；非法 contextToken 显示其真实文案。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/cultivation-actions.ts`、`packages/company-pack/src/client/contract/cultivation-copy.ts`、`tests/client/cultivation/cultivation-actions.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1226 的回归测试）运行 `npx vitest run tests/client/cultivation/cultivation-actions.spec.ts -t "BUG-1226"` 实测 1 failed | 1 passed | 27 skipped (29)（16000 字文案曾错用 workTooLong；盲审补同族 rejectLine 非法 id 仍挂 reason code）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/cultivation/cultivation-actions.spec.ts -t "BUG-1226"` 实测 2 passed | 27 skipped (29)；同批 7 套 306 用例、typecheck/lint/dup 绿、全量 pnpm test 5096 passed。
- 提交：commit 889da0779c3dc42a82a4f73aa2ad5b125a352f9c
