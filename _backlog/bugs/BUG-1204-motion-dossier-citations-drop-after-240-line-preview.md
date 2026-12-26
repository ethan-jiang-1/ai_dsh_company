---
status: 修复就绪
severity: P1
opened: 2026-12-27
---

# BUG-1204：动议卷宗的「附卷溯源」只从 240 行预览抽 → 截断后的引用被静默丢掉

> 严重级别：P1（局部漏检：附卷引用数 6→2 / 8→6；引用就在 final.md 后半段）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第二轮](../research/user-story-e2e-round2/README.md) 卷宗分支

## 症状

live `daughter-ai-income-2026` 的卷宗「关键数字与附卷溯源」只显示 `ceo.md`、`cfo.md` 两个按钮；full final（294 行）里还引用了 `coo.md`、`mrd.md`、`vp-eng.md`、`vp-sales.md` → 应有 6 个。`token-resale-2026` 显示 6 个而非 full 的 8 个（缺 `coo-review.md`、`vp-eng-review.md`）。同一份 final 的 240 行预览截断把引用的后文也丢了。

## 运行面

client UI：HQ 决策与成品 → 点 slug 打开动议卷宗（`MotionDossierTab` → 「关键数字与附卷溯源」）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-resources-vitest.config.ts runtime/tmp/hunt-resources-citations.spec.ts --reporter=verbose
# 2 passed（固化当前错误观察）：
# daughter preview citations= [ 'ceo.md', 'cfo.md' ] full citations= [ 'ceo.md', 'cfo.md', 'coo.md', 'mrd.md', 'vp-eng.md', 'vp-sales.md' ]
# token-resale preview citations= [6] full citations= [8]

PLAYWRIGHT_BROWSERS_PATH="$PWD/runtime/pw-browsers" npx tsx runtime/tmp/hunt-resources-daughter.ts
# citation buttons [ 'ceo.md', 'cfo.md' ]; citation line 294 text shown? false
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-resources.tsx:429-430`：citations 只从 `data.finalPreview` 抽。
- `:1170-1174` 的 `makeMotionResourceReaders` 只读 240 行并加 `\n\n…`。
- 引用重算没有从 full final 走；`extractDraftCitations(fullFinal)` 本可读出 6/8。
- 现有 tests/client/ux/company-resources.spec.ts:1074-1083 只喂 4 行字符串，从不走 240 行 reader。

## 失败类与同类排查

失败类 9（client UI）/ 截断语义。同类：`formatBusinessBrief` 的 preview 用途是特意截的（不判）；所有 `finalPreview` 下游（citations, minutes 等）都要问「截断会不会丢」。去重：BUG-298 截断纪律，不是同症状。

## 最低层下沉

最低层 = 纯函数（extractDraftCitations 对 preview vs full 的差分）+ component harness（已有）. 载体同 `tests/client/ux/company-resources.spec.ts`。

## 修复方案与范围

citations 从完整 final 取（如 reader 已读全文，别只给 preview；或单独读 full/按需扩窗），不在 240 行 preview 上抽；补 past-240 citation spec；预览显示仍保留截断标记。

## 已修判定

daughter 卷宗显示 6 个引用（含 coo/mrd/vp-eng/vp-sales），token-resale 8 个；预览截断照旧。
