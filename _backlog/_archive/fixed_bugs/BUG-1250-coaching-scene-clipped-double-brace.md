---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1250：coaching.sceneClipped 用了双大括号 {{limit}}：翻译后显示字面量 {6000}

> 严重级别：P2（机械文案 bug：三处模板变量只剩内层被替换，留下花括号）｜发现：2026-12-27｜状态：已修（5518851e）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 5518851e → 483b0388 复验）— PASS（首轮 1 blocker：1253 真实 DOM 结构；修后 delta BLOCKER=0）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 5518851eda7bee84f94e80a30701658742d4722d

## 症状

`locales.ts:579`（zh）和 `:1465`（en）写成 `{{limit}}`；DSH translate 的正则 `/{(\w+)}/g` 只匹配内层 `{limit}`，于是显示 `选区超过 {6000} 字…`。用在 `inline-coaching-overlay.tsx:395`。既有 i18n 守卫正则也只看内层，所以测试全绿。

## 运行面

client inline coaching overlay 文案（zh/en 双侧）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/i18n/locales.spec.ts -t "BUG-1250" --reporter=verbose
# 修复前（红）：coaching.sceneClipped 写 {{limit}} → 输出字面量 {6000}，双大括号守卫红；修复后（绿）：单层占位符 + 守卫。
```

## 根因与证据

- `packages/company-pack/src/client/locales.ts:579`、`:1465`（双大括号）。
- `packages/company-pack/src/client/ux/inline-coaching-overlay.tsx:395`（消费）。
- vendor client locale translate 正则 `\{(\w+)\}`（vendor client/locale index.ts:476）。

## 失败类与同类排查

失败类 9（i18n 占位符）。同族 BUG-… 的 i18n 槽。

## 最低层下沉

client locale 单测（easy）。载体：`tests/client/i18n/locales.spec.ts`。

## 修复方案与范围

改单大括号；同时把 i18n 守卫的占位符检查改成能识别 `{{` 非法写法。

## 已修判定

defaultCompanyT 输出 6000 无花括号；守卫能红。

## 修复证据

- 改动面：`packages/company-pack/src/client/locales.ts`、`tests/client/i18n/locales.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1250 的回归测试）运行 `npx vitest run tests/client/i18n/locales.spec.ts -t "BUG-1250"` 实测 1 failed | 6 skipped (7)（coaching.sceneClipped 双大括号 → 显示字面量 {6000}）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/i18n/locales.spec.ts -t "BUG-1250"` 实测 1 passed | 6 skipped (7)；同批 5 套 53 用例、typecheck/lint/dup 绿。
- 提交：commit 5518851e
- 首修 5518851e；1253 盲审 blocker 后最终提交 483b0388。
