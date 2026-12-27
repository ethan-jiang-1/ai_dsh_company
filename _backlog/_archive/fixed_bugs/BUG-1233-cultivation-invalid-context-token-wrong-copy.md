---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1233：非法 contextToken 复用 bodyEmpty 错误码 → 显示「正文不能为空」而非「背景引用不合法」

> 严重级别：P2（同族错误码复用：非法 token 的提示说正文为空）｜发现：2026-12-27｜状态：已修（33ec9ffa）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 33ec9ffa → 889da077 复验）— PASS（BLOCKER=0；首轮 1 blocker 全修后 delta 复验通过）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 33ec9ffa9d31ccc83b8b29eea015f04cc0e23fad

## 症状

`validateContextToken`（`:179-189`）在 token 非法时返回 `code:'bodyEmpty'`，`resolveDraftProblem` 会显示「正文不能为空…」而不是「背景引用令牌不合法」。可达性低（token 由 encodeContextToken 生成），与 1226 同族。

## 运行面

client 培养：contextToken 校验 → resolveDraftProblem 文案。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/cultivation/cultivation-actions.spec.ts -t "BUG-1233" --reporter=verbose
# 修复前（红）：非法 contextToken 的 code=bodyEmpty，显示「正文不能为空」；修复后（绿）：code=contextTokenInvalid，显示背景引用不合法。
```

## 根因与证据

- `packages/company-pack/src/client/contract/cultivation-actions.ts:179-189`：复用 `code:'bodyEmpty'`。

## 失败类与同类排查

失败类 9；与 BUG-1226 同族（错误码复用）。去重：可分可合，本卡为独立出口。

## 最低层下沉

client 纯函数。载体：`tests/client/contract/cultivation-actions*.spec.ts`。

## 修复方案与范围

引入独立的 token 错误码 / 文案，别复用 bodyEmpty。

## 已修判定

非法 token → 显示背景引用不合法文案。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/cultivation-actions.ts`、`packages/company-pack/src/client/contract/cultivation-copy.ts`、`tests/client/cultivation/cultivation-actions.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1233 的回归测试）运行 `npx vitest run tests/client/cultivation/cultivation-actions.spec.ts -t "BUG-1233"` 实测 1 failed | 27 skipped (28)（非法 contextToken 复用 bodyEmpty，显示「正文不能为空」）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/cultivation/cultivation-actions.spec.ts -t "BUG-1233"` 实测 1 passed | 27 skipped (28)；同批 7 套 306 用例、typecheck/lint/dup 绿、全量 pnpm test 5096 passed。
- 提交：commit 33ec9ffa9d31ccc83b8b29eea015f04cc0e23fad
