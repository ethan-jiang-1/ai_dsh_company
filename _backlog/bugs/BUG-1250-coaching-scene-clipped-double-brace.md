---
status: 调查中
severity: P2
opened: 2026-12-27
---

# BUG-1250：coaching.sceneClipped 用了双大括号 {{limit}}：翻译后显示字面量 {6000}

> 严重级别：P2（机械文案 bug：三处模板变量只剩内层被替换，留下花括号）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`locales.ts:579`（zh）和 `:1465`（en）写成 `{{limit}}`；DSH translate 的正则 `/{(\w+)}/g` 只匹配内层 `{limit}`，于是显示 `选区超过 {6000} 字…`。用在 `inline-coaching-overlay.tsx:395`。既有 i18n 守卫正则也只看内层，所以测试全绿。

## 运行面

client inline coaching overlay 文案（zh/en 双侧）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)"
npx tsx -e "import { defaultCompanyT } from './packages/company-pack/src/client/locales.ts'; console.log(defaultCompanyT('coaching.sceneClipped', { limit: 6000 }))"
# 选区超过 {6000} 字，提交时会截取前 {6000} 字作为依据；…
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
