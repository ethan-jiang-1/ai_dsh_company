---
status: 修复就绪
severity: P2
opened: 2026-12-27
---

# BUG-1232：中文培养回执夹英文后缀：`(note: collaboration inbox update failed: …)` 未走 t()

> 严重级别：P2（i18n 泄漏：hub inbox 写失败时 zh UI 出现英文串）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`host/cultivation/cultivation.ts:1137`（adopt）、`:1185`（reject）与 `host/cultivation/cultivation-hub-dispatch.ts:212`（duty-correct）在 catch 后把 ` (note: collaboration inbox update failed: ${detail})` 原样拼在 t() 结果后，不分 locale；也没有对应 en 文案 / 测试。

## 运行面

host 培养命令回执（adopt/reject/duty-correct）→ 中文 UI 回执文本。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/host/cultivation/cultivation-command.spec.ts -t "BUG-1232" --reporter=verbose
# 修复前（红）：zh 回执夹英文后缀 (note: collaboration inbox update failed: …)；修复后（绿）：后缀走 t() 双语，zh 无英文。
```

## 根因与证据

- `packages/company-pack/src/host/cultivation/cultivation.ts:1137`、`:1185`；`host/cultivation/cultivation-hub-dispatch.ts:212`。warning 部分没有 t() 双侧文案。

## 失败类与同类排查

失败类 9（i18n）；同族 191/1200 的本地化判据。

## 最低层下沉

host 命令回执字符串（keyless 可测）。载体：`tests/host/cultivation/*.spec.ts`。

## 修复方案与范围

把后缀做成 t() 双语文案 / 结构化 warning；补 zh/en 用例。

## 已修判定

zh 回执无英文后缀；en 回执同样本地化。
